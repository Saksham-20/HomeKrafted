/**
 * The HTTP client for the native app — a **fork** of
 * `client/lib/api/http.ts`, aliased into place by `metro.config.js` so
 * the ~30 shared `lib/api/*` modules that `import { http } from "./http"`
 * get this file instead of the web one.
 *
 * It is a fork rather than a copy with edits, and the difference matters:
 * everything outside the three `#region platform-divergence` blocks below
 * is intended to stay byte-identical to the web module, and
 * `mobile/test/http-parity.spec.ts` fails the build when it drifts. This
 * file carries the single-flight refresh, the two-code offline taxonomy
 * and the `PASSWORD_CHANGE_REQUIRED` interceptor; each of those is a rule
 * that took an incident to learn, and a silent divergence from the web
 * would re-learn it on a platform whose rollback is a two-week store
 * review.
 *
 * The three divergences:
 *
 * 1. **No SSR branch.** The web reads `hk_access` off the incoming
 *    request via `next/headers` during a Server Component render. There
 *    is no server render here and no cookie; the token is the live
 *    in-memory one, always.
 * 2. **Redirects go through the router**, not `window.location`.
 * 3. **`isMockMode()` is a literal `false`** (see `env.ts` — it makes the
 *    mock branch statically dead so 204 KB of fixtures never ship).
 *
 * One thing deliberately **not** changed: a `429` is still not retried
 * here. `@nestjs/throttler` returns the whole remaining window (measured
 * at 60s on this server), so sleeping for `Retry-After` inside a fetch is
 * indistinguishable from a hang. The backoff F6 asks for belongs in the
 * order-polling loop, which knows it is a background poll and can simply
 * wait longer; it does not belong in the layer every screen's first
 * request passes through.
 */

import {
  PASSWORD_CHANGE_REQUIRED_CODE,
  SET_PASSWORD_PATH,
} from "@shared/auth/must-change-password";
import { withReturnTo } from "@shared/auth/return-to";
import {
  clearSession,
  getAccessToken,
  getRefreshToken,
  isAccessTokenStale,
  syncFromStorage,
  updateTokens,
  withRefreshLock,
} from "./session";
import {
  REFRESH_ROTATED_CODE,
  SIBLING_ROTATION_POLL_MS,
  SIBLING_ROTATION_WAIT_MS,
} from "@shared/auth/refresh-rotated";
import { classifyAndReport, type Reachability } from "./reachability";

// #region platform-divergence: env
import { API_BASE_URL } from "./env";
import { currentPath, redirect } from "./navigation";

export { API_BASE_URL };
export { isMockMode } from "./env";

const LOGIN_PATH = "/login";
// #endregion

export class ApiError extends Error {
  status: number;
  code: string;
  /**
   * Server-assigned id for a 5xx, present only on those. Quoting it in a
   * bug report finds the exact log line — see the filter in
   * `server/src/common/filters/all-exceptions.filter.ts`.
   */
  reference?: string;

  constructor(status: number, code: string, message: string, reference?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.reference = reference;
  }
}

// #region platform-divergence: ssr-token
/**
 * The web module resolves a token two ways: the live in-memory one in the
 * browser, or the `hk_access` cookie on the incoming request during SSR,
 * dynamically importing `next/headers` to keep it out of the client
 * bundle. Neither half of that exists here — there is no server render
 * and no cookie — so the token is always the live one.
 */
async function resolveAccessToken(): Promise<string | null> {
  return getAccessToken();
}
// #endregion

/**
 * What a refresh attempt established.
 *
 * - `ok` — the app now holds a token pair it can use.
 * - `rejected` — the session is over: the server refused the refresh token,
 *   or there is no session left.
 * - `unavailable` — nobody usable answered: no signal, a 5xx, a 429, a
 *   timeout, a body that is not our JSON. **Nothing here says the credential
 *   is dead**, so nothing here may delete it. On a phone this is the routine
 *   case, not the rare one — a lift, a tunnel, carrier NAT throttling.
 *
 * Mirrors `client/lib/api/http.ts` (2026-09-19): a failed request is never
 * an answer, and `doRefresh` used to return a boolean that said it was.
 */
export type RefreshOutcome = "ok" | "rejected" | "unavailable";

/**
 * A refresh's outcome plus, for `unavailable` only, whether the server
 * answered. `answer` is the HTTP response that was not a usable token pair (a
 * 429, a 5xx, a body that is not ours); **absent on `unavailable`** means no
 * response arrived at all — the connection dropped or the request timed out.
 * `request()` words the failure by which of the two it was.
 */
interface RefreshAttempt {
  outcome: RefreshOutcome;
  answer?: Response;
}

/**
 * Long enough for a slow phone, short enough that a hung request cannot hold
 * the refresh open for ever.
 */
const REFRESH_TIMEOUT_MS = 15_000;

let refreshPromise: Promise<RefreshAttempt> | null = null;

/** De-duplicated `/auth/refresh` — concurrent 401s from several in-flight requests only trigger one refresh call. */
function refreshOnce(): Promise<RefreshAttempt> {
  if (!refreshPromise) {
    refreshPromise = doRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

/** Did the server refuse this refresh token *because another request rotated it moments ago*? Reads the body; anything unreadable is "no". */
async function isRotatedRefusal(res: Response): Promise<boolean> {
  try {
    const body = (await res.json()) as { error?: { code?: string } } | null;
    return body?.error?.code === REFRESH_ROTATED_CODE;
  } catch {
    return false;
  }
}

/**
 * Wait for the tab that won a rotation to write its tokens to storage.
 * `ok` once storage holds a token other than the spent one; `rejected` if the
 * session was cleared meanwhile (it ended elsewhere); `unavailable` if nothing
 * arrived in time — which keeps the session, because the winner may simply be
 * slow, and the next request looks again.
 */
async function awaitSiblingRotation(spent: string): Promise<RefreshOutcome> {
  const deadline = Date.now() + SIBLING_ROTATION_WAIT_MS;
  for (;;) {
    const latest = syncFromStorage();
    if (!latest) return "rejected";
    if (latest.refreshToken !== spent) return "ok";
    if (Date.now() >= deadline) return "unavailable";
    await new Promise<void>((resolve) => setTimeout(resolve, SIBLING_ROTATION_POLL_MS));
  }
}

async function doRefresh(): Promise<RefreshAttempt> {
  // The token this tab was holding when the request that 401'd was made.
  // Read before waiting on the lock, so "storage has moved on since" is
  // something the lock's holder can have changed underneath us.
  const presented = getRefreshToken();
  if (!presented) return { outcome: "rejected" };

  return withRefreshLock(async (): Promise<RefreshAttempt> => {
    // Never trust this tab's memory for the token being spent: a sibling
    // tab may have rotated it, and the server treats a spent token as
    // reuse.
    const held = syncFromStorage();
    if (!held) return { outcome: "rejected" };
    // Already rotated by another tab. Adopt it and let the caller retry —
    // unless what it wrote is itself about to expire (a tab that slept
    // through several rotations), in which case spend the current one.
    if (held.refreshToken !== presented && !isAccessTokenStale(held.accessToken)) return { outcome: "ok" };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: held.refreshToken }),
        signal: controller.signal,
      });
      if (res.status === 401 || res.status === 403) {
        // Refused — but a tab without Web Locks can lose the race to a
        // sibling whose result is already in storage. Look before ending it.
        const latest = syncFromStorage();
        if (latest && latest.refreshToken !== held.refreshToken) return { outcome: "ok" };
        // Not there yet, but the server says a sibling has just rotated it:
        // its response is in flight to storage. Wait for it rather than
        // deleting the session it is about to write.
        if (await isRotatedRefusal(res)) {
          const settled = await awaitSiblingRotation(held.refreshToken);
          return settled === "unavailable" ? { outcome: "unavailable", answer: res } : { outcome: settled };
        }
        return { outcome: "rejected" };
      }
      if (!res.ok) return { outcome: "unavailable", answer: res };
      const data = (await res.json().catch(() => undefined)) as
        | { accessToken?: string; refreshToken?: string }
        | undefined;
      if (!data?.accessToken || !data.refreshToken) return { outcome: "unavailable", answer: res };
      updateTokens(data.accessToken, data.refreshToken);
      return { outcome: "ok" };
    } catch {
      return { outcome: "unavailable" };
    } finally {
      clearTimeout(timer);
    }
  });
}

/**
 * The refresh, for a caller that is not a `request()` and needs a token it
 * can trust. Same single-flight, same three-way answer.
 */
export async function refreshSessionNow(): Promise<RefreshOutcome> {
  return (await refreshOnce()).outcome;
}

/** The `status: 0` error for "no usable answer" — one place, so a refresh that could not complete reads exactly like an API that could not be reached. */
function unreachableError(kind: Reachability): ApiError {
  return new ApiError(
    0,
    kind === "server-unreachable" ? "SERVER_UNREACHABLE" : "NETWORK_ERROR",
    kind === "server-unreachable"
      ? "Something on our end isn't responding. This one is us, not you — please try again in a moment."
      : "You appear to be offline. Check your connection and try again.",
  );
}

/**
 * The error for a refresh that produced no usable token pair — worded by
 * what actually happened, not by the fact that it failed.
 *
 * No response at all is the one case `classifyAndReport` exists for. A
 * response that was not usable is not "a fetch was rejected": probing the
 * favicon and beaconing `api-unreachable` for it would report a fault that did
 * not occur (and spend the page's three-report budget), and a failed probe
 * would tell somebody they are offline over a request the server answered.
 */
async function refreshUnavailableError(answer: Response | undefined): Promise<ApiError> {
  if (!answer) return unreachableError(await classifyAndReport(`${API_BASE_URL}/auth/refresh`));
  if (answer.status === 429) return new ApiError(429, "RATE_LIMITED", rateLimitMessage(answer));
  return unreachableError("server-unreachable");
}

// #region platform-divergence: redirects
/**
 * The server refuses every route but two while `User.mustChangePassword`
 * is set (M32), and says so with a code it invents specifically so a
 * client can act on it: `PASSWORD_CHANGE_REQUIRED`.
 *
 * Handled here rather than screen by screen because this is the one place
 * every authed request passes through, and the answer is the same
 * wherever it lands. On the web this was `window.location.href`; here it
 * is the router, registered once by the root layout.
 *
 * Unlike `handleSessionExpired` this keeps the session — it is valid, and
 * the set-password screen needs it to authenticate the change.
 */
function handlePasswordChangeRequired(): void {
  if (currentPath()?.startsWith(SET_PASSWORD_PATH)) return;
  redirect(SET_PASSWORD_PATH);
}

function handleSessionExpired(): void {
  clearSession();
  const path = currentPath();
  if (path?.startsWith(LOGIN_PATH)) return;
  // Carry the screen they were on. A refresh token that has expired or
  // been revoked lands here mid-task, and dropping the destination means
  // somebody halfway through checkout signs in again and arrives at their
  // account overview. `withReturnTo` is the shared validator — it refuses
  // anything that could leave the app, which matters more here than on
  // the web because a deep link is attacker-supplied by design.
  redirect(path ? withReturnTo(LOGIN_PATH, path) : LOGIN_PATH);
}
// #endregion

/**
 * Human-readable copy for a `429`, with the wait when the server states one.
 *
 * Both limits key on client IP (`THROTTLE_LIMIT` 120/min,
 * `THROTTLE_AUTH_LIMIT` 20/min), and Indian carrier-grade NAT puts
 * thousands of subscribers behind one address — so on a phone this is a
 * routine user-facing state rather than a load-test artefact, and it
 * deserves to say so.
 */
function rateLimitMessage(res: Response): string {
  const seconds = Number(res.headers.get("Retry-After"));
  if (Number.isFinite(seconds) && seconds > 0) {
    const wait = seconds >= 60 ? `${Math.ceil(seconds / 60)} minute(s)` : `${seconds} seconds`;
    return `Too many requests. Try again in about ${wait}.`;
  }
  return "Too many requests just now — wait a moment and try again.";
}

export interface RequestOptions {
  /** Attach the bearer token when present. Default `true` — pass `false` for `@Public()` endpoints called with no session. */
  auth?: boolean;
  /** Idempotency-Key header — money-mutating endpoints (`docs/API.md` "Idempotency"). */
  idempotencyKey?: string;
  /** Extra query params, appended + URL-encoded. */
  query?: Record<string, string | number | boolean | undefined>;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const url = path.startsWith("http") ? path : `${API_BASE_URL}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

async function request<T>(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const { auth = true, idempotencyKey, query, signal } = options;
  const url = buildUrl(path, query);

  const doFetch = async (): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    if (auth) {
      const token = await resolveAccessToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    try {
      return await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal,
      });
    } catch (cause) {
      // A dropped connection, a killed API or a phone in a lift rejects
      // `fetch` with a `TypeError`, not an HTTP status — so it never
      // reaches the envelope handling below and would arrive at the
      // screens as its raw text ("Network request failed"), which reads
      // as the server rejecting what was typed.
      //
      // Status `0` because there is no response — deliberately not a
      // plausible HTTP number, so a caller branching on `status >= 500`
      // never mistakes an unreachable server for a failing one.
      if (cause instanceof Error && cause.name === "AbortError") throw cause;

      throw unreachableError(await classifyAndReport(url));
    }
  };

  let res = await doFetch();

  if (res.status === 401 && auth) {
    const attempt = await refreshOnce();
    if (attempt.outcome === "ok") {
      res = await doFetch();
    } else if (attempt.outcome === "rejected") {
      handleSessionExpired();
    } else {
      // The refresh got no usable answer, which is not the same as the
      // server saying the session is over — so the session stays. This
      // request fails the way any unreachable call does, and the next one
      // tries the refresh again.
      throw await refreshUnavailableError(attempt.answer);
    }
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  const data: unknown = text ? JSON.parse(text) : undefined;

  if (!res.ok) {
    const envelope = data as
      | { error?: { code?: string; message?: string; reference?: string } }
      | undefined;

    // Send them to the one screen that can clear this, from wherever they
    // hit it. Still throws below — the caller's own error handling runs,
    // and the navigation is what actually resolves the state.
    if (res.status === 403 && envelope?.error?.code === PASSWORD_CHANGE_REQUIRED_CODE && auth) {
      handlePasswordChangeRequired();
    }
    const fallback =
      res.status === 429 ? rateLimitMessage(res) : `Request to ${path} failed (${res.status})`;
    const serverMessage = envelope?.error?.message;
    const message =
      res.status === 429 && (!serverMessage || /throttler|too many requests$/i.test(serverMessage))
        ? fallback
        : (serverMessage ?? fallback);
    const reference = envelope?.error?.reference;
    throw new ApiError(
      res.status,
      envelope?.error?.code ?? (res.status === 429 ? "RATE_LIMITED" : "ERROR"),
      reference ? `${message} (reference ${reference})` : message,
      reference,
    );
  }

  return data as T;
}

export const http = {
  get: <T>(path: string, options?: RequestOptions): Promise<T> => request<T>("GET", path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> =>
    request<T>("POST", path, body ?? {}, options),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> =>
    request<T>("PATCH", path, body ?? {}, options),
  put: <T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> =>
    request<T>("PUT", path, body ?? {}, options),
  delete: <T>(path: string, options?: RequestOptions): Promise<T> =>
    request<T>("DELETE", path, undefined, options),
};
