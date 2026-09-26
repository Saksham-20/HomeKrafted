import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripComments } from './strip-comments';
import { mapRiderExport, type RiderExportInput } from '../../src/rider/rider-export.mapper';

/**
 * R4 — the rider's data export carries the rider's own data and nobody
 * else's. Same shape as `rider-address-privacy.spec.ts`: a structural scan
 * of the source (comments stripped by the shared helper, so a doc comment
 * explaining the rule cannot trip it and a scan cannot fail open), plus a
 * behavioural check that a mapper handed hostile extra fields does not copy
 * them.
 */
const RIDER_DIR = join(__dirname, '..', '..', 'src', 'rider');
const MAPPER = stripComments(readFileSync(join(RIDER_DIR, 'rider-export.mapper.ts'), 'utf8'));
const SERVICE = stripComments(readFileSync(join(RIDER_DIR, 'rider-export.service.ts'), 'utf8'));

/**
 * Field names that must never be *read* by the export.
 *  - `storageKey` — where a KYC photo lives.
 *  - `deliveryOtp` — the buyer's proof of delivery.
 *  - `pickup*` — a home cook's home address (M36b).
 *  - `line1`/`line2`/`recipientName`/`instructions` — a buyer's door (D13).
 *  - `token` — a push registration token (R6a): whoever holds one can send to
 *    the rider's phone, so the export says *that* a device is registered and
 *    never the credential. The plural (`tokens`) is a different word and is how
 *    the file's own sentence about it is written.
 * Whole-word, case-sensitive: the rider's own `homeLine1` is a different
 * identifier and is theirs to have.
 */
const NEVER_READ = [
  'storageKey',
  'deliveryOtp',
  'pickupAddressLine1',
  'pickupAddressLine2',
  'pickupLandmark',
  'pickupPincode',
  'pickupPhone',
  'line1',
  'line2',
  'recipientName',
  'instructions',
  'token',
  'pushToken',
  'fcmToken',
];

const offenders = (source: string, names: string[]) =>
  names.filter((name) => new RegExp(`\\b${name}\\b`).test(source));

describe('rider-export.mapper.ts — the mapper cannot read what the export must not carry', () => {
  it('reads none of the forbidden fields, and never the bare word "phone" (every phone number a rider sees but their own is somebody else’s)', () => {
    expect(offenders(MAPPER, [...NEVER_READ, 'phone'])).toEqual([]);
  });

  it('still reads the rider’s own fields — a canary against the file being emptied out', () => {
    for (const own of ['aadhaarLast4', 'emergencyPhone', 'bankAccountNumber', 'mobile', 'pickupArea', 'dropArea', 'registeredAt', 'appVersion']) {
      expect(MAPPER).toMatch(new RegExp(`\\b${own}\\b`));
    }
  });

  it('never spells out a full Aadhaar number field', () => {
    expect(MAPPER).not.toMatch(/\baadhaar(Number|Full)\b/i);
  });
});

describe('rider-export.service.ts — the queries never fetch what the export must not carry', () => {
  it('reads none of the forbidden fields', () => {
    expect(offenders(SERVICE, NEVER_READ)).toEqual([]);
  });

  it('narrows every read with `select` and never `include`s a whole relation (a job read with its address and kitchen would load a buyer’s door into memory to throw it away)', () => {
    expect(SERVICE).not.toMatch(/\binclude\s*:/);
    expect(SERVICE).not.toMatch(/JOB_WITH_RELATIONS_INCLUDE/);
    expect(SERVICE).not.toMatch(/\baddress\s*:\s*true\b/);
    expect(SERVICE).not.toMatch(/\bvendor\s*:\s*true\b/);
  });

  it('summarises the ping trail with an aggregate scoped to the rider and never lists the points — the app shares the whole document as one string, which a month of pings would overflow', () => {
    expect(SERVICE).toMatch(/riderLocationPing\.aggregate\(\{\s*where:\s*\{\s*riderId:\s*rider\.id\s*\}/);
    expect(SERVICE).not.toMatch(/riderLocationPing\.findMany/);
  });

  it('reads a registered device’s platform, version and two dates and never its registration token (R6a)', () => {
    const devices = SERVICE.match(/riderDevice\.findMany\(\{[\s\S]*?\n\s{6}\}\)/)?.[0] ?? '';
    expect(devices).toMatch(/where:\s*\{\s*riderId:\s*rider\.id\s*\}/);
    expect(devices).toMatch(/select:\s*\{\s*platform:\s*true,\s*appVersion:\s*true,\s*createdAt:\s*true,\s*lastSeenAt:\s*true\s*\}/);
    expect(devices).not.toMatch(/\btoken\b/);
  });

  it('reads a proof photo’s fact and never its file: `url` is not selected (a buyer’s door is not the rider’s to keep)', () => {
    expect(SERVICE).not.toMatch(/\burl\s*:\s*true\b/);
    expect(MAPPER).not.toMatch(/\burl\b/);
  });

  it('scopes every read to the caller — no query without a rider or user filter', () => {
    const findMany = SERVICE.match(/\.findMany\(\{[\s\S]*?\n\s{6}\}\)/g) ?? [];
    expect(findMany.length).toBeGreaterThanOrEqual(7);
    for (const call of findMany) {
      // `uploadedById`: a proof photo belongs to a job, not directly to a rider — it is scoped by who took it.
      expect(call).toMatch(/where:\s*\{\s*(riderId: rider\.id|userId: user\.userId|uploadedById: user\.userId)\s*\}/);
    }
  });
});

describe('mapRiderExport — behaviour', () => {
  const at = new Date('2026-09-25T10:00:00.000Z');

  /** A rider row carrying hostile extra properties a careless mapper would copy. */
  const hostile = {
    id: 'rider-1',
    status: 'approved',
    statusNote: null,
    fullName: 'Asha Verma',
    dateOfBirth: new Date('1999-05-17T00:00:00.000Z'),
    gender: 'female',
    email: 'asha@example.test',
    homeLine1: '221B Sector 34',
    homeLine2: null,
    homeCity: 'Chandigarh',
    homePincode: '160034',
    languages: ['en', 'hi'],
    emergencyName: 'Ravi',
    emergencyRelation: 'Brother',
    emergencyPhone: '9988776655',
    vehicleType: 'scooter',
    vehicleNumber: 'CH01AB1234',
    dlNumber: 'DL123',
    dlExpiry: null,
    aadhaarLast4: '4321',
    panNumber: 'ABCDE1234F',
    bankAccountName: 'Asha Verma',
    bankAccountNumber: '123456789012',
    bankIfsc: 'HDFC0000001',
    upiId: 'asha@upi',
    tshirtSize: 'M',
    cashLimit: 1500,
    settlementMode: 'deduct_from_payout',
    submittedAt: at,
    approvedAt: at,
    deletionRequestedAt: null,
    exitedAt: null,
    deliveredCount: 3,
    rating: null,
    lastLat: 30.7333,
    lastLng: 76.7794,
    lastLocationAt: at,
    agreementVersion: '2026-09-26.1',
    agreementAcceptedAt: at,
    privacyVersion: '2026-09-26.1',
    privacyAcceptedAt: at,
    locationConsentAt: at,
    bgvConsentAt: at,
    createdAt: at,
    // --- hostile extras, never part of the input type ---
    aadhaarNumber: '999988887777',
    storageKey: 'rider-1/selfie-SECRET-KEY.webp',
    userId: 'user-SECRET',
    passwordHash: 'argon2-SECRET',
  };

  const input = {
    generatedAt: at,
    rider: hostile,
    mobile: '+919876543210',
    zoneName: 'Sector 34',
    documents: [{ kind: 'selfie', status: 'approved', uploadedAt: at, storageKey: 'rider-1/selfie-SECRET-KEY.webp' }],
    jobs: [
      {
        id: 'job-1',
        jobNumber: 'HK-J-1',
        orderRef: 'HK1001',
        status: 'delivered',
        pickupArea: 'Sector 34',
        dropArea: 'Sector 35',
        distanceKm: 2.4,
        codAmount: null,
        basePay: 25,
        distancePay: 0,
        waitPay: 0,
        incentivePay: 0,
        totalPay: 25,
        offeredAt: at,
        acceptedAt: at,
        arrivedPickupAt: at,
        pickedUpAt: at,
        arrivedDropAt: at,
        deliveredAt: at,
        cancelReason: null,
        failureReason: null,
        otpAttempts: 2,
        createdAt: at,
        // hostile
        deliveryOtp: '4821',
        line1: 'BUYER-DOOR-SECRET',
        recipientName: 'BUYER-NAME-SECRET',
        pickupAddressLine1: 'KITCHEN-HOME-SECRET',
      },
    ],
    proofs: [
      { jobId: 'job-1', stage: 'drop', lat: null, lng: null, takenAt: at, url: '/uploads/delivery/PROOF-URL-SECRET.webp', uploadedById: 'user-SECRET' },
    ],
    // The summary of the trail — plus a hostile point list nobody may copy through it.
    locationSummary: { count: 4321, oldest: new Date('2026-08-26T10:00:00.000Z'), newest: at, points: [{ lat: 30.7201, lng: 76.7702 }] },
    locationRetentionDays: 30,
    cashEntries: [{ id: 'c1', type: 'cod_collected', amount: 500, note: null, jobId: 'job-1', createdAt: at, createdById: 'ADMIN-SECRET' }],
    deposits: [{ id: 'd1', amount: 500, utr: '123456789012', status: 'verified', note: null, decidedAt: at, createdAt: at, decidedById: 'ADMIN-SECRET' }],
    payouts: [
      { id: 'p1', periodStart: at, periodEnd: at, earnings: 100, cashDeducted: 0, adjustments: 0, net: 100, status: 'paid', reference: 'UTR1', paidAt: at, createdAt: at, decidedById: 'ADMIN-SECRET' },
    ],
    sosEvents: [{ id: 's1', status: 'resolved', createdAt: at, lat: 30.7196, lng: 76.7601, note: 'ADMIN-NOTE-SECRET' }],
    supportTickets: [{ id: 't1', subject: 'Payout', category: 'payout', status: 'open', createdAt: at }],
    // A registered phone — plus the registration token and ids a careless mapper would copy through it.
    devices: [
      {
        platform: 'android',
        appVersion: '1.4.2',
        registeredAt: new Date('2026-09-20T08:00:00.000Z'),
        lastSeenAt: at,
        token: 'dQ3w-PUSH-TOKEN-SECRET-0123456789:APA91b',
        fcmToken: 'FCM-TOKEN-SECRET',
        id: 'device-id-SECRET',
        riderId: 'rider-SECRET',
      },
    ],
  } as unknown as RiderExportInput;

  const result = mapRiderExport(input);
  const text = JSON.stringify(result);

  it('has exactly the sections the contract lists', () => {
    expect(Object.keys(result)).toEqual([
      'generatedAt',
      'profile',
      'consents',
      'documents',
      'jobs',
      'proofs',
      'location',
      'cashEntries',
      'deposits',
      'payouts',
      'sosEvents',
      'supportTickets',
      'devices',
      'notIncluded',
    ]);
  });

  it('does not copy a storage key, a proof’s file, a buyer’s door or name, a kitchen’s home address, a delivery OTP, an admin id, an admin’s note or a password hash, however they arrive', () => {
    for (const secret of [
      'SECRET-KEY',
      'BUYER-DOOR-SECRET',
      'BUYER-NAME-SECRET',
      'KITCHEN-HOME-SECRET',
      '4821',
      'ADMIN-SECRET',
      'ADMIN-NOTE-SECRET',
      'argon2-SECRET',
      'user-SECRET',
      '999988887777',
      'PROOF-URL-SECRET',
      'PUSH-TOKEN-SECRET',
      'FCM-TOKEN-SECRET',
      'device-id-SECRET',
      'rider-SECRET',
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it('never has a key for any of them either', () => {
    for (const key of ['storageKey', 'deliveryOtp', 'line1', 'recipientName', 'pickupAddressLine1', 'createdById', 'decidedById', 'passwordHash', 'aadhaarNumber', 'url', 'uploadedById', 'riderId', 'token', 'fcmToken', 'pushToken']) {
      expect(text).not.toContain(`"${key}"`);
    }
  });

  it('exposes a document as kind, status and upload time only', () => {
    expect(Object.keys(result.documents[0])).toEqual(['kind', 'status', 'uploadedAt']);
  });

  it('exposes an SOS as its id, status, the position it was raised from and the time — and not what the admin who closed it wrote, or who they were', () => {
    expect(Object.keys(result.sosEvents[0])).toEqual(['id', 'status', 'lat', 'lng', 'createdAt']);
    expect(result.sosEvents[0]).toMatchObject({ lat: 30.7196, lng: 76.7601 });
  });

  it('carries the rider’s own location as where the app last saw them and a summary of the trail still held — how many points, from when to when, kept for how long — and never the points', () => {
    expect(result.location).toEqual({
      lastKnown: { lat: 30.7333, lng: 76.7794, recordedAt: at.toISOString() },
      retentionDays: 30,
      pingsHeld: 4321,
      oldestPingAt: '2026-08-26T10:00:00.000Z',
      newestPingAt: at.toISOString(),
    });
    // A month of pings does not fit the string the app hands to the share sheet, so the trail is a count.
    expect(text).not.toContain('30.7201');
  });

  it('says "no last position" as null, not as a position of zero, and an empty trail as a count of zero with no span', () => {
    const blank = mapRiderExport({
      ...input,
      rider: { ...hostile, lastLat: null, lastLng: null, lastLocationAt: null },
      locationSummary: { count: 0, oldest: null, newest: null },
      proofs: [],
    } as unknown as RiderExportInput);
    expect(blank.location).toEqual({ lastKnown: null, retentionDays: 30, pingsHeld: 0, oldestPingAt: null, newestPingAt: null });
    expect(blank.proofs).toEqual([]);
  });

  it('exposes a proof as which delivery, which stage and when — never the photograph or where it is kept', () => {
    expect(result.proofs).toEqual([{ jobId: 'job-1', stage: 'drop', lat: null, lng: null, takenAt: at.toISOString() }]);
  });

  it('carries how many delivery codes were tried as a count — never the code', () => {
    expect(result.jobs[0].deliveryCodeAttempts).toBe(2);
    expect(text).not.toContain('"4821"');
  });

  it('says inside the file what it does not contain, and how to ask for it', () => {
    expect(result.notIncluded).toHaveLength(5);
    const said = result.notIncluded.join(' ');
    expect(said).toMatch(/identity and licence/);
    expect(said).toMatch(/location history/);
    expect(said).toMatch(/support/);
  });

  it('lists the registered devices by platform, app version and the two dates — and says in the file that the tokens are left out on purpose (R6a)', () => {
    expect(result.devices).toEqual([
      { platform: 'android', appVersion: '1.4.2', registeredAt: '2026-09-20T08:00:00.000Z', lastSeenAt: at.toISOString() },
    ]);
    expect(Object.keys(result.devices[0])).toEqual(['platform', 'appVersion', 'registeredAt', 'lastSeenAt']);
    const line = result.notIncluded.find((sentence) => /notification tokens/.test(sentence));
    expect(line).toBeDefined();
    expect(line).toMatch(/not copied into this file/);
  });

  it('a rider with no registered device gets an empty list, not a missing section', () => {
    const none = mapRiderExport({ ...input, devices: [] } as unknown as RiderExportInput);
    expect(none.devices).toEqual([]);
  });

  it('writes a device with no reported app version as null, never a missing key', () => {
    const noVersion = mapRiderExport({
      ...input,
      devices: [{ platform: 'android', appVersion: null, registeredAt: at, lastSeenAt: at }],
    } as unknown as RiderExportInput);
    expect(noVersion.devices[0].appVersion).toBeNull();
  });

  it('carries the Aadhaar as its last four digits and nothing longer', () => {
    expect(result.profile.aadhaarLast4).toBe('4321');
    expect(text).not.toMatch(/"aadhaar[A-Za-z0-9]*":"\d{5,}"/);
  });

  it('carries the rider’s own sign-in number as `mobile`, the ticket category, and money as rupee numbers', () => {
    expect(result.profile.mobile).toBe('+919876543210');
    expect(result.supportTickets[0].category).toBe('payout');
    expect(result.jobs[0].totalPay).toBe(25);
    expect(result.jobs[0].orderRef).toBe('HK1001');
    expect(result.cashEntries[0].amount).toBe(500);
  });

  it('writes an unset instant as null, never a missing key', () => {
    expect(result.profile.deletionRequestedAt).toBeNull();
    expect(result.profile.exitedAt).toBeNull();
    expect(result.jobs[0].cancelReason).toBeNull();
  });
});
