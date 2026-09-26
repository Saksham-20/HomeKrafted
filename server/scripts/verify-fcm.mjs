#!/usr/bin/env node
/**
 * Prove the Firebase service account actually works, without finding out on a
 * live offer.
 *
 * The sibling of `verify-shadowfax.mjs` and `send-test-email.mjs`, and for the
 * same reason: the alternative to a script like this is a rider's phone that
 * never rings, and nothing on the server saying why (a rejected push is a log line
 * and a fall-back to the 5-second poll — by design, so it is easy to miss).
 *
 *   node scripts/verify-fcm.mjs <registration-token>
 *   node scripts/verify-fcm.mjs            # checks the key and the token exchange only
 *
 * It reads `FCM_SERVICE_ACCOUNT_FILE` from the environment, falling back to
 * `server/.env`, and does what `FcmClient` does: sign an RS256 assertion with the
 * service account's key, exchange it for an access token, and — when given a
 * registration token — send one real hybrid test message to it on the `offers`
 * channel, with the same Android fields an offer carries. Get the token from the
 * rider app on a real device (a debug log in a build with `google-services.json`).
 * It deliberately does NOT touch our database and sends nothing to anybody else.
 *
 * What it checks, in order:
 *
 *   1. That `FCM_SERVICE_ACCOUNT_FILE` is set — unset is the logged stub, and
 *      nothing below can be checked.
 *   2. That the file is readable JSON with `client_email`, `private_key` and
 *      `project_id`, and a key `jose` can import (the API refuses the same things
 *      at boot with one ERROR line, then behaves as the stub).
 *   3. That Google accepts the assertion and issues an access token — a revoked
 *      key, a disabled account or a wrong clock fails here.
 *   4. With a token: that FCM accepts the message, or says exactly why not
 *      (UNREGISTERED, a token from a different Firebase project, a missing
 *      permission).
 *
 * It never prints the private key, the access token or the whole registration
 * token — only `…` and the last six characters of the latter, the way the API's
 * own log lines do.
 */
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPKCS8, SignJWT } from 'jose';

const HERE = dirname(fileURLToPath(import.meta.url));
const ENV_PATH = resolve(HERE, '..', '.env');
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`);
const bad = (m) => console.log(`  \x1b[31m✗\x1b[0m ${m}`);
const note = (m) => console.log(`  \x1b[90m·\x1b[0m ${m}`);

/** `…` and the last six characters — never the whole thing. */
const tail = (value) => (value.length >= 12 ? `…${value.slice(-6)}` : '…');

function loadDotEnv(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return {};
  }
  const env = {};
  for (const line of text.split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return env;
}

const filePath = ((process.env.FCM_SERVICE_ACCOUNT_FILE ?? loadDotEnv(ENV_PATH).FCM_SERVICE_ACCOUNT_FILE) ?? '').trim();
const deviceToken = (process.argv[2] ?? '').trim();

console.log('\nFCM service account check');
console.log('─────────────────────────');

if (!filePath) {
  bad('FCM_SERVICE_ACCOUNT_FILE is not set, in the environment or in server/.env.');
  note('Push is a LOGGED STUB: every send is one "[PUSH STUB …]" line and no request reaches Google.');
  note('Riders still get every offer — the app polls for them every 5 seconds — but their phones will not ring.');
  note('Put the Firebase service-account JSON OUTSIDE the git clone (a deploy resets the clone), point');
  note('FCM_SERVICE_ACCOUNT_FILE at it, restart the API, then run this again with a real registration token.');
  process.exit(1);
}
note(`file             ${filePath}`);
note(`device token     ${deviceToken ? tail(deviceToken) : '(none given — the key and the token exchange are checked, nothing is sent)'}`);
console.log();

let failures = 0;

let parsed;
try {
  parsed = JSON.parse(await readFile(filePath, 'utf8'));
} catch (err) {
  // Deliberately not the parser's message: it quotes the start of what it choked on.
  bad(err && err.code ? `The file could not be read (${err.code}).` : 'The file is not valid JSON.');
  process.exit(1);
}

const field = (name) => (typeof parsed?.[name] === 'string' && parsed[name].trim() !== '' ? parsed[name] : null);
const clientEmail = field('client_email');
const privateKey = field('private_key');
const projectId = field('project_id');
const missing = [clientEmail ? null : 'client_email', privateKey ? null : 'private_key', projectId ? null : 'project_id'].filter(Boolean);
if (missing.length > 0) {
  bad(`The file is missing ${missing.join(', ')} — this is not a service-account key (a Firebase "Generate new private key" download).`);
  process.exit(1);
}
const tokenUri = field('token_uri') ?? DEFAULT_TOKEN_URI;
if (!tokenUri.startsWith('https://')) {
  bad('The file has a token_uri that is not an https URL — the API refuses it too.');
  process.exit(1);
}
ok(`service account   ${clientEmail}  (project ${projectId})`);

let key;
try {
  key = await importPKCS8(privateKey, 'RS256');
  ok('private_key is a usable RSA key');
} catch {
  bad('private_key is not a usable RSA key.');
  process.exit(1);
}

// --- 3. the token exchange ---
let accessToken;
try {
  const iat = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: FCM_SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT', ...(field('private_key_id') ? { kid: field('private_key_id') } : {}) })
    .setIssuer(clientEmail)
    .setAudience(tokenUri)
    .setIssuedAt(iat)
    .setExpirationTime(iat + 3600)
    .sign(key);

  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json().catch(() => ({}));
  if (res.ok && typeof body.access_token === 'string') {
    accessToken = body.access_token;
    ok(`Google issued an access token (valid ${body.expires_in ?? 3600} s)`);
  } else {
    failures += 1;
    bad(`Google refused the assertion (HTTP ${res.status}${typeof body.error === 'string' ? `, ${body.error}` : ''}).`);
    note('A revoked or deleted key, a disabled service account, or a machine clock that is out of step.');
  }
} catch (err) {
  failures += 1;
  bad(`The token exchange did not complete (${err?.name ?? 'error'}). Is this machine online?`);
}

// --- 4. one real hybrid message ---
if (accessToken && deviceToken) {
  // The same Android fields an offer carries (`rider-push.ts`), with words that make no claim about any job.
  const message = {
    token: deviceToken,
    notification: { title: 'Homekrafted Rider — push test', body: 'If this rang, push works. You can ignore it.' },
    data: { type: 'verify' },
    android: { priority: 'HIGH', ttl: '60s', notification: { channel_id: 'offers', tag: 'verify-fcm' } },
  };
  try {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ message }),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    let body = {};
    try {
      body = JSON.parse(text);
    } catch {
      /* not JSON — reported by status below */
    }
    const codes = (Array.isArray(body?.error?.details) ? body.error.details : []).map((d) => d?.errorCode).filter(Boolean);
    if (res.ok) {
      ok(`FCM accepted the message for ${tail(deviceToken)} — the phone should show "Homekrafted Rider — push test"`);
      note('Accepted is not the same as shown: check the device. An app with no "offers" channel, or with notifications');
      note('switched off in system settings, gets a silent or missing notification even though FCM said yes.');
    } else {
      failures += 1;
      bad(`FCM refused the message for ${tail(deviceToken)} (HTTP ${res.status}${body?.error?.status ? `, ${body.error.status}` : ''}${codes.length ? `, ${codes.join(', ')}` : ''}).`);
      if (codes.includes('UNREGISTERED')) note('UNREGISTERED: that token is dead (the app was uninstalled or its data cleared). Get a fresh one.');
      else if (codes.includes('SENDER_ID_MISMATCH')) note('SENDER_ID_MISMATCH: the app was built with a google-services.json from a DIFFERENT Firebase project than this service account.');
      else if (res.status === 404) note('A 404 with no error code usually means the project id in the service account is not the app\'s Firebase project.');
      else if (res.status === 403) note('403: the service account lacks permission to send (it needs the Firebase Cloud Messaging API enabled and the FCM Admin role).');
      else if (res.status === 400) note('400: the token or the message is malformed — is that the whole, unedited registration token?');
    }
  } catch (err) {
    failures += 1;
    bad(`The send did not complete (${err?.name ?? 'error'}).`);
  }
} else if (accessToken) {
  note('No registration token given, so nothing was sent. Run again with one to prove a phone rings.');
}

console.log();
if (failures > 0) {
  console.log('\x1b[31mNot ready.\x1b[0m Fix the line marked ✗ above and run this again.\n');
  process.exit(1);
}
console.log('\x1b[32mNo problems found.\x1b[0m\n');
