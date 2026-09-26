import { Logger } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportPKCS8, generateKeyPair, jwtVerify, KeyLike } from 'jose';
import {
  classify,
  FcmClient,
  FcmFetch,
  FcmHttpInit,
  FcmMessage,
  FcmResult,
  isDeadRegistration,
  redactToken,
} from '../../src/rider/fcm.client';

/**
 * `FcmClient` against a local fake of Google, with a **real generated RSA key** and
 * the assertion it signs verified by the real `jose` — never a mock of `jose`, so a
 * wrong claim, algorithm or expiry fails here and not on the first live offer.
 *
 * Every expected value is worked out by hand: the clock is pinned to 2026-09-26
 * 12:00:00 UTC (epoch second 1790424000), so `iat` is 1790424000 and `exp` is
 * 1790424000 + 3600 = 1790427600, and a cached access token with `expires_in: 3600`
 * is good until 60 s short of an hour, i.e. `NOW + 3_540_000` ms.
 */
const NOW = Date.UTC(2026, 8, 26, 12, 0, 0);
const IAT = 1790424000;

const PROJECT_ID = 'hk-rider-test';
const CLIENT_EMAIL = 'push@hk-rider-test.iam.gserviceaccount.com';
const KEY_ID = 'abc123keyid';
const TOKEN_URI = 'https://oauth2.googleapis.com/token';
const FCM_URL = `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`;
const ACCESS_TOKEN_1 = 'ya29.SECRET-ACCESS-ONE';
const ACCESS_TOKEN_2 = 'ya29.SECRET-ACCESS-TWO';
const DEVICE_TOKEN = 'dQ3w-SECRET-DEVICE-TOKEN-0123456789:APA91bEabcdefghijklmnopqrstuvwxyz-tail99';

const MESSAGE: FcmMessage = {
  token: DEVICE_TOKEN,
  notification: { title: 'New delivery offer', body: 'Open Homekrafted Rider to accept — you have 45 seconds.' },
  data: { type: 'offer', offerId: 'off_1', expiresAt: '2026-09-26T12:00:45.000Z' },
  android: { priority: 'HIGH', ttl: '45s', notification: { channel_id: 'offers', tag: 'off_1' } },
};

let dir: string;
let publicKey: KeyLike;
let privateKeyPem: string;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'fcm-client-spec-'));
  const pair = await generateKeyPair('RS256', { modulusLength: 2048 });
  publicKey = pair.publicKey;
  privateKeyPem = await exportPKCS8(pair.privateKey);
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function serviceAccountFile(overrides: Record<string, unknown> = {}): string {
  const path = join(dir, `sa-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(
    path,
    JSON.stringify({
      type: 'service_account',
      project_id: PROJECT_ID,
      private_key_id: KEY_ID,
      private_key: privateKeyPem,
      client_email: CLIENT_EMAIL,
      token_uri: TOKEN_URI,
      ...overrides,
    }),
  );
  return path;
}

interface Call {
  url: string;
  init: FcmHttpInit;
}
type Reply = { status: number; body?: unknown; text?: string } | 'reject' | 'hang';

/** A scriptable Google: two endpoints, every request recorded, replies chosen per test (anything unscripted succeeds). */
class FakeGoogle {
  calls: Call[] = [];
  tokenReplies: Reply[] = [];
  sendReplies: Reply[] = [];
  private minted = 0;

  get tokenCalls() {
    return this.calls.filter((c) => c.url === TOKEN_URI);
  }
  get sendCalls() {
    return this.calls.filter((c) => c.url === FCM_URL);
  }

  /** The first default exchange hands out one access token and every later one another, so a test can see which was used. */
  private nextAccessToken(): string {
    this.minted += 1;
    return this.minted === 1 ? ACCESS_TOKEN_1 : ACCESS_TOKEN_2;
  }

  fetch: FcmFetch = async (url, init) => {
    this.calls.push({ url, init });
    // One tick, so two sends started together genuinely overlap.
    await Promise.resolve();

    const isToken = url === TOKEN_URI;
    const reply: Reply =
      (isToken ? this.tokenReplies.shift() : this.sendReplies.shift()) ??
      (isToken
        ? { status: 200, body: { access_token: this.nextAccessToken(), expires_in: 3600, token_type: 'Bearer' } }
        : { status: 200, body: { name: 'projects/hk-rider-test/messages/1' } });

    if (reply === 'reject') throw new TypeError('fetch failed');
    if (reply === 'hang') {
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason));
      });
    }
    const text = reply.text ?? JSON.stringify(reply.body ?? {});
    return { status: reply.status, text: async () => text };
  };
}

const logged: string[] = [];
function captureLogs() {
  for (const level of ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const) {
    jest.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => {
      logged.push(`${level}: ${args.map(String).join(' ')}`);
    });
  }
}

function makeClient(google: FakeGoogle, file: string, extra: { timeoutMs?: number; now?: () => number } = {}) {
  const config = { get: (key: string) => (key === 'push.fcmServiceAccountFile' ? file : undefined) };
  return new FcmClient(config as never, { fetch: google.fetch, now: extra.now ?? (() => NOW), timeoutMs: extra.timeoutMs });
}

beforeEach(() => {
  logged.length = 0;
  captureLogs();
});

afterEach(() => {
  jest.restoreAllMocks();
});

const errors = () => logged.filter((line) => line.startsWith('error:'));

describe('FcmClient — no service account: a logged stub, never a throw', () => {
  it('answers not_configured, makes no network call, and logs exactly one [PUSH STUB …] line per send', async () => {
    const google = new FakeGoogle();
    const client = makeClient(google, '');
    await client.onModuleInit();

    const first = await client.send(MESSAGE);
    const second = await client.send(MESSAGE);

    expect(first).toEqual({ ok: false, reason: 'not_configured' });
    expect(second).toEqual({ ok: false, reason: 'not_configured' });
    expect(google.calls).toHaveLength(0);
    const stubLines = logged.filter((line) => line.includes('[PUSH STUB'));
    expect(stubLines).toHaveLength(2); // one per send, nothing else
    expect(errors()).toEqual([]); // unset is a supported state, not an error
    // The line says which device (last six characters, never the token), what kind and the (lock-screen-safe) title.
    expect(stubLines[0]).toContain('to=…tail99');
    expect(stubLines[0]).toContain('type=offer');
    expect(stubLines[0]).toContain('title="New delivery offer"');
  });
});

describe('FcmClient — a broken service account is one loud ERROR at boot, then the same stub', () => {
  const broken: { name: string; file: () => string; says: RegExp }[] = [
    { name: 'a path that does not exist', file: () => join(dir, 'nope.json'), says: /could not be read \(ENOENT\)/ },
    {
      name: 'a file that is not JSON (and never quotes what it choked on)',
      file: () => {
        const path = join(dir, 'garbage.json');
        writeFileSync(path, '-----BEGIN PRIVATE KEY----- GARBAGE-SECRET-BYTES');
        return path;
      },
      says: /is not valid JSON/,
    },
    { name: 'JSON that is not an object', file: () => { const p = join(dir, 'array.json'); writeFileSync(p, '[1,2]'); return p; }, says: /is not a JSON object/ },
    { name: 'a missing client_email', file: () => serviceAccountFile({ client_email: undefined }), says: /is missing client_email/ },
    { name: 'a blank private_key', file: () => serviceAccountFile({ private_key: '   ' }), says: /is missing private_key/ },
    { name: 'a missing project_id', file: () => serviceAccountFile({ project_id: undefined }), says: /is missing project_id/ },
    { name: 'all three missing, named together', file: () => serviceAccountFile({ client_email: '', private_key: '', project_id: '' }), says: /is missing client_email, private_key, project_id/ },
    { name: 'a token_uri that is not https', file: () => serviceAccountFile({ token_uri: 'http://metadata.internal/token' }), says: /token_uri that is not an https URL/ },
    { name: 'a private_key that is not an RSA key', file: () => serviceAccountFile({ private_key: 'not a pem key at all' }), says: /private_key that is not a usable RSA key/ },
  ];

  it.each(broken)('$name', async ({ file, says }) => {
    const google = new FakeGoogle();
    const client = makeClient(google, file());

    await client.onModuleInit();
    // Exactly one loud line at boot, and it says what is wrong and that riders still get offers.
    expect(errors()).toHaveLength(1);
    expect(errors()[0]).toMatch(says);
    expect(errors()[0]).toMatch(/push notifications are OFF/);
    expect(errors()[0]).toMatch(/polls for them every 5 seconds/);
    expect(errors()[0]).not.toContain('GARBAGE-SECRET-BYTES');
    expect(errors()[0]).not.toContain('BEGIN PRIVATE KEY');

    // ...and afterwards it behaves as the stub: no throw, no network, no second error.
    await expect(client.send(MESSAGE)).resolves.toEqual({ ok: false, reason: 'not_configured' });
    expect(google.calls).toHaveLength(0);
    expect(errors()).toHaveLength(1);
  });

  it('still loads lazily if boot never ran (the first send reads the file once)', async () => {
    const google = new FakeGoogle();
    const client = makeClient(google, join(dir, 'still-missing.json'));
    await client.send(MESSAGE);
    await client.send(MESSAGE);
    expect(errors()).toHaveLength(1);
  });
});

describe('FcmClient — the service-account flow, with a real key', () => {
  it('signs an RS256 assertion with the right claims, exchanges it, and posts the message with the access token', async () => {
    const google = new FakeGoogle();
    const client = makeClient(google, serviceAccountFile());
    await client.onModuleInit();

    const result = await client.send(MESSAGE);
    expect(result).toEqual({ ok: true });

    // --- the exchange ---
    expect(google.tokenCalls).toHaveLength(1);
    const exchange = google.tokenCalls[0].init;
    expect(exchange.method).toBe('POST');
    expect(exchange.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    const form = new URLSearchParams(exchange.body);
    expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');

    // Verified by the real jose against the public half of the generated key: signature, issuer, audience, and
    // (with the clock pinned) that it has not expired.
    const verified = await jwtVerify(form.get('assertion') as string, publicKey, {
      algorithms: ['RS256'],
      issuer: CLIENT_EMAIL,
      audience: TOKEN_URI,
      currentDate: new Date(NOW),
    });
    expect(verified.protectedHeader).toEqual({ alg: 'RS256', typ: 'JWT', kid: KEY_ID });
    expect(verified.payload).toEqual({
      iss: CLIENT_EMAIL,
      aud: TOKEN_URI,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      iat: IAT,
      exp: IAT + 3600, // 1790427600 — one hour, Google's maximum
    });

    // --- the send ---
    expect(google.sendCalls).toHaveLength(1);
    const post = google.sendCalls[0].init;
    expect(post.method).toBe('POST');
    expect(post.headers.Authorization).toBe(`Bearer ${ACCESS_TOKEN_1}`);
    expect(post.headers['Content-Type']).toBe('application/json; charset=UTF-8');
    expect(JSON.parse(post.body)).toEqual({ message: MESSAGE });
    expect(post.signal).toBeInstanceOf(AbortSignal);
  });

  it('rejects an assertion signed with a different key (the verification above is not vacuous)', async () => {
    const google = new FakeGoogle();
    const client = makeClient(google, serviceAccountFile());
    await client.send(MESSAGE);
    const assertion = new URLSearchParams(google.tokenCalls[0].init.body).get('assertion') as string;
    const other = await generateKeyPair('RS256', { modulusLength: 2048 });
    await expect(jwtVerify(assertion, other.publicKey, { algorithms: ['RS256'], currentDate: new Date(NOW) })).rejects.toThrow();
  });

  it('caches the access token in memory until 60 seconds before it expires, then mints again', async () => {
    const google = new FakeGoogle();
    let now = NOW;
    const client = makeClient(google, serviceAccountFile(), { now: () => now });

    await client.send(MESSAGE);
    await client.send(MESSAGE);
    expect(google.tokenCalls).toHaveLength(1); // the second send reused it

    now = NOW + 3_539_000; // 1 s inside the safety margin: still cached
    await client.send(MESSAGE);
    expect(google.tokenCalls).toHaveLength(1);

    now = NOW + 3_541_000; // 1 s past NOW + 3_540_000 (expires_in 3600 s less the 60 s margin): mint again
    await client.send(MESSAGE);
    expect(google.tokenCalls).toHaveLength(2);
    expect(google.sendCalls[3].init.headers.Authorization).toBe(`Bearer ${ACCESS_TOKEN_2}`);
  });

  it('honours the expires_in Google sends, not an assumed hour', async () => {
    const google = new FakeGoogle();
    google.tokenReplies.push({ status: 200, body: { access_token: ACCESS_TOKEN_1, expires_in: 120 } }); // cached until NOW + 60_000
    let now = NOW;
    const client = makeClient(google, serviceAccountFile(), { now: () => now });

    await client.send(MESSAGE);
    now = NOW + 59_000;
    await client.send(MESSAGE);
    expect(google.tokenCalls).toHaveLength(1);
    now = NOW + 61_000;
    await client.send(MESSAGE);
    expect(google.tokenCalls).toHaveLength(2);
  });

  it('shares one in-flight exchange between sends that start together (an offer to five devices is five sends)', async () => {
    const google = new FakeGoogle();
    const client = makeClient(google, serviceAccountFile());

    const results = await Promise.all([1, 2, 3, 4, 5].map(() => client.send(MESSAGE)));

    expect(results.every((r) => r.ok)).toBe(true);
    expect(google.tokenCalls).toHaveLength(1);
    expect(google.sendCalls).toHaveLength(5);
  });
});

describe('FcmClient — 401: drop the cached token, mint a new one, retry once', () => {
  it('recovers when the retry with a fresh token succeeds', async () => {
    const google = new FakeGoogle();
    google.sendReplies.push({ status: 401, body: { error: { code: 401, status: 'UNAUTHENTICATED' } } }); // then the default 200
    const client = makeClient(google, serviceAccountFile());

    const result = await client.send(MESSAGE);

    expect(result).toEqual({ ok: true });
    expect(google.tokenCalls).toHaveLength(2); // the cached one was thrown away
    expect(google.sendCalls).toHaveLength(2);
    expect(google.sendCalls[0].init.headers.Authorization).toBe(`Bearer ${ACCESS_TOKEN_1}`);
    expect(google.sendCalls[1].init.headers.Authorization).toBe(`Bearer ${ACCESS_TOKEN_2}`);
  });

  it('retries exactly once: a second 401 is the answer, not a loop', async () => {
    const google = new FakeGoogle();
    google.sendReplies.push({ status: 401 }, { status: 401 }, { status: 401 });
    const client = makeClient(google, serviceAccountFile());

    const result = await client.send(MESSAGE);

    expect(result).toEqual({ ok: false, reason: 'auth', status: 401 });
    expect(google.sendCalls).toHaveLength(2);
    expect(google.tokenCalls).toHaveLength(2);
  });

  it('a 401 from the token endpoint itself is auth with no retry (re-minting the same bad key cannot help), and is not cached', async () => {
    const google = new FakeGoogle();
    google.tokenReplies.push({ status: 401, body: { error: 'invalid_grant' } });
    const client = makeClient(google, serviceAccountFile());

    const result = await client.send(MESSAGE);
    expect(result).toEqual({ ok: false, reason: 'auth', status: 401 });
    expect(google.tokenCalls).toHaveLength(1);
    expect(google.sendCalls).toHaveLength(0);

    // The next send tries the exchange again — a failure is never remembered as a token.
    await expect(client.send(MESSAGE)).resolves.toEqual({ ok: true });
    expect(google.tokenCalls).toHaveLength(2);
  });

  it('a token response with no access_token is auth, not a crash', async () => {
    const google = new FakeGoogle();
    google.tokenReplies.push({ status: 200, body: { token_type: 'Bearer' } });
    const client = makeClient(google, serviceAccountFile());
    await expect(client.send(MESSAGE)).resolves.toEqual({ ok: false, reason: 'auth', status: 200 });
  });
});

describe('FcmClient — what FCM answers, as one of our reasons', () => {
  const unregistered = {
    error: { code: 404, message: 'Requested entity was not found.', status: 'NOT_FOUND', details: [{ '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode: 'UNREGISTERED' }] },
  };
  const badToken = {
    error: {
      code: 400,
      message: 'The registration token is not a valid FCM registration token',
      status: 'INVALID_ARGUMENT',
      details: [{ '@type': 'type.googleapis.com/google.rpc.BadRequest', fieldViolations: [{ field: 'message.token', description: 'The registration token is not a valid FCM registration token' }] }],
    },
  };
  const badPayload = {
    error: {
      code: 400,
      status: 'INVALID_ARGUMENT',
      details: [{ '@type': 'type.googleapis.com/google.rpc.BadRequest', fieldViolations: [{ field: 'message.android.ttl', description: 'Invalid duration' }] }],
    },
  };

  const table: { name: string; reply: Reply; expected: FcmResult; sendCalls: number }[] = [
    { name: '404 UNREGISTERED → unregistered', reply: { status: 404, body: unregistered }, expected: { ok: false, reason: 'unregistered', status: 404 }, sendCalls: 1 },
    { name: '400 INVALID_ARGUMENT naming message.token → invalid_token', reply: { status: 400, body: badToken }, expected: { ok: false, reason: 'invalid_token', status: 400 }, sendCalls: 1 },
    { name: '400 INVALID_ARGUMENT about something else (our payload) → server, NOT a dead token', reply: { status: 400, body: badPayload }, expected: { ok: false, reason: 'server', status: 400 }, sendCalls: 1 },
    { name: 'a bare 404 (what a wrong project id looks like) → server, NOT a dead token', reply: { status: 404, body: { error: { code: 404, status: 'NOT_FOUND' } } }, expected: { ok: false, reason: 'server', status: 404 }, sendCalls: 1 },
    { name: '403 SENDER_ID_MISMATCH → auth (our project and the app disagree), no retry', reply: { status: 403, body: { error: { code: 403, status: 'PERMISSION_DENIED', details: [{ errorCode: 'SENDER_ID_MISMATCH' }] } } }, expected: { ok: false, reason: 'auth', status: 403 }, sendCalls: 1 },
    { name: '429 → rate_limited, no retry', reply: { status: 429, body: { error: { code: 429, status: 'RESOURCE_EXHAUSTED' } } }, expected: { ok: false, reason: 'rate_limited', status: 429 }, sendCalls: 1 },
    { name: '500 → server, no retry', reply: { status: 500, body: { error: { code: 500, status: 'INTERNAL' } } }, expected: { ok: false, reason: 'server', status: 500 }, sendCalls: 1 },
    { name: '503 → server, no retry', reply: { status: 503, text: '<html>Service Unavailable</html>' }, expected: { ok: false, reason: 'server', status: 503 }, sendCalls: 1 },
    { name: 'a fetch rejection → network, no retry', reply: 'reject', expected: { ok: false, reason: 'network' }, sendCalls: 1 },
  ];

  it.each(table)('$name', async ({ reply, expected, sendCalls }) => {
    const google = new FakeGoogle();
    google.sendReplies.push(reply);
    const client = makeClient(google, serviceAccountFile());

    expect(await client.send(MESSAGE)).toEqual(expected);
    expect(google.sendCalls).toHaveLength(sendCalls);
  });

  it('the 5 s abort: a request that never answers is network once its signal fires', async () => {
    const google = new FakeGoogle();
    google.sendReplies.push('hang');
    const client = makeClient(google, serviceAccountFile(), { timeoutMs: 25 });

    const started = Date.now();
    const result = await client.send(MESSAGE);

    expect(result).toEqual({ ok: false, reason: 'network' });
    expect(Date.now() - started).toBeLessThan(2000); // it gave up on its own; nothing was left waiting
    expect(google.sendCalls[0].init.signal.aborted).toBe(true);
  });

  it('a token exchange that hangs is network as well', async () => {
    const google = new FakeGoogle();
    google.tokenReplies.push('hang');
    const client = makeClient(google, serviceAccountFile(), { timeoutMs: 25 });
    expect(await client.send(MESSAGE)).toEqual({ ok: false, reason: 'network' });
    expect(google.sendCalls).toHaveLength(0);
  });

  it('a failure on the token endpoint is mapped like any other: 429 → rate_limited, 5xx → server', async () => {
    const google = new FakeGoogle();
    google.tokenReplies.push({ status: 429 }, { status: 503 });
    const client = makeClient(google, serviceAccountFile());
    expect(await client.send(MESSAGE)).toEqual({ ok: false, reason: 'rate_limited', status: 429 });
    expect(await client.send(MESSAGE)).toEqual({ ok: false, reason: 'server', status: 503 });
  });

  it('classify: a 2xx is ok whatever the body, and an unparseable error body is server', () => {
    expect(classify(200, '')).toEqual({ ok: true });
    expect(classify(502, 'not json {')).toEqual({ ok: false, reason: 'server', status: 502 });
  });
});

describe('isDeadRegistration and redactToken', () => {
  it('only an answer that names the token is a reason to delete the device row', () => {
    const results: [FcmResult, boolean][] = [
      [{ ok: false, reason: 'unregistered', status: 404 }, true],
      [{ ok: false, reason: 'invalid_token', status: 400 }, true],
      [{ ok: false, reason: 'auth', status: 401 }, false],
      [{ ok: false, reason: 'rate_limited', status: 429 }, false],
      [{ ok: false, reason: 'server', status: 500 }, false],
      [{ ok: false, reason: 'network' }, false],
      [{ ok: false, reason: 'not_configured' }, false],
      [{ ok: true }, false],
    ];
    for (const [result, dead] of results) expect(isDeadRegistration(result)).toBe(dead);
  });

  it('shows a token as an ellipsis and its last six characters, and nothing of a short one', () => {
    expect(redactToken('abcdefghijklmnopqrstuvwxyz')).toBe('…uvwxyz');
    expect(redactToken('abcdefghijkl')).toBe('…ghijkl'); // twelve is the shortest that shows a tail
    expect(redactToken('abcdefghijk')).toBe('…');
    expect(redactToken('')).toBe('…');
  });
});

describe('FcmClient — nothing sensitive reaches a log line, on any path', () => {
  it('never logs the registration token, the private key or an access token, across success, every failure and the stub', async () => {
    const google = new FakeGoogle();
    const file = serviceAccountFile();
    let now = NOW;
    const client = makeClient(google, file, { timeoutMs: 25, now: () => now });
    await client.onModuleInit();

    // One send per path, in order: ok · a 401 that is retried and recovers · unregistered · invalid token ·
    // 429 · 500 · a rejected fetch · a hung request that is aborted.
    google.sendReplies.push(
      { status: 200 },
      { status: 401 },
      { status: 200 },
      { status: 404, body: { error: { details: [{ errorCode: 'UNREGISTERED' }] } } },
      { status: 400, body: { error: { details: [{ fieldViolations: [{ field: 'message.token' }] }] } } },
      { status: 429 },
      { status: 500 },
      'reject',
      'hang',
    );
    for (let i = 0; i < 8; i += 1) await client.send(MESSAGE);

    // A token exchange Google refuses, quoting the key back at us in its own error body.
    now += 4_000_000; // past the cached token's life, so the next send has to exchange again
    google.tokenReplies.push({ status: 401, body: { error: 'invalid_grant', error_description: `key ${privateKeyPem.slice(40, 120)}` } });
    await client.send(MESSAGE);

    // The stub, and a broken file.
    await makeClient(new FakeGoogle(), '').send(MESSAGE);
    await makeClient(new FakeGoogle(), join(dir, 'missing-again.json')).onModuleInit();

    const everything = logged.join('\n');
    expect(logged.length).toBeGreaterThan(6); // the capture is not vacuous
    expect(everything).not.toContain(DEVICE_TOKEN);
    expect(everything).not.toContain('SECRET-DEVICE-TOKEN');
    expect(everything).not.toContain(ACCESS_TOKEN_1);
    expect(everything).not.toContain(ACCESS_TOKEN_2);
    expect(everything).not.toContain('SECRET-ACCESS');
    expect(everything).not.toContain('PRIVATE KEY');
    // Any 40-character slice of the key body would be a leak of it — including the one Google's error quoted.
    const keyBody = privateKeyPem.replace(/-----[A-Z ]+-----|\s/g, '');
    for (let i = 0; i + 40 <= keyBody.length; i += 40) expect(everything).not.toContain(keyBody.slice(i, i + 40));
    expect(everything).not.toContain(privateKeyPem.slice(40, 120));
    // What it DOES say is the redacted tail, on the failure lines.
    expect(everything).toContain('failed: unregistered (HTTP 404)');
    expect(everything).toContain('failed: invalid_token (HTTP 400)');
    expect(everything).toContain('failed: rate_limited (HTTP 429)');
    expect(everything).toContain('failed: network');
    expect(everything).toContain('failed: auth (HTTP 401)');
    expect(everything).toContain('…tail99');
  });
});
