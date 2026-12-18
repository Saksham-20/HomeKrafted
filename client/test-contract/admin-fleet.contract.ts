/**
 * The admin panel's rider-fleet API layer against the real server, as one story.
 *
 * Every call below goes through the client's REAL `lib/api/admin-{riders,sos,
 * zones,deliveries,rider-money}.ts` (real `http.ts`, real single-flight refresh,
 * the real `session.ts` over a `localStorage` shim) to a REAL Nest server on a
 * REAL Postgres. Nothing about the server is mocked and nothing about the client
 * is re-implemented. Each response is checked against a hand-derived shape
 * (`support/shapes.ts`, each annotated with the client type it mirrors), and each
 * *effect* is checked independently — by reading the database, or the raw HTTP
 * response the client's wrapper hides (a header, a status code), never by asking
 * the module under test whether it worked.
 *
 * What it is looking for is the class of bug unit tests cannot see, because
 * every unit test hands a module a fixture its own author typed: a field the
 * server names or nests differently, `null` where the type says "absent", a
 * missing key, an empty 200 body where an object was promised, a sentence that
 * is not the one the screen shows verbatim, a query the client sends that the
 * server reads differently, a route the client can call that nothing ever did.
 *
 * Every expected figure is worked out by hand from the numbers in `support/seed.ts`
 * and the steps above it, and written next to the assertion.
 */
import { randomUUID } from "node:crypto";

import { contractConfig } from "./support/env";
import { AdminAccount, createAdminAccount, postJson } from "./support/admin";
import { parseCsv } from "./support/csv";
import { calledFunctions, functionsNotCalled, tracked } from "./support/coverage";
import { Db, Scratch, cleanup, connect, diffCounts, tableCounts } from "./support/db";
import { rawFetch, recordedRequests, requestsSince } from "./support/http-log";
import { jpegAsset, removeScratchImages } from "./support/images";
import { ADMIN_MODULES, functionsTheClientExports, routesNotExercised, routesTheClientCalls } from "./support/routes";
import {
  DROP,
  PICKUP,
  SeededBuyer,
  SeededKitchen,
  SeededRider,
  applicationData,
  istDay,
  istDayAgo,
  istNoon,
  riderPhone,
  seedBuyer,
  seedCashEntry,
  seedDeposit,
  seedDocuments,
  seedJob,
  seedKitchen,
  seedOrder,
  seedRider,
  seedSos,
  uniq,
} from "./support/seed";
import * as shapes from "./support/shapes";
import { assertNoKeys, expectShape, t } from "./support/shape";
import { expectEcho, pinnedDefect, refusal, step } from "./support/story";
import { browser } from "./support/browser";

import { ApiError, http } from "@/lib/api/http";
import { getAccessToken, getRefreshToken, getSession, setSession } from "@/lib/auth/session";
import * as adminRidersModule from "@/lib/api/admin-riders";
import * as adminSosModule from "@/lib/api/admin-sos";
import * as adminZonesModule from "@/lib/api/admin-zones";
import * as adminDeliveriesModule from "@/lib/api/admin-deliveries";
import * as adminRiderMoneyModule from "@/lib/api/admin-rider-money";
import type { AdminDeliveryDetail } from "@/lib/types/rider-fleet";

// The five modules, wrapped so every call is counted (`support/coverage.ts`).
const riders = tracked("admin-riders", adminRidersModule);
const sosApi = tracked("admin-sos", adminSosModule);
const zonesApi = tracked("admin-zones", adminZonesModule);
const deliveries = tracked("admin-deliveries", adminDeliveriesModule);
const money = tracked("admin-rider-money", adminRiderMoneyModule);

const cfg = contractConfig();

// ---------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------

/** One run's token, put in every name a search must find exactly one of. */
const RUN = uniq();

interface World {
  db: Db;
  scratch: Scratch;
  before: Record<string, number>;
  settingsBefore: Record<string, string | undefined>;

  admin: AdminAccount;
  /** Holds only `riders`. */
  ridersOnly: AdminAccount;
  /** A third admin whose tokens the refresh steps are free to spend. */
  refreshAdmin: AdminAccount;

  kitchen1: SeededKitchen;
  kitchen2: SeededKitchen;
  buyer: SeededBuyer;
  seededZone: { id: string; name: string };

  review: SeededRider;
  toReject: SeededRider;
  active: SeededRider;
  leaver: SeededRider;
  toSuspend: SeededRider;
  payee: SeededRider;
  applicant: SeededRider;
  phoneless: SeededRider;

  orders: Record<string, { id: string; orderNumber: string }>;
  jobs: Record<string, { id: string; jobNumber: string }>;
  deposits: Record<string, string>;
  sos: Record<string, string>;

  // Filled in by steps.
  createdZoneId: string;
  createdZoneName: string;
  deliveryFromApi: { a: string; b: string; o: string };
  /** The cash-on-delivery override story (R4 round 4): a rider who holds the jobs, and the four jobs it is told over. */
  cash: { rider: SeededRider; orders: Record<"collected" | "none" | "nobody" | "prepaid", { id: string; orderNumber: string }>; jobs: Record<"collected" | "none" | "nobody" | "prepaid", string> };
  payouts: Record<string, string>;
  cleaned: boolean;
}

const W = {} as World;

const DAYS = {
  /** Two finished weeks ago — the periods payouts are cut for. All are IST days before today. */
  p1Start: istDayAgo(14),
  p1End: istDayAgo(8),
  p2End: istDayAgo(7),
  p3Start: istDayAgo(30),
  p3End: istDayAgo(24),
  // Where the payee's three delivered jobs fall.
  job1: istDayAgo(12),
  job2: istDayAgo(9),
  job3: istDayAgo(27),
  today: istDay(new Date()),
};

/** The whole IST days, as the panel sends them (`GeneratePanel`): `<from>T00:00:00.000Z` and `<to>T23:59:59.999Z`. */
const period = (from: string, to: string) => ({ periodStart: `${from}T00:00:00.000Z`, periodEnd: `${to}T23:59:59.999Z` });

/** The sections a full admin holds, read from the database's own enum so a new scope is included without an edit here. */
async function allScopes(db: Db): Promise<string[]> {
  const rows = await db.$queryRawUnsafe<{ v: string }[]>(`SELECT unnest(enum_range(NULL::"AdminScope"))::text AS v`);
  return rows.map((r) => r.v);
}

function actAs(account: AdminAccount): void {
  setSession({ accessToken: account.session.accessToken, refreshToken: account.session.refreshToken, user: account.session.user });
}

/** Asserts a refusal is the server's own sentence, with the status the screen branches on, and returns it. */
function refused(error: unknown, status: number, ...phrases: string[]): ApiError {
  expect(error).toBeInstanceOf(ApiError);
  const e = error as ApiError;
  expect(e.status).toBe(status);
  expect(e.message.trim().length).toBeGreaterThan(10);
  for (const phrase of phrases) expect(e.message).toContain(phrase);
  return e;
}

const rupees = (n: number): number => Math.round(n * 100) / 100;

async function ledgerBalance(riderId: string): Promise<number> {
  const sum = await W.db.riderCashEntry.aggregate({ where: { riderId }, _sum: { amount: true } });
  return rupees(Number(sum._sum.amount ?? 0));
}

async function auditCount(action: string, targetId: string): Promise<number> {
  return W.db.adminAuditLog.count({ where: { action, targetId } });
}

/** A count by status straight from a table, written in SQL so it shares no code with the server. */
async function countsBy(table: string, column: string): Promise<Record<string, number>> {
  const rows = await W.db.$queryRawUnsafe<{ k: string; n: number }[]>(`SELECT "${column}"::text AS k, count(*)::int AS n FROM "${table}" GROUP BY 1`);
  return Object.fromEntries(rows.map((r) => [r.k, r.n]));
}

/** The four delivery tabs, counted from every job row by a partition written here, not imported from the server. */
async function expectedDeliverySummary() {
  const rows = await W.db.$queryRawUnsafe<{ status: string; attempts: number; n: number }[]>(
    `SELECT "status"::text AS status, "otpAttempts" AS attempts, count(*)::int AS n FROM "DeliveryJob" GROUP BY 1, 2`,
  );
  const summary = { needsHand: 0, active: 0, delivered: 0, cancelled: 0 };
  for (const { status, attempts, n } of rows) {
    if (status === "unassigned" || status === "failed" || (status === "at_drop" && attempts >= 5)) summary.needsHand += n;
    else if (["offered", "accepted", "at_pickup", "picked_up", "at_drop"].includes(status)) summary.active += n;
    else if (status === "delivered") summary.delivered += n;
    else summary.cancelled += n; // cancelled, returned
  }
  return summary;
}

// ---------------------------------------------------------------------
// Setup and teardown
// ---------------------------------------------------------------------

/** Registers a consumer, enrols them as a rider through the real route, and returns a token that may call `/rider/*`. */
async function enrolThroughTheApi(label: string): Promise<{ userId: string; riderId: string; token: string }> {
  const email = `contract-${label}-${uniq()}@example.test`;
  const registered = await postJson(cfg.apiUrl, "/auth/register", { name: `Contract ${label}`, email, password: "contract-password-123" });
  if (registered.status !== 201) throw new Error(`could not register the ${label} rider: ${registered.status} ${registered.text.slice(0, 300)}`);
  const userId = (registered.body.user as { id: string }).id;
  W.scratch.track("User", userId);
  const enrolled = await postJson(cfg.apiUrl, "/rider-enrolment", {}, registered.body.accessToken as string);
  if (enrolled.status !== 200) throw new Error(`POST /rider-enrolment answered ${enrolled.status} ${enrolled.text.slice(0, 300)}`);
  const rider = await W.db.rider.findUniqueOrThrow({ where: { userId } });
  return { userId, riderId: rider.id, token: enrolled.body.accessToken as string };
}

/** A real JPEG through `POST /rider/documents/:kind`, so the server itself writes (and re-encodes) the file an admin will stream. */
async function uploadKycPhoto(token: string, kind: string): Promise<void> {
  const asset = await jpegAsset(`kyc-${kind}`, "#336699");
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const bytes = await readFile(fileURLToPath(asset.uri));
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: asset.type }), asset.name);
  const res = await rawFetch(`${cfg.apiUrl}/rider/documents/${kind}`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
  if (res.status !== 201 && res.status !== 200) throw new Error(`uploading ${kind} answered ${res.status} ${(await res.text()).slice(0, 300)}`);
}

beforeAll(async () => {
  W.db = connect(cfg.databaseUrl);
  W.scratch = new Scratch();
  W.before = await tableCounts(W.db);
  W.cleaned = false;
  W.payouts = {};

  // The three settings rows the story edits, so they can be put back exactly (the count diff would otherwise see a new row).
  const settingRows = await W.db.platformSetting.findMany({ where: { key: { in: ["rider.supportPhone", "rider.emergencyPhone", "rider.companyUpiId"] } } });
  W.settingsBefore = Object.fromEntries(settingRows.map((r: { key: string; value: string }) => [r.key, r.value]));

  const scopes = await allScopes(W.db);
  W.admin = await createAdminAccount(W.db, W.scratch, cfg.apiUrl, "admin", scopes);
  W.ridersOnly = await createAdminAccount(W.db, W.scratch, cfg.apiUrl, "riders-only", ["riders"]);
  W.refreshAdmin = await createAdminAccount(W.db, W.scratch, cfg.apiUrl, "refresh", ["riders"]);

  const zone = await W.db.deliveryZone.create({
    data: { name: `Contract Seeded Zone ${RUN}`, city: "Chandigarh", centerLat: PICKUP.lat, centerLng: PICKUP.lng, radiusKm: 6 },
  });
  W.scratch.track("DeliveryZone", zone.id);
  W.seededZone = { id: zone.id, name: zone.name };

  W.kitchen1 = await seedKitchen(W.db, W.scratch, "one", `Contract Kitchen One ${RUN}`);
  W.kitchen2 = await seedKitchen(W.db, W.scratch, "two", `Contract Kitchen Two ${RUN}`);
  W.buyer = await seedBuyer(W.db, W.scratch);

  // --- Riders ---------------------------------------------------------
  // `review` arrives the way a real one does as far as the KYC photo goes:
  // enrolled through the API, selfie uploaded through the API.
  const enrolled = await enrolThroughTheApi("review-rider");
  await uploadKycPhoto(enrolled.token, "selfie");
  const reviewName = `Review ${RUN}`;
  const reviewPhone = riderPhone();
  await W.db.user.update({ where: { id: enrolled.userId }, data: { name: reviewName, phone: reviewPhone } });
  await W.db.rider.update({
    where: { id: enrolled.riderId },
    data: { status: "under_review", fullName: reviewName, vehicleType: "bicycle", homeZoneId: W.seededZone.id, ...applicationData(reviewName) },
  });
  await seedDocuments(W.db, enrolled.riderId, ["aadhaar_front", "aadhaar_back", "pan", "bank_proof"]);
  W.review = { riderId: enrolled.riderId, userId: enrolled.userId, phone: reviewPhone, fullName: reviewName };

  W.toReject = await seedRider(W.db, W.scratch, { status: "under_review", fullName: `Reject ${RUN}`, application: true });
  W.active = await seedRider(W.db, W.scratch, { status: "approved", fullName: `Active ${RUN}`, application: true, zoneId: W.seededZone.id });
  // A name that a spreadsheet would run as a formula (the gig-registry export must neutralise it).
  W.leaver = await seedRider(W.db, W.scratch, {
    status: "approved",
    fullName: `=HYPERLINK("https://example.test/${RUN}","Leaver")`,
    application: true,
    deletionRequestedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
  });
  W.toSuspend = await seedRider(W.db, W.scratch, { status: "approved", fullName: `Suspend ${RUN}`, application: true });
  W.payee = await seedRider(W.db, W.scratch, { status: "approved", fullName: `Payee ${RUN}`, application: true });
  W.applicant = await seedRider(W.db, W.scratch, {
    status: "applied",
    fullName: `Applicant ${RUN}`,
    deletionRequestedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
  });
  // An email-only sign-up that enrolled: an account with no phone number.
  W.phoneless = await seedRider(W.db, W.scratch, { status: "approved", fullName: `Phoneless ${RUN}`, phone: null, application: true });

  // --- Orders ---------------------------------------------------------
  const seedO = (name: string, opts: Parameters<typeof seedOrder>[2]) => seedOrder(W.db, W.scratch, opts).then((o) => (W.orders[name] = o));
  W.orders = {};
  await seedO("o1", { buyer: W.buyer, kitchens: [W.kitchen1] });
  await seedO("o2", { buyer: W.buyer, kitchens: [W.kitchen1, W.kitchen2] });
  await seedO("cancelled", { buyer: W.buyer, kitchens: [W.kitchen1], status: "cancelled" });
  await seedO("delivered", { buyer: W.buyer, kitchens: [W.kitchen1], status: "delivered" });
  await seedO("pending", { buyer: W.buyer, kitchens: [W.kitchen1], status: "pending_payment" });
  await seedO("override", { buyer: W.buyer, kitchens: [W.kitchen1] });
  await seedO("abandoned", { buyer: W.buyer, kitchens: [W.kitchen1], status: "cancelled" });
  await W.db.order.update({ where: { id: W.orders.abandoned.id }, data: { abandonedAt: new Date() } });
  for (const name of ["failed", "locked", "open", "p1", "p2", "p3"]) await seedO(name, { buyer: W.buyer, kitchens: [W.kitchen1] });

  // --- Delivery jobs written straight to the table ---------------------
  W.jobs = {};
  const job = async (name: string, opts: Partial<Parameters<typeof seedJob>[1]> & { status: string }) => {
    W.jobs[name] = await seedJob(W.db, { order: W.orders[name], kitchen: W.kitchen1, addressId: W.buyer.addressId, ...opts });
  };
  await job("failed", { status: "failed", riderId: W.active.riderId, zoneId: W.seededZone.id });
  await job("locked", { status: "at_drop", riderId: W.active.riderId, otpAttempts: 5 });
  await job("open", { status: "at_drop", riderId: W.active.riderId, otpAttempts: 2 });
  // The payee's three delivered jobs, one on each of three days (40.50 + 25.00 in the first period, 30.00 in the third).
  await job("p1", { status: "delivered", riderId: W.payee.riderId, totalPay: 40.5, deliveredAt: istNoon(DAYS.job1) });
  await job("p2", { status: "delivered", riderId: W.payee.riderId, totalPay: 25, deliveredAt: istNoon(DAYS.job2) });
  await job("p3", { status: "delivered", riderId: W.payee.riderId, totalPay: 30, deliveredAt: istNoon(DAYS.job3) });

  // An offer, a proof photo and two pings on the locked job, so those three arrays have elements to check.
  await W.db.deliveryOffer.create({
    data: { jobId: W.jobs.locked.id, riderId: W.active.riderId, status: "accepted", offeredAt: new Date(Date.now() - 3600_000), expiresAt: new Date(Date.now() - 3000_000), respondedAt: new Date(Date.now() - 3500_000) },
  });
  await W.db.deliveryProof.create({
    data: { jobId: W.jobs.locked.id, stage: "drop", url: "/uploads/contract/proof.webp", lat: DROP.lat, lng: DROP.lng, uploadedById: W.active.userId },
  });
  for (const minutes of [10, 5]) {
    await W.db.riderLocationPing.create({
      data: { riderId: W.active.riderId, jobId: W.jobs.locked.id, lat: DROP.lat, lng: DROP.lng, accuracyM: 8, recordedAt: new Date(Date.now() - minutes * 60_000) },
    });
  }

  // --- Money ----------------------------------------------------------
  // `active` owes 500.50 collected in cash, less a verified 10.00 deposit: 490.50 on the ledger.
  await seedCashEntry(W.db, W.active.riderId, "cod_collected", 500.5);
  W.deposits = {};
  const verifiedId = await seedDeposit(W.db, W.active.riderId, 10, "verified", new Date(Date.now() - 5 * 3600_000));
  await seedCashEntry(W.db, W.active.riderId, "deposit", -10, { depositId: verifiedId });
  W.deposits.verified = verifiedId;
  // Two waiting (the older first), one turned down.
  W.deposits.d1 = await seedDeposit(W.db, W.active.riderId, 100.25, "pending", new Date(Date.now() - 4 * 3600_000));
  W.deposits.d2 = await seedDeposit(W.db, W.active.riderId, 75, "pending", new Date(Date.now() - 3 * 3600_000));
  W.deposits.rejected = await seedDeposit(W.db, W.active.riderId, 40, "rejected", new Date(Date.now() - 2 * 3600_000));
  // `payee` owes 20.00.
  await seedCashEntry(W.db, W.payee.riderId, "cod_collected", 20);

  // --- SOS ------------------------------------------------------------
  W.sos = {};
  const tenMinutesAgo = new Date(Date.now() - 10 * 60_000);
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60_000);
  W.sos.open1 = await seedSos(W.db, W.active.riderId, { jobId: W.jobs.locked.id, lat: DROP.lat, lng: DROP.lng, createdAt: tenMinutesAgo });
  W.sos.open2 = await seedSos(W.db, W.active.riderId, { createdAt: fiveMinutesAgo }); // no fix, no job — newer
  W.sos.noPhone = await seedSos(W.db, W.phoneless.riderId, { lat: PICKUP.lat, lng: PICKUP.lng, createdAt: new Date(Date.now() - 20 * 60_000) });
  W.sos.acknowledged = await seedSos(W.db, W.active.riderId, { status: "acknowledged", acknowledgedById: W.ridersOnly.userId, createdAt: new Date(Date.now() - 30 * 60_000) });
  W.sos.resolved = await seedSos(W.db, W.active.riderId, {
    status: "resolved",
    acknowledgedById: W.ridersOnly.userId,
    resolvedById: W.ridersOnly.userId,
    note: "Called the rider: a flat tyre, sorted.",
    createdAt: new Date(Date.now() - 40 * 60_000),
  });
}, 120_000);

afterAll(async () => {
  removeScratchImages();
  if (!W.db) return;
  if (!W.cleaned) await removeEverything().catch(() => undefined);
  await W.db.$disconnect();
}, 60_000);

/** Deletes everything the run made and returns what is left over compared with before it began. */
async function removeEverything(): Promise<string[]> {
  // The server writes some rows after it has answered (notifications, audit rows). Give those a moment to land so they are found rather than leaked.
  await new Promise((resolve) => setTimeout(resolve, 1500));

  // Rows with no foreign key back to what created them, so a walk from the users cannot find them.
  const adminIds = [W.admin, W.ridersOnly, W.refreshAdmin].filter(Boolean).map((a) => a.userId);
  if (adminIds.length > 0) {
    const keys = await W.db.$queryRawUnsafe<{ id: string }[]>(`SELECT id FROM "IdempotencyKey" WHERE "userId" IN (${adminIds.map((id) => `'${id}'`).join(",")})`);
    keys.forEach((k) => W.scratch.track("IdempotencyKey", k.id));
  }
  // Put the three rider settings back exactly as they were: delete the rows the run created, restore the ones that already existed.
  for (const key of ["rider.supportPhone", "rider.emergencyPhone", "rider.companyUpiId"]) {
    const original = W.settingsBefore?.[key];
    if (original === undefined) await W.db.$executeRawUnsafe(`DELETE FROM "PlatformSetting" WHERE key = '${key}'`);
    else await W.db.$executeRawUnsafe(`UPDATE "PlatformSetting" SET value = '${original.replace(/'/g, "''")}' WHERE key = '${key}'`);
  }

  await cleanup(W.db, W.scratch.roots());
  W.cleaned = true;

  // A row written by a late fire-and-forget after the sweep would show up as a leak; sweep once more.
  let leaks = diffCounts(W.before, await tableCounts(W.db));
  if (leaks.length > 0) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await cleanup(W.db, W.scratch.roots());
    leaks = diffCounts(W.before, await tableCounts(W.db));
  }
  return leaks;
}

// =====================================================================
// The story
// =====================================================================
describe("the admin panel's rider-fleet API layer against the real server", () => {
  step("the API answers its liveness and database probes", async () => {
    const live = await rawFetch(`${cfg.origin}/health`);
    expect(live.status).toBe(200);
    const db = await rawFetch(`${cfg.origin}/health/db`);
    expect(db.status).toBe(200);
  });

  step("the client's real session shim holds the admin's tokens (and mirrors the access token into a cookie)", async () => {
    actAs(W.admin);
    expect(getAccessToken()).toBe(W.admin.session.accessToken);
    expect(getRefreshToken()).toBe(W.admin.session.refreshToken);
    expect(browser().storage().get("hk_session_v1")).toContain(W.admin.session.accessToken);
    expect(browser().cookie()).toContain("hk_access=");
    expect(riders).toBeDefined();
  });

  step("the run is in live mode, so the money screens show their controls instead of 'needs the live API'", async () => {
    // `riderMoneyNeedsLiveApi` is the one exported function here that is not a request: it answers whether the
    // deposits and payouts screens must say the API is required, and it reads the same mock switch every write does.
    expect(money.riderMoneyNeedsLiveApi()).toBe(false);
    expect(process.env.NEXT_PUBLIC_USE_MOCK).toBe("false");
  });

  // -------------------------------------------------------------------
  // 1. The rider queue: default, paging, search, deletion requests, counts
  // -------------------------------------------------------------------
  describe("the rider queue — GET /admin/riders", () => {
    step("with no filter it opens on 'under review', and its counts are the table's, unaffected by the filter", async () => {
      const mark = recordedRequests().length;
      const page = await riders.listAdminRiders();
      expectShape(page, shapes.riderPage, "GET /admin/riders");

      // The client sent nothing but its defaults: no status of its own.
      const sent = requestsSince(mark);
      expect(sent).toHaveLength(1);
      expect(new URLSearchParams(sent[0].search).has("status")).toBe(false);

      expect(page.items.every((r) => r.status === "under_review")).toBe(true);
      const ids = page.items.map((r) => r.id);
      expect(ids).toEqual(expect.arrayContaining([W.review.riderId, W.toReject.riderId]));
      // Rows that are not under review are not in the list …
      expect(ids).not.toContain(W.active.riderId);
      // … and the row carries what the screen prints.
      const row = page.items.find((r) => r.id === W.review.riderId)!;
      expect(row).toMatchObject({ fullName: W.review.fullName, phone: W.review.phone, vehicleType: "bicycle", zoneName: W.seededZone.name });
      expect(row.deletionRequestedAt).toBeNull();
      expect(row.exitedAt).toBeNull();
      expect(row.govRegisteredAt).toBeNull();
      expect(row.submittedAt).toBe("2026-09-10T09:00:00.000Z");
      expect(row.approvedAt).toBeUndefined();

      // The summary is the whole table by status, and the deletion count spans every status.
      const byStatus = await countsBy("Rider", "status");
      expect(page.summary).toEqual({
        applied: byStatus.applied ?? 0,
        under_review: byStatus.under_review ?? 0,
        approved: byStatus.approved ?? 0,
        rejected: byStatus.rejected ?? 0,
        suspended: byStatus.suspended ?? 0,
        deactivated: byStatus.deactivated ?? 0,
        deletionRequested: Number((await W.db.rider.count({ where: { deletionRequestedAt: { not: null } } })) ?? 0),
      });
      // `total` is the size of the view, not of the table.
      expect(page.total).toBe(page.summary!.under_review);
      // Two of ours are waiting; hand-counted from the seeds.
      expect(page.summary!.under_review).toBeGreaterThanOrEqual(2);
      // Two of ours asked to leave (`leaver`, approved; `applicant`, never approved) — the count spans statuses.
      expect(page.summary!.deletionRequested).toBeGreaterThanOrEqual(2);
    });

    step("a status filter narrows the list and leaves the summary alone; pages do not overlap", async () => {
      const first = await riders.listAdminRiders({ status: "approved", pageSize: 2, page: 1 });
      expectShape(first, shapes.riderPage, "GET /admin/riders?status=approved&pageSize=2");
      expect(first.items.length).toBeLessThanOrEqual(2);
      expect(first.items.every((r) => r.status === "approved")).toBe(true);
      // Ours: active, leaver, toSuspend, payee, phoneless.
      expect(first.total).toBeGreaterThanOrEqual(5);
      expect(first.pageSize).toBe(2);

      const second = await riders.listAdminRiders({ status: "approved", pageSize: 2, page: 2 });
      expect(second.page).toBe(2);
      const firstIds = new Set(first.items.map((r) => r.id));
      expect(second.items.some((r) => firstIds.has(r.id))).toBe(false);
      expect(second.summary).toEqual(first.summary);
    });

    step("a search by name, by phone and by the start of an id finds exactly that rider — within the status asked for", async () => {
      const byName = await riders.listAdminRiders({ status: "under_review", q: `Review ${RUN}` });
      expectShape(byName, shapes.riderPage, "GET /admin/riders?q=name");
      expect(byName.items.map((r) => r.id)).toEqual([W.review.riderId]);
      expect(byName.total).toBe(1);

      // A phone is stored +91… and typed as ten digits.
      const tenDigits = (W.active.phone as string).replace("+91", "");
      const byPhone = await riders.listAdminRiders({ status: "approved", q: tenDigits });
      expect(byPhone.items.map((r) => r.id)).toEqual([W.active.riderId]);

      const byId = await riders.listAdminRiders({ status: "under_review", q: W.toReject.riderId.slice(0, 14) });
      expect(byId.items.map((r) => r.id)).toEqual([W.toReject.riderId]);

      // Somebody who is not in that status is not found in it …
      const wrongStatus = await riders.listAdminRiders({ status: "under_review", q: `Active ${RUN}` });
      expect(wrongStatus.items).toEqual([]);
      expect(wrongStatus.total).toBe(0);
      // … and a search that finds nobody still prints the real counts.
      expect(wrongStatus.summary!.approved).toBeGreaterThanOrEqual(5);
    });

    step("the deletion-request view sends NO status and so is not narrowed to 'under review' (the rider who asked is approved)", async () => {
      const mark = recordedRequests().length;
      const page = await riders.listAdminRiders({ deletionRequested: true });
      expectShape(page, shapes.riderPage, "GET /admin/riders?deletionRequested=true");

      const sent = requestsSince(mark)[0];
      const query = new URLSearchParams(sent.search);
      expect(query.get("deletionRequested")).toBe("true");
      expect(query.has("status")).toBe(false);

      const ids = page.items.map((r) => r.id);
      // `leaver` is approved and `applicant` was never approved: both appear, whatever their status.
      expect(ids).toEqual(expect.arrayContaining([W.leaver.riderId, W.applicant.riderId]));
      expect(page.items.every((r) => r.deletionRequestedAt !== null)).toBe(true);
      // The view is exactly what its tab's badge counts.
      expect(page.total).toBe(page.summary!.deletionRequested);
      // Oldest request first: `leaver` asked two days ago, `applicant` yesterday.
      expect(ids.indexOf(W.leaver.riderId)).toBeLessThan(ids.indexOf(W.applicant.riderId));

      // Narrowing it by a status the rider is not in finds nobody.
      const narrowed = await riders.listAdminRiders({ deletionRequested: true, status: "under_review" });
      expect(narrowed.items.map((r) => r.id)).not.toContain(W.leaver.riderId);
    });

    step("a one-character search is refused with a sentence (the screen never sends one; the server must not accept it)", async () => {
      refused(await refusal("q of one character", () => riders.listAdminRiders({ q: "a" })), 400);
    });

    step("a rider with no phone number has no phone key, not a null one", async () => {
      const page = await riders.listAdminRiders({ status: "approved", q: W.phoneless.fullName });
      const row = page.items.find((r) => r.id === W.phoneless.riderId)!;
      expect(row).toBeDefined();
      expect("phone" in row).toBe(false);
    });
  });

  // -------------------------------------------------------------------
  // 2. A rider's page: detail, money, the audited bank reveal
  // -------------------------------------------------------------------
  describe("a rider's page — GET /admin/riders/:id", () => {
    step("returns every field the review screen shows, under the names the type promises", async () => {
      const detail = (await riders.getAdminRider(W.review.riderId))!;
      expectShape(detail, shapes.riderDetail, "GET /admin/riders/:id");
      // A KYC photo is streamed through an audited route, never linked: nothing that locates the file on the box,
      // no credential, and no full Aadhaar number (only its last four digits are stored) leaves the server.
      assertNoKeys(detail, ["storageKey", "path", "filePath", "url", "passwordHash", "aadhaarNumber", "aadhaar"], "GET /admin/riders/:id");
      assertNoKeys(await riders.listAdminRiders(), ["storageKey", "passwordHash", "aadhaarNumber", "bankAccountNumber", "panNumber", "bankIfsc"], "GET /admin/riders (a list row is a summary)");
      expectEcho("the seeded application", detail, {
        id: W.review.riderId,
        status: "under_review",
        fullName: W.review.fullName,
        phone: W.review.phone,
        dateOfBirth: "1995-03-14",
        gender: "male",
        homeLine1: "H.No. 12, Phase 3",
        homeCity: "Mohali",
        homePincode: "160059",
        languages: ["hi", "pa"],
        emergencyName: "Sunita Kumar",
        emergencyRelation: "mother",
        emergencyPhone: "+919812345678",
        vehicleType: "bicycle",
        aadhaarLast4: "4821",
        panNumber: "ABCDE1234F",
        bankAccountName: W.review.fullName,
        bankIfsc: "HDFC0001234",
        upiId: "rider@okhdfc",
        tshirtSize: "M",
        zoneId: W.seededZone.id,
        zoneName: W.seededZone.name,
        cashLimit: 1500,
        settlementMode: "deduct_from_payout",
        deliveredCount: 0,
        isOnline: false,
      });
      expect(detail.consents).toEqual({
        agreementVersion: "2026-09-01",
        agreementAcceptedAt: "2026-09-10T08:00:00.000Z",
        privacyVersion: "2026-09-01",
        privacyAcceptedAt: "2026-09-10T08:00:00.000Z",
        locationConsentAt: "2026-09-10T08:00:00.000Z",
        bgvConsentAt: "2026-09-10T08:00:00.000Z",
      });
      // Five documents, all still waiting for a decision.
      expect(detail.documents.map((d) => d.kind).sort()).toEqual(["aadhaar_back", "aadhaar_front", "bank_proof", "pan", "selfie"]);
      expect(detail.documents.every((d) => d.status === "pending" && d.note === undefined && d.reviewedAt === undefined)).toBe(true);
      // A rider with nothing on the ledger says zeros, not nothing.
      expect(detail).toMatchObject({ cashBalance: 0, pendingDepositsAmount: 0, pendingPayoutsCount: 0 });
      // The compliance stamps are present-and-null.
      expect(detail.deletionRequestedAt).toBeNull();
      expect(detail.exitedAt).toBeNull();
      expect(detail.govRegisteredAt).toBeNull();
    });

    step("the bank account is masked unless the caller asks, and asking is an audit row", async () => {
      const auditBefore = await auditCount("rider.bank_reveal", W.review.riderId);
      const plain = (await riders.getAdminRider(W.review.riderId))!;
      expect(plain.bankAccountNumber).toBe("••••••••9012");
      // The full number is nowhere in a plain read.
      expect(JSON.stringify(plain)).not.toContain("123456789012");
      expect(await auditCount("rider.bank_reveal", W.review.riderId)).toBe(auditBefore);

      const revealed = (await riders.getAdminRider(W.review.riderId, { revealBank: true }))!;
      expectShape(revealed, shapes.riderDetail, "GET /admin/riders/:id?reveal=bank");
      expect(revealed.bankAccountNumber).toBe("123456789012");
      expect(await auditCount("rider.bank_reveal", W.review.riderId)).toBe(auditBefore + 1);
    });

    step("a rider's money is summed from the ledger and the queue tables: 490.50 owed, 175.25 awaiting a check, no payout waiting", async () => {
      const detail = (await riders.getAdminRider(W.active.riderId))!;
      expectShape(detail, shapes.riderDetail, "GET /admin/riders/:id (cash)");
      // 500.50 collected − 10.00 verified deposit = 490.50; the rejected 40.00 and the two waiting are not on the ledger.
      expect(detail.cashBalance).toBe(490.5);
      // 100.25 + 75.00 waiting for verification (the rejected 40.00 is not).
      expect(detail.pendingDepositsAmount).toBe(175.25);
      expect(detail.pendingPayoutsCount).toBe(0);
      expect(detail.cashBalance).toBe(await ledgerBalance(W.active.riderId));
    });

    step("a rider who is not there is a 404 that throws (the screen tells 'no such rider' from 'could not load' by status)", async () => {
      refused(await refusal("unknown rider", () => riders.getAdminRider("cnosuchrider000000000000")), 404, "Rider not found");
    });
  });

  // -------------------------------------------------------------------
  // 3. KYC photos and their review
  // -------------------------------------------------------------------
  describe("documents — the KYC photo stream and its review", () => {
    step("a photo streams as an image, uncacheable, and every view is an audit row", async () => {
      const auditBefore = await W.db.adminAuditLog.count({ where: { action: "rider.document_view", actorId: W.admin.userId } });
      const blob = await riders.fetchRiderDocumentImage(W.review.riderId, "selfie");
      expect(blob.type).toMatch(/^image\//);
      expect(blob.size).toBeGreaterThan(20);
      // The server re-encodes every upload to WebP: RIFF ???? WEBP.
      const bytes = Buffer.from(await blob.arrayBuffer());
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(bytes.subarray(8, 12).toString("ascii")).toBe("WEBP");

      // What the wrapper hides: the headers. No cache may keep somebody's KYC photo.
      const raw = await W.admin.api.bytes(`/admin/riders/${W.review.riderId}/documents/selfie/file`);
      expect(raw.status).toBe(200);
      expect(raw.headers.get("cache-control")).toContain("no-store");
      expect(raw.headers.get("content-type")).toMatch(/^image\//);
      expect(raw.body.equals(bytes)).toBe(true);

      // Two views (the client's, and the raw one above), two rows.
      expect(await W.db.adminAuditLog.count({ where: { action: "rider.document_view", actorId: W.admin.userId } })).toBe(auditBefore + 2);
    });

    step("a document nobody uploaded is a 404 with a sentence", async () => {
      refused(await refusal("missing document", () => riders.fetchRiderDocumentImage(W.review.riderId, "police_verification")), 404, "has not been uploaded");
    });

    step("a decision on each required document; a rejection needs a reason, and approving it again clears the reason", async () => {
      // Rejecting without a reason is refused.
      refused(await refusal("reject without a reason", () => riders.rejectRiderDocument(W.review.riderId, "pan", "")), 400);
      // A document that was never uploaded cannot be reviewed.
      refused(await refusal("approve a missing document", () => riders.approveRiderDocument(W.review.riderId, "dl_front")), 404, "has not been uploaded");

      await riders.rejectRiderDocument(W.review.riderId, "pan", "The photo is blurred, please retake it.");
      let detail = (await riders.getAdminRider(W.review.riderId))!;
      let pan = detail.documents.find((d) => d.kind === "pan")!;
      expect(pan).toMatchObject({ status: "rejected", note: "The photo is blurred, please retake it." });
      expect(pan.reviewedAt).toBeDefined();

      for (const kind of ["selfie", "aadhaar_front", "aadhaar_back", "pan", "bank_proof"] as const) {
        await riders.approveRiderDocument(W.review.riderId, kind);
      }
      detail = (await riders.getAdminRider(W.review.riderId))!;
      expect(detail.documents.every((d) => d.status === "approved" && d.reviewedAt !== undefined)).toBe(true);
      pan = detail.documents.find((d) => d.kind === "pan")!;
      expect("note" in pan).toBe(false);

      // Who decided is recorded.
      const rows = await W.db.riderDocument.findMany({ where: { riderId: W.review.riderId } });
      expect(rows.every((r: { reviewedById: string | null }) => r.reviewedById === W.admin.userId)).toBe(true);
      expect(await auditCount("rider.document_review", rows[0].id)).toBeGreaterThanOrEqual(1);
    });
  });

  // -------------------------------------------------------------------
  // 4. Decisions on a rider
  // -------------------------------------------------------------------
  describe("decisions — approve, reject, suspend, reinstate", () => {
    step("approving an application whose documents are not approved is refused with the list of what is missing", async () => {
      const error = refused(await refusal("approve with no documents", () => riders.approveRider(W.toReject.riderId)), 400, "Every required document");
      // The server names the documents, one to a line, so the admin knows what to look at.
      expect(error.message.toLowerCase()).toMatch(/selfie|photo/);
      expect((await W.db.rider.findUniqueOrThrow({ where: { id: W.toReject.riderId } })).status).toBe("under_review");
    });

    step("rejecting needs a reason; it is kept on the rider; a second rejection is a 409 that says why", async () => {
      refused(await refusal("reject without a reason", () => riders.rejectRider(W.toReject.riderId, "")), 400);
      await riders.rejectRider(W.toReject.riderId, "The identity photos are unreadable.");
      const detail = (await riders.getAdminRider(W.toReject.riderId))!;
      expect(detail.status).toBe("rejected");
      expect(detail.statusNote).toBe("The identity photos are unreadable.");
      refused(await refusal("reject twice", () => riders.rejectRider(W.toReject.riderId, "Again.")), 409, '"rejected"', "only an application under review");
      expect(await auditCount("rider.reject", W.toReject.riderId)).toBe(1);
    });

    step("approving moves an application under review to approved, stamps who and when, and a second press is a 409", async () => {
      await riders.approveRider(W.review.riderId);
      const detail = (await riders.getAdminRider(W.review.riderId))!;
      expectShape(detail, shapes.riderDetail, "GET /admin/riders/:id (approved)");
      expect(detail.status).toBe("approved");
      expect(detail.approvedById).toBe(W.admin.userId);
      expect(detail.approvedAt).toBeDefined();
      expect("statusNote" in detail).toBe(false);
      refused(await refusal("approve twice", () => riders.approveRider(W.review.riderId)), 409, '"approved"', "only an application under review");
    });

    step("suspending needs a reason and takes an approved rider offline; reinstating clears the note; each is a guarded 409 the second time", async () => {
      refused(await refusal("suspend without a reason", () => riders.suspendRider(W.toSuspend.riderId, "")), 400);
      await W.db.rider.update({ where: { id: W.toSuspend.riderId }, data: { isOnline: true, onlineSince: new Date() } });

      await riders.suspendRider(W.toSuspend.riderId, "Two customers reported late food.");
      let detail = (await riders.getAdminRider(W.toSuspend.riderId))!;
      expect(detail).toMatchObject({ status: "suspended", statusNote: "Two customers reported late food.", isOnline: false });
      refused(await refusal("suspend twice", () => riders.suspendRider(W.toSuspend.riderId, "Again.")), 409, '"suspended"', "only an approved rider");
      // Somebody who is not approved cannot be reinstated.
      refused(await refusal("reinstate an approved rider", () => riders.reinstateRider(W.active.riderId)), 409, '"approved"', "only a suspended rider");

      await riders.reinstateRider(W.toSuspend.riderId);
      detail = (await riders.getAdminRider(W.toSuspend.riderId))!;
      expect(detail.status).toBe("approved");
      expect("statusNote" in detail).toBe(false);
    });

    step("the gig-registry stamp: an approved rider can be marked reported once, never twice, and an applicant never", async () => {
      // A rider who was never approved has nothing to report.
      refused(await refusal("gov-register a rejected rider", () => riders.markRiderGovRegistered(W.toReject.riderId)), 409, "never approved");

      await riders.markRiderGovRegistered(W.leaver.riderId);
      const detail = (await riders.getAdminRider(W.leaver.riderId))!;
      expect(detail.govRegisteredAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      refused(await refusal("gov-register twice", () => riders.markRiderGovRegistered(W.leaver.riderId)), 409, "already marked as reported on", DAYS.today);
      expect(await auditCount("rider.gov_registered", W.leaver.riderId)).toBe(1);
    });
  });

  // -------------------------------------------------------------------
  // 5. Cash: the limit and the adjustment
  // -------------------------------------------------------------------
  describe("cash — the limit and the ledger adjustment", () => {
    step("the cash limit is set and echoed on the detail; a value outside 0–20,000 is a 400", async () => {
      await riders.setRiderCashLimit(W.active.riderId, 2500);
      expect((await riders.getAdminRider(W.active.riderId))!.cashLimit).toBe(2500);
      expect(await auditCount("rider.cash_limit", W.active.riderId)).toBe(1);
      refused(await refusal("limit too high", () => riders.setRiderCashLimit(W.active.riderId, 20001)), 400);
      refused(await refusal("limit below zero", () => riders.setRiderCashLimit(W.active.riderId, -1)), 400);
      expect((await riders.getAdminRider(W.active.riderId))!.cashLimit).toBe(2500);
    });

    step("an adjustment writes one ledger row; a retry with the same key answers the same row and writes nothing", async () => {
      const key = randomUUID();
      const mark = recordedRequests().length;
      const first = await riders.adjustRiderCash(W.active.riderId, { amount: 25.5, note: "Float coins corrected" }, key);
      expectShape(first, shapes.cashAdjustmentResult, "PUT /admin/riders/:id/cash-adjustment");
      expect(first.amount).toBe(25.5);
      expect(first.note).toBe("Float coins corrected");
      // 490.50 + 25.50 = 516.00.
      expect(await ledgerBalance(W.active.riderId)).toBe(516);

      // The retry a timeout provokes: same operation, same key.
      const retry = await riders.adjustRiderCash(W.active.riderId, { amount: 25.5, note: "Float coins corrected" }, key);
      expect(retry).toEqual(first);
      expect(await ledgerBalance(W.active.riderId)).toBe(516);
      expect(await W.db.riderCashEntry.count({ where: { riderId: W.active.riderId, type: "adjustment" } })).toBe(1);
      // Both sends carried the caller's key — the module never minted its own.
      const sent = requestsSince(mark).filter((r) => r.method === "PUT");
      expect(sent.map((r) => r.idempotencyKey)).toEqual([key, key]);

      // A different operation is a different key, and a negative amount reduces what is owed: 516.00 − 16.00 = 500.00.
      const second = await riders.adjustRiderCash(W.active.riderId, { amount: -16, note: "Coins returned to the rider" }, randomUUID());
      expect(second.amount).toBe(-16);
      expect(second.id).not.toBe(first.id);
      expect(await ledgerBalance(W.active.riderId)).toBe(500);
      expect((await riders.getAdminRider(W.active.riderId))!.cashBalance).toBe(500);
      // Two adjustments, and a retry that must not count — but does (the same defect as the deposit's verify).
      pinnedDefect(
        "audit rows for two cash adjustments (one of them retried with the same key)",
        await W.db.adminAuditLog.count({ where: { action: "rider.cash_adjustment", targetId: W.active.riderId } }),
        3,
        2,
      );
    });

    step("a zero adjustment and one with no note are refused, and change nothing", async () => {
      refused(await refusal("zero adjustment", () => riders.adjustRiderCash(W.active.riderId, { amount: 0, note: "Nothing" }, randomUUID())), 400);
      refused(await refusal("no note", () => riders.adjustRiderCash(W.active.riderId, { amount: 5, note: "" }, randomUUID())), 400);
      expect(await ledgerBalance(W.active.riderId)).toBe(500);
    });
  });

  // -------------------------------------------------------------------
  // 6. The finance queues: deposits
  // -------------------------------------------------------------------
  describe("deposits — GET /admin/rider-deposits, verify, reject", () => {
    step("the queue opens on 'pending', oldest first, each row says who paid and what they owe; the counts are the table's", async () => {
      const page = await money.listRiderDeposits();
      expectShape(page, shapes.depositPage, "GET /admin/rider-deposits");
      expect(page.items.every((d) => d.status === "pending")).toBe(true);

      const ours = page.items.filter((d) => [W.deposits.d1, W.deposits.d2].includes(d.id));
      // Oldest first: d1 was submitted an hour before d2.
      expect(ours.map((d) => d.id)).toEqual([W.deposits.d1, W.deposits.d2]);
      expect(ours[0]).toMatchObject({ amount: 100.25, riderId: W.active.riderId, riderCashBalance: 500, rider: { id: W.active.riderId, fullName: W.active.fullName, phone: W.active.phone } });
      expect(ours[1].amount).toBe(75);

      const byStatus = await countsBy("RiderDeposit", "status");
      expect(page.summary).toEqual({ pending: byStatus.pending ?? 0, verified: byStatus.verified ?? 0, rejected: byStatus.rejected ?? 0 });
      expect(page.total).toBe(page.summary!.pending);
    });

    step("'all' is a real filter: every row, newest first, and the counts do not move", async () => {
      const pending = await money.listRiderDeposits({ status: "pending" });
      const all = await money.listRiderDeposits({ status: "all", pageSize: 100 });
      expectShape(all, shapes.depositPage, "GET /admin/rider-deposits?status=all");
      expect(all.total).toBe(all.summary!.pending + all.summary!.verified + all.summary!.rejected);
      expect(all.summary).toEqual(pending.summary);
      const createdAt = all.items.map((d) => Date.parse(d.createdAt));
      expect([...createdAt].sort((a, b) => b - a)).toEqual(createdAt);

      const verified = await money.listRiderDeposits({ status: "verified" });
      expect(verified.items.map((d) => d.id)).toContain(W.deposits.verified);
      const rejected = await money.listRiderDeposits({ status: "rejected" });
      const turnedDown = rejected.items.find((d) => d.id === W.deposits.rejected)!;
      expect(turnedDown.amount).toBe(40);
      // A rejected deposit without a stored reason has no `note` key, not a null one.
      expect("note" in turnedDown).toBe(false);
    });

    step("verifying takes the amount off the ledger once, in the same breath, and answers what the rider now owes", async () => {
      const key = randomUUID();
      const mark = recordedRequests().length;
      const verified = await money.verifyRiderDeposit(W.deposits.d1, key);
      expectShape(verified, shapes.deposit, "POST /admin/rider-deposits/:id/verify");
      expect(verified.status).toBe("verified");
      expect(verified.decidedAt).toBeDefined();
      // 500.00 − 100.25 = 399.75, read after the ledger row was written.
      expect(verified.riderCashBalance).toBe(399.75);
      expect(await ledgerBalance(W.active.riderId)).toBe(399.75);
      const entries = await W.db.riderCashEntry.findMany({ where: { depositId: W.deposits.d1 } });
      expect(entries).toHaveLength(1);
      expect(Number(entries[0].amount)).toBe(-100.25);

      // The retry: same key, same answer, no second ledger row.
      const retry = await money.verifyRiderDeposit(W.deposits.d1, key);
      expect(retry).toEqual(verified);
      expect(await W.db.riderCashEntry.count({ where: { depositId: W.deposits.d1 } })).toBe(1);
      expect(requestsSince(mark).map((r) => r.idempotencyKey)).toEqual([key, key]);

      // A second operation on a decided deposit is a 409 and does not move money.
      refused(await refusal("verify twice with a new key", () => money.verifyRiderDeposit(W.deposits.d1, randomUUID())), 409, 'already "verified"');
      expect(await ledgerBalance(W.active.riderId)).toBe(399.75);
      // DEFECT (openIssues): a replay answers from the stored result but still writes its audit row and still
      // messages the rider, so one verification reads as two in the trail and the rider is told twice.
      pinnedDefect("audit rows for one verified deposit after a retry with the same key", await auditCount("rider_deposit.verify", W.deposits.d1), 2, 1);
      pinnedDefect(
        "'Your deposit was verified' notifications after a retry with the same key",
        await W.db.notification.count({ where: { userId: W.active.userId, title: "Your deposit was verified", channel: "inapp" } }),
        2,
        1,
      );
    });

    step("rejecting needs a reason, keeps it, moves no money, and cannot be undone by verifying", async () => {
      refused(await refusal("reject without a reason", () => money.rejectRiderDeposit(W.deposits.d2, "")), 400);
      const mark = recordedRequests().length;
      const rejected = await money.rejectRiderDeposit(W.deposits.d2, "That UTR is not in the bank statement.");
      expectShape(rejected, shapes.deposit, "POST /admin/rider-deposits/:id/reject");
      expect(rejected).toMatchObject({ status: "rejected", note: "That UTR is not in the bank statement.", riderCashBalance: 399.75 });
      // A reject is unkeyed on the server, so the client sends no key.
      expect(requestsSince(mark)[0].idempotencyKey).toBeUndefined();

      expect(await ledgerBalance(W.active.riderId)).toBe(399.75);
      refused(await refusal("reject twice", () => money.rejectRiderDeposit(W.deposits.d2, "Again.")), 409, 'already "rejected"');
      refused(await refusal("verify a rejected deposit", () => money.verifyRiderDeposit(W.deposits.d2, randomUUID())), 409, 'already "rejected"');
      refused(await refusal("no such deposit", () => money.verifyRiderDeposit("cnosuchdeposit0000000000", randomUUID())), 404, "Deposit not found");

      // Nothing is waiting for that rider any more.
      expect((await riders.getAdminRider(W.active.riderId))!.pendingDepositsAmount).toBe(0);
    });
  });

  // -------------------------------------------------------------------
  // 7. The finance queues: payouts
  // -------------------------------------------------------------------
  describe("payouts — GET /admin/rider-payouts, generate, pay, reject", () => {
    step("with none cut yet the queue is empty of ours, and the overlap look answers no periods of ours", async () => {
      const page = await money.listRiderPayouts();
      expectShape(page, shapes.payoutPage, "GET /admin/rider-payouts");
      expect(page.items.filter((p) => p.riderId === W.payee.riderId)).toEqual([]);
      const looked = await money.listRiderPayoutPeriods();
      expect(Array.isArray(looked.periods)).toBe(true);
      expect(typeof looked.complete).toBe("boolean");
    });

    step("a period whose last day is today is refused with a sentence that names today (a day still running can still gain a delivery)", async () => {
      const error = refused(await refusal("unfinished period", () => money.generateRiderPayouts(period(DAYS.p1Start, DAYS.today), randomUUID())), 400, "not over yet", DAYS.today);
      expect(error.message).toContain("Choose an end date before today");
      // Nothing was cut.
      expect(await W.db.riderPayout.count({ where: { riderId: W.payee.riderId } })).toBe(0);
    });

    step("a period that ends before it starts is refused", async () => {
      refused(await refusal("backwards period", () => money.generateRiderPayouts({ periodStart: `${DAYS.p1End}T00:00:00.000Z`, periodEnd: `${DAYS.p1Start}T23:59:59.999Z` }, randomUUID())), 400, "periodEnd must be after periodStart");
    });

    step("generating a finished week cuts one payout per rider who earned: 65.50 earned, 20.00 owed and deducted, 45.50 to transfer", async () => {
      const key = randomUUID();
      const mark = recordedRequests().length;
      const result = await money.generateRiderPayouts(period(DAYS.p1Start, DAYS.p1End), key);
      expectShape(result, shapes.generateResult, "POST /admin/rider-payouts/generate");
      // The server answers 201 (the client cannot see it; the recorder can).
      expect(requestsSince(mark)[0].status).toBe(201);
      expect(requestsSince(mark)[0].idempotencyKey).toBe(key);

      const ours = result.items.filter((p) => p.riderId === W.payee.riderId);
      expect(ours).toHaveLength(1);
      const p1 = ours[0];
      // 40.50 (day −12) + 25.00 (day −9) = 65.50 earned; the payee owed 20.00 and it comes off; 65.50 − 20.00 = 45.50.
      expect(p1).toMatchObject({
        periodStart: DAYS.p1Start,
        periodEnd: DAYS.p1End,
        earnings: 65.5,
        cashDeducted: 20,
        adjustments: 0,
        net: 45.5,
        status: "pending",
        rider: { id: W.payee.riderId, fullName: W.payee.fullName, phone: W.payee.phone },
      });
      W.payouts.p1 = p1.id;
      // The deduction is a ledger row against the payout: 20.00 − 20.00 = 0 owed.
      expect(await ledgerBalance(W.payee.riderId)).toBe(0);
      expect(await W.db.riderCashEntry.count({ where: { payoutId: p1.id, type: "payout_deduction" } })).toBe(1);
      // Nobody of ours was skipped (a rider who earned nothing is neither cut nor reported).
      expect(result.skipped.filter((s) => s.riderId === W.active.riderId)).toEqual([]);

      // The retry a timeout provokes answers the same payouts and cuts no more.
      const retry = await money.generateRiderPayouts(period(DAYS.p1Start, DAYS.p1End), key);
      expect(retry).toEqual(result);
      expect(await W.db.riderPayout.count({ where: { riderId: W.payee.riderId } })).toBe(1);
      expect(await ledgerBalance(W.payee.riderId)).toBe(0);
    });

    step("cutting the same period again with a new key skips the rider as 'already_generated' and names them", async () => {
      const result = await money.generateRiderPayouts(period(DAYS.p1Start, DAYS.p1End), randomUUID());
      expectShape(result, shapes.generateResult, "POST /admin/rider-payouts/generate (repeat)");
      expect(result.items.filter((p) => p.riderId === W.payee.riderId)).toEqual([]);
      expect(result.skipped).toContainEqual({ riderId: W.payee.riderId, riderName: W.payee.fullName, reason: "already_generated" });
      expect(await W.db.riderPayout.count({ where: { riderId: W.payee.riderId } })).toBe(1);
    });

    step("a longer period that covers days already paid for is skipped as 'overlaps_existing' — a day is never paid twice", async () => {
      const result = await money.generateRiderPayouts(period(DAYS.p1Start, DAYS.p2End), randomUUID());
      expect(result.items.filter((p) => p.riderId === W.payee.riderId)).toEqual([]);
      expect(result.skipped).toContainEqual({ riderId: W.payee.riderId, riderName: W.payee.fullName, reason: "overlaps_existing" });
      expect(await W.db.riderPayout.count({ where: { riderId: W.payee.riderId } })).toBe(1);
    });

    step("an earlier period cuts its own payout: 30.00 earned, nothing owed any more, 30.00 to transfer", async () => {
      const result = await money.generateRiderPayouts(period(DAYS.p3Start, DAYS.p3End), randomUUID());
      const p3 = result.items.find((p) => p.riderId === W.payee.riderId)!;
      expect(p3).toMatchObject({ periodStart: DAYS.p3Start, periodEnd: DAYS.p3End, earnings: 30, cashDeducted: 0, net: 30, status: "pending" });
      W.payouts.p3 = p3.id;
    });

    step("the queue lists them newest period first, prints the table's counts, and the overlap look returns their periods and statuses", async () => {
      const page = await money.listRiderPayouts({ pageSize: 100 });
      expectShape(page, shapes.payoutPage, "GET /admin/rider-payouts");
      const ours = page.items.filter((p) => p.riderId === W.payee.riderId);
      expect(ours.map((p) => p.id)).toEqual([W.payouts.p1, W.payouts.p3]);
      const byStatus = await countsBy("RiderPayout", "status");
      expect(page.summary).toEqual({ pending: byStatus.pending ?? 0, paid: byStatus.paid ?? 0, rejected: byStatus.rejected ?? 0 });

      const all = await money.listRiderPayouts({ status: "all", pageSize: 100 });
      expect(all.total).toBe(all.summary!.pending + all.summary!.paid + all.summary!.rejected);

      const looked = await money.listRiderPayoutPeriods();
      expect(looked.periods).toEqual(expect.arrayContaining([
        { periodStart: DAYS.p1Start, periodEnd: DAYS.p1End, status: "pending" },
        { periodStart: DAYS.p3Start, periodEnd: DAYS.p3End, status: "pending" },
      ]));
      expect(looked.complete).toBe(all.total <= 100);
    });

    step("paying records the reference and stamps the time, once — the retry answers the same payout; a second operation is a 409", async () => {
      const key = randomUUID();
      const mark = recordedRequests().length;
      const paid = await money.payRiderPayout(W.payouts.p3, "UTR-CONTRACT-0001", key);
      expectShape(paid, shapes.payout, "POST /admin/rider-payouts/:id/pay");
      expect(paid).toMatchObject({ status: "paid", reference: "UTR-CONTRACT-0001", net: 30 });
      expect(paid.paidAt).toBeDefined();
      expect(requestsSince(mark)[0].idempotencyKey).toBe(key);

      const retry = await money.payRiderPayout(W.payouts.p3, "UTR-CONTRACT-0001", key);
      expect(retry).toEqual(paid);
      refused(await refusal("pay twice with a new key", () => money.payRiderPayout(W.payouts.p3, "UTR-2", randomUUID())), 409, "already been paid");
      refused(await refusal("reject a paid payout", () => money.rejectRiderPayout(W.payouts.p3, "Too late.")), 409, "already been paid");
      refused(await refusal("no such payout", () => money.payRiderPayout("cnosuchpayout00000000000", undefined, randomUUID())), 404, "Payout not found");
      pinnedDefect("audit rows for one paid payout after a retry with the same key", await auditCount("rider_payout.pay", W.payouts.p3), 2, 1);
    });

    step("rejecting needs a reason and puts the deduction back on the rider: 0.00 owed becomes 20.00 again", async () => {
      refused(await refusal("reject without a reason", () => money.rejectRiderPayout(W.payouts.p1, "")), 400);
      const rejected = await money.rejectRiderPayout(W.payouts.p1, "The bank returned the transfer.");
      expectShape(rejected, shapes.payout, "POST /admin/rider-payouts/:id/reject");
      expect(rejected.status).toBe("rejected");
      // The ledger keeps the deduction AND its reversal: −20.00 then +20.00.
      const entries = await W.db.riderCashEntry.findMany({ where: { payoutId: W.payouts.p1 }, orderBy: { createdAt: "asc" } });
      expect(entries.map((e: { type: string; amount: unknown }) => [e.type, Number(e.amount)])).toEqual([
        ["payout_deduction", -20],
        ["adjustment", 20],
      ]);
      expect(await ledgerBalance(W.payee.riderId)).toBe(20);
      expect((await riders.getAdminRider(W.payee.riderId))!.cashBalance).toBe(20);
      refused(await refusal("reject twice", () => money.rejectRiderPayout(W.payouts.p1, "Again.")), 409, "already been rejected");
    });

    step("a rejected payout blocks only its exact period; a different period over the same days is cut (65.50 earned, 20.00 owed again, 45.50 net)", async () => {
      // The exact period is held by the unique key — the open product decision, recorded here so a change to it is noticed.
      const exact = await money.generateRiderPayouts(period(DAYS.p1Start, DAYS.p1End), randomUUID());
      expect(exact.items.filter((p) => p.riderId === W.payee.riderId)).toEqual([]);
      expect(exact.skipped).toContainEqual({ riderId: W.payee.riderId, riderName: W.payee.fullName, reason: "already_generated" });

      // Nine days ending a day later: the two jobs are inside it, and the rejected payout claims none of those days.
      const longer = await money.generateRiderPayouts(period(DAYS.p1Start, DAYS.p2End), randomUUID());
      const p2 = longer.items.find((p) => p.riderId === W.payee.riderId)!;
      expect(p2).toMatchObject({ periodStart: DAYS.p1Start, periodEnd: DAYS.p2End, earnings: 65.5, cashDeducted: 20, net: 45.5, status: "pending" });
      W.payouts.p2 = p2.id;
    });

    step("a paid payout claims its days: a period inside them is skipped as 'overlaps_existing'", async () => {
      const inside = istDayAgo(27);
      const result = await money.generateRiderPayouts(period(inside, inside), randomUUID());
      expect(result.items.filter((p) => p.riderId === W.payee.riderId)).toEqual([]);
      expect(result.skipped).toContainEqual({ riderId: W.payee.riderId, riderName: W.payee.fullName, reason: "overlaps_existing" });
    });

    step("a payout with nothing to transfer can be closed without a reference", async () => {
      // The payee's second payout has 45.50 to send, so make a zero-net one: an owed balance larger than the earnings.
      await seedCashEntry(W.db, W.payee.riderId, "cod_collected", 500);
      // Its earnings would be 65.50 for the same days, but that period is taken; use the rider `active`, who owes 399.75 and earns 12.00 in a day of its own.
      const day = istDayAgo(40);
      const order = await seedOrder(W.db, W.scratch, { buyer: W.buyer, kitchens: [W.kitchen1] });
      await seedJob(W.db, { order, kitchen: W.kitchen1, addressId: W.buyer.addressId, status: "delivered", riderId: W.active.riderId, totalPay: 12, deliveredAt: istNoon(day) });
      const result = await money.generateRiderPayouts(period(day, day), randomUUID());
      const zero = result.items.find((p) => p.riderId === W.active.riderId)!;
      // 12.00 earned; 399.75 owed (500.00 on the ledger, less the 100.25 verified) covers it whole: 12.00 deducted, 0.00 net.
      expect(zero).toMatchObject({ earnings: 12, cashDeducted: 12, net: 0 });
      const paid = await money.payRiderPayout(zero.id, undefined, randomUUID());
      expect(paid.status).toBe("paid");
      expect("reference" in paid).toBe(false);
    });
  });

  // -------------------------------------------------------------------
  // 8. SOS
  // -------------------------------------------------------------------
  describe("SOS — GET /admin/sos, acknowledge, resolve", () => {
    step("the queue opens on 'open': open alerts newest first, each with who, where and which delivery; the counts are the table's", async () => {
      const page = await sosApi.listAdminSos();
      expectShape(page, shapes.sosPage, "GET /admin/sos");
      expect(page.items.every((s) => s.status === "open")).toBe(true);

      const mine = new Set(Object.values(W.sos));
      const ours = page.items.filter((s) => mine.has(s.id));
      // Newest first: open2 (5 minutes ago), open1 (10), noPhone (20).
      expect(ours.map((s) => s.id)).toEqual([W.sos.open2, W.sos.open1, W.sos.noPhone]);

      const open1 = ours[1];
      expect(open1).toMatchObject({
        status: "open",
        note: null,
        acknowledgedAt: null,
        acknowledgedBy: null,
        resolvedAt: null,
        resolvedBy: null,
        rider: { id: W.active.riderId, name: W.active.fullName, phone: W.active.phone, vehicleType: "bicycle", zoneName: W.seededZone.name },
        job: { id: W.jobs.locked.id, orderRef: W.orders.locked.orderNumber, status: "at_drop" },
      });
      expect(open1.lat).toBeCloseTo(DROP.lat, 6);
      expect(open1.lng).toBeCloseTo(DROP.lng, 6);
      // No fix and no delivery is `null`, never `0,0` and never missing.
      expect(ours[0]).toMatchObject({ lat: null, lng: null, job: null });

      const byStatus = await countsBy("RiderSosEvent", "status");
      expect(page.summary).toEqual({ open: byStatus.open ?? 0, acknowledged: byStatus.acknowledged ?? 0, resolved: byStatus.resolved ?? 0 });
      expect(page.total).toBe(page.summary.open);
    });

    step("a rider whose account has no phone number is an alert an admin can still read", async () => {
      const page = await sosApi.listAdminSos({ status: "all", pageSize: 100 });
      const alert = page.items.find((s) => s.id === W.sos.noPhone)!;
      expect(alert).toBeDefined();
      // The shape check above is written from `AdminSos`, so this is where a `phone: null` the type does not allow shows up.
      expectShape(alert, shapes.sos, "GET /admin/sos (a rider with no phone)");
    });

    step("'all' lists open alerts first and then the rest newest first, and every filter has its own rows", async () => {
      const all = await sosApi.listAdminSos({ status: "all", pageSize: 100 });
      expectShape(all, shapes.sosPage, "GET /admin/sos?status=all");
      expect(all.total).toBe(all.summary.open + all.summary.acknowledged + all.summary.resolved);
      const statuses = all.items.map((s) => s.status);
      const firstClosed = statuses.findIndex((s) => s !== "open");
      // No open alert after a closed one.
      expect(firstClosed === -1 || statuses.slice(firstClosed).every((s) => s !== "open")).toBe(true);
      const ours = all.items.filter((s) => Object.values(W.sos).includes(s.id)).map((s) => s.id);
      // Open (newest first), then acknowledged (30 minutes ago), then resolved (40).
      expect(ours).toEqual([W.sos.open2, W.sos.open1, W.sos.noPhone, W.sos.acknowledged, W.sos.resolved]);

      const acknowledged = await sosApi.listAdminSos({ status: "acknowledged" });
      expect(acknowledged.items.every((s) => s.status === "acknowledged")).toBe(true);
      expect(acknowledged.items.map((s) => s.id)).toContain(W.sos.acknowledged);
      const resolved = await sosApi.listAdminSos({ status: "resolved" });
      const closed = resolved.items.find((s) => s.id === W.sos.resolved)!;
      expect(closed).toMatchObject({ status: "resolved", note: "Called the rider: a flat tyre, sorted.", resolvedBy: { id: W.ridersOnly.userId }, acknowledgedBy: { id: W.ridersOnly.userId } });
      expect(closed.resolvedAt).not.toBeNull();
      // The counts do not move with the filter.
      expect(resolved.summary).toEqual(all.summary);
    });

    step("acknowledging records who and when; a second press is a 409 that names the first admin", async () => {
      const acknowledged = await sosApi.acknowledgeAdminSos(W.sos.open1);
      expectShape(acknowledged, shapes.sos, "POST /admin/sos/:id/acknowledge");
      expect(acknowledged.status).toBe("acknowledged");
      expect(acknowledged.acknowledgedBy).toEqual({ id: W.admin.userId, name: "Contract admin" });
      expect(acknowledged.acknowledgedAt).not.toBeNull();
      refused(await refusal("acknowledge twice", () => sosApi.acknowledgeAdminSos(W.sos.open1)), 409, "already acknowledged by Contract admin");
      expect(await auditCount("sos.acknowledge", W.sos.open1)).toBe(1);
    });

    step("resolving needs a note, keeps it, records who; a second press is a 409, and so is acknowledging a resolved alert", async () => {
      refused(await refusal("resolve with a blank note", () => sosApi.resolveAdminSos(W.sos.open1, "   ")), 400);
      const resolved = await sosApi.resolveAdminSos(W.sos.open1, "Rider is safe: a puncture, a bike was sent.");
      expectShape(resolved, shapes.sos, "POST /admin/sos/:id/resolve");
      expect(resolved).toMatchObject({ status: "resolved", note: "Rider is safe: a puncture, a bike was sent.", resolvedBy: { id: W.admin.userId, name: "Contract admin" } });
      expect(resolved.acknowledgedBy?.id).toBe(W.admin.userId);
      refused(await refusal("resolve twice", () => sosApi.resolveAdminSos(W.sos.open1, "Again.")), 409, "already resolved by Contract admin");
      refused(await refusal("acknowledge a resolved alert", () => sosApi.acknowledgeAdminSos(W.sos.open1)), 409, "already resolved");
      refused(await refusal("no such alert", () => sosApi.acknowledgeAdminSos("cnosuchsos0000000000000")), 404, "was not found");
    });

    step("an open alert can be resolved directly, without being acknowledged first", async () => {
      const resolved = await sosApi.resolveAdminSos(W.sos.open2, "False alarm: pocket press.");
      expect(resolved.status).toBe("resolved");
      // Never acknowledged, so there is nobody to name.
      expect(resolved.acknowledgedBy).toBeNull();
      expect(resolved.acknowledgedAt).toBeNull();
      const page = await sosApi.listAdminSos();
      expect(page.summary.open).toBe((await countsBy("RiderSosEvent", "status")).open ?? 0);
    });
  });

  // -------------------------------------------------------------------
  // 9. Zones
  // -------------------------------------------------------------------
  describe("zones — /admin/riders/zones", () => {
    step("the list is every zone, by name, in the shape the screen draws", async () => {
      const zones = await zonesApi.listZones();
      expectShape(zones, t.arrayOf(shapes.zone), "GET /admin/riders/zones");
      const names = zones.map((z) => z.name);
      expect(names).toContain(W.seededZone.name);
      // By name: the order the screen lists them in.
      expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    });

    step("creating a zone answers the zone, defaulting nothing the form sent", async () => {
      W.createdZoneName = `Contract Zone ${RUN}`;
      const created = await zonesApi.createZone({ name: W.createdZoneName, city: "Mohali", centerLat: 30.7046, centerLng: 76.7179, radiusKm: 5 });
      expectShape(created, shapes.zone, "POST /admin/riders/zones");
      expectEcho("the zone the form sent", created, { name: W.createdZoneName, city: "Mohali", centerLat: 30.7046, centerLng: 76.7179, radiusKm: 5, isActive: true });
      W.createdZoneId = created.id;
      W.scratch.track("DeliveryZone", created.id);
      expect(await auditCount("rider_zone.create", created.id)).toBe(1);
      expect((await zonesApi.listZones()).map((z) => z.id)).toContain(created.id);
    });

    step("a duplicate name is a 409 that names it; a centre outside the service area, a radius outside 3–10 km and a fractional radius are 400s", async () => {
      refused(
        await refusal("duplicate zone", () => zonesApi.createZone({ name: W.createdZoneName, city: "Mohali", centerLat: 30.7, centerLng: 76.7, radiusKm: 5 })),
        409,
        W.createdZoneName,
        "already exists",
      );
      refused(await refusal("centre in the ocean", () => zonesApi.createZone({ name: `Far ${RUN}`, city: "Nowhere", centerLat: 12.9, centerLng: 77.6, radiusKm: 5 })), 400);
      refused(await refusal("radius too big", () => zonesApi.createZone({ name: `Big ${RUN}`, city: "Mohali", centerLat: 30.7, centerLng: 76.7, radiusKm: 11 })), 400);
      refused(await refusal("radius too small", () => zonesApi.createZone({ name: `Small ${RUN}`, city: "Mohali", centerLat: 30.7, centerLng: 76.7, radiusKm: 2 })), 400);
      refused(await refusal("fractional radius", () => zonesApi.createZone({ name: `Half ${RUN}`, city: "Mohali", centerLat: 30.7, centerLng: 76.7, radiusKm: 5.5 })), 400);
      // None of them was created.
      expect(await W.db.deliveryZone.count({ where: { name: { in: [`Far ${RUN}`, `Big ${RUN}`, `Small ${RUN}`, `Half ${RUN}`] } } })).toBe(0);
    });

    step("a zone is closed and reopened with { isActive }, edited field by field, and never deleted; a taken name and an unknown id are refused", async () => {
      const closed = await zonesApi.updateZone(W.createdZoneId, { isActive: false });
      expectShape(closed, shapes.zone, "PATCH /admin/riders/zones/:id");
      expect(closed.isActive).toBe(false);
      // Nothing else moved.
      expect(closed).toMatchObject({ name: W.createdZoneName, city: "Mohali", radiusKm: 5 });

      const renamed = await zonesApi.updateZone(W.createdZoneId, { name: `Contract Zone Renamed ${RUN}`, radiusKm: 7, isActive: true });
      expect(renamed).toMatchObject({ name: `Contract Zone Renamed ${RUN}`, radiusKm: 7, isActive: true });

      refused(await refusal("rename onto a taken name", () => zonesApi.updateZone(W.createdZoneId, { name: W.seededZone.name })), 409, W.seededZone.name, "already exists");
      refused(await refusal("no such zone", () => zonesApi.updateZone("cnosuchzone000000000000", { isActive: false })), 404, "Zone not found");
      refused(await refusal("radius out of range", () => zonesApi.updateZone(W.createdZoneId, { radiusKm: 30 })), 400);
      expect((await W.db.deliveryZone.findUniqueOrThrow({ where: { id: W.createdZoneId } })).radiusKm).toBe(7);
      expect(await auditCount("rider_zone.update", W.createdZoneId)).toBe(2);
    });

    // ---- R7: the cells a zone is painted out of ------------------------
    // The DATABASE is the second opinion throughout: cells are read back with SQL, and the
    // counts the panel prints (active zones, cells held, unzoned open jobs) are recomputed
    // here from the tables, sharing no code with the server.
    const cellsOf = async (zoneId: string): Promise<string[]> =>
      (await W.db.deliveryZoneCell.findMany({ where: { zoneId }, select: { cell: true } })).map((r: { cell: string }) => r.cell).sort();
    // Real res-7 cells (computed once with h3-js and pasted, because h3-js never leaves the server):
    // Mumbai and Delhi are valid, and 1,000+ km from the seeded zone's centre. The res-9 and res-6
    // ones are cells of the wrong size.
    const FAR_RES7_CELL = "87608b0b6ffffff";
    const RES9_CELL = "893d14699c7ffff";
    const RES6_CELL = "863d1469fffffff";

    step("creating a zone also writes its starter cells: the response counts what the database holds, and the audit row carries the count", async () => {
      const zone = (await zonesApi.listZones()).find((z) => z.id === W.createdZoneId)!;
      const inDb = await cellsOf(W.createdZoneId);
      // A 5 km circle around Mohali holds some res-7 hexagons (avg 5.16 km² each) and not the whole city.
      expect(inDb.length).toBeGreaterThan(3);
      expect(inDb.length).toBeLessThan(60);
      expect(zone.cellCount).toBe(inDb.length);
      expect(new Set(inDb).size).toBe(inDb.length);
      const audit = await W.db.adminAuditLog.findFirst({ where: { action: "rider_zone.create", targetId: W.createdZoneId } });
      expect(audit?.metadata).toMatchObject({ starterCells: inDb.length });
    });

    step("the grid is a list of hexagons: an opaque 15-hex id, six corners, and the zone that holds each — null where none does", async () => {
      const grid = await zonesApi.getZoneGrid();
      expectShape(grid, shapes.zoneGrid, "GET /admin/riders/zones/grid");
      expect(grid.cells.length).toBeGreaterThan(50);
      const ids = grid.cells.map((c) => c.cell);
      expect(new Set(ids).size).toBe(ids.length);
      // No pentagon anywhere near a tricity: every outline has six corners, and a centre sits inside its own outline's box.
      for (const c of grid.cells) {
        expect(c.boundary).toHaveLength(6);
        const lats = c.boundary.map((p) => p.lat);
        const lngs = c.boundary.map((p) => p.lng);
        expect(c.center.lat).toBeGreaterThan(Math.min(...lats));
        expect(c.center.lat).toBeLessThan(Math.max(...lats));
        expect(c.center.lng).toBeGreaterThan(Math.min(...lngs));
        expect(c.center.lng).toBeLessThan(Math.max(...lngs));
      }
      // The holder is what the tables say, cell by cell.
      const held = await W.db.deliveryZoneCell.findMany({ select: { cell: true, zoneId: true } });
      const holderOf = new Map<string, string>(held.map((r: { cell: string; zoneId: string }) => [r.cell, r.zoneId]));
      for (const c of grid.cells) expect(c.zoneId).toBe(holderOf.get(c.cell) ?? null);
      // Every held cell is on the map, and some cells are free to paint.
      for (const cell of holderOf.keys()) expect(ids).toContain(cell);
      expect(grid.cells.some((c) => c.zoneId === null)).toBe(true);
      expect(grid.cells.some((c) => c.zoneId === W.createdZoneId)).toBe(true);
    });

    step("painting cells is a full replacement, all or nothing: the answer counts them, the database holds exactly them, the audit row counts what moved", async () => {
      const grid = await zonesApi.getZoneGrid();
      const nearest = grid.cells
        .filter((c) => c.zoneId === null)
        .sort((a, b) => Math.hypot(a.center.lat - PICKUP.lat, a.center.lng - PICKUP.lng) - Math.hypot(b.center.lat - PICKUP.lat, b.center.lng - PICKUP.lng))
        .map((c) => c.cell);
      expect(nearest.length).toBeGreaterThanOrEqual(4);
      const [a, b, c, d] = nearest;

      const first = await zonesApi.setZoneCells(W.seededZone.id, [a, b, c]);
      expectShape(first, shapes.zone, "PUT /admin/riders/zones/:id/cells");
      expect(first).toMatchObject({ id: W.seededZone.id, name: W.seededZone.name, cellCount: 3 });
      expect(await cellsOf(W.seededZone.id)).toEqual([a, b, c].sort());
      expect(await auditCount("rider_zone.cells_set", W.seededZone.id)).toBe(1);

      // The array is the WHOLE set: b and c out, d in, a kept — and a repeated id is one cell.
      const second = await zonesApi.setZoneCells(W.seededZone.id, [d, a, d]);
      expect(second.cellCount).toBe(2);
      expect(await cellsOf(W.seededZone.id)).toEqual([a, d].sort());
      expect(await auditCount("rider_zone.cells_set", W.seededZone.id)).toBe(2);

      // The grid now says so, and the freed cells are free again.
      const after = await zonesApi.getZoneGrid();
      const holder = (cell: string) => after.cells.find((x) => x.cell === cell)?.zoneId;
      expect([holder(a), holder(d), holder(b), holder(c)]).toEqual([W.seededZone.id, W.seededZone.id, null, null]);
      // The list carries the same count.
      expect((await zonesApi.listZones()).find((z) => z.id === W.seededZone.id)?.cellCount).toBe(2);
    });

    step("a cell another zone holds is a 409 that names that zone, and nothing moves — not even the cells that were free", async () => {
      const before = await cellsOf(W.seededZone.id);
      const held = await cellsOf(W.createdZoneId);
      const free = (await zonesApi.getZoneGrid()).cells.find((c) => c.zoneId === null)!.cell;
      const error = refused(
        await refusal("a held cell", () => zonesApi.setZoneCells(W.seededZone.id, [...before, held[0], free])),
        409,
        `Contract Zone Renamed ${RUN}`,
        "already belong to",
      );
      // The sentence names the zone and never a cell id.
      expect(error.message).not.toMatch(/[0-9a-f]{15}/);
      expect(await cellsOf(W.seededZone.id)).toEqual(before);
      expect(await cellsOf(W.createdZoneId)).toEqual(held);
    });

    step("a cell that is not one of the map's, a hexagon of the wrong size, one a continent away, an unknown zone and a malformed body are refused, each with a sentence", async () => {
      const before = await cellsOf(W.seededZone.id);
      const audits = await auditCount("rider_zone.cells_set", W.seededZone.id);
      for (const [why, cells] of [
        ["not a cell", ["not-a-cell"]],
        ["all zeros", ["000000000000000"]],
        ["a res-9 cell", [RES9_CELL]],
        ["a res-6 cell", [RES6_CELL]],
        ["a real cell 1,000 km away", [FAR_RES7_CELL]],
      ] as const) {
        const error = refused(await refusal(why, () => zonesApi.setZoneCells(W.seededZone.id, [...cells])), 400);
        expect(error.message).not.toMatch(/[0-9a-f]{15}/);
      }
      refused(await refusal("no such zone", () => zonesApi.setZoneCells("cnosuchzone000000000000", [])), 404, "Zone not found");
      // Nothing was written by any of them.
      expect(await cellsOf(W.seededZone.id)).toEqual(before);
      expect(await auditCount("rider_zone.cells_set", W.seededZone.id)).toBe(audits);
    });

    step("coverage says which geometry decides, and its counts are the tables' own; a kitchen is a name and a coarse place, never an address", async () => {
      const coverage = await zonesApi.getZoneCoverage();
      expectShape(coverage, shapes.zoneCoverage, "GET /admin/riders/zones/coverage");
      // The contract server runs with the flag unset: circles decide.
      expect(coverage.cellsDecide).toBe(false);
      const [{ active }] = await W.db.$queryRawUnsafe<{ active: number }[]>(`SELECT count(*)::int AS active FROM "DeliveryZone" WHERE "isActive" = true`);
      const [{ held }] = await W.db.$queryRawUnsafe<{ held: number }[]>(
        `SELECT count(*)::int AS held FROM "DeliveryZoneCell" c JOIN "DeliveryZone" z ON z.id = c."zoneId" WHERE z."isActive" = true`,
      );
      const [{ open }] = await W.db.$queryRawUnsafe<{ open: number }[]>(
        `SELECT count(*)::int AS open FROM "DeliveryJob" WHERE "zoneId" IS NULL AND status::text NOT IN ('delivered','failed','cancelled','returned')`,
      );
      expect(coverage.activeZones).toBe(active);
      expect(coverage.cellsHeld).toBe(held);
      expect(coverage.unzonedOpenJobs).toBe(open);
      // The seeded jobs include open ones with no zone, so this is not vacuously zero.
      expect(coverage.unzonedOpenJobs).toBeGreaterThan(0);
      expect(coverage.kitchensOutside.length).toBeLessThanOrEqual(50);
      expect(coverage.kitchensOutsideTotal).toBeGreaterThanOrEqual(coverage.kitchensOutside.length);
      const names = coverage.kitchensOutside.map((k) => k.name);
      expect(names).toEqual([...names].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)));
      assertNoKeys(coverage, ["lat", "lng", "latitude", "longitude", "address", "pickupAddress", "pickupLine1", "phone"], "GET /admin/riders/zones/coverage");
    });

    step("closing a zone keeps its cells and takes them out of the count; reopening brings them back", async () => {
      const before = await zonesApi.getZoneCoverage();
      const cells = await cellsOf(W.seededZone.id);
      const closed = await zonesApi.updateZone(W.seededZone.id, { isActive: false });
      expect(closed).toMatchObject({ isActive: false, cellCount: cells.length });
      expect(await cellsOf(W.seededZone.id)).toEqual(cells);
      const during = await zonesApi.getZoneCoverage();
      expect(during.activeZones).toBe(before.activeZones - 1);
      expect(during.cellsHeld).toBe(before.cellsHeld - cells.length);
      // The cells are still taken: the grid still says who holds them.
      const grid = await zonesApi.getZoneGrid();
      for (const cell of cells) expect(grid.cells.find((c) => c.cell === cell)?.zoneId).toBe(W.seededZone.id);
      await zonesApi.updateZone(W.seededZone.id, { isActive: true });
      expect(await zonesApi.getZoneCoverage()).toMatchObject({ activeZones: before.activeZones, cellsHeld: before.cellsHeld });
    });
  });

  // -------------------------------------------------------------------
  // 10. Deliveries
  // -------------------------------------------------------------------
  describe("deliveries — /admin/deliveries", () => {
    const detailOf = (list: AdminDeliveryDetail[]): AdminDeliveryDetail => {
      expect(list).toHaveLength(1);
      return list[0];
    };

    step("dispatching by the order number an operator has: one detail, unassigned, with the pickup and drop an operator needs", async () => {
      // Typed lower case, as a person types it: the server matches it without regard to case.
      const list = await deliveries.createDelivery({ orderNumber: W.orders.o1.orderNumber.toLowerCase() });
      expectShape(list, shapes.deliveryDetailList, "POST /admin/deliveries");
      const job = detailOf(list);
      W.deliveryFromApi = { a: job.id, b: "", o: "" };
      expect(job).toMatchObject({
        status: "unassigned",
        orderId: W.orders.o1.id,
        orderNumber: W.orders.o1.orderNumber,
        vendor: { id: W.kitchen1.vendorId, name: W.kitchen1.name },
        otpAttempts: 0,
        pickup: { addressLine1: "H.No. 7, Sector 34", pincode: "160034", phone: "9000000001" },
        drop: { recipientName: "Priya Sharma", addressLine1: "H.No. 42, Sector 35-B", city: "Chandigarh", pincode: "160035", phone: "9123456789" },
      });
      expect(job.pickup.lat).toBeCloseTo(PICKUP.lat, 6);
      expect(job.drop.lng).toBeCloseTo(DROP.lng, 6);
      expect(job.jobNumber).toMatch(/^HKD-\d{6}-[0-9A-Z]{5}$/);
      expect(job.deliveryOtp).toMatch(/^\d{4}$/);
      expect(job.distanceKm).toBeGreaterThan(0);
      expect(job.pay.totalPay).toBeGreaterThan(0);
      // Paid by wallet: nothing for a rider to collect.
      expect("codAmount" in job).toBe(false);
      expect("rider" in job).toBe(false);
      expect(job.offers).toEqual([]);
      expect(job.proofs).toEqual([]);
      expect(await auditCount("delivery.create", job.id)).toBe(1);

      // Asking again (or by the internal id) answers the job that is already there, not a second one.
      const again = detailOf(await deliveries.createDelivery({ orderId: W.orders.o1.id }));
      expect(again.id).toBe(job.id);
      expect(await W.db.deliveryJob.count({ where: { orderId: W.orders.o1.id } })).toBe(1);
    });

    step("an order with two kitchens is refused with a sentence naming both; naming one dispatches that parcel alone", async () => {
      const error = refused(await refusal("two kitchens", () => deliveries.createDelivery({ orderNumber: W.orders.o2.orderNumber })), 400, W.kitchen1.name, W.kitchen2.name);
      expect(error.message).toContain("2 kitchens");
      expect(await W.db.deliveryJob.count({ where: { orderId: W.orders.o2.id } })).toBe(0);

      const job = detailOf(await deliveries.createDelivery({ orderNumber: W.orders.o2.orderNumber, vendorId: W.kitchen1.vendorId }));
      expect(job.vendor.id).toBe(W.kitchen1.vendorId);
      W.deliveryFromApi.b = job.id;
      // Only that kitchen's parcel exists.
      expect(await W.db.deliveryJob.count({ where: { orderId: W.orders.o2.id } })).toBe(1);
    });

    step("an order that cannot be delivered, and a request that names no order or two, are refused with the reason", async () => {
      refused(await refusal("cancelled order", () => deliveries.createDelivery({ orderNumber: W.orders.cancelled.orderNumber })), 409, W.orders.cancelled.orderNumber, "was cancelled");
      refused(await refusal("delivered order", () => deliveries.createDelivery({ orderNumber: W.orders.delivered.orderNumber })), 409, "has already been delivered");
      refused(await refusal("unpaid order", () => deliveries.createDelivery({ orderNumber: W.orders.pending.orderNumber })), 409, "has not been paid yet");
      refused(await refusal("no such number", () => deliveries.createDelivery({ orderNumber: "HK-NOPE-0000" })), 404, "No order has that number");
      // The type forbids both fields; a caller that sent them anyway is refused rather than guessed at.
      const both = { orderNumber: W.orders.o1.orderNumber, orderId: W.orders.o1.id } as unknown as Parameters<typeof deliveries.createDelivery>[0];
      refused(await refusal("both order fields", () => deliveries.createDelivery(both)), 400, "not both");
      const neither = {} as unknown as Parameters<typeof deliveries.createDelivery>[0];
      refused(await refusal("neither order field", () => deliveries.createDelivery(neither)), 400, "Say which order");
      refused(await refusal("no such id", () => deliveries.createDelivery({ orderId: "cnosuchorder000000000000" })), 404, "Order not found");
      // Nothing was created by any of them.
      expect(await W.db.deliveryJob.count({ where: { orderId: { in: [W.orders.cancelled.id, W.orders.delivered.id, W.orders.pending.id] } } })).toBe(0);
    });

    step("the queue's four tabs are a partition of every job, each row says whether it needs a hand, and the counts are the table's", async () => {
      const everything = await deliveries.listDeliveries({ pageSize: 100 });
      expectShape(everything, shapes.deliveriesPage, "GET /admin/deliveries");
      expect(everything.summary).toEqual(await expectedDeliverySummary());
      // Every job is in exactly one tab.
      const sum = everything.summary!;
      expect(sum.needsHand + sum.active + sum.delivered + sum.cancelled).toBe(everything.total);

      const idsOf = (page: { items: { id: string }[] }) => new Set(page.items.map((i) => i.id));
      const needsHand = await deliveries.listDeliveries({ group: "needs_hand", pageSize: 100 });
      expectShape(needsHand, shapes.deliveriesPage, "GET /admin/deliveries?group=needs_hand");
      // Unassigned (the two dispatched by hand), failed, and a job at the door whose code has locked.
      for (const id of [W.deliveryFromApi.a, W.deliveryFromApi.b, W.jobs.failed.id, W.jobs.locked.id]) expect(idsOf(needsHand).has(id)).toBe(true);
      // A job at the door with attempts to spare is moving, not stuck; a delivered one is done.
      for (const id of [W.jobs.open.id, W.jobs.p1.id]) expect(idsOf(needsHand).has(id)).toBe(false);
      expect(needsHand.items.every((i) => i.needsHand)).toBe(true);
      expect(needsHand.total).toBe(sum.needsHand);

      const active = await deliveries.listDeliveries({ group: "active", pageSize: 100 });
      expect(idsOf(active).has(W.jobs.open.id)).toBe(true);
      expect(idsOf(active).has(W.jobs.locked.id)).toBe(false);
      expect(active.items.every((i) => !i.needsHand)).toBe(true);
      expect(active.total).toBe(sum.active);

      const delivered = await deliveries.listDeliveries({ group: "delivered", pageSize: 100 });
      for (const id of [W.jobs.p1.id, W.jobs.p2.id, W.jobs.p3.id]) expect(idsOf(delivered).has(id)).toBe(true);
      expect(delivered.items.every((i) => i.status === "delivered")).toBe(true);
      expect(delivered.total).toBe(sum.delivered);

      // A group wins over a status sent with it.
      const both = await deliveries.listDeliveries({ group: "needs_hand", status: "delivered", pageSize: 100 });
      expect(idsOf(both).has(W.deliveryFromApi.a)).toBe(true);
      expect(both.items.some((i) => i.status === "delivered")).toBe(false);
      // A status alone still works, and the counts never move with the filter.
      const failed = await deliveries.listDeliveries({ status: "failed", pageSize: 100 });
      expect(failed.items.every((i) => i.status === "failed")).toBe(true);
      expect(failed.summary).toEqual(everything.summary);
    });

    step("a row carries the order number, the kitchen, the drop city, the rider and the pay", async () => {
      const page = await deliveries.listDeliveries({ group: "needs_hand", pageSize: 100 });
      const failed = page.items.find((i) => i.id === W.jobs.failed.id)!;
      expect(failed).toMatchObject({
        jobNumber: W.jobs.failed.jobNumber,
        orderNumber: W.orders.failed.orderNumber,
        needsHand: true,
        status: "failed",
        vendorName: W.kitchen1.name,
        dropCity: "Chandigarh",
        zoneName: W.seededZone.name,
        riderId: W.active.riderId,
        riderName: W.active.fullName,
        pay: 25,
      });
      expect("codAmount" in failed).toBe(false);
      const fresh = page.items.find((i) => i.id === W.deliveryFromApi.a)!;
      // Nobody is assigned yet, so neither key is there.
      expect("riderId" in fresh).toBe(false);
      expect("riderName" in fresh).toBe(false);
    });

    step("paging: the same total on every page, and no row on two of them", async () => {
      const first = await deliveries.listDeliveries({ pageSize: 2, page: 1 });
      const second = await deliveries.listDeliveries({ pageSize: 2, page: 2 });
      expect(first.items).toHaveLength(2);
      expect(second.total).toBe(first.total);
      expect(first.items.some((a) => second.items.some((b) => b.id === a.id))).toBe(false);
    });

    step("a delivery's page carries its offers, proof photos and location pings, newest ping first", async () => {
      const detail = (await deliveries.getDelivery(W.jobs.locked.id))!;
      expectShape(detail, shapes.deliveryDetail, "GET /admin/deliveries/:id");
      expect(detail).toMatchObject({
        status: "at_drop",
        otpAttempts: 5,
        deliveryOtp: "4821",
        orderNumber: W.orders.locked.orderNumber,
        rider: { id: W.active.riderId, name: W.active.fullName, vehicleType: "bicycle" },
      });
      expect(detail.offers).toHaveLength(1);
      expect(detail.offers[0]).toMatchObject({ riderId: W.active.riderId, riderName: W.active.fullName, status: "accepted" });
      expect(detail.offers[0].respondedAt).toBeDefined();
      expect(detail.proofs).toHaveLength(1);
      expect(detail.proofs[0]).toMatchObject({ stage: "drop", url: "/uploads/contract/proof.webp" });
      expect(detail.pings).toHaveLength(2);
      expect(Date.parse(detail.pings[0].recordedAt)).toBeGreaterThan(Date.parse(detail.pings[1].recordedAt));
      expect(detail.pings[0].accuracyM).toBe(8);
    });

    step("a delivery that is not there is `undefined` (a 404), not an error", async () => {
      expect(await deliveries.getDelivery("cnosuchdelivery0000000000")).toBeUndefined();
    });

    step("reassigning: a named approved rider takes it directly; none returns it to the queue; a rider who is not approved is refused", async () => {
      const assigned = await deliveries.reassignDelivery(W.deliveryFromApi.a, W.active.riderId);
      expectShape(assigned, shapes.deliveryDetail, "POST /admin/deliveries/:id/reassign (a rider)");
      expect(assigned.status).toBe("accepted");
      expect(assigned.rider).toEqual({ id: W.active.riderId, name: W.active.fullName, vehicleType: "bicycle" });
      expect(assigned.acceptedAt).toBeDefined();

      refused(await refusal("reassign to a rejected rider", () => deliveries.reassignDelivery(W.deliveryFromApi.a, W.toReject.riderId)), 400, "not an approved rider");

      const queued = await deliveries.reassignDelivery(W.deliveryFromApi.a);
      expect(queued.status).toBe("unassigned");
      expect("rider" in queued).toBe(false);
      expect("acceptedAt" in queued).toBe(false);

      const direct = await deliveries.reassignDelivery(W.deliveryFromApi.a, W.toSuspend.riderId);
      expect(direct.rider?.id).toBe(W.toSuspend.riderId);
      expect(await auditCount("delivery.reassign", W.deliveryFromApi.a)).toBe(3);

      refused(await refusal("reassign a delivered job", () => deliveries.reassignDelivery(W.jobs.p1.id, W.active.riderId)), 409, '"delivered"', "can no longer be reassigned");
    });

    step("a rider mid-delivery cannot be deactivated (the sentence names the job); once it is cancelled they can", async () => {
      refused(
        await refusal("deactivate mid-delivery", () => riders.deactivateRider(W.toSuspend.riderId, "Leaving the platform.")),
        409,
        "mid-delivery on job",
        (await W.db.deliveryJob.findUniqueOrThrow({ where: { id: W.deliveryFromApi.a } })).jobNumber,
      );
      expect((await W.db.rider.findUniqueOrThrow({ where: { id: W.toSuspend.riderId } })).status).toBe("approved");

      refused(await refusal("cancel without a reason", () => deliveries.cancelDelivery(W.deliveryFromApi.a, "")), 400);
      const cancelled = await deliveries.cancelDelivery(W.deliveryFromApi.a, "The kitchen closed early.");
      expectShape(cancelled, shapes.deliveryDetail, "POST /admin/deliveries/:id/cancel");
      expect(cancelled).toMatchObject({ status: "cancelled", cancelReason: "The kitchen closed early." });
      refused(await refusal("cancel twice", () => deliveries.cancelDelivery(W.deliveryFromApi.a, "Again.")), 409, 'already "cancelled"');
      refused(await refusal("cancel a delivered job", () => deliveries.cancelDelivery(W.jobs.p1.id, "Too late.")), 409, 'already "delivered"');
      // It joined the fourth tab.
      const tab = await deliveries.listDeliveries({ group: "cancelled", pageSize: 100 });
      expect(tab.items.map((i) => i.id)).toContain(W.deliveryFromApi.a);

      // Now the rider can go.
      await riders.deactivateRider(W.toSuspend.riderId, "Their engagement ended.");
      const detail = (await riders.getAdminRider(W.toSuspend.riderId))!;
      expectShape(detail, shapes.riderDetail, "GET /admin/riders/:id (deactivated)");
      expect(detail).toMatchObject({ status: "deactivated", statusNote: "Their engagement ended.", isOnline: false });
      // Approved once, so the registry's exit date is stamped.
      expect(detail.exitedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(await auditCount("rider.deactivate", W.toSuspend.riderId)).toBe(1);
    });

    step("overriding a delivery to delivered needs a reason, closes the order it was the last parcel of, and cannot be repeated", async () => {
      const job = detailOf(await deliveries.createDelivery({ orderNumber: W.orders.override.orderNumber }));
      W.deliveryFromApi.o = job.id;
      refused(await refusal("override without a reason", () => deliveries.markDeliveryDelivered(job.id, "")), 400);

      const delivered = await deliveries.markDeliveryDelivered(job.id, "The buyer lost their phone; the kitchen confirmed.");
      expectShape(delivered, shapes.deliveryDetail, "POST /admin/deliveries/:id/override-deliver");
      expect(delivered.status).toBe("delivered");
      expect(delivered.deliveredAt).toBeDefined();
      // It was the only parcel of that order, so the order is delivered too — the side effect a buyer sees.
      expect((await W.db.order.findUniqueOrThrow({ where: { id: W.orders.override.id } })).status).toBe("delivered");
      expect(await auditCount("delivery.override_deliver", job.id)).toBe(1);

      refused(await refusal("override twice", () => deliveries.markDeliveryDelivered(job.id, "Again.")), 409, "already delivered");
      refused(await refusal("override a cancelled job", () => deliveries.markDeliveryDelivered(W.deliveryFromApi.a, "Nope.")), 409, '"cancelled"', "cannot be marked delivered");
    });

    // -----------------------------------------------------------------
    // Marking a delivery delivered by hand decides the rider's cash (R4 round 4)
    // -----------------------------------------------------------------
    // The rider's own `deliver` writes a `cod_collected` ledger row when cash changed hands; the admin
    // override used to write nothing, so a cash delivery resolved by hand left the platform's money on
    // nobody's books. The server now REQUIRES an answer where there is a cash amount and a rider.
    // Four orders, dispatched through the real route so the amount on each job is the server's own:
    //   collected  cash 349, a rider holds it        none    cash 275, a rider holds it
    //   nobody     cash 120, nobody holds it         prepaid paid by wallet, a rider holds it
    step("a cash-on-delivery delivery a rider holds cannot be marked delivered without saying whether they collected the cash: the 400 names the amount, and nothing moves", async () => {
      const rider = await seedRider(W.db, W.scratch, { status: "approved", fullName: `Cashier ${RUN}`, application: true });
      const order = (amount: number, method: "cod" | "wallet") => seedOrder(W.db, W.scratch, { buyer: W.buyer, kitchens: [W.kitchen1], method, amount });
      const orders = { collected: await order(349, "cod"), none: await order(275, "cod"), nobody: await order(120, "cod"), prepaid: await order(200, "wallet") };

      const dispatched = {} as Record<keyof typeof orders, AdminDeliveryDetail>;
      for (const name of Object.keys(orders) as Array<keyof typeof orders>) {
        dispatched[name] = detailOf(await deliveries.createDelivery({ orderNumber: orders[name].orderNumber }));
        expectShape(dispatched[name], shapes.deliveryDetail, `POST /admin/deliveries (${name})`);
      }
      // The cash amount is the order's total less what the wallet paid (nothing here), to the rupee; a prepaid order carries none.
      expect(dispatched.collected.codAmount).toBe(349);
      expect(dispatched.none.codAmount).toBe(275);
      expect(dispatched.nobody.codAmount).toBe(120);
      expect("codAmount" in dispatched.prepaid).toBe(false);

      // Three go to the rider directly; the fourth stays in the queue, held by nobody.
      for (const name of ["collected", "none", "prepaid"] as const) {
        const assigned = await deliveries.reassignDelivery(dispatched[name].id, rider.riderId);
        expect(assigned).toMatchObject({ status: "accepted", rider: { id: rider.riderId } });
      }
      const jobs = { collected: dispatched.collected.id, none: dispatched.none.id, nobody: dispatched.nobody.id, prepaid: dispatched.prepaid.id };
      W.cash = { rider, orders, jobs };

      // No answer: refused with the amount in the sentence, for either cash amount.
      refused(await refusal("cash 349, no answer", () => deliveries.markDeliveryDelivered(jobs.collected, "The buyer lost their phone.")), 400, "₹349.00 to collect in cash", "Say whether the rider collected the cash");
      refused(await refusal("cash 275, no answer", () => deliveries.markDeliveryDelivered(jobs.none, "The buyer lost their phone.")), 400, "₹275.00 to collect in cash");

      // The refusals changed nothing: still with the rider, no ledger row, no audit row, the order not delivered.
      for (const name of ["collected", "none"] as const) {
        expect((await W.db.deliveryJob.findUniqueOrThrow({ where: { id: jobs[name] } })).status).toBe("accepted");
        expect(await auditCount("delivery.override_deliver", jobs[name])).toBe(0);
        expect((await W.db.order.findUniqueOrThrow({ where: { id: orders[name].id } })).status).toBe("placed");
      }
      expect(await W.db.riderCashEntry.count({ where: { riderId: rider.riderId } })).toBe(0);
    });

    step("'the rider collected the cash' delivers it and puts exactly that amount on the rider's ledger, once — the balance, the audit row and the order agree", async () => {
      const { rider, jobs, orders } = W.cash;
      const reason = "The buyer lost their phone; the kitchen confirmed.";
      const delivered = await deliveries.markDeliveryDelivered(jobs.collected, reason, true);
      expectShape(delivered, shapes.deliveryDetail, "POST /admin/deliveries/:id/override-deliver (cash collected)");
      expect(delivered).toMatchObject({ status: "delivered", codAmount: 349, rider: { id: rider.riderId } });
      expect(delivered.deliveredAt).toBeDefined();

      // Read from the table, not from the server's own summary: one row, the delivery's amount, this rider, this job, this admin.
      const entries = await W.db.riderCashEntry.findMany({ where: { jobId: jobs.collected } });
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ riderId: rider.riderId, type: "cod_collected", createdById: W.admin.userId });
      expect(Number(entries[0].amount)).toBe(349);
      expect(entries[0].note).toContain(delivered.jobNumber);
      expect(entries[0].note).toContain("admin override");

      // The rider's balance is that amount — on the table and as the admin's rider page reads it.
      expect(await ledgerBalance(rider.riderId)).toBe(349);
      const detail = (await riders.getAdminRider(rider.riderId))!;
      expectShape(detail, shapes.riderDetail, "GET /admin/riders/:id (after a cash override)");
      expect(detail.cashBalance).toBe(349);

      // The audit row records the answer and the amount it was about.
      expect(await auditCount("delivery.override_deliver", jobs.collected)).toBe(1);
      const audit = await W.db.adminAuditLog.findFirstOrThrow({ where: { action: "delivery.override_deliver", targetId: jobs.collected } });
      expect(audit.metadata).toEqual({ reason, cashCollected: true, codAmount: 349 });
      // It was the only parcel of that order, so the order is delivered too.
      expect((await W.db.order.findUniqueOrThrow({ where: { id: orders.collected.id } })).status).toBe("delivered");

      // Pressing it again is refused before the cash is looked at, and writes nothing more.
      refused(await refusal("collected twice", () => deliveries.markDeliveryDelivered(jobs.collected, "Again.", true)), 409, "already delivered");
      expect(await W.db.riderCashEntry.count({ where: { jobId: jobs.collected } })).toBe(1);
      expect(await ledgerBalance(rider.riderId)).toBe(349);
    });

    step("'no cash was collected' delivers it and writes nothing to the ledger — false is an answer, not an absence", async () => {
      const { rider, jobs, orders } = W.cash;
      const reason = "The buyer paid the kitchen directly.";
      const delivered = await deliveries.markDeliveryDelivered(jobs.none, reason, false);
      expectShape(delivered, shapes.deliveryDetail, "POST /admin/deliveries/:id/override-deliver (no cash)");
      expect(delivered).toMatchObject({ status: "delivered", codAmount: 275, rider: { id: rider.riderId } });

      expect(await W.db.riderCashEntry.count({ where: { jobId: jobs.none } })).toBe(0);
      // The balance is still only the 349 from the delivery before.
      expect(await ledgerBalance(rider.riderId)).toBe(349);
      expect((await riders.getAdminRider(rider.riderId))!.cashBalance).toBe(349);

      const audit = await W.db.adminAuditLog.findFirstOrThrow({ where: { action: "delivery.override_deliver", targetId: jobs.none } });
      expect(audit.metadata).toEqual({ reason, cashCollected: false, codAmount: 275 });
      expect((await W.db.order.findUniqueOrThrow({ where: { id: orders.none.id } })).status).toBe("delivered");
    });

    step("where there is nothing to apply the answer to it is not asked for and not accepted: a cash job nobody holds, and a prepaid job a rider holds", async () => {
      const { rider, jobs } = W.cash;

      // Nobody holds the cash job: 'collected' has no ledger to land on, so it is refused …
      refused(await refusal("cash claimed on a job nobody holds", () => deliveries.markDeliveryDelivered(jobs.nobody, "Confirmed by call.", true)), 400, "no rider to record it against");
      expect((await W.db.deliveryJob.findUniqueOrThrow({ where: { id: jobs.nobody } })).status).toBe("unassigned");
      // … and no answer is needed, because nobody could have collected it.
      const closed = await deliveries.markDeliveryDelivered(jobs.nobody, "Confirmed by call.");
      expect(closed).toMatchObject({ status: "delivered", codAmount: 120 });
      expect("rider" in closed).toBe(false);
      const closedAudit = await W.db.adminAuditLog.findFirstOrThrow({ where: { action: "delivery.override_deliver", targetId: jobs.nobody } });
      // Null, not false: nobody was asked.
      expect(closedAudit.metadata).toEqual({ reason: "Confirmed by call.", cashCollected: null, codAmount: 120 });

      // A prepaid job a rider holds has no cash to record, so 'collected' is refused, and it needs no answer.
      refused(await refusal("cash claimed on a prepaid job", () => deliveries.markDeliveryDelivered(jobs.prepaid, "Confirmed by call.", true)), 400, "no cash to record");
      expect((await W.db.deliveryJob.findUniqueOrThrow({ where: { id: jobs.prepaid } })).status).toBe("accepted");
      const prepaid = await deliveries.markDeliveryDelivered(jobs.prepaid, "Confirmed by call.");
      expect(prepaid).toMatchObject({ status: "delivered", rider: { id: rider.riderId } });
      expect("codAmount" in prepaid).toBe(false);
      const prepaidAudit = await W.db.adminAuditLog.findFirstOrThrow({ where: { action: "delivery.override_deliver", targetId: jobs.prepaid } });
      expect(prepaidAudit.metadata).toEqual({ reason: "Confirmed by call.", cashCollected: null });

      // Across all four jobs: exactly one ledger row (the collected one), and the rider's balance is that amount and no other.
      expect(await W.db.riderCashEntry.count({ where: { jobId: { in: Object.values(jobs) } } })).toBe(1);
      expect(await ledgerBalance(rider.riderId)).toBe(349);
    });

    step("the last tab counts what the table holds after all of that", async () => {
      const page = await deliveries.listDeliveries({ pageSize: 100 });
      expect(page.summary).toEqual(await expectedDeliverySummary());
    });

    step("the reassign picker lists approved riders only, as the screen reads them", async () => {
      const picker = await deliveries.listApprovedRiders();
      expectShape(picker, shapes.riderPickerPage, "GET /admin/riders?status=approved&pageSize=100");
      const ids = picker.items.map((r) => r.id);
      expect(ids).toEqual(expect.arrayContaining([W.active.riderId, W.payee.riderId, W.review.riderId]));
      // Deactivated, rejected and under-review riders are not offered.
      for (const gone of [W.toSuspend.riderId, W.toReject.riderId]) expect(ids).not.toContain(gone);
      expect(picker.items.every((r) => r.status === "approved")).toBe(true);
    });

    step("looking up an order finds it by its number with the kitchens' names, and labels an abandoned one", async () => {
      const found = await deliveries.searchMarketplaceOrders(W.orders.o2.orderNumber);
      expectShape({ items: found }, shapes.orderLookupPage, "GET /admin/orders?type=marketplace&q=");
      const row = found.find((o) => o.reference === W.orders.o2.orderNumber)!;
      expect(row).toBeDefined();
      expect([...row.sellerNames].sort()).toEqual([W.kitchen1.name, W.kitchen2.name].sort());
      expect(row.id).toBe(`marketplace:${W.orders.o2.id}`);
      expect("abandoned" in row).toBe(false);

      const abandoned = (await deliveries.searchMarketplaceOrders(W.orders.abandoned.orderNumber)).find((o) => o.reference === W.orders.abandoned.orderNumber)!;
      expect(abandoned.abandoned).toBe(true);
    });

    step("looking up a kitchen by name maps the public vendor list to the ids the create form needs", async () => {
      const found = await deliveries.findVendorsByName(W.kitchen1.name);
      expectShape(found, t.arrayOf(shapes.kitchenCandidate), "findVendorsByName");
      const one = found.find((k) => k.id === W.kitchen1.vendorId)!;
      expect(one).toEqual({ id: W.kitchen1.vendorId, name: W.kitchen1.name, slug: expect.any(String), location: "Sector 34, Chandigarh" });
      // The public route, as the server sends it.
      const raw = await rawFetch(`${cfg.apiUrl}/vendors?q=${encodeURIComponent(W.kitchen1.name)}`);
      expect(raw.status).toBe(200);
      expectShape(await raw.json(), shapes.vendorRows, "GET /vendors?q=");
    });
  });

  // -------------------------------------------------------------------
  // 11. Riders who asked to leave, and the gig-worker registry
  // -------------------------------------------------------------------
  describe("leaving — deactivation and the gig-worker registry export", () => {
    step("a rider who asked to close their account is deactivated with the reason, and their exit is dated", async () => {
      await riders.deactivateRider(W.leaver.riderId, "Their account was closed at their request.");
      const detail = (await riders.getAdminRider(W.leaver.riderId))!;
      expect(detail).toMatchObject({ status: "deactivated", statusNote: "Their account was closed at their request.", isOnline: false });
      expect(detail.exitedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      // The request they made is still on record — nothing is deleted or anonymised.
      expect(detail.deletionRequestedAt).not.toBeNull();
      expect(detail.fullName).toBe(W.leaver.fullName);
      // Their sessions are revoked.
      expect(await W.db.refreshToken.count({ where: { userId: W.leaver.userId, revokedAt: null } })).toBe(0);
    });

    step("an applicant who was never approved but asked to leave can be deactivated too, with no exit date (there is nothing to report)", async () => {
      await riders.deactivateRider(W.applicant.riderId, "They asked to withdraw their application.");
      const detail = (await riders.getAdminRider(W.applicant.riderId))!;
      expect(detail.status).toBe("deactivated");
      expect(detail.exitedAt).toBeNull();
    });

    step("a rider who neither asked nor was engaged cannot be deactivated, and the sentence says what can", async () => {
      refused(await refusal("deactivate a rejected rider", () => riders.deactivateRider(W.toReject.riderId, "No.")), 409, '"rejected"', "only an approved or suspended rider can be deactivated", "asked to close their account");
      refused(await refusal("deactivate without a reason", () => riders.deactivateRider(W.active.riderId, "")), 400);
      expect((await W.db.rider.findUniqueOrThrow({ where: { id: W.active.riderId } })).status).toBe("approved");
    });

    step("the deletion view now finds nobody of ours still waiting… but they stay on record and the badge agrees with the list", async () => {
      const page = await riders.listAdminRiders({ deletionRequested: true });
      // The request is history, not a queue entry: the count is every rider with one on record, and it is the list.
      expect(page.total).toBe(page.summary!.deletionRequested);
      expect(page.items.map((r) => r.id)).toEqual(expect.arrayContaining([W.leaver.riderId, W.applicant.riderId]));
      expect(page.items.find((r) => r.id === W.leaver.riderId)).toMatchObject({ status: "deactivated" });
    });

    step("the registry file: an attachment nobody may cache, a header row pinned by name, one row per onboarding and per exit, and a formula neutralised", async () => {
      const blob = await riders.downloadGigRegistryCsv(DAYS.today, DAYS.today);
      expect(blob.type).toMatch(/^text\/csv/);
      const text = await blob.text();

      // What the wrapper hides: the headers of the same download.
      const raw = await W.admin.api.bytes(`/admin/riders/export/gig-registry?from=${DAYS.today}&to=${DAYS.today}`);
      expect(raw.status).toBe(200);
      expect(raw.headers.get("content-disposition")).toBe(`attachment; filename="homekrafted-gig-registry-${DAYS.today}-to-${DAYS.today}.csv"`);
      expect(raw.headers.get("cache-control")).toContain("no-store");
      expect(raw.body.toString("utf8")).toBe(text);

      // No byte-order mark (the portal reads line one as column names) and CRLF between records.
      expect(text.charCodeAt(0)).not.toBe(0xfeff);
      expect(text.endsWith("\r\n")).toBe(true);
      const rows = parseCsv(text);
      expect(rows[0]).toEqual(["event_type", "event_date", "rider_id", "full_name", "date_of_birth", "gender", "phone", "aadhaar_last4", "vehicle_type", "vehicle_number", "zone", "reported_on"]);
      expect(rows.every((r) => r.length === 12)).toBe(true);

      const rowsOf = (riderId: string) => rows.slice(1).filter((r) => r[2] === riderId);
      // The leaver was approved and left today: an onboarding row, then an exit row (a rider cannot leave before joining).
      const leaver = rowsOf(W.leaver.riderId);
      expect(leaver.map((r) => r[0])).toEqual(["onboard", "exit"]);
      // Their name is a spreadsheet formula, so the cell is quote-prefixed and stays text.
      expect(leaver[0][3]).toBe(`'${W.leaver.fullName}`);
      expect(leaver[0][3].startsWith("'=")).toBe(true);
      expect(text).toContain(`"'=HYPERLINK(`);
      expect(text).not.toMatch(/(^|,)"=/m);
      // A national phone number, the date of birth and the four Aadhaar digits, and the date they were reported.
      expect(leaver[0]).toEqual(["onboard", DAYS.today, W.leaver.riderId, `'${W.leaver.fullName}`, "1995-03-14", "male", (W.leaver.phone as string).replace("+91", ""), "4821", "bicycle", "", "", DAYS.today]);
      expect(leaver[1][1]).toBe(DAYS.today);
      // An approved rider who has not left has one row; a rider who was never approved has none.
      expect(rowsOf(W.active.riderId).map((r) => r[0])).toEqual(["onboard"]);
      expect(rowsOf(W.toReject.riderId)).toEqual([]);
      expect(rowsOf(W.applicant.riderId)).toEqual([]);
      // No bank line, no address, no document anywhere in the file.
      expect(text).not.toContain("123456789012");
      expect(text).not.toContain("HDFC0001234");
      expect(await W.db.adminAuditLog.count({ where: { action: "riders.gig_registry_export", actorId: W.admin.userId } })).toBeGreaterThanOrEqual(2);
    });

    step("a range the wrong way round, or that is not a date, is refused with a sentence and no file", async () => {
      refused(await refusal("from after to", () => riders.downloadGigRegistryCsv("2026-09-30", "2026-09-01")), 400, "from must be on or before to");
      refused(await refusal("not a calendar date", () => riders.downloadGigRegistryCsv("2026-02-31", "2026-03-01")), 400, "real calendar dates");
    });
  });

  // -------------------------------------------------------------------
  // 12. Settings the rider app reads
  // -------------------------------------------------------------------
  describe("settings — the three rider values on /admin/settings", () => {
    let initial: { supportPhone: string; emergencyPhone: string; companyUpiId: string };

    step("they are read under their own names, always as strings ('' for unset), and the client maps them to the screen's names", async () => {
      const read = await riders.getRiderContactSettings();
      expect(read).toBeDefined();
      expectShape(read, shapes.riderContactSettings, "getRiderContactSettings");
      initial = read!;

      const raw = await W.admin.api.request("GET", "/admin/settings");
      expect(raw.status).toBe(200);
      expectShape(raw.body, shapes.rawSettingsRiderKeys, "GET /admin/settings (the rider.* keys)");
      expect(raw.body).toMatchObject({
        "rider.supportPhone": initial.supportPhone,
        "rider.emergencyPhone": initial.emergencyPhone,
        "rider.companyUpiId": initial.companyUpiId,
      });
    });

    step("saving cleans what was typed (spaces, hyphens, brackets, padding), answers what is now stored, and leaves the value it was not sent alone", async () => {
      const saved = await riders.updateRiderContactSettings({ supportPhone: "+91 98765-43210", companyUpiId: "  contract@okhdfc  " });
      expectShape(saved, shapes.riderContactSettings, "updateRiderContactSettings");
      expect(saved).toEqual({ supportPhone: "+919876543210", emergencyPhone: initial.emergencyPhone, companyUpiId: "contract@okhdfc" });
      expect(await riders.getRiderContactSettings()).toEqual(saved);
      expect(await W.db.adminAuditLog.count({ where: { action: "platform_settings.update", actorId: W.admin.userId } })).toBeGreaterThanOrEqual(1);

      // A blank removes a value: it is a real value, and is stored as the empty string.
      const removed = await riders.updateRiderContactSettings({ supportPhone: "" });
      expect(removed).toEqual({ supportPhone: "", emergencyPhone: initial.emergencyPhone, companyUpiId: "contract@okhdfc" });
    });

    step("a value that cannot be dialled or paid is refused with the sentence that says what a good one looks like, and nothing is stored", async () => {
      refused(await refusal("emergency number without a country code", () => riders.updateRiderContactSettings({ emergencyPhone: "112" })), 400, "international number");
      refused(await refusal("support number without a plus", () => riders.updateRiderContactSettings({ supportPhone: "98765 43210" })), 400, "international number");
      refused(await refusal("upi id with no bank", () => riders.updateRiderContactSettings({ companyUpiId: "nobank" })), 400, "name@bank");
      // A single bad value refuses the whole request: the good one sent with it is not stored either.
      refused(await refusal("one good and one bad", () => riders.updateRiderContactSettings({ supportPhone: "+911800123456", companyUpiId: "nobank" })), 400);
      const now = await riders.getRiderContactSettings();
      expect(now).toEqual({ supportPhone: "", emergencyPhone: initial.emergencyPhone, companyUpiId: "contract@okhdfc" });
    });
  });

  // -------------------------------------------------------------------
  // 13. A sub-admin who holds only `riders`
  // -------------------------------------------------------------------
  describe("a sub-admin who holds only the riders section", () => {
    const covers = (section: string) => `does not cover ${section}`;

    step("can read the fleet — riders, one rider, SOS, zones, deliveries, the reassign picker, a KYC photo, the registry — and the public kitchen lookup", async () => {
      actAs(W.ridersOnly);
      expectShape(await riders.listAdminRiders(), shapes.riderPage, "sub-admin GET /admin/riders");
      expectShape((await riders.getAdminRider(W.active.riderId))!, shapes.riderDetail, "sub-admin GET /admin/riders/:id");
      expectShape(await sosApi.listAdminSos({ status: "all", pageSize: 100 }), shapes.sosPage, "sub-admin GET /admin/sos");
      expect((await zonesApi.listZones()).length).toBeGreaterThan(0);
      expectShape(await zonesApi.getZoneGrid(), shapes.zoneGrid, "sub-admin GET /admin/riders/zones/grid");
      expectShape(await zonesApi.getZoneCoverage(), shapes.zoneCoverage, "sub-admin GET /admin/riders/zones/coverage");
      expectShape(await deliveries.listDeliveries(), shapes.deliveriesPage, "sub-admin GET /admin/deliveries");
      expect(await deliveries.getDelivery(W.jobs.locked.id)).toBeDefined();
      expectShape(await deliveries.listApprovedRiders(), shapes.riderPickerPage, "sub-admin picker");
      expect((await riders.fetchRiderDocumentImage(W.review.riderId, "selfie")).type).toMatch(/^image\//);
      expect((await riders.downloadGigRegistryCsv(DAYS.today, DAYS.today)).size).toBeGreaterThan(50);
      expect((await deliveries.findVendorsByName(W.kitchen1.name)).length).toBeGreaterThan(0);
    });

    step("can act on an emergency: acknowledging an SOS is a riders-scope write", async () => {
      const acknowledged = await sosApi.acknowledgeAdminSos(W.sos.noPhone);
      expect(acknowledged.acknowledgedBy).toEqual({ id: W.ridersOnly.userId, name: "Contract riders-only" });
    });

    step("cannot see or move money: deposits, payouts, generate and a cash adjustment are 403s that name the section, and change nothing", async () => {
      actAs(W.ridersOnly);
      const deposit = await seedDeposit(W.db, W.active.riderId, 30, "pending");
      const balance = await ledgerBalance(W.active.riderId);
      const jobsBefore = await W.db.deliveryJob.count();

      refused(await refusal("deposits list", () => money.listRiderDeposits()), 403, covers("finance"));
      refused(await refusal("payouts list", () => money.listRiderPayouts()), 403, covers("finance"));
      refused(await refusal("verify a deposit", () => money.verifyRiderDeposit(deposit, randomUUID())), 403, covers("finance"), "Ask an admin with the users scope");
      refused(await refusal("reject a deposit", () => money.rejectRiderDeposit(deposit, "No.")), 403, covers("finance"));
      refused(await refusal("pay a payout", () => money.payRiderPayout(W.payouts.p2, "UTR-X", randomUUID())), 403, covers("finance"));
      refused(await refusal("reject a payout", () => money.rejectRiderPayout(W.payouts.p2, "No.")), 403, covers("finance"));
      refused(await refusal("generate payouts", () => money.generateRiderPayouts(period(DAYS.p3Start, DAYS.p3End), randomUUID())), 403, covers("finance"));
      refused(await refusal("cash adjustment", () => riders.adjustRiderCash(W.active.riderId, { amount: 50, note: "Nope" }, randomUUID())), 403, covers("finance"));

      expect((await W.db.riderDeposit.findUniqueOrThrow({ where: { id: deposit } })).status).toBe("pending");
      expect((await W.db.riderPayout.findUniqueOrThrow({ where: { id: W.payouts.p2 } })).status).toBe("pending");
      expect(await ledgerBalance(W.active.riderId)).toBe(balance);
      expect(await W.db.deliveryJob.count()).toBe(jobsBefore);
    });

    step("cannot dispatch an order or read the order desk (orders), or read and write platform settings (settings)", async () => {
      actAs(W.ridersOnly);
      const jobsBefore = await W.db.deliveryJob.count();
      refused(await refusal("dispatch", () => deliveries.createDelivery({ orderNumber: W.orders.p1.orderNumber })), 403, covers("orders"));
      refused(await refusal("order lookup", () => deliveries.searchMarketplaceOrders(W.orders.o2.orderNumber)), 403, covers("orders"));
      refused(await refusal("read settings", () => riders.getRiderContactSettings()), 403, covers("settings"));
      refused(await refusal("write settings", () => riders.updateRiderContactSettings({ supportPhone: "+919999999999" })), 403, covers("settings"));
      expect(await W.db.deliveryJob.count()).toBe(jobsBefore);
      expect((await W.db.platformSetting.findMany({ where: { key: "rider.supportPhone" } })).map((r: { value: string }) => r.value).filter((v: string) => v === "+919999999999")).toEqual([]);
      actAs(W.admin);
    });
  });

  // -------------------------------------------------------------------
  // 14. The session
  // -------------------------------------------------------------------
  describe("the session — refresh, and what ends it", () => {
    const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    /** A well-formed access token that expired an hour ago and was never signed by this server. */
    const expiredToken = (userId: string) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: userId, exp: Math.floor(Date.now() / 1000) - 3600 })}.not-a-signature`;

    step("an expired access token is refreshed ONCE for several concurrent admin requests, and every one of them then succeeds", async () => {
      const account = W.refreshAdmin;
      setSession({ accessToken: expiredToken(account.userId), refreshToken: account.session.refreshToken, user: account.session.user });
      const mark = recordedRequests().length;

      const pages = await Promise.all([riders.listAdminRiders({ pageSize: 1 }), riders.listAdminRiders({ pageSize: 1 }), riders.listAdminRiders({ pageSize: 1 })]);
      for (const page of pages) expectShape(page, shapes.riderPage, "GET /admin/riders (after a refresh)");

      const sent = requestsSince(mark);
      // Three refused with 401, then three answered — and one refresh between them, not three.
      expect(sent.filter((r) => r.path === "/admin/riders" && r.status === 401)).toHaveLength(3);
      expect(sent.filter((r) => r.path === "/admin/riders" && r.status === 200)).toHaveLength(3);
      expect(sent.filter((r) => r.method === "POST" && r.path === "/auth/refresh")).toHaveLength(1);
      expect(getAccessToken()).not.toContain("not-a-signature");
      expect(getRefreshToken()).not.toBe(account.session.refreshToken);
      expect(browser().navigations()).toEqual([]);
    });

    step("a KYC photo fetched with a stale token refreshes first (the token is read from its expiry, without a wasted 401)", async () => {
      const account = W.refreshAdmin;
      const held = getSession()!;
      setSession({ accessToken: expiredToken(account.userId), refreshToken: held.refreshToken, user: held.user });
      const mark = recordedRequests().length;

      const blob = await riders.fetchRiderDocumentImage(W.review.riderId, "selfie");
      expect(blob.type).toMatch(/^image\//);
      const sent = requestsSince(mark);
      expect(sent.filter((r) => r.method === "POST" && r.path === "/auth/refresh")).toHaveLength(1);
      // The refresh came first: the photo was asked for once, with the new token, and answered.
      const photo = sent.filter((r) => r.path.endsWith("/documents/selfie/file"));
      expect(photo.map((r) => r.status)).toEqual([200]);
    });

    step("a refresh token the server refuses ends the session — cleared, and sent to sign in — and the request that found out is refused with its own 401", async () => {
      const account = W.refreshAdmin;
      setSession({ accessToken: expiredToken(account.userId), refreshToken: "not-a-real-refresh-token", user: account.session.user });
      browser().resetNavigations();

      const error = await refusal("a rejected refresh", () => riders.listAdminRiders());
      refused(error, 401);
      expect(getSession()).toBeNull();
      expect(browser().storage().has("hk_session_v1")).toBe(false);
      // The browser would have followed exactly one redirect, to sign-in, carrying where the admin was.
      expect(browser().navigations()).toHaveLength(1);
      expect(browser().navigations()[0]).toMatch(/^\/login\?/);
      expect(decodeURIComponent(browser().navigations()[0])).toContain("/admin/riders");
      browser().resetNavigations();
      actAs(W.admin);
    });

    step("an API that cannot be reached is 'us, not you' (status 0), and does not sign the admin out", async () => {
      actAs(W.admin);
      const error = await refusal("a dead API", () => http.get("http://127.0.0.1:9/api/v1/admin/riders"));
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).status).toBe(0);
      expect((error as ApiError).code).toBe("SERVER_UNREACHABLE");
      expect(getAccessToken()).toBe(W.admin.session.accessToken);
      expect(browser().navigations()).toEqual([]);
    });
  });

  // -------------------------------------------------------------------
  // 15. Nothing was missed
  // -------------------------------------------------------------------
  describe("coverage", () => {
    step("every route the five modules can call was called, and answered with a 2xx at least once", async () => {
      const routes = routesTheClientCalls();
      expect(routes.length).toBeGreaterThanOrEqual(30);
      const missed = routesNotExercised(routes, recordedRequests());
      expect(missed.map((r) => `${r.method} ${r.template}  (${r.file})`)).toEqual([]);
    });

    step("every function the five modules export was called", async () => {
      const exported = functionsTheClientExports();
      // The scan must find the modules' functions; finding none would make the check below vacuously true.
      expect(exported.length).toBeGreaterThanOrEqual(30);
      for (const name of ADMIN_MODULES) expect(exported.some((f) => f.module === name)).toBe(true);
      expect(functionsNotCalled(exported)).toEqual([]);
      expect(calledFunctions().size).toBeGreaterThanOrEqual(exported.length);
    });

    step("no request the client made was answered with a server error, and the browser was never sent to change a password", async () => {
      const serverErrors = recordedRequests().filter((r) => r.status >= 500);
      expect(serverErrors.map((r) => `${r.method} ${r.path} -> ${r.status}`)).toEqual([]);
      // The one deliberate sign-out above was reset after it was checked; nothing else moved the browser.
      expect(browser().navigations()).toEqual([]);
    });
  });
});

// =====================================================================
// Nothing left behind
// =====================================================================
describe("cleanup", () => {
  it(
    "removes every row it created and leaves every table exactly as it found it",
    async () => {
      const leaks = await removeEverything();
      expect(leaks).toEqual([]);
    },
    120_000,
  );
});
