import { Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFile } from 'node:fs/promises';
import { importPKCS8, KeyLike, SignJWT } from 'jose';
import { AppConfig } from '../config/configuration';

/**
 * Firebase Cloud Messaging, HTTP v1 — called with `fetch` and signed with `jose`
 * (R6a, docs/RIDER-APP.md §0 D7). Not `firebase-admin`: that is ~30 MB of
 * dependency tree for one OAuth exchange and one POST, and `jose` has been a
 * dependency since the social sign-in verifier (M27).
 *
 * **The flow.** A service-account JSON (`FCM_SERVICE_ACCOUNT_FILE`) → an RS256
 * JWT (`iss` = `client_email`, `scope` = `firebase.messaging`, `aud` =
 * `token_uri`, one hour) → `POST token_uri` with the jwt-bearer grant → an access
 * token, cached **in memory only** until 60 s before it expires → `POST
 * https://fcm.googleapis.com/v1/projects/{project_id}/messages:send`.
 *
 * **No key is a logged stub, and a broken key is the same stub with a loud
 * boot error** — CLAUDE.md's provider rule ("a *supported* state, never make it
 * throw"). Unset: every send logs one `[PUSH STUB …]` line and answers
 * `not_configured`. Set but unreadable, not JSON, missing `client_email` /
 * `private_key` / `project_id`, or a key `jose` cannot import: one ERROR at boot
 * naming which, then the stub — because a secret that is wrong must be noticed,
 * and must never stop the dispatcher (the 5-second offer poll is the fallback,
 * D7). The error names the problem and never quotes the file: a `JSON.parse`
 * message carries a snippet of its input, so it is not logged either.
 *
 * **Nothing here logs the registration token, the private key or the access
 * token.** A token appears only as `…` + its last six characters
 * (`redactToken`); `fcm.client.spec.ts` captures every log line across every
 * failure path and searches them for the secrets.
 *
 * **It never throws to a caller.** `send` resolves with a result: the pushes are
 * fire-and-forget after a commit and a failing transport must not fail the
 * dispatch tick, the assignment or the cancellation. What the caller does with a
 * result (delete a dead registration) is `RiderPushService`'s business.
 */

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
/** The JWT assertion's own lifetime — Google's maximum. */
const ASSERTION_TTL_SECONDS = 3600;
/** An access token is treated as expired this long before Google says it is, so one is never used on the very edge. */
const ACCESS_TOKEN_SAFETY_MS = 60_000;
/** The assertion → access-token exchange. When Google omits `expires_in` this is what it has always been. */
const DEFAULT_ACCESS_TOKEN_SECONDS = 3600;
/** One HTTP call. A push is never worth waiting on: nothing on a request path awaits `send`. */
const DEFAULT_TIMEOUT_MS = 5000;

/**
 * FCM's v1 `message` for one device, in the exact shape the API takes. The
 * builders in `rider-push.ts` produce everything but `token`.
 *
 * `data` values are **all strings** (FCM rejects anything else), and `notification` is
 * present on purpose: a data-only message cannot ring an app Android has killed
 * without a headless task, whereas a hybrid one is drawn by the system on the named
 * channel with the channel's own sound.
 */
export interface FcmMessage {
  token: string;
  notification: { title: string; body: string };
  data: Record<string, string>;
  android: {
    priority: 'HIGH' | 'NORMAL';
    /** A duration string, `"45s"`. FCM drops the message rather than deliver it after this. */
    ttl: string;
    notification: { channel_id: string; tag: string };
  };
}

export type FcmFailure =
  | 'not_configured'
  | 'unregistered'
  | 'invalid_token'
  | 'auth'
  | 'rate_limited'
  | 'server'
  | 'network';

export type FcmResult = { ok: true } | { ok: false; reason: FcmFailure; status?: number };

/** The two answers after which the caller **deletes** the device row — the token can never work again. */
export function isDeadRegistration(result: FcmResult): result is { ok: false; reason: 'unregistered' | 'invalid_token'; status?: number } {
  return !result.ok && (result.reason === 'unregistered' || result.reason === 'invalid_token');
}

/** A `fetch`-shaped function, so a test can run the client against a local fake without a mock of `jose` or of the network. */
export interface FcmHttpInit {
  method: string;
  headers: Record<string, string>;
  body: string;
  signal: AbortSignal;
}
export interface FcmHttpResponse {
  status: number;
  text(): Promise<string>;
}
export type FcmFetch = (url: string, init: FcmHttpInit) => Promise<FcmHttpResponse>;

/** Everything a test needs to control: the network, the clock and the timeout. All optional; production passes nothing. */
export interface FcmRuntime {
  fetch?: FcmFetch;
  now?: () => number;
  timeoutMs?: number;
}
export const FCM_RUNTIME = Symbol('FCM_RUNTIME');

/** A registration token as it may appear in a log line: `…` and the last six characters, and nothing at all of a short one. */
export function redactToken(token: string): string {
  return token.length >= 12 ? `…${token.slice(-6)}` : '…';
}

interface ServiceAccount {
  projectId: string;
  clientEmail: string;
  tokenUri: string;
  keyId: string | null;
  key: KeyLike;
}

type MintOutcome = { ok: true; accessToken: string } | { ok: false; result: FcmResult };

/** `stale` = FCM itself answered 401, i.e. the access token we hold is no good any more. */
interface AttemptOutcome {
  result: FcmResult;
  stale: boolean;
}

@Injectable()
export class FcmClient implements OnModuleInit {
  private readonly logger = new Logger(FcmClient.name);
  private readonly filePath: string;
  private readonly http: FcmFetch;
  private readonly now: () => number;
  private readonly timeoutMs: number;

  private loading: Promise<ServiceAccount | null> | null = null;
  private accessToken: { value: string; expiresAtMs: number } | null = null;
  /** One exchange at a time: an offer to five devices is five sends, and they share the token they are waiting for. */
  private minting: Promise<MintOutcome> | null = null;

  constructor(
    config: ConfigService<AppConfig, true>,
    @Optional() @Inject(FCM_RUNTIME) runtime?: FcmRuntime,
  ) {
    this.filePath = config.get('push.fcmServiceAccountFile', { infer: true });
    this.http = runtime?.fetch ?? ((url, init) => fetch(url, init));
    this.now = runtime?.now ?? (() => Date.now());
    this.timeoutMs = runtime?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /** Reads and checks the key at boot, so a broken secret is an ERROR line in the boot log and not a mystery on the first offer. */
  async onModuleInit(): Promise<void> {
    await this.ready();
  }

  async send(message: FcmMessage): Promise<FcmResult> {
    const account = await this.ready();
    if (!account) {
      this.logger.warn(
        `[PUSH STUB — not sent, FCM_SERVICE_ACCOUNT_FILE unset or unusable] to=${redactToken(message.token)} ` +
          `type=${message.data.type ?? 'unknown'} title="${message.notification.title}"`,
      );
      return { ok: false, reason: 'not_configured' };
    }

    let outcome = await this.attempt(account, message);
    // The one retry. A 401 from FCM means the access token we cached was revoked or expired early:
    // forget it, mint a fresh one and try once more. A second 401 is an answer, not a loop.
    if (outcome.stale) {
      this.accessToken = null;
      outcome = await this.attempt(account, message);
    }

    if (!outcome.result.ok) {
      const { reason, status } = outcome.result;
      this.logger.warn(
        `FCM send to ${redactToken(message.token)} failed: ${reason}${status !== undefined ? ` (HTTP ${status})` : ''}`,
      );
    }
    return outcome.result;
  }

  // ---------------------------------------------------------------------
  // The service account
  // ---------------------------------------------------------------------

  private ready(): Promise<ServiceAccount | null> {
    this.loading ??= this.load();
    return this.loading;
  }

  /** `null` is the stub. Every path that ends there says so exactly once, here. */
  private async load(): Promise<ServiceAccount | null> {
    if (!this.filePath) return null;

    const broken = (why: string): null => {
      this.logger.error(
        `FCM_SERVICE_ACCOUNT_FILE (${this.filePath}) ${why} — push notifications are OFF and behave as a logged stub until it is fixed. ` +
          `Riders still receive every offer: the app polls for them every 5 seconds.`,
      );
      return null;
    };

    let text: string;
    try {
      text = await readFile(this.filePath, 'utf8');
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      return broken(`could not be read (${typeof code === 'string' ? code : 'unknown error'})`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Deliberately not the parser's message: it quotes the start of what it choked on.
      return broken('is not valid JSON');
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return broken('is not a JSON object');

    const field = (name: string): string | null => {
      const value = (parsed as Record<string, unknown>)[name];
      return typeof value === 'string' && value.trim() !== '' ? value : null;
    };
    const clientEmail = field('client_email');
    const privateKey = field('private_key');
    const projectId = field('project_id');
    const missing = [
      clientEmail ? null : 'client_email',
      privateKey ? null : 'private_key',
      projectId ? null : 'project_id',
    ].filter((name): name is string => name !== null);
    if (missing.length > 0) return broken(`is missing ${missing.join(', ')}`);

    const tokenUri = field('token_uri') ?? DEFAULT_TOKEN_URI;
    if (!tokenUri.startsWith('https://')) return broken('has a token_uri that is not an https URL');

    let key: KeyLike;
    try {
      key = await importPKCS8(privateKey as string, 'RS256');
    } catch {
      return broken('has a private_key that is not a usable RSA key');
    }

    return { projectId: projectId as string, clientEmail: clientEmail as string, tokenUri, keyId: field('private_key_id'), key };
  }

  // ---------------------------------------------------------------------
  // Talking to Google
  // ---------------------------------------------------------------------

  private async attempt(account: ServiceAccount, message: FcmMessage): Promise<AttemptOutcome> {
    const minted = await this.accessTokenFor(account);
    if (!minted.ok) return { result: minted.result, stale: false };

    let status: number;
    let text: string;
    try {
      const res = await this.http(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.projectId)}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${minted.accessToken}`, 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ message }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      status = res.status;
      text = await res.text();
    } catch {
      return { result: { ok: false, reason: 'network' }, stale: false };
    }

    return { result: classify(status, text), stale: status === 401 };
  }

  private accessTokenFor(account: ServiceAccount): Promise<MintOutcome> {
    const cached = this.accessToken;
    if (cached && this.now() < cached.expiresAtMs - ACCESS_TOKEN_SAFETY_MS) {
      return Promise.resolve({ ok: true, accessToken: cached.value });
    }
    this.minting ??= this.mint(account).finally(() => {
      this.minting = null;
    });
    return this.minting;
  }

  private async mint(account: ServiceAccount): Promise<MintOutcome> {
    const issuedAt = Math.floor(this.now() / 1000);
    let assertion: string;
    try {
      assertion = await new SignJWT({ scope: FCM_SCOPE })
        .setProtectedHeader({ alg: 'RS256', typ: 'JWT', ...(account.keyId ? { kid: account.keyId } : {}) })
        .setIssuer(account.clientEmail)
        .setAudience(account.tokenUri)
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + ASSERTION_TTL_SECONDS)
        .sign(account.key);
    } catch {
      return { ok: false, result: { ok: false, reason: 'auth' } };
    }

    let status: number;
    let text: string;
    try {
      const res = await this.http(account.tokenUri, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      status = res.status;
      text = await res.text();
    } catch {
      return { ok: false, result: { ok: false, reason: 'network' } };
    }

    if (status < 200 || status >= 300) {
      // 400/401/403: Google refused the assertion (a revoked key, a disabled account, a skewed clock) — ours to fix, and re-minting would not help.
      const reason: FcmFailure = status === 429 ? 'rate_limited' : status >= 500 ? 'server' : 'auth';
      return { ok: false, result: { ok: false, reason, status } };
    }

    const body = safeJson(text);
    const accessToken = typeof body?.access_token === 'string' && body.access_token !== '' ? body.access_token : null;
    if (!accessToken) return { ok: false, result: { ok: false, reason: 'auth', status } };

    const expiresIn = typeof body?.expires_in === 'number' && body.expires_in > 0 ? body.expires_in : DEFAULT_ACCESS_TOKEN_SECONDS;
    this.accessToken = { value: accessToken, expiresAtMs: this.now() + expiresIn * 1000 };
    return { ok: true, accessToken };
  }
}

/**
 * FCM's answer as one of our reasons. **A registration row is deleted only on an
 * answer that names the token**: `UNREGISTERED` (404) or an `INVALID_ARGUMENT`
 * whose field violation is `message.token`. A bare 404 is what a wrong project id
 * looks like too, and treating that as "this device is gone" would wipe every
 * rider's registration on a misconfigured box — so it is `server`, and nothing is
 * deleted. `SENDER_ID_MISMATCH` (403) is `auth` for the same reason: it means our
 * project and the app's disagree, which is a build to fix, not a phone to forget.
 */
export function classify(status: number, text: string): FcmResult {
  if (status >= 200 && status < 300) return { ok: true };

  const detail = errorDetail(text);
  if (status === 404 && detail.errorCodes.includes('UNREGISTERED')) return { ok: false, reason: 'unregistered', status };
  if (status === 400 && detail.tokenFieldViolation) return { ok: false, reason: 'invalid_token', status };
  if (status === 401 || status === 403) return { ok: false, reason: 'auth', status };
  if (status === 429) return { ok: false, reason: 'rate_limited', status };
  return { ok: false, reason: 'server', status };
}

function errorDetail(text: string): { errorCodes: string[]; tokenFieldViolation: boolean } {
  const body = safeJson(text);
  const error = asRecord(body?.error);
  const details = Array.isArray(error?.details) ? error.details : [];
  const errorCodes: string[] = [];
  let tokenFieldViolation = false;

  for (const raw of details) {
    const entry = asRecord(raw);
    if (!entry) continue;
    if (typeof entry.errorCode === 'string') errorCodes.push(entry.errorCode);
    const violations = Array.isArray(entry.fieldViolations) ? entry.fieldViolations : [];
    for (const violation of violations) {
      const field = asRecord(violation)?.field;
      if (typeof field === 'string' && /(^|\.)token$/.test(field)) tokenFieldViolation = true;
    }
  }
  return { errorCodes, tokenFieldViolation };
}

function safeJson(text: string): Record<string, unknown> | null {
  try {
    return asRecord(JSON.parse(text));
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}
