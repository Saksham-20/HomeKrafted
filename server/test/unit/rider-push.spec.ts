import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { stripComments } from './strip-comments';
import {
  buildAssignedPush,
  buildCancelledPush,
  buildOfferPush,
  JOB_PUSH_TTL_SECONDS,
  OFFERS_CHANNEL_ID,
  offerTtlSeconds,
  PushPayload,
} from '../../src/rider/rider-push';

/**
 * What a rider push says (R6a) — the three pure builders, and the rule that keeps
 * a lock screen from becoming a leak. Every number is worked out by hand.
 */
const OFFER_ID = 'cm9offer0001';
const JOB_ID = 'cm9job00000001';
const JOB_NUMBER = 'HKD-260926-0A1B2';
const NOW = new Date('2026-09-26T12:00:00.000Z');
const at = (msAfterNow: number) => new Date(NOW.getTime() + msAfterNow);

describe('offerTtlSeconds — the seconds left on an offer, whole and never below one', () => {
  it.each([
    // [milliseconds left, seconds]
    [45_000, 45], // the default offer timeout, exactly
    [44_001, 45], // ceil: a ring with 44.001 s left is still worth "45"
    [44_000, 44],
    [1_500, 2],
    [1_000, 1],
    [500, 1], // half a second rounds up to one, not down to nothing
    [1, 1],
    [0, 1], // "0s" is FCM's deliver-now-or-drop; never sent
    [-5_000, 1], // already expired: floored, and the service does not send it at all
    [60_000, 60],
    [90_000, 90],
  ])('%i ms left is %i s', (ms, seconds) => {
    expect(offerTtlSeconds(at(ms), NOW)).toBe(seconds);
  });
});

describe('buildOfferPush', () => {
  const push = buildOfferPush({ offerId: OFFER_ID, expiresAt: at(45_000), now: NOW });

  it('is exactly the contract: title, body with the seconds left, data, and the Android fields', () => {
    expect(push).toEqual({
      notification: { title: 'New delivery offer', body: 'Open Homekrafted Rider to accept — you have 45 seconds.' },
      data: { type: 'offer', offerId: OFFER_ID, expiresAt: '2026-09-26T12:00:45.000Z' },
      android: { priority: 'HIGH', ttl: '45s', notification: { channel_id: 'offers', tag: OFFER_ID } },
    });
  });

  it('carries the seconds left as its ttl, so a stale ring can never arrive after the offer has expired', () => {
    // 30 s left → "30s" in both the body and the ttl; 44_001 ms → ceil → 45.
    const thirty = buildOfferPush({ offerId: OFFER_ID, expiresAt: at(30_000), now: NOW });
    expect(thirty.android.ttl).toBe('30s');
    expect(thirty.notification.body).toBe('Open Homekrafted Rider to accept — you have 30 seconds.');
    expect(buildOfferPush({ offerId: OFFER_ID, expiresAt: at(44_001), now: NOW }).android.ttl).toBe('45s');
  });

  it('says "1 second", not "1 seconds", on the last one', () => {
    const last = buildOfferPush({ offerId: OFFER_ID, expiresAt: at(400), now: NOW });
    expect(last.notification.body).toBe('Open Homekrafted Rider to accept — you have 1 second.');
    expect(last.android.ttl).toBe('1s');
  });

  it('is tagged with the offer id, so a second push about the same offer replaces the first on the shade', () => {
    expect(push.android.notification.tag).toBe(OFFER_ID);
  });
});

describe('buildAssignedPush and buildCancelledPush', () => {
  it('assigned is exactly the contract, with the job number and no more', () => {
    expect(buildAssignedPush({ jobId: JOB_ID, jobNumber: JOB_NUMBER })).toEqual({
      notification: { title: 'A delivery was assigned to you', body: `${JOB_NUMBER} — open the app for the pickup details.` },
      data: { type: 'job_assigned', jobId: JOB_ID },
      android: { priority: 'HIGH', ttl: '600s', notification: { channel_id: 'offers', tag: JOB_ID } },
    });
  });

  it('cancelled is exactly the contract', () => {
    expect(buildCancelledPush({ jobId: JOB_ID, jobNumber: JOB_NUMBER })).toEqual({
      notification: { title: 'Delivery cancelled', body: `${JOB_NUMBER} was cancelled. Open the app.` },
      data: { type: 'job_cancelled', jobId: JOB_ID },
      android: { priority: 'HIGH', ttl: '600s', notification: { channel_id: 'offers', tag: JOB_ID } },
    });
  });

  it('the two share a tag (the job id), so a cancellation replaces the "assigned" notice on the same job', () => {
    expect(buildAssignedPush({ jobId: JOB_ID, jobNumber: JOB_NUMBER }).android.notification.tag).toBe(
      buildCancelledPush({ jobId: JOB_ID, jobNumber: JOB_NUMBER }).android.notification.tag,
    );
  });

  it('a job notice is worth ten minutes: 10 × 60 = 600 s', () => {
    expect(JOB_PUSH_TTL_SECONDS).toBe(10 * 60);
  });
});

describe('every push, whatever its kind', () => {
  const pushes: [string, PushPayload][] = [
    ['offer', buildOfferPush({ offerId: OFFER_ID, expiresAt: at(45_000), now: NOW })],
    ['assigned', buildAssignedPush({ jobId: JOB_ID, jobNumber: JOB_NUMBER })],
    ['cancelled', buildCancelledPush({ jobId: JOB_ID, jobNumber: JOB_NUMBER })],
  ];

  it.each(pushes)('%s: every data value is a string (FCM refuses anything else)', (_kind, push) => {
    for (const value of Object.values(push.data)) expect(typeof value).toBe('string');
  });

  it.each(pushes)('%s: rides the offers channel at HIGH priority', (_kind, push) => {
    expect(push.android.notification.channel_id).toBe(OFFERS_CHANNEL_ID);
    expect(OFFERS_CHANNEL_ID).toBe('offers');
    expect(push.android.priority).toBe('HIGH');
  });

  it.each(pushes)('%s: is a hybrid message — a notification the system can draw AND data for the app', (_kind, push) => {
    expect(push.notification.title.length).toBeGreaterThan(0);
    expect(push.notification.body.length).toBeGreaterThan(0);
    expect(Object.keys(push.data)).toContain('type');
  });

  it.each(pushes)('%s: carries no token — that is added by the sender, per device', (_kind, push) => {
    expect(push).not.toHaveProperty('token');
  });

  it('never reads the clock: the same inputs give the same message at any real time', () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date('2030-01-01T00:00:00Z'));
      const early = JSON.stringify(pushes.map(([, p]) => p));
      jest.setSystemTime(new Date('2040-06-06T06:06:06Z'));
      expect(JSON.stringify(pushes.map(([, p]) => p))).toBe(early);
      // ...and rebuilding them under the new clock is the same too.
      expect(JSON.stringify([
        buildOfferPush({ offerId: OFFER_ID, expiresAt: at(45_000), now: NOW }),
        buildAssignedPush({ jobId: JOB_ID, jobNumber: JOB_NUMBER }),
        buildCancelledPush({ jobId: JOB_ID, jobNumber: JOB_NUMBER }),
      ])).toBe(early);
    } finally {
      jest.useRealTimers();
    }
  });

  it('cannot put anything but the job number, an id and a time on a lock screen — even handed a whole job', () => {
    // A caller that passed a full job row (a lazy `select: *`) must still not leak: the builders copy named fields.
    const hostile = {
      jobId: JOB_ID,
      jobNumber: JOB_NUMBER,
      pickupAddressLine1: 'KITCHEN-HOME-SECRET',
      pickupPhone: '9000000001',
      dropLine1: 'BUYER-DOOR-SECRET',
      recipientName: 'BUYER-NAME-SECRET',
      phone: '9123456789',
      deliveryOtp: '4821',
      codAmount: 8675,
      totalPay: 4321,
      vendorName: 'KITCHEN-NAME-SECRET',
    };
    const offerHostile = { ...hostile, offerId: OFFER_ID, expiresAt: at(45_000), now: NOW };
    const text = JSON.stringify([buildOfferPush(offerHostile), buildAssignedPush(hostile), buildCancelledPush(hostile)]);

    for (const secret of ['KITCHEN-HOME-SECRET', '9000000001', 'BUYER-DOOR-SECRET', 'BUYER-NAME-SECRET', '9123456789', '4821', '8675', '4321', 'KITCHEN-NAME-SECRET']) {
      expect(text).not.toContain(secret);
    }
  });
});

// ---------------------------------------------------------------------------
// The structural half: a scan that fails the build if a builder or a query starts
// reading something that must never reach a lock screen. Comments are stripped by the
// shared stripper; string *text* is blanked as well (below), because the contract's own
// body says "the pickup details" and a scan that counted prose as code would either fail
// on it or, worse, be loosened until it stopped meaning anything.
// ---------------------------------------------------------------------------

/**
 * Replaces the text inside string and template literals with spaces, and leaves
 * the `${ … }` expressions inside a template — which are code — untouched. So
 * `'the pickup details'` vanishes and `${job.pickupPhone}` does not.
 */
export function blankStringText(source: string): string {
  type Mode = { kind: 'code'; depth: number } | { kind: 'template' };
  const stack: Mode[] = [{ kind: 'code', depth: 0 }];
  let out = '';
  let i = 0;

  while (i < source.length) {
    const mode = stack[stack.length - 1] as Mode;
    const ch = source[i] as string;
    const next = source[i + 1];

    if (mode.kind === 'code') {
      if (ch === "'" || ch === '"') {
        out += ch;
        i += 1;
        while (i < source.length && source[i] !== ch) {
          if (source[i] === '\\') {
            out += '  ';
            i += 2;
            continue;
          }
          out += source[i] === '\n' ? '\n' : ' ';
          i += 1;
        }
        out += ch;
        i += 1;
        continue;
      }
      if (ch === '`') {
        out += ch;
        stack.push({ kind: 'template' });
        i += 1;
        continue;
      }
      if (ch === '{') mode.depth += 1;
      if (ch === '}') {
        if (mode.depth === 0 && stack.length > 1) {
          stack.pop();
          out += ch;
          i += 1;
          continue;
        }
        mode.depth -= 1;
      }
      out += ch;
      i += 1;
      continue;
    }

    // Inside a template literal's text.
    if (ch === '\\') {
      out += '  ';
      i += 2;
    } else if (ch === '`') {
      out += ch;
      stack.pop();
      i += 1;
    } else if (ch === '$' && next === '{') {
      out += '${';
      stack.push({ kind: 'code', depth: 0 });
      i += 2;
    } else {
      out += ch === '\n' ? '\n' : ' ';
      i += 1;
    }
  }
  return out;
}

/**
 * Identifiers that must never appear in the *code* of the builders or of the service's
 * queries: a pickup or drop anything, a phone, an address, the kitchen or the buyer, the
 * delivery code, and every rupee figure on a job. Whole-word and case-sensitive, so the
 * rider's own `riderId` and the job's `jobNumber` are fine.
 */
const FORBIDDEN = [
  /\bpickup\w*/,
  /\bdrop\w*/,
  /\bphone\w*/i,
  /\baddress\w*/i,
  /\bvendor\w*/i,
  /\bkitchen\w*/i,
  /\brecipient\w*/i,
  /\bbuyer\w*/i,
  /\bcustomer\w*/i,
  /\bdeliveryOtp\b/,
  /\botp\w*/i,
  /\bcodAmount\b/,
  /\btotalPay\b/,
  /\b(?:base|distance|wait|incentive)Pay\b/,
  /\bline[12]\b/,
  /\binstructions\b/,
  /\bpincode\b/i,
  /\blat\b/,
  /\blng\b/,
  /\bcity\b/,
];

const offenders = (code: string) => FORBIDDEN.filter((pattern) => pattern.test(code)).map(String);

const RIDER_DIR = join(__dirname, '..', '..', 'src', 'rider');
const codeOf = (file: string) => blankStringText(stripComments(readFileSync(join(RIDER_DIR, file), 'utf8')));

describe('the string blanker the scans rely on', () => {
  it('hides the prose in a string and keeps the code in a template expression', () => {
    expect(blankStringText(`const a = 'the pickup details'; const b = "drop off";`)).not.toMatch(/pickup|drop/);
    expect(blankStringText('const c = `${job.pickupPhone} — open the app for the pickup details`;')).toMatch(/pickupPhone/);
    expect(blankStringText('const c = `${job.pickupPhone} — open the app for the pickup details`;')).not.toMatch(/pickup details/);
    // nesting: a template inside an expression inside a template
    expect(blankStringText('`a ${x ? `b ${job.phone}` : "phone"} c`')).toMatch(/job\.phone/);
    expect(blankStringText('`a ${x ? `b ${job.phone}` : "phone"} c`')).not.toMatch(/"phone"/);
    // an escaped quote does not end the string early
    expect(blankStringText(`const d = 'it\\'s the pickup'; const e = 1;`)).not.toMatch(/pickup/);
    expect(blankStringText(`const d = 'it\\'s the pickup'; const e = 1;`)).toMatch(/const e = 1/);
  });

  it('would catch a builder that read a forbidden field (the scan is not vacuous)', () => {
    const bad = blankStringText(stripComments("function b(job) { return { body: `${job.pickupAddressLine1}` }; }"));
    expect(offenders(bad).length).toBeGreaterThan(0);
    const worse = blankStringText(stripComments('function b(job) { return job.totalPay + job.deliveryOtp; }'));
    expect(offenders(worse).length).toBeGreaterThan(0);
  });
});

describe('rider-push.ts and rider-push.service.ts read nothing that must not reach a lock screen', () => {
  it('rider-push.ts reads only a job number, ids and times', () => {
    expect(offenders(codeOf('rider-push.ts'))).toEqual([]);
  });

  it('rider-push.service.ts loads a job for its number and its rider and nothing wider, and an offer for its rider, status and deadline', () => {
    const code = codeOf('rider-push.service.ts');
    expect(offenders(code)).toEqual([]);
    expect(code).toMatch(/select:\s*\{\s*id:\s*true,\s*riderId:\s*true,\s*status:\s*true,\s*expiresAt:\s*true\s*\}/);
    expect(code).toMatch(/select:\s*\{\s*id:\s*true,\s*jobNumber:\s*true,\s*riderId:\s*true\s*\}/);
    // Never a whole relation: a job read with its address or its kitchen has put them in memory to be one typo from a message.
    expect(code).not.toMatch(/\binclude\s*:/);
  });

  it('still reads what it should (a canary against the files being emptied out)', () => {
    expect(codeOf('rider-push.ts')).toMatch(/\bjobNumber\b/);
    expect(codeOf('rider-push.ts')).toMatch(/\bexpiresAt\b/);
    expect(codeOf('rider-push.service.ts')).toMatch(/\bjobNumber\b/);
  });
});

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) found.push(...sourceFiles(full));
    else if (entry.endsWith('.ts')) found.push(full);
  }
  return found;
}

describe('a push is fire-and-forget: nothing awaits it', () => {
  const SRC = join(__dirname, '..', '..', 'src');
  const calls: { file: string; line: string }[] = [];
  for (const file of sourceFiles(SRC)) {
    if (file.endsWith('rider-push.service.ts')) continue;
    for (const line of stripComments(readFileSync(file, 'utf8')).split('\n')) {
      if (/\.riderPush\.notify\w+\(/.test(line)) calls.push({ file: file.replace(SRC, 'src'), line: line.trim() });
    }
  }

  it('finds the three call sites (offer, assigned, cancelled) and no other', () => {
    expect(calls.map((c) => c.line.match(/notify\w+/)?.[0]).sort()).toEqual(['notifyAssigned', 'notifyCancelled', 'notifyOffer']);
    expect(calls.map((c) => c.file).sort()).toEqual([
      'src/admin/riders/deliveries.service.ts',
      'src/admin/riders/deliveries.service.ts',
      'src/rider/dispatch.service.ts',
    ]);
  });

  it.each(calls)('$file: `$line` is `void`ed, never awaited or chained', ({ line }) => {
    expect(line).toMatch(/\bvoid this\.riderPush\.notify\w+\(/);
    expect(line).not.toMatch(/\bawait\b/);
    expect(line).not.toMatch(/\.then\(/);
  });
});
