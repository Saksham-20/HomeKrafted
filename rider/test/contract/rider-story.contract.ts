/**
 * The rider app against the real API, as one story.
 *
 * Every call below goes through the rider app's REAL `src/api/**` modules
 * (real `http.ts`, real single-flight refresh, the real session shim over an
 * in-memory keychain) to a REAL Nest server on a REAL Postgres. Nothing about
 * the server is mocked, and nothing about the app is re-implemented: where the
 * app has its own logic for reading a payload (`firstIncompleteStep`,
 * `initialConsentChecks`, `primaryActionFor`, `isAccountClosed`,
 * `groupEarnings`, `deriveSubject`…) the story runs THAT over the payload the
 * server actually sent.
 *
 * What it is looking for is the class of bug unit tests cannot see, because
 * every unit test hands the app a fixture the app's own author typed: a field
 * the server names or nests differently, `null` where the type says "absent",
 * a missing key, an empty 200 body where an object was promised, a sentence
 * that is not the one the screen expects to show verbatim. Each response is
 * checked against a hand-derived shape (`support/shapes.ts`).
 *
 * The rider's phone is a NEW number every run (the server's scoped OTP bypass
 * covers it), so the story begins where a real rider does: signing up.
 */
import { contractConfig } from "./support/env";
import { AdminApi, createAdmin } from "./support/admin";
import { rawFetch, recordedRequests } from "./support/http-log";
import { routesNotExercised, routesTheAppCalls } from "./support/routes";
import { Db, Scratch, SeededBuyer, SeededKitchen, cleanup, connect, diffCounts, seedBuyer, seedKitchen, seedOrder, tableCounts } from "./support/db";
import { jpegAsset, pngAsset, removeScratchImages, scratchFile } from "./support/images";
import { assertNoKeys, expectShape, t } from "./support/shape";
import * as shapes from "./support/shapes";
import { expectEcho, refusal, step, waitFor } from "./support/story";

import { logoutSession, persist, requestOtp, verifyOtp } from "@/api/auth";
import { getCash, createDeposit, setSettlementMode } from "@/api/cash";
import { cancelDeletion, getMyExport, requestDeletion } from "@/api/dataRights";
import { registerDevice, unregisterDevice } from "@/api/device";
import { uploadDocument } from "@/api/documents";
import { setDuty } from "@/api/duty";
import { getEarnings } from "@/api/earnings";
import { ApiError, http } from "@/api/http";
import { arrivedDrop, arrivedPickup, confirmPickedUp, deliverJob, failJob, getActiveJob, getJobHistory } from "@/api/jobs";
import { uploadJobProof } from "@/api/jobPhotos";
import { getRiderLegal } from "@/api/legal";
import { postLocationPings } from "@/api/location";
import { acceptOffer, declineOffer, getCurrentOffer } from "@/api/offers";
import { enrolRider, getMe, getZones, submitApplication, submitConsents, updateApplication } from "@/api/rider";
import { sendSos } from "@/api/sos";
import { addTicketMessage, createTicket, getTicket, listTickets } from "@/api/support";
import type { DeliveryOfferSummary, RiderApplicationFields, RiderDocumentKind, RiderLegal, VehicleType } from "@/api/types";

import { isAccountClosed } from "@/account/closed";
import { exportToText } from "@/account/shareExport";
import { looksLikeIndianMobile, normalizePhone } from "@/auth/phone";
import {
  isAdult,
  isDistinctFromOwnPhone,
  isValidIfsc,
  isValidPan,
  isValidPincode,
  isValidVehicleNumber,
  normalizeVehicleNumber,
} from "@/onboarding/validators";
import { cashBarPercent, isValidDepositAmount, isValidUtr } from "@/cash/ledger";
import { currentWeekRange, groupEarnings } from "@/earnings/grouping";
import { primaryActionFor } from "@/jobs/steps";
import { remainingSeconds } from "@/offers/countdown";
import { allConsentsChecked, buildConsentsRequest, initialConsentChecks } from "@/onboarding/consents";
import { firstIncompleteStep, incompleteSteps, requiredDocuments } from "@/onboarding/steps";
import { pendingRedirect, resetNavigator } from "@/platform/navigation";
import { getAccessToken, getRefreshToken, getSession, sessionSettled, updateTokens } from "@/platform/session";
import { isHttpsUrl, telUrl } from "@/platform/links";
import { SUPPORT_CATEGORIES, deriveSubject } from "@/support/categories";

const cfg = contractConfig();

/** Sector 34, Chandigarh — the seeded kitchen's pickup point. */
const PICKUP = { lat: 30.7196, lng: 76.7601 };
/** About 1.3 km away in Sector 35 — the buyer's pinned address. */
const DROP = { lat: 30.7266, lng: 76.7554 };
/** Zirakpur, ~9 km from the pickup and far outside the arrival radius. */
const FAR_AWAY = { lat: 30.6425, lng: 76.8173 };
/** Where the rider "is" for the SOS fallback, distinct from every other point so a wrong fallback shows. */
const PING_SPOT = { lat: 30.7123, lng: 76.7456 };

const S = {
  db: null as unknown as Db,
  scratch: new Scratch(),
  admin: null as unknown as AdminApi,
  before: {} as Record<string, number>,
  kitchen: null as unknown as SeededKitchen,
  buyer: null as unknown as SeededBuyer,
  orders: { a: "", b: "", c: "" },
  zoneId: "",
  legal: null as unknown as RiderLegal,
  riderUserId: "",
  riderId: "",
  jobs: { a: "", b: "", c: "" },
  jobNumberB: "",
  payB: 0,
  depositIds: [] as string[],
  sosFirstId: "",
  tokenAtEnrol: "",
  cleaned: false,
};

const utrOne = "402612345678";
const utrTwo = "402687654321";
const COD_TOTAL = 500;

/**
 * Push tokens (R6a) — syntactically valid (20 to 512 printable characters, no whitespace) and unique to this
 * run. They are not real FCM tokens and no message is ever sent to them: the server in this run has no service
 * account, so a push is a logged stub. What is checked is the registry, not the delivery.
 */
const DEVICE_TOKEN = `contract-fcm-${cfg.riderPhone}-${"A".repeat(60)}`;
const DEVICE_TOKEN_2 = `contract-fcm-${cfg.riderPhone}-${"B".repeat(60)}`;
const UNHELD_TOKEN = `contract-fcm-unheld-${cfg.riderPhone}-${"C".repeat(60)}`;
/** A marker that must never come back inside an error sentence: the token is credential-shaped. */
const TOKEN_MARKER = "secretmarker9f3a1c7e";

/** The e164 form the server stores. */
const e164 = (tenDigits: string): string => `+91${tenDigits}`;

function apiError(error: unknown, label: string): ApiError {
  if (!(error instanceof ApiError)) {
    throw new Error(`${label}: expected the app's ApiError, got ${String(error)}`);
  }
  return error;
}

/**
 * A call a CLOSED rider must still be allowed to make (the closed-account
 * screen offers them). Only the throttle may refuse it: the per-rider budgets
 * (three exports an hour, five SOS presses a minute) are keyed on the rider,
 * not on the bearer — a refreshed access token does not hand out a new one —
 * so the steps above may already have spent them, and a 429 there is the
 * throttle answering. What must never happen is the closure being the reason
 * (a 403 or a 401): that is the defect this step exists to catch.
 */
async function closedRiderMay<T>(what: string, call: () => Promise<T>): Promise<T | "throttled"> {
  try {
    return await call();
  } catch (error) {
    const refused = apiError(error, what);
    if (refused.status === 429) return "throttled";
    throw refused;
  }
}

beforeAll(async () => {
  S.db = connect(cfg.databaseUrl);
  S.before = await tableCounts(S.db);
  S.admin = await createAdmin(S.db, S.scratch, cfg.apiUrl);
  S.kitchen = await seedKitchen(S.db, S.scratch, PICKUP, "story");
  S.buyer = await seedBuyer(S.db, S.scratch, DROP);
  S.orders.a = await seedOrder(S.db, S.scratch, { buyer: S.buyer, kitchen: S.kitchen, total: 300, method: "wallet" });
  S.orders.b = await seedOrder(S.db, S.scratch, { buyer: S.buyer, kitchen: S.kitchen, total: COD_TOTAL, method: "cod" });
  S.orders.c = await seedOrder(S.db, S.scratch, { buyer: S.buyer, kitchen: S.kitchen, total: 400, method: "wallet" });
  const zone = await S.admin.ok<{ id: string }>("POST", "/admin/riders/zones", {
    name: "Contract Zone",
    city: "Chandigarh",
    centerLat: PICKUP.lat,
    centerLng: PICKUP.lng,
    radiusKm: 6,
  });
  S.zoneId = zone.id;
  S.scratch.track("DeliveryZone", zone.id);
}, 90_000);

afterAll(async () => {
  removeScratchImages();
  if (!S.db) return;
  if (!S.cleaned) await removeEverything().catch(() => undefined);
  await S.db.$disconnect();
}, 60_000);

/** Deletes everything the run made and returns what is left over compared with before it began. */
async function removeEverything(): Promise<string[]> {
  // The server writes some rows after it has answered (notifications, audit
  // rows). Give those a moment to land so they are found rather than leaked.
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const phones = [e164(cfg.riderPhone), ...(process.env.CONTRACT_SELLER_PHONE ? [e164(process.env.CONTRACT_SELLER_PHONE)] : [])];
  // The one-time-code rows are keyed by the number, not by a foreign key, so cleanup cannot find them by walking
  // from the user. (The Prisma model is `OtpChallenge`; its table is `PhoneOtp` and its column `phone`.)
  // The users for those numbers, even if a step failed before it could register them.
  const byPhone = await S.db.user.findMany({ where: { phone: { in: phones } }, select: { id: true } });
  byPhone.forEach((u: { id: string }) => S.scratch.track("User", u.id));
  const otps = await S.db.$queryRawUnsafe<{ id: string }[]>(
    `SELECT id FROM "PhoneOtp" WHERE phone IN (${phones.map((p) => `'${p}'`).join(",")})`,
  );
  otps.forEach((o) => S.scratch.track("PhoneOtp", o.id));

  await cleanup(S.db, S.scratch.roots());
  S.cleaned = true;

  // A row written by a late fire-and-forget after the sweep would show up as a leak; sweep once more.
  let leaks = diffCounts(S.before, await tableCounts(S.db));
  if (leaks.length > 0) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    leaks = diffCounts(S.before, await tableCounts(S.db));
  }
  return leaks;
}

// ---------------------------------------------------------------------
// 0. The server
// ---------------------------------------------------------------------
describe("the rider app against the real server", () => {
  step("the API answers its liveness and database probes (the app's offline classifier depends on /health/db)", async () => {
    const live = await rawFetch(`${cfg.origin}/health`);
    expect(live.status).toBe(200);
    const db = await rawFetch(`${cfg.origin}/health/db`);
    expect(db.status).toBe(200);
    expect(await db.json()).toEqual(expect.objectContaining({ status: "ok", database: "connected" }));
  });

  step("the rider's number has never signed up (the story starts as a new rider)", async () => {
    expect(looksLikeIndianMobile(cfg.riderPhone)).toBe(true);
    const existing = await S.db.user.findFirst({ where: { phone: { in: [e164(cfg.riderPhone), cfg.riderPhone] } } });
    if (existing) {
      throw new Error(
        `${cfg.riderPhone} already has an account (${existing.id}). The run creates this number as a new rider and would ` +
          "otherwise sign in as somebody else's account; pick a number that has never signed up.",
      );
    }
  });

  // -------------------------------------------------------------------
  // 1. A seller's number cannot ride (login.tsx branches on the 409)
  // -------------------------------------------------------------------
  if (process.env.CONTRACT_SELLER_PHONE) {
    step("a number that already belongs to a HomeKrafter is refused enrolment with a 409 (the branch login.tsx keys on)", async () => {
      const phone = process.env.CONTRACT_SELLER_PHONE as string;
      const user = await S.db.user.create({
        data: { name: "Contract Seller", phone: e164(phone), email: `contract-seller-${Date.now()}@example.test`, role: "seller", referralCode: `REF${Date.now().toString(36).toUpperCase()}S` },
      });
      S.scratch.track("User", user.id);

      await requestOtp(phone);
      const result = await verifyOtp(phone, cfg.otpCode);
      expectShape(result, shapes.authResult, "POST /auth/otp/verify (existing seller)");
      expect(result.user.role).toBe("seller");
      await persist(result);

      const error = apiError(await refusal("POST /rider-enrolment for a seller", () => enrolRider()), "enrolRider");
      expect(error.status).toBe(409);
      expect(error.message.length).toBeGreaterThan(10);

      // login.tsx then signs the seller back out; that is the real logout route.
      await logoutSession();
      expect(getSession()).toBeNull();
    });
  }

  // -------------------------------------------------------------------
  // 2. Sign up as a new rider (login.tsx)
  // -------------------------------------------------------------------
  step("requesting a code answers { message } (POST /auth/otp/request)", async () => {
    const res = await requestOtp(cfg.riderPhone);
    expect(typeof res.message).toBe("string");
    expect(res.message.length).toBeGreaterThan(0);
  });

  step("a wrong code is refused with a sentence, not a silent success", async () => {
    const error = apiError(await refusal("verify with a wrong code", () => verifyOtp(cfg.riderPhone, "000000")), "verifyOtp");
    expect([400, 401]).toContain(error.status);
    expect(error.message.length).toBeGreaterThan(5);
    expect(getSession()).toBeNull();
  });

  step("the right code signs a brand-new phone up as a consumer and returns tokens and a user", async () => {
    await requestOtp(cfg.riderPhone);
    const result = await verifyOtp(cfg.riderPhone, cfg.otpCode);
    expectShape(result, shapes.authResult, "POST /auth/otp/verify (new phone)");
    expect(result.user.role).toBe("consumer");
    S.riderUserId = result.user.id;
    S.scratch.track("User", result.user.id);
    await persist(result);
    expect(getAccessToken()).toBe(result.accessToken);
    expect(getSession()?.user.id).toBe(result.user.id);
    S.tokenAtEnrol = result.accessToken;
  });

  step("POST /rider-enrolment re-issues tokens carrying the rider role, and repeating it is harmless", async () => {
    const result = await enrolRider();
    expectShape(result, shapes.authResult, "POST /rider-enrolment");
    expect(result.user.role).toBe("rider");
    expect(result.user.id).toBe(S.riderUserId);
    expect(result.accessToken).not.toBe(S.tokenAtEnrol);
    await persist(result);
    expect(getSession()?.user.role).toBe("rider");

    const again = await enrolRider();
    expectShape(again, shapes.authResult, "POST /rider-enrolment (second time)");
    expect(again.user.role).toBe("rider");
    await persist(again);
  });

  // -------------------------------------------------------------------
  // 3. Onboarding (app/(onboarding)/*)
  // -------------------------------------------------------------------
  step("GET /rider/me for a new rider: applied, no consents, no documents, and the app's own logic says 'consents' is the first step", async () => {
    const me = await getMe();
    expectShape(me, shapes.riderMe, "GET /rider/me (new rider)");
    S.riderId = me.id;
    expect(me.status).toBe("applied");
    expect(me.consents).toEqual({});
    expect(me.documents).toEqual([]);
    expect(me.cash).toEqual(expect.objectContaining({ balance: 0, settlementMode: expect.any(String) }));
    expect(me.isOnline).toBe(false);
    expect(firstIncompleteStep(me)).toBe("consents");
  });

  step("GET /rider/legal has the seven fields, parses through the app's own validator, and its links are ones the app will open", async () => {
    const legal = await getRiderLegal();
    expectShape(legal, shapes.riderLegal, "GET /rider/legal");
    // The document links must be ones the app agrees to open (https only).
    expect(isHttpsUrl(legal.agreementUrl)).toBe(true);
    expect(isHttpsUrl(legal.privacyUrl)).toBe(true);
    expect(legal.agreementUrl.endsWith("/rider/terms")).toBe(true);
    expect(legal.privacyUrl.endsWith("/rider/privacy")).toBe(true);
    expect(legal.emergencyPhone).toBe("112");
    // Nothing has set rider.supportPhone, so the app must be told "no number" and hide its call button.
    expect(legal.supportPhone).toBeNull();
    S.legal = legal;
  });

  step("the consent step: the app's own request builder, sent as it builds it, records the server's versions and the app recognises them on resume", async () => {
    const me = await getMe();
    // What the consent screen shows on first open: nothing ticked.
    expect(initialConsentChecks(me.consents, S.legal)).toEqual({ agreement: false, privacy: false, location: false, bgv: false });

    const checks = { agreement: true, privacy: true, location: true, bgv: true };
    expect(allConsentsChecked(checks)).toBe(true);
    const request = buildConsentsRequest(S.legal, checks);
    const updated = await submitConsents(request);
    expectShape(updated, shapes.riderMe, "POST /rider/me/consents");

    expect(updated.consents.agreementVersion).toBe(S.legal.agreementVersion);
    expect(updated.consents.privacyVersion).toBe(S.legal.privacyVersion);
    for (const key of ["agreementAcceptedAt", "privacyAcceptedAt", "locationConsentAt", "bgvConsentAt"] as const) {
      expect(typeof updated.consents[key]).toBe("string");
    }
    // A rider who quits and reopens the app must find all four ticked.
    expect(initialConsentChecks(updated.consents, S.legal)).toEqual({ agreement: true, privacy: true, location: true, bgv: true });
    expect(firstIncompleteStep(updated)).toBe("personal");
  });

  step("a stale document version is refused with a sentence and records nothing (an app shipped before the wording changed)", async () => {
    const before = await getMe();
    const error = apiError(
      await refusal("consents with an old version", () =>
        submitConsents({ agreementVersion: "draft-2026-09-14", privacyVersion: S.legal.privacyVersion, location: true, bgv: true }),
      ),
      "submitConsents",
    );
    expect(error.status).toBe(400);
    expect(error.message).toMatch(/changed|update|reopen/i);
    const after = await getMe();
    expect(after.consents).toEqual(before.consents);
  });

  step("GET /rider/zones lists the zone the operator created, with the fields the zone step reads", async () => {
    const zones = await getZones();
    expectShape(zones, t.arrayOf(shapes.riderZone), "GET /rider/zones");
    const mine = zones.find((z) => z.id === S.zoneId);
    expect(mine).toEqual(expect.objectContaining({ name: "Contract Zone", city: "Chandigarh", radiusKm: 6 }));
  });

  step("the personal, emergency, vehicle, identity, bank and kit steps save as the screens send them, and the server echoes them back under the same names", async () => {
    // Exactly the payloads app/(onboarding)/*.tsx build (undefined keys are dropped by JSON).
    const personal = {
      fullName: "Contract Rider",
      dateOfBirth: "2000-01-01",
      gender: "female",
      email: `contract-rider-${Date.now()}@example.test`,
      homeLine1: "221B, Sector 34",
      homeLine2: "Near the park",
      homeCity: "Chandigarh",
      homePincode: "160034",
      languages: ["Hindi", "English"],
    };
    let me = await updateApplication(personal);
    expectShape(me, shapes.riderMe, "PUT /rider/me/application (personal)");
    expectEcho("PUT /rider/me/application (personal)", me, personal);

    const emergency = { emergencyName: "Contract Sibling", emergencyRelation: "Sibling", emergencyPhone: "9988776655" };
    me = await updateApplication(emergency);
    // The server stores the number in international form; the emergency screen's own comparison
    // (`normalizePhone`) reads both, which is what makes that safe.
    expectEcho("PUT /rider/me/application (emergency)", me, emergency, { emergencyPhone: (v: string) => `+91${v}` });
    expect(normalizePhone(me.emergencyPhone as string)).toBe(emergency.emergencyPhone);

    const vehicle = { vehicleType: "motorcycle" as VehicleType, vehicleNumber: "CH01AB1234", dlNumber: "CH0120200001234", dlExpiry: "2036-05-20" };
    me = await updateApplication(vehicle);
    expectEcho("PUT /rider/me/application (vehicle)", me, vehicle);

    const identity = { aadhaarLast4: "1234", panNumber: "ABCDE1234F" };
    me = await updateApplication(identity);
    expectEcho("PUT /rider/me/application (identity)", me, identity);

    const bank = { bankAccountName: "Contract Rider", bankAccountNumber: "123456789012", bankIfsc: "HDFC0001234" };
    me = await updateApplication(bank);
    expectEcho("PUT /rider/me/application (bank)", me, bank);
    me = await updateApplication({ upiId: "contract.rider@upi" });
    expect(me.upiId).toBe("contract.rider@upi");

    me = await updateApplication({ tshirtSize: "M" });
    expect(me.tshirtSize).toBe("M");
    me = await updateApplication({ homeZoneId: S.zoneId });
    expect(me.homeZoneId).toBe(S.zoneId);

    // A partial save must not disturb what an earlier screen saved.
    expect(me).toEqual(expect.objectContaining({ fullName: personal.fullName, vehicleType: "motorcycle", aadhaarLast4: "1234" }));
    // No document yet, so everything a motorcycle owes is still missing.
    expect(incompleteSteps(me)).toContain("documents");
  });

  step("a 12-digit Aadhaar number is refused with the sentence the identity screen mirrors (only the last 4 digits ever leave the phone)", async () => {
    const error = apiError(await refusal("full Aadhaar", () => updateApplication({ aadhaarLast4: "123412341234" })), "updateApplication");
    expect(error.status).toBe(400);
    expect(error.message).toMatch(/last 4/i);
    expect((await getMe()).aadhaarLast4).toBe("1234");
  });

  step(
    "the app's form validators are never STRICTER than the server: anything the server accepts, the app lets a rider type (a stricter client is a dead button)",
    async () => {
      const original = await getMe();
      const ownPhone = getSession()?.user.phone;
      expect(ownPhone).toBe(e164(cfg.riderPhone));

      interface Case {
        field: keyof RiderApplicationFields;
        values: string[];
        /** What the app's screen requires before it enables Continue. */
        clientAllows: (value: string) => boolean;
        /** What the screen actually sends once it does. */
        send: (value: string) => string;
      }
      const cases: Case[] = [
        {
          field: "panNumber",
          values: ["ABCDE1234F", "abcde1234f", " ABCDE1234F ", "ABCDE 1234F", "ABCDE1234", "1BCDE1234F", "AAAAA0000A"],
          clientAllows: isValidPan,
          send: (v) => v.trim().toUpperCase(),
        },
        {
          field: "bankIfsc",
          values: ["HDFC0001234", "hdfc0001234", "SBIN0ABC123", "HDFC1001234", "HDFC000123", "HDFC 0001234"],
          clientAllows: isValidIfsc,
          send: (v) => v.trim().toUpperCase(),
        },
        {
          field: "vehicleNumber",
          values: ["CH01AB1234", "ch 01 ab 1234", "PB65AB1234", "HR26DK8337", "DL1CAB1234", "MH12A1234", "UP16AB123", "22BH1234AA", "CH-01-AB-1234"],
          clientAllows: isValidVehicleNumber,
          send: normalizeVehicleNumber,
        },
        {
          field: "homePincode",
          values: ["160034", "110001", "000000", "16003", "1600345", "16 0034"],
          clientAllows: isValidPincode,
          send: (v) => v.trim(),
        },
        {
          field: "emergencyPhone",
          values: [
            "9988776655",
            "+919988776655",
            "+91 99887 76655",
            "99887 76655",
            "91 9988776655",
            "09988776655",
            "919988776655",
            "9988-776655",
            "0091 9988776655",
            "5988776655",
            "99887766",
            // More ways a rider writes the same number: the 0 after the country code, a landline in its STD form, brackets.
            "+91 09988776655",
            "91 09988776655",
            "0172 2700000",
            "(0172) 270-0000",
            // Neither side takes these: a digit dropped, or a national number that cannot start with 0.
            "0988776655",
            "+91 99887 7665",
            // The rider's own number, however it is typed: the server refuses it, and so must the app.
            cfg.riderPhone,
            e164(cfg.riderPhone),
            `+91 ${cfg.riderPhone.slice(0, 5)} ${cfg.riderPhone.slice(5)}`,
            `0${cfg.riderPhone}`,
            `0091 ${cfg.riderPhone}`,
          ],
          clientAllows: (v) => looksLikeIndianMobile(v) && isDistinctFromOwnPhone(v, ownPhone),
          send: (v) => v.trim(),
        },
      ];

      const deadButtons: string[] = [];
      const clientLooser: string[] = [];
      // A registry, not a shrug: each entry is a disagreement found here, with the reason it is known and left.
      // A NEW dead button fails the step; so does an entry that no longer disagrees (delete it when it is fixed).
      // Empty since `auth/phone.ts` learned the 0 / 0091 prefixes and the landline shape the server takes (mismatch 6).
      const KNOWN_STRICTER: Record<string, string> = {};
      try {
        for (const c of cases) {
          for (const value of c.values) {
            const allowed = c.clientAllows(value);
            const sent = allowed ? c.send(value) : value;
            let accepted = true;
            try {
              await updateApplication({ [c.field]: sent });
            } catch (error) {
              const e = apiError(error, `updateApplication(${c.field})`);
              if (e.status !== 400) throw e;
              accepted = false;
            }
            if (accepted && !allowed) deadButtons.push(`${c.field}: ${JSON.stringify(value)}`);
            if (!accepted && allowed) clientLooser.push(`${c.field}: the app allows ${JSON.stringify(value)}, the server refuses it (a clear 400)`);
          }
        }

        // The age rule, on both sides, well away from the birthday boundary.
        const now = new Date();
        for (const years of [17, 19]) {
          const dob = `${now.getFullYear() - years}-01-01`;
          // Same rule, computed against the same clock: a rider under 18 is refused by both, a rider of 19 accepted by both.
          const clientAllows = isAdult(dob, now);
          let accepted = true;
          try {
            await updateApplication({ dateOfBirth: dob });
          } catch (error) {
            const e = apiError(error, "updateApplication(dateOfBirth)");
            if (e.status !== 400) throw e;
            accepted = false;
          }
          if (accepted && !clientAllows) deadButtons.push(`dateOfBirth: ${JSON.stringify(dob)}`);
          if (!accepted && clientAllows) clientLooser.push(`dateOfBirth: ${JSON.stringify(dob)}`);
        }
      } finally {
        // Put back exactly what the story saved earlier.
        await updateApplication({
          panNumber: original.panNumber,
          bankIfsc: original.bankIfsc,
          vehicleNumber: original.vehicleNumber,
          homePincode: original.homePincode,
          emergencyPhone: original.emergencyPhone,
          dateOfBirth: original.dateOfBirth,
        });
      }
      // What the app allows and the server refuses costs one request and a clear sentence (clientLooser: fine,
      // and printed for the record); what the server accepts and the app blocks strands somebody at a dead button.
      const unexpected = deadButtons.filter((d) => !(d in KNOWN_STRICTER));
      const stale = Object.keys(KNOWN_STRICTER).filter((k) => !deadButtons.includes(k));
      expect({ unexpectedDeadButtons: unexpected, staleRegistryEntries: stale }).toEqual({
        unexpectedDeadButtons: [],
        staleRegistryEntries: [],
      });
      if (clientLooser.length) process.stdout.write(`[contract] client looser than server (allowed): ${clientLooser.join("; ")}\n`);
    },
    { fatal: false },
  );

  step("the documents a vehicle owes are the same list on both sides, for all four vehicle types", async () => {
    const types: VehicleType[] = ["bicycle", "ev_bike", "scooter", "motorcycle"];
    for (const vehicleType of types) {
      const me = await updateApplication({ vehicleType });
      // Nothing uploaded yet, so the server's missing list IS the server's required list.
      expect([...me.missingDocuments].sort()).toEqual([...requiredDocuments(vehicleType)].sort());
    }
    // Leave the story on a motorcycle: the most documents and the most fields.
    const me = await updateApplication({ vehicleType: "motorcycle" });
    expect(me.missingDocuments).toHaveLength(10);
  });

  const REQUIRED: RiderDocumentKind[] = [
    "selfie",
    "aadhaar_front",
    "aadhaar_back",
    "pan",
    "bank_proof",
    "dl_front",
    "dl_back",
    "vehicle_rc",
    "vehicle_insurance",
    "vehicle_photo",
  ];

  step("submitting with documents missing is refused with a sentence naming what is missing (the review screen shows it verbatim)", async () => {
    // Half the documents first, as a rider who uploads as they go.
    for (const kind of REQUIRED.slice(0, 5)) {
      const asset = kind === "pan" ? await pngAsset(kind, "#446688") : await jpegAsset(kind, "#8a6a16");
      const result = await uploadDocument(kind, asset, { onProgress: () => undefined });
      expectShape(result, shapes.uploadedDocument, `POST /rider/documents/${kind}`);
      expect(result.kind).toBe(kind);
      expect(result.status).toBe("pending");
    }
    const error = apiError(await refusal("submit with documents missing", () => submitApplication()), "submitApplication");
    expect(error.status).toBe(400);
    expect(error.message).toMatch(/driving licence|vehicle/i);
    // The review screen also reads `err.missing` when it is set; what the server sends today is a joined sentence
    // (see the report). The screen's fallback shows `err.message`, which is what this asserts is useful.
  });

  step("every remaining document uploads, answers { kind, status, uploadedAt }, and the app then sees nothing missing and 'review' as the next step", async () => {
    for (const kind of REQUIRED.slice(5)) {
      const result = await uploadDocument(kind, await jpegAsset(kind, "#8a6a16"));
      expectShape(result, shapes.uploadedDocument, `POST /rider/documents/${kind}`);
      expect(result.kind).toBe(kind);
    }
    const me = await getMe();
    expectShape(me, shapes.riderMe, "GET /rider/me (all documents uploaded)");
    expect(me.documents.map((d) => d.kind).sort()).toEqual([...REQUIRED].sort());
    expect(me.missingDocuments).toEqual([]);
    expect(firstIncompleteStep(me)).toBe("review");
  });

  step("a document the rider may not upload, and a file that is not an image, are refused with sentences", async () => {
    const forbidden = apiError(
      // The server's enum has `police_verification`; the app's `RiderDocumentKind` deliberately does not (nothing can upload
      // or be sent one) — so the refusal is proven by sending the kind the type no longer allows, through a cast.
      await refusal("police_verification self-upload", async () =>
        uploadDocument("police_verification" as RiderDocumentKind, await jpegAsset("police", "#000000")),
      ),
      "uploadDocument",
    );
    expect(forbidden.status).toBe(400);
    expect(forbidden.message).toMatch(/police_verification|not a document/i);

    const notAnImage = apiError(
      await refusal("upload of a text file named .jpg", async () => {
        const file = scratchFile("not-an-image.jpg", "this is not an image");
        return uploadDocument("selfie", { uri: `file://${file}`, name: "selfie.jpg", type: "image/jpeg" });
      }),
      "uploadDocument",
    );
    expect(notAnImage.status).toBe(415);
    expect(notAnImage.message).toMatch(/image|JPEG|PNG/i);
  });

  step("the operator rejects one document with a reason: the rider sees it as a string `note`, and a re-upload puts it back to pending with no note", async () => {
    await S.admin.ok("PATCH", `/admin/riders/${S.riderId}/documents/selfie`, { status: "rejected", note: "Please retake this in daylight." });
    let me = await getMe();
    expectShape(me, shapes.riderMe, "GET /rider/me (document rejected)");
    const selfie = me.documents.find((d) => d.kind === "selfie");
    expect(selfie).toEqual(expect.objectContaining({ status: "rejected", note: "Please retake this in daylight." }));

    const reuploaded = await uploadDocument("selfie", await jpegAsset("selfie2", "#336699"));
    expect(reuploaded.status).toBe("pending");
    me = await getMe();
    const after = me.documents.find((d) => d.kind === "selfie");
    expect(after?.status).toBe("pending");
    expect("note" in (after ?? {})).toBe(false);
  });

  step("submit moves the application to under_review, sets submittedAt, and the operator's rejection comes back as status + statusNote", async () => {
    const submitted = await submitApplication();
    expectShape(submitted, shapes.riderMe, "POST /rider/me/submit");
    expect(submitted.status).toBe("under_review");
    expect(typeof submitted.submittedAt).toBe("string");

    await S.admin.ok("POST", `/admin/riders/${S.riderId}/reject`, { reason: "Your PAN photo is unreadable, please resubmit." });
    let me = await getMe();
    expect(me.status).toBe("rejected");
    expect(me.statusNote).toBe("Your PAN photo is unreadable, please resubmit.");

    // A rejected application can be resubmitted, and the old note goes away.
    const again = await submitApplication();
    expect(again.status).toBe("under_review");
    expect("statusNote" in again).toBe(false);
    me = await getMe();
    expect(me.status).toBe("under_review");
  });

  step("the operator approves every document and the rider: the app sees approved + approvedAt", async () => {
    for (const kind of REQUIRED) {
      await S.admin.ok("PATCH", `/admin/riders/${S.riderId}/documents/${kind}`, { status: "approved" });
    }
    await S.admin.ok("POST", `/admin/riders/${S.riderId}/approve`);
    const me = await getMe();
    expectShape(me, shapes.riderMe, "GET /rider/me (approved)");
    expect(me.status).toBe("approved");
    expect(typeof me.approvedAt).toBe("string");
    expect(me.documents.every((d) => d.status === "approved")).toBe(true);
  });

  // -------------------------------------------------------------------
  // 4. On duty
  // -------------------------------------------------------------------
  step("going online without a location fix is refused with a sentence (useDuty prevents it; the server must still say no)", async () => {
    const error = apiError(await refusal("online with no fix", () => setDuty({ online: true })), "setDuty");
    expect(error.status).toBe(400);
    expect(error.message).toMatch(/location/i);
  });

  step("going online with a fix answers { isOnline, onlineSince }", async () => {
    const duty = await setDuty({ online: true, lat: PICKUP.lat, lng: PICKUP.lng });
    expectShape(duty, shapes.dutyResponse, "POST /rider/duty (online)");
    expect(duty.isOnline).toBe(true);
    expect(typeof duty.onlineSince).toBe("string");
    expect((await getMe()).isOnline).toBe(true);
  });

  step("location pings: the app's own drop rules (older than 10 minutes, worse than 100 m) are the server's, and the batch answer is { accepted, total }", async () => {
    const now = Date.now();
    const res = await postLocationPings([
      { lat: PING_SPOT.lat, lng: PING_SPOT.lng, accuracyM: 12, speedMps: 0, recordedAt: new Date(now).toISOString() },
      { lat: PING_SPOT.lat, lng: PING_SPOT.lng, accuracyM: 12, recordedAt: new Date(now - 11 * 60 * 1000).toISOString() },
      { lat: PING_SPOT.lat, lng: PING_SPOT.lng, accuracyM: 500, recordedAt: new Date(now).toISOString() },
    ]);
    expectShape(res, shapes.locationBatch, "POST /rider/location");
    expect(res).toEqual({ accepted: 1, total: 3 });
  });

  // -------------------------------------------------------------------
  // 5. A job offered and declined
  // -------------------------------------------------------------------
  let offerA: DeliveryOfferSummary;

  step("with no job about, GET /rider/jobs/active and GET /rider/offers/current answer an empty body that the app reads as null", async () => {
    expect(await getActiveJob()).toBeNull();
    expect(await getCurrentOffer()).toBeNull();
  });

  step("the operator dispatches order A, the dispatch loop offers it, and the offer has the shape the offer modal reads", async () => {
    const created = await S.admin.ok<{ id: string }[]>("POST", "/admin/deliveries", { orderId: S.orders.a, vendorId: S.kitchen.vendorId });
    S.jobs.a = created[0].id;
    offerA = await waitFor("the dispatch loop to offer job A", async () => (await getCurrentOffer()) ?? undefined);
    expectShape(offerA, shapes.offerSummary, "GET /rider/offers/current");
    expect(offerA.jobId).toBe(S.jobs.a);
    expect(offerA.status).toBe("offered");
    // A wallet order carries no cash to collect.
    expect("codAmount" in offerA).toBe(false);
    expect(offerA.pay).toBeGreaterThan(0);
    // The countdown ring reads expiresAt through the app's own function: a live, sane window.
    const left = remainingSeconds(offerA.expiresAt, Date.now());
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThanOrEqual(46);
    // An offered job is not an active job yet.
    expect(await getActiveJob()).toBeNull();
  });

  step("declining answers { declined: true }, the offer goes away, and the job returns to the pool", async () => {
    const res = await declineOffer(offerA.id);
    expectShape(res, shapes.declineResponse, "POST /rider/offers/:id/decline");
    expect(await getCurrentOffer()).toBeNull();
    const job = await S.db.deliveryJob.findUniqueOrThrow({ where: { id: S.jobs.a } });
    expect(job.status).toBe("unassigned");
  });

  // -------------------------------------------------------------------
  // 6. A cash-on-delivery job, start to finish
  // -------------------------------------------------------------------
  step("the operator dispatches the cash order; the offer shows the cash to collect; accepting hands back the active job with the kitchen's pickup details", async () => {
    const created = await S.admin.ok<{ id: string }[]>("POST", "/admin/deliveries", { orderId: S.orders.b, vendorId: S.kitchen.vendorId });
    S.jobs.b = created[0].id;
    const offer = await waitFor("the dispatch loop to offer job B", async () => {
      const o = await getCurrentOffer();
      return o && o.jobId === S.jobs.b ? o : undefined;
    });
    expectShape(offer, shapes.offerSummary, "GET /rider/offers/current (cash job)");
    expect(offer.codAmount).toBe(COD_TOTAL);

    const job = await acceptOffer(offer.id);
    expectShape(job, shapes.activeJob, "POST /rider/offers/:id/accept");
    expect(job.id).toBe(S.jobs.b);
    expect(job.status).toBe("accepted");
    expect(job.codAmount).toBe(COD_TOTAL);
    S.jobNumberB = job.jobNumber;
    // Accepted: the kitchen's pickup is shown, the buyer's door is not, and the OTP is never sent (D13/D14).
    expect(job.pickup).toEqual(expect.objectContaining({ vendorName: expect.any(String), addressLine1: "H.No. 7, Sector 34", phone: "9000000001" }));
    expect(job.drop).toBeUndefined();
    assertNoKeys(job, ["deliveryOtp", "otp"], "GET active job");
    expect(primaryActionFor(job.status, { hasPickupProof: false, hasDropProof: false })).toBe("arrive_pickup");

    const active = await getActiveJob();
    expectShape(active, shapes.activeJob, "GET /rider/jobs/active");
    expect(active?.id).toBe(S.jobs.b);

    // While on a job the app tags each ping with it (`location/currentJob.ts`); the server must take it.
    const ping = await postLocationPings([{ lat: PICKUP.lat, lng: PICKUP.lng, accuracyM: 8, speedMps: 4.2, recordedAt: new Date().toISOString(), jobId: S.jobs.b }]);
    expect(ping).toEqual({ accepted: 1, total: 1 });
    const stored = await S.db.riderLocationPing.findFirst({ where: { riderId: S.riderId, jobId: S.jobs.b } });
    expect(stored).not.toBeNull();
  });

  step("while a job is in flight the server refuses to let the rider go offline, or ask to close the account, and says why", async () => {
    const offline = apiError(await refusal("go offline mid-delivery", () => setDuty({ online: false })), "setDuty");
    expect(offline.status).toBe(409);
    expect(offline.message.length).toBeGreaterThan(10);

    const deletion = apiError(await refusal("deletion request mid-delivery", () => requestDeletion("leaving")), "requestDeletion");
    expect(deletion.status).toBe(409);
    expect(deletion.message).toMatch(/deliver|job|progress/i);
  });

  step("arriving at the kitchen from far away is refused with the distance; from the kitchen it moves the job to at_pickup", async () => {
    const tooFar = apiError(await refusal("arrive from Zirakpur", () => arrivedPickup(S.jobs.b, FAR_AWAY)), "arrivedPickup");
    expect(tooFar.status).toBe(400);
    expect(tooFar.message).toMatch(/km|m from the kitchen/);

    const job = await arrivedPickup(S.jobs.b, PICKUP);
    expectShape(job, shapes.activeJob, "POST /rider/jobs/:id/arrived-pickup");
    expect(job.status).toBe("at_pickup");
    expect(typeof job.arrivedPickupAt).toBe("string");
    expect(primaryActionFor(job.status, { hasPickupProof: false, hasDropProof: false })).toBe("pickup_photo");
  });

  step("picking up needs the pickup photo first; the photo answers { stage, url }; then the job is picked_up and the buyer's door appears", async () => {
    const early = apiError(await refusal("picked-up without a photo", () => confirmPickedUp(S.jobs.b)), "confirmPickedUp");
    expect(early.status).toBe(400);
    expect(early.message).toMatch(/photo/i);

    const proof = await uploadJobProof(S.jobs.b, "pickup_rider", await jpegAsset("pickup-b", "#aa5533"), PICKUP);
    expectShape(proof, shapes.uploadedJobProof, "POST /rider/jobs/:id/pickup-photo");
    expect(proof.stage).toBe("pickup_rider");
    expect(primaryActionFor("at_pickup", { hasPickupProof: true, hasDropProof: false })).toBe("confirm_picked_up");

    const job = await confirmPickedUp(S.jobs.b);
    expectShape(job, shapes.activeJob, "POST /rider/jobs/:id/picked-up");
    expect(job.status).toBe("picked_up");
    expect(typeof job.pickedUpAt).toBe("string");
    // Picked up: the pickup block is gone (D13) and the drop block is there, with a first name only.
    expect(job.pickup).toBeUndefined();
    expect(job.drop).toEqual(
      expect.objectContaining({ recipientFirstName: "Priya", addressLine1: "H.No. 42, Sector 35-B", city: "Chandigarh", pincode: "160035", phone: "9123456789" }),
    );
    assertNoKeys(job, ["deliveryOtp", "otp"], "picked-up job");
    expect(job.pay).toBeGreaterThan(0);
    S.payB = job.pay as number;
    expect(primaryActionFor(job.status, { hasPickupProof: false, hasDropProof: false })).toBe("arrive_drop");
  });

  step("arriving at the drop from far away is refused; from the door it moves the job to at_drop", async () => {
    const tooFar = apiError(await refusal("arrive at drop from Zirakpur", () => arrivedDrop(S.jobs.b, FAR_AWAY)), "arrivedDrop");
    expect(tooFar.status).toBe(400);
    expect(tooFar.message).toMatch(/drop address|km|m from/i);

    const job = await arrivedDrop(S.jobs.b, DROP);
    expectShape(job, shapes.activeJob, "POST /rider/jobs/:id/arrived-drop");
    expect(job.status).toBe("at_drop");
    expect(primaryActionFor(job.status, { hasPickupProof: false, hasDropProof: false })).toBe("drop_photo");
  });

  step("delivering needs the drop photo, refuses a wrong code with the attempts left, and accepts the buyer's code read from the database (the app is never sent it)", async () => {
    const noPhoto = apiError(await refusal("deliver without a drop photo", () => deliverJob(S.jobs.b, { otp: "0000", cashCollected: true })), "deliverJob");
    expect(noPhoto.status).toBe(400);
    expect(noPhoto.message).toMatch(/photo/i);

    const proof = await uploadJobProof(S.jobs.b, "drop", await jpegAsset("drop-b", "#33aa55"), DROP);
    expectShape(proof, shapes.uploadedJobProof, "POST /rider/jobs/:id/drop-photo");
    expect(proof.stage).toBe("drop");
    expect(primaryActionFor("at_drop", { hasPickupProof: false, hasDropProof: true })).toBe("deliver");

    const row = await S.db.deliveryJob.findUniqueOrThrow({ where: { id: S.jobs.b } });
    const otp = row.deliveryOtp as string;
    expect(otp).toMatch(/^\d{4}$/);
    const wrong = otp === "0000" ? "1111" : "0000";

    const mismatch = apiError(await refusal("deliver with a wrong code", () => deliverJob(S.jobs.b, { otp: wrong, cashCollected: true })), "deliverJob");
    expect(mismatch.status).toBe(400);
    expect(mismatch.message).toMatch(/doesn't match/i);
    expect(mismatch.message).toMatch(/4 attempts left/);

    const result = await deliverJob(S.jobs.b, { otp, cashCollected: true });
    // The server answers an empty 200 here (the job has left the active set), which the app's type calls `null`.
    expect(result).toBeNull();

    const done = await S.db.deliveryJob.findUniqueOrThrow({ where: { id: S.jobs.b } });
    expect(done.status).toBe("delivered");
    expect(await getActiveJob()).toBeNull();
  });

  step("history lists the delivered job with its cash and pay, and never the declined one", async () => {
    const page = await getJobHistory(1);
    expectShape(page, shapes.jobHistoryPage, "GET /rider/jobs");
    const row = page.items.find((i) => i.id === S.jobs.b);
    expect(row).toEqual(
      expect.objectContaining({ status: "delivered", jobNumber: S.jobNumberB, codAmount: COD_TOTAL, pickupArea: expect.any(String), dropArea: expect.any(String) }),
    );
    expect(typeof row?.deliveredAt).toBe("string");
    // Area labels only, never a street or a phone (D13).
    assertNoKeys(page, ["addressLine1", "line1", "phone", "deliveryOtp", "recipientFirstName"], "GET /rider/jobs");
    expect(page.items.find((i) => i.id === S.jobs.a)).toBeUndefined();
    // Past the end is an empty page with the same total, not an error.
    const beyond = await getJobHistory(2);
    expectShape(beyond, shapes.jobHistoryPage, "GET /rider/jobs?page=2");
    expect(beyond.items).toEqual([]);
    expect(beyond.total).toBe(page.total);
  });

  step("earnings for the current week include the delivery, and the app's own grouping puts it under today", async () => {
    const now = new Date();
    const { from, to } = currentWeekRange(now);
    const summary = await getEarnings(from, to);
    expectShape(summary, shapes.earningsSummary, "GET /rider/earnings");
    expect(summary?.totals.jobCount).toBe(1);
    expect(summary?.totals.totalEarnings).toBeCloseTo(S.payB, 2);
    expect(summary?.jobs[0].jobNumber).toBe(S.jobNumberB);
    expect(summary?.payouts).toEqual([]);

    const grouped = groupEarnings(summary?.jobs ?? [], now);
    expect(grouped.today).toHaveLength(1);
    expect(grouped.todayTotal).toBeCloseTo(S.payB, 2);
    expect(grouped.weekTotal).toBeCloseTo(S.payB, 2);
  });

  step("a delivery made on the LAST day of the week is still inside the range the app asks for (the app sends calendar dates)", async () => {
    // Fixed dates, worked out by hand: Sunday 20 Sep 2026, 15:00 IST = 09:30 UTC, in the week Monday 14 – Sunday 20 Sep.
    const sundayAfternoon = new Date("2026-09-20T09:30:00.000Z");
    const original = (await S.db.deliveryJob.findUniqueOrThrow({ where: { id: S.jobs.b } })).deliveredAt as Date;
    await S.db.deliveryJob.update({ where: { id: S.jobs.b }, data: { deliveredAt: sundayAfternoon } });
    try {
      const range = currentWeekRange(new Date(2026, 8, 20, 15, 0, 0));
      expect(range).toEqual({ from: "2026-09-14", to: "2026-09-20" });
      const summary = await getEarnings(range.from, range.to);
      expect(summary?.totals.jobCount).toBe(1);
      // And the day before the week starts must not leak in.
      const previous = await getEarnings("2026-09-07", "2026-09-13");
      expect(previous?.totals.jobCount).toBe(0);
    } finally {
      await S.db.deliveryJob.update({ where: { id: S.jobs.b }, data: { deliveredAt: original } });
    }
  });

  step("GET /rider/me after the delivery: one delivered, and the cash on hand is exactly the order's total", async () => {
    const me = await getMe();
    expectShape(me, shapes.riderMe, "GET /rider/me (after delivery)");
    expect(me.deliveredCount).toBe(1);
    expect(me.cash.balance).toBe(COD_TOTAL);
  });

  // -------------------------------------------------------------------
  // 7. A job that fails at the door
  // -------------------------------------------------------------------
  step("a job the customer never answers: the failed-attempt photo comes first, then the reason, and the job ends failed with the sentence on it", async () => {
    const created = await S.admin.ok<{ id: string }[]>("POST", "/admin/deliveries", { orderId: S.orders.c, vendorId: S.kitchen.vendorId });
    S.jobs.c = created[0].id;
    const offer = await waitFor("the dispatch loop to offer job C", async () => {
      const o = await getCurrentOffer();
      return o && o.jobId === S.jobs.c ? o : undefined;
    });
    await acceptOffer(offer.id);
    await arrivedPickup(S.jobs.c, PICKUP);
    await uploadJobProof(S.jobs.c, "pickup_rider", await jpegAsset("pickup-c", "#aa5533"), PICKUP);
    await confirmPickedUp(S.jobs.c);
    await arrivedDrop(S.jobs.c, DROP);

    const reason = "The customer was not at the address and did not answer the door or the phone.";
    const noPhoto = apiError(await refusal("fail without a photo", () => failJob(S.jobs.c, { reason })), "failJob");
    expect(noPhoto.status).toBe(400);
    expect(noPhoto.message).toMatch(/photo/i);

    const proof = await uploadJobProof(S.jobs.c, "failed_attempt", await jpegAsset("door-c", "#555555"), DROP);
    expectShape(proof, shapes.uploadedJobProof, "POST /rider/jobs/:id/failed-photo");
    expect(proof.stage).toBe("failed_attempt");

    const result = await failJob(S.jobs.c, { reason });
    expect(result).toBeNull();
    const page = await getJobHistory(1);
    expectShape(page, shapes.jobHistoryPage, "GET /rider/jobs (after a failed job)");
    expect(page.items.find((i) => i.id === S.jobs.c)).toEqual(expect.objectContaining({ status: "failed", failureReason: reason }));
    expect(page.total).toBe(2);
    // A failed job earns nothing extra and does not count as delivered.
    expect((await getMe()).deliveredCount).toBe(1);
  });

  // -------------------------------------------------------------------
  // 8. Cash, deposits, settlement mode
  // -------------------------------------------------------------------
  step("the cash tab: the balance, the ledger entry for the delivery, and no company UPI id yet (the app then says 'ask support')", async () => {
    const cash = await getCash();
    expectShape(cash, shapes.cashSummary, "GET /rider/cash");
    expect(cash.balance).toBe(COD_TOTAL);
    expect(cash.pendingDeposits).toEqual([]);
    expect(cash.companyUpiId).toBeNull();
    expect(cash.entries.items).toHaveLength(1);
    expect(cash.entries.items[0]).toEqual(expect.objectContaining({ type: "cod_collected", amount: COD_TOTAL }));
    expect(cash.entries.total).toBe(1);
    expect(cashBarPercent(cash.balance, cash.limit)).toBeGreaterThan(0);
    expect(isValidDepositAmount(COD_TOTAL, cash.balance)).toBe(true);

    // `page` only moves the ledger; the balance and limit are the same on every page.
    const beyond = await getCash(2);
    expectShape(beyond, shapes.cashSummary, "GET /rider/cash?page=2");
    expect(beyond.entries.items).toEqual([]);
    expect(beyond.balance).toBe(cash.balance);
    expect(beyond.limit).toBe(cash.limit);
  });

  step("deposits are pending until an operator verifies them; a repeated UTR and an amount above what is still owed are both refused with sentences", async () => {
    expect(isValidUtr(utrOne)).toBe(true);
    // Part of what is owed, so there is room left for the refusals below to be about the UTR / the amount and nothing else.
    const first = await createDeposit({ amount: 200, utr: utrOne });
    expectShape(first, shapes.depositResult, "POST /rider/cash/deposits");
    expect(first).toEqual(expect.objectContaining({ amount: 200, utr: utrOne, status: "pending" }));

    const duplicate = apiError(await refusal("the same UTR twice", () => createDeposit({ amount: 100, utr: utrOne })), "createDeposit");
    expect(duplicate.status).toBe(409);
    expect(duplicate.message).toMatch(/already been submitted/i);

    // ₹500 owed, ₹200 already waiting: ₹300 can still be deposited, so ₹400 is over.
    const tooMuch = apiError(await refusal("a deposit above what is still owed", () => createDeposit({ amount: 400, utr: utrTwo })), "createDeposit");
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.message).toMatch(/₹300/);
    expect(tooMuch.message).toMatch(/₹200/);

    const second = await createDeposit({ amount: 300, utr: utrTwo });
    expectShape(second, shapes.depositResult, "POST /rider/cash/deposits (second)");
    S.depositIds = [first.id, second.id];

    const cash = await getCash();
    expectShape(cash, shapes.cashSummary, "GET /rider/cash (deposits pending)");
    // The balance does not move until a deposit is verified.
    expect(cash.balance).toBe(COD_TOTAL);
    expect(cash.pendingDeposits.map((d) => d.amount).sort((a, b) => a - b)).toEqual([200, 300]);
    expect(cash.pendingDeposits.map((d) => d.utr).sort()).toEqual([utrOne, utrTwo].sort());
  });

  step("the settlement mode switches both ways and reads back the same on the cash tab and on the rider record", async () => {
    const toDeposit = await setSettlementMode({ mode: "deposit" });
    expectShape(toDeposit, shapes.settlementModeResponse, "PUT /rider/settlement-mode");
    expect(toDeposit.settlementMode).toBe("deposit");
    expect((await getCash()).settlementMode).toBe("deposit");
    expect((await getMe()).cash.settlementMode).toBe("deposit");

    const back = await setSettlementMode({ mode: "deduct_from_payout" });
    expect(back.settlementMode).toBe("deduct_from_payout");
    expect((await getCash()).settlementMode).toBe("deduct_from_payout");
  });

  // -------------------------------------------------------------------
  // 9. SOS
  // -------------------------------------------------------------------
  step("SOS with no fix falls back to the newest location ping; a second press while the first is still open (the window is TEN minutes) is the same alert, flagged duplicate, with better coordinates kept and a stranger's job id dropped", async () => {
    // A ping the server will hold as the "newest" one.
    await postLocationPings([{ lat: PING_SPOT.lat, lng: PING_SPOT.lng, accuracyM: 10, recordedAt: new Date().toISOString() }]);

    const first = await sendSos({});
    expectShape(first, shapes.sosResponse, "POST /rider/sos (no coordinates)");
    expect(first.duplicate).toBe(false);
    expect(first.supportPhone).toBeNull();
    // The number the app offers to dial is the rider's OWN emergency contact (given at onboarding, stored in
    // international form), falling back to the platform's 112 only when there is none; the SOS panel therefore
    // offers 112 as a second button whenever the two differ. `dialPhone` must be able to dial what the server sent.
    expect(first.emergencyContactPhone).toBe("+919988776655");
    expect(telUrl(first.emergencyContactPhone)).toBe("tel:+919988776655");
    S.sosFirstId = first.id;
    let row = await S.db.riderSosEvent.findUniqueOrThrow({ where: { id: first.id } });
    expect(row.lat).toBeCloseTo(PING_SPOT.lat, 5);
    expect(row.lng).toBeCloseTo(PING_SPOT.lng, 5);
    expect(row.status).toBe("open");

    // A jobId that is not this rider's is dropped, never a refusal (a safety report is never refused over an optional field).
    const second = await sendSos({ lat: DROP.lat, lng: DROP.lng, jobId: "cnotthisridersjob00000000" });
    expectShape(second, shapes.sosResponse, "POST /rider/sos (duplicate)");
    expect(second.duplicate).toBe(true);
    expect(second.id).toBe(first.id);
    row = await S.db.riderSosEvent.findUniqueOrThrow({ where: { id: first.id } });
    expect(row.lat).toBeCloseTo(DROP.lat, 5);
    expect(row.lng).toBeCloseTo(DROP.lng, 5);
    expect(row.jobId).toBeNull();
  });

  step("the operator sees the SOS, acknowledges and resolves it, and the next press is a NEW alert (a resolved one no longer counts)", async () => {
    const queue = await S.admin.ok<{ items: { id: string }[] }>("GET", "/admin/sos?status=open");
    expect(queue.items.map((i) => i.id)).toContain(S.sosFirstId);
    await S.admin.ok("POST", `/admin/sos/${S.sosFirstId}/acknowledge`);
    await S.admin.ok("POST", `/admin/sos/${S.sosFirstId}/resolve`, { note: "Spoke to the rider; they are safe." });

    const next = await sendSos({ lat: PICKUP.lat, lng: PICKUP.lng, jobId: S.jobs.b });
    expectShape(next, shapes.sosResponse, "POST /rider/sos (after resolve)");
    expect(next.duplicate).toBe(false);
    expect(next.id).not.toBe(S.sosFirstId);
    // A job that IS this rider's is kept.
    const row = await S.db.riderSosEvent.findUniqueOrThrow({ where: { id: next.id } });
    expect(row.jobId).toBe(S.jobs.b);
  });

  step(
    "pressing SOS again and again ends in a 429 that the app turns into its own sentence (never the throttler's text)",
    async () => {
      if (!cfg.expectThrottles) return;
      let last: ApiError | null = null;
      for (let i = 0; i < 8 && !last; i += 1) {
        try {
          await sendSos({ lat: PICKUP.lat, lng: PICKUP.lng });
        } catch (error) {
          last = apiError(error, "sendSos");
        }
      }
      if (!last) throw new Error("eight SOS presses in a minute never answered 429; the default limit is 5 a minute");
      expect(last.status).toBe(429);
      expect(last.code).toBe("RATE_LIMITED");
      expect(last.message).toMatch(/too many requests/i);
      expect(last.message).not.toMatch(/throttler/i);
    },
    { fatal: false },
  );

  // -------------------------------------------------------------------
  // 10. Support
  // -------------------------------------------------------------------
  step("a rider can raise a ticket in every category the app offers, and each comes back with its category and the rider's message", async () => {
    for (const category of SUPPORT_CATEGORIES) {
      const message = `Contract test message for ${category}.`;
      const ticket = await createTicket({ subject: deriveSubject(category, message), channel: "chat", category, message });
      expectShape(ticket, shapes.supportTicket, `POST /support/tickets (${category})`);
      expect(ticket.category).toBe(category);
      expect(ticket.status).toBe("open");
      expect(ticket.messages).toHaveLength(1);
      expect(ticket.messages[0]).toEqual(expect.objectContaining({ sender: "user", body: message }));
      expect(ticket.subject.length).toBeLessThanOrEqual(200);
    }
  });

  step("the ticket list is newest first with categories; a reply comes back as the whole thread; the desk's answer is sender 'agent'", async () => {
    const list = await listTickets();
    expectShape(list, t.arrayOf(shapes.supportTicket), "GET /support/tickets");
    expect(list).toHaveLength(SUPPORT_CATEGORIES.length);
    expect(new Set(list.map((t) => t.category))).toEqual(new Set(SUPPORT_CATEGORIES));
    const times = list.map((t) => Date.parse(t.updatedAt));
    expect([...times].sort((a, b) => b - a)).toEqual(times);

    const target = list.find((t) => t.category === "cash_deposit");
    expect(target).toBeDefined();
    const id = target!.id;
    const replied = await addTicketMessage(id, "Adding one more detail.");
    expectShape(replied, shapes.supportTicket, "POST /support/tickets/:id/messages");
    expect(replied.messages.map((m) => m.body)).toEqual([expect.any(String), "Adding one more detail."]);
    expect(replied.messages.every((m) => m.sender === "user")).toBe(true);

    await S.admin.ok("POST", `/admin/support/tickets/${id}/messages`, { body: "We have your deposit and are checking it." });
    const thread = await getTicket(id);
    expectShape(thread, shapes.supportTicket, "GET /support/tickets/:id");
    expect(thread.messages).toHaveLength(3);
    expect(thread.messages[2]).toEqual(expect.objectContaining({ sender: "agent", body: "We have your deposit and are checking it." }));
  });

  // -------------------------------------------------------------------
  // 10b. Push (R6a): the device registry
  // -------------------------------------------------------------------
  step(
    "registering a device: PUT answers { registered: true }; the same token again keeps ONE row and refreshes it; unregistering a token the rider does not hold is { removed: false } and touches nothing; a bad body is refused with a sentence that never echoes the token",
    async () => {
      const first = await registerDevice({ token: DEVICE_TOKEN, platform: "android", appVersion: "0.1.0-contract" });
      expectShape(first, shapes.registerDeviceResponse, "PUT /rider/me/device");

      let rows = await S.db.riderDevice.findMany({ where: { riderId: S.riderId } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual(expect.objectContaining({ token: DEVICE_TOKEN, platform: "android", appVersion: "0.1.0-contract" }));
      const seenFirst = (rows[0].lastSeenAt as Date).getTime();

      // The app sends the token again on every cold start once a day; it must land on the same row, not a second.
      await new Promise((resolve) => setTimeout(resolve, 30));
      expectShape(await registerDevice({ token: DEVICE_TOKEN, platform: "android", appVersion: "0.1.1-contract" }), shapes.registerDeviceResponse, "PUT /rider/me/device (again)");
      rows = await S.db.riderDevice.findMany({ where: { riderId: S.riderId } });
      expect(rows).toHaveLength(1);
      expect(rows[0].appVersion).toBe("0.1.1-contract");
      expect((rows[0].lastSeenAt as Date).getTime()).toBeGreaterThan(seenFirst);

      // A token this rider does not hold — never registered by anybody — is not an error and removes nothing.
      const unheld = await unregisterDevice(UNHELD_TOKEN);
      expectShape(unheld, shapes.unregisterDeviceResponse, "POST /rider/me/device/unregister (unheld)");
      expect(unheld.removed).toBe(false);
      expect(await S.db.riderDevice.count({ where: { riderId: S.riderId } })).toBe(1);

      // A bad body is a sentence the app can show, and it must not repeat what was typed: a token is credential-shaped.
      const tooShort = apiError(await refusal("a token that is too short", () => registerDevice({ token: "short", platform: "android" })), "registerDevice");
      expect(tooShort.status).toBe(400);
      expect(tooShort.message.length).toBeGreaterThan(10);
      const withSpace = apiError(
        await refusal("a token with whitespace in it", () => registerDevice({ token: `has a space in it ${TOKEN_MARKER}`, platform: "android" })),
        "registerDevice",
      );
      expect(withSpace.status).toBe(400);
      expect(withSpace.message).not.toContain(TOKEN_MARKER);
      const notAndroid = apiError(
        await refusal("a platform the server does not take", () => registerDevice({ token: `${TOKEN_MARKER}-${"D".repeat(40)}`, platform: "ios" as never })),
        "registerDevice",
      );
      expect(notAndroid.status).toBe(400);
      expect(notAndroid.message).not.toContain(TOKEN_MARKER);
      // ...and refused bodies registered nothing.
      expect(await S.db.riderDevice.count({ where: { riderId: S.riderId } })).toBe(1);
    },
  );

  // -------------------------------------------------------------------
  // 11. The session
  // -------------------------------------------------------------------
  step("an expired access token is refreshed once for many simultaneous requests, and the rotated pair is stored", async () => {
    const userId = S.riderUserId;
    const tokensBefore = await S.db.refreshToken.count({ where: { userId } });
    const refreshBefore = getRefreshToken() as string;

    // What an expired access token looks like to the server: a bearer it cannot verify.
    updateTokens("expired.access.token", refreshBefore);
    const [a, b, c] = await Promise.all([getMe(), getMe(), getCash()]);
    expectShape(a, shapes.riderMe, "GET /rider/me (after refresh)");
    expect(b.id).toBe(a.id);
    expect(c.balance).toBe(COD_TOTAL);

    expect(getAccessToken()).not.toBe("expired.access.token");
    expect(getRefreshToken()).not.toBe(refreshBefore);
    await sessionSettled();
    // Three concurrent 401s share ONE refresh: exactly one new refresh token exists.
    expect(await S.db.refreshToken.count({ where: { userId } })).toBe(tokensBefore + 1);
  });

  // -------------------------------------------------------------------
  // 12. The rider's own data
  // -------------------------------------------------------------------
  step("the data export has every section, leaks nothing that is not the rider's own, and the app can turn it into text; a fourth request in an hour answers 429", async () => {
    const data = await getMyExport();
    expectShape(data, shapes.dataExport, "GET /rider/me/export");
    expect(data.jobs).toHaveLength(2);
    expect(data.deposits).toHaveLength(2);
    expect((data.sosEvents as unknown[]).length).toBeGreaterThanOrEqual(2);
    expect(data.supportTickets as unknown[]).toHaveLength(SUPPORT_CATEGORIES.length);
    expect((data.documents as unknown[]).length).toBe(10);
    // R6a: the registered phone is listed by what it is — never by its token.
    expect(data.devices as unknown[]).toHaveLength(1);
    expect(data.devices).toEqual([expect.objectContaining({ platform: "android", appVersion: "0.1.1-contract" })]);

    // Nothing that is another person's, or a secret, by key anywhere in the tree...
    assertNoKeys(
      data,
      ["storageKey", "deliveryOtp", "otp", "passwordHash", "refreshToken", "accessToken", "pickupAddressLine1", "addressLine1", "line1", "line2", "recipientName", "instructions"],
      "GET /rider/me/export",
    );
    // The push token is credential-shaped: not under any name a field could take.
    assertNoKeys(data, ["token", "fcmToken", "registrationToken", "deviceToken", "pushToken"], "GET /rider/me/export (devices)");
    // ...and by VALUE, in case a field is renamed: the buyer's street and phone, the kitchen's address, the delivery codes.
    const text = exportToText(data as never);
    expect(text).not.toContain("H.No. 42");
    expect(text).not.toContain("9123456789");
    expect(text).not.toContain("H.No. 7");
    expect(text).not.toContain(DEVICE_TOKEN);
    expect(text).not.toContain("AAAAAAAAAA");
    for (const jobId of [S.jobs.b, S.jobs.c]) {
      const otp = (await S.db.deliveryJob.findUniqueOrThrow({ where: { id: jobId } })).deliveryOtp as string;
      expect(text).not.toContain(`"${otp}"`);
    }
    expect(text).toContain(data.generatedAt);

    if (cfg.expectThrottles) {
      await getMyExport();
      await getMyExport();
      const fourth = apiError(await refusal("a fourth export in an hour", () => getMyExport()), "getMyExport");
      expect(fourth.status).toBe(429);
      expect(fourth.message).toMatch(/too many requests/i);
      expect(fourth.message).not.toMatch(/throttler/i);
    }
  });

  step("unregistering a token the rider holds answers { removed: true } and removes exactly that row; doing it twice is { removed: false }", async () => {
    expectShape(await registerDevice({ token: DEVICE_TOKEN_2, platform: "android" }), shapes.registerDeviceResponse, "PUT /rider/me/device (second phone)");
    expect(await S.db.riderDevice.count({ where: { riderId: S.riderId } })).toBe(2);

    const gone = await unregisterDevice(DEVICE_TOKEN_2);
    expectShape(gone, shapes.unregisterDeviceResponse, "POST /rider/me/device/unregister");
    expect(gone.removed).toBe(true);
    const left = await S.db.riderDevice.findMany({ where: { riderId: S.riderId } });
    expect(left.map((d: { token: string }) => d.token)).toEqual([DEVICE_TOKEN]);

    expect((await unregisterDevice(DEVICE_TOKEN_2)).removed).toBe(false);
    expect(await S.db.riderDevice.count({ where: { riderId: S.riderId } })).toBe(1);
  });

  // -------------------------------------------------------------------
  // 13. Closing the account (DPDP)
  // -------------------------------------------------------------------
  step("asking to close the account is refused while cash is owed and a deposit is waiting — and the sentence carries the amount in rupees", async () => {
    const error = apiError(await refusal("deletion while cash is owed", () => requestDeletion("Moving to another city")), "requestDeletion");
    expect(error.status).toBe(409);
    expect(error.message).toMatch(/₹\s?500/);
    expect(error.message).toMatch(/deposit/i);
    expect((await getMe()).deletionRequestedAt ?? null).toBeNull();
  });

  step("once the operator verifies the deposit the balance is zero, and the request is accepted, takes the rider offline, and is idempotent", async () => {
    for (const id of S.depositIds) await S.admin.ok("POST", `/admin/rider-deposits/${id}/verify`);
    const cash = await getCash();
    expectShape(cash, shapes.cashSummary, "GET /rider/cash (after verify)");
    expect(cash.balance).toBe(0);
    expect(cash.pendingDeposits).toEqual([]);
    expect(cash.entries.items.map((e) => e.type).sort()).toEqual(["cod_collected", "deposit", "deposit"]);
    // Deposits are negative entries; the two of them cancel the collected cash exactly.
    expect(cash.entries.items.filter((e) => e.type === "deposit").map((e) => e.amount).sort((a, b) => a - b)).toEqual([-300, -200]);

    const res = await requestDeletion("Moving to another city");
    expectShape(res, shapes.deletionRequestResponse, "POST /rider/me/deletion-request");
    expect(res.alreadyRequested).toBe(false);

    const me = await getMe();
    expectShape(me, shapes.riderMe, "GET /rider/me (deletion requested)");
    expect(me.deletionRequestedAt).toBe(res.requestedAt);
    expect(me.isOnline).toBe(false);

    const again = await requestDeletion();
    expectShape(again, shapes.deletionRequestResponse, "POST /rider/me/deletion-request (repeat)");
    expect(again).toEqual({ requestedAt: res.requestedAt, alreadyRequested: true });
  });

  step("while the request is open the server refuses going online and accepting an offer, each with its own sentence (Home shows them verbatim) — and Home's up-front check reads the same date", async () => {
    // Home disables Go online from this field before the server is ever asked.
    const me = await getMe();
    expect(typeof me.deletionRequestedAt).toBe("string");
    expect(me.isOnline).toBe(false);

    const online = apiError(
      await refusal("go online with a deletion request open", () => setDuty({ online: true, lat: PING_SPOT.lat, lng: PING_SPOT.lng })),
      "setDuty",
    );
    expect(online.status).toBe(409);
    expect(online.message).toMatch(/^You have asked us to close your account.*go online/);

    // The offer id need not exist: the refusal comes before the offer is looked up.
    const accept = apiError(
      await refusal("accept an offer with a deletion request open", () => acceptOffer("cnosuchoffer000000000000000")),
      "acceptOffer",
    );
    expect(accept.status).toBe(409);
    expect(accept.message).toMatch(/^You have asked us to close your account.*accept deliveries/);

    // A refused press changed nothing.
    expect((await getMe()).isOnline).toBe(false);
  });

  step("cancelling the request answers { cancelled: true } and clears the date to null; cancelling again is a 409 with a sentence", async () => {
    const res = await cancelDeletion();
    expectShape(res, shapes.cancelDeletionResponse, "POST /rider/me/deletion-request/cancel");
    const me = await getMe();
    expect(me.deletionRequestedAt).toBeNull();
    const again = apiError(await refusal("cancel with nothing to cancel", () => cancelDeletion()), "cancelDeletion");
    expect(again.status).toBe(409);
    expect(again.message.length).toBeGreaterThan(10);
  });

  step(
    "asking and cancelling share ONE budget of six an hour: past it both routes answer 429, which the Your data screen turns into its own sentence",
    async () => {
      if (!cfg.expectThrottles) return;
      let last: ApiError | null = null;
      for (let i = 0; i < 8 && !last; i += 1) {
        try {
          await cancelDeletion();
        } catch (error) {
          const e = apiError(error, "cancelDeletion");
          // Until the budget runs out there is nothing to cancel: a 409, as in the step above.
          if (e.status === 429) last = e;
          else expect(e.status).toBe(409);
        }
      }
      if (!last) throw new Error("eight deletion-route calls in an hour never answered 429; the default limit is 6 an hour, shared by both routes");
      expect(last.code).toBe("RATE_LIMITED");
      expect(last.message).toMatch(/too many requests/i);
      expect(last.message).not.toMatch(/throttler/i);

      // The request route draws on the same budget (and a 429 files nothing).
      const asked = apiError(await refusal("a deletion request past the shared budget", () => requestDeletion()), "requestDeletion");
      expect(asked.status).toBe(429);
      expect((await getMe()).deletionRequestedAt ?? null).toBeNull();
    },
    { fatal: false },
  );

  // -------------------------------------------------------------------
  // 14. The operator closes the account
  // -------------------------------------------------------------------
  step("deactivation: the rider record says deactivated + exitedAt + the reason, the app treats it as closed, and safety and legal routes still answer", async () => {
    // Deactivation revokes every refresh token, so take a fresh access token first, as a rider mid-shift would
    // have one. (A fresh token does NOT reset the per-rider export/SOS budgets the steps above spent — see
    // `closedRiderMay` below.)
    const staleAccess = getAccessToken();
    updateTokens("expired.access.token", getRefreshToken() as string);
    await getMe();
    expect(getAccessToken()).not.toBe(staleAccess);

    // R6a: a deletion request (asked, refused, accepted, cancelled above) never dropped the rider's device...
    expect(await S.db.riderDevice.count({ where: { riderId: S.riderId } })).toBe(1);

    await S.admin.ok("POST", `/admin/riders/${S.riderId}/deactivate`, { reason: "Contract test: ending the engagement." });

    // ...and closing the engagement does: a deactivated rider is sent nothing.
    expect(await S.db.riderDevice.count({ where: { riderId: S.riderId } })).toBe(0);

    const me = await getMe();
    expectShape(me, shapes.riderMe, "GET /rider/me (deactivated)");
    expect(me.status).toBe("deactivated");
    expect(typeof me.exitedAt).toBe("string");
    expect(me.statusNote).toBe("Contract test: ending the engagement.");
    expect(me.isOnline).toBe(false);
    expect(isAccountClosed(me)).toBe(true);

    // The closed-account screen offers these, and none of them may refuse a closed rider.
    expectShape(await getRiderLegal(), shapes.riderLegal, "GET /rider/legal (closed rider)");
    const ticket = await createTicket({ subject: deriveSubject("account_documents", "Why was my account closed?"), channel: "chat", category: "account_documents", message: "Why was my account closed?" });
    expectShape(ticket, shapes.supportTicket, "POST /support/tickets (closed rider)");
    const exported = await closedRiderMay("getMyExport (closed rider)", () => getMyExport());
    if (exported !== "throttled") expectShape(exported, shapes.dataExport, "GET /rider/me/export (closed rider)");
    const alerted = await closedRiderMay("sendSos (closed rider)", () => sendSos({ lat: PICKUP.lat, lng: PICKUP.lng }));
    if (alerted !== "throttled") expectShape(alerted, shapes.sosResponse, "POST /rider/sos (closed rider)");
  });

  step("the closed rider's next refresh is rejected: the app ends the session, clears it and sends the rider to /login", async () => {
    const userId = S.riderUserId;
    resetNavigator();
    updateTokens("expired.access.token", getRefreshToken() as string);

    const error = apiError(await refusal("a request with an expired token after deactivation", () => getMe()), "getMe");
    expect(error.status).toBe(401);
    await sessionSettled();
    expect(getSession()).toBeNull();
    expect(pendingRedirect()).toBe("/login");

    const live = await S.db.refreshToken.count({ where: { userId, revokedAt: null } });
    expect(live).toBe(0);
  });

  step("a closed rider can still sign in by code, the app reads the account as closed, and signing out revokes the refresh token on the server", async () => {
    await requestOtp(cfg.riderPhone);
    const result = await verifyOtp(cfg.riderPhone, cfg.otpCode);
    expectShape(result, shapes.authResult, "POST /auth/otp/verify (closed rider)");
    expect(result.user.role).toBe("rider");
    expect(result.user.id).toBe(S.riderUserId);
    await persist(result);

    const me = await getMe();
    expect(isAccountClosed(me)).toBe(true);

    const refresh = getRefreshToken() as string;
    await logoutSession();
    expect(getSession()).toBeNull();

    // The refresh token the app just signed out with must be dead on the server.
    const res = await rawFetch(`${cfg.apiUrl}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: refresh }),
    });
    expect([401, 403]).toContain(res.status);
  });

  // -------------------------------------------------------------------
  // 15. Every route the app can call was called
  // -------------------------------------------------------------------
  it("has called every API route the app's src/api modules can call (a new call added to the app fails here until the story reaches it)", () => {
    const routes = routesTheAppCalls();
    // The scan must find the app's routes; finding none would make the check below vacuously true.
    expect(routes.length).toBeGreaterThanOrEqual(35);
    const missed = routesNotExercised(routes, recordedRequests());
    expect(missed.map((r) => `${r.method} ${r.template}  (${r.file})`)).toEqual([]);
  });

  // -------------------------------------------------------------------
  // 16. Nothing left behind
  // -------------------------------------------------------------------
  it(
    "removes every row it created and leaves every table exactly as it found it",
    async () => {
      const leaks = await removeEverything();
      expect(leaks).toEqual([]);
      // And the rider really is gone.
      const gone = await S.db.user.findFirst({ where: { phone: e164(cfg.riderPhone) } });
      expect(gone).toBeNull();
    },
    120_000,
  );
});

// The bare `http` export is used only so a future step can reach a route the app has no module for.
void http;
