/**
 * Types for the `/rider/*` contract — hand-written from
 * `docs/RIDER-APP.md` §3 (Prisma schema) and §4 (API surface) and R1's
 * field list, because `server/src/rider/**` does not exist yet (the
 * server half of this milestone is being built in parallel). These are a
 * best-effort mirror of the documented contract, not a generated type —
 * reconcile against the real server DTOs once R1 lands. See the build
 * report for what to check first.
 */

export type RiderStatus =
  | "applied"
  | "under_review"
  | "approved"
  | "rejected"
  | "suspended"
  | "deactivated";

export type VehicleType = "bicycle" | "ev_bike" | "scooter" | "motorcycle";

/**
 * The ten kinds a rider uploads themselves — `SELF_UPLOADABLE_DOCUMENT_KINDS`
 * in `server/src/rider/required-documents.ts`, which is the authority.
 *
 * The server's Prisma enum also has `police_verification`. It is NOT here on
 * purpose: `POST /rider/documents/:kind` refuses it ("not a document you can
 * upload"), no required-documents list asks for it, and no admin route writes
 * one (its owner, R4/§8 Q10, is still an open question) — so it can never
 * arrive on `RiderMe.documents` either. A member the app can neither upload
 * nor be sent is a label and a type for a document nobody can produce; the
 * contract story still proves the refusal by sending that kind through a
 * cast (`test/contract/rider-story.contract.ts`).
 */
export type RiderDocumentKind =
  | "selfie"
  | "aadhaar_front"
  | "aadhaar_back"
  | "pan"
  | "dl_front"
  | "dl_back"
  | "vehicle_rc"
  | "vehicle_insurance"
  | "vehicle_photo"
  | "bank_proof";

export type DocumentStatus = "pending" | "approved" | "rejected";

export type CashSettlementMode = "deduct_from_payout" | "deposit";

export interface RiderDocumentState {
  kind: RiderDocumentKind;
  status: DocumentStatus;
  /** The admin's reason, present only when `status === "rejected"`. Sent verbatim (CLAUDE.md M22). */
  note?: string;
  uploadedAt: string;
}

export interface RiderZone {
  id: string;
  name: string;
  city: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
}

export interface RiderApplicationFields {
  fullName?: string;
  /** ISO date (`YYYY-MM-DD`). */
  dateOfBirth?: string;
  gender?: string;
  email?: string;
  homeLine1?: string;
  homeLine2?: string;
  homeCity?: string;
  homePincode?: string;
  languages?: string[];
  emergencyName?: string;
  emergencyRelation?: string;
  emergencyPhone?: string;
  vehicleType?: VehicleType;
  vehicleNumber?: string;
  dlNumber?: string;
  /** ISO date. */
  dlExpiry?: string;
  /** Exactly 4 digits — the server rejects a 12-digit Aadhaar with "Only the last 4 digits". */
  aadhaarLast4?: string;
  panNumber?: string;
  bankAccountName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  upiId?: string;
  tshirtSize?: string;
  homeZoneId?: string;
}

/**
 * Mirrors `server/src/rider/rider.mapper.ts#mapOwnRider` — the server is
 * the authority. Absent values arrive as missing keys, never `null`.
 * Consents and cash are nested objects there; reading them flat is how
 * the first build left every rider stuck on the consent step.
 */
export interface RiderConsentState {
  agreementVersion?: string;
  agreementAcceptedAt?: string;
  privacyVersion?: string;
  privacyAcceptedAt?: string;
  locationConsentAt?: string;
  bgvConsentAt?: string;
}

export interface RiderCashSummary {
  balance: number;
  limit: number;
  settlementMode: CashSettlementMode;
}

export interface RiderMe extends RiderApplicationFields {
  id: string;
  status: RiderStatus;
  statusNote?: string;
  consents: RiderConsentState;
  documents: RiderDocumentState[];
  /** Required kinds for the chosen vehicle not yet uploaded — computed server-side. */
  missingDocuments: RiderDocumentKind[];
  cash: RiderCashSummary;
  deliveredCount: number;
  rating?: number;
  submittedAt?: string;
  approvedAt?: string;
  isOnline: boolean;
  /**
   * R4 (docs/RIDER-APP.md §10): when the rider asked to close their
   * account, or `null`/absent when no request is open. Nothing is deleted
   * automatically — an admin fulfils it. Typed optional-nullable because
   * the mapper may omit a null (the convention above) or send it.
   */
  deletionRequestedAt?: string | null;
  /**
   * R4: stamped when an admin deactivates the rider (the "exit" event on
   * the gig-worker registry export). Set means the account is closed —
   * see `src/account/closed.ts`, the one place that reads it.
   */
  exitedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubmitRefusal {
  message: string;
  missing: string[];
}

export interface SubmitConsentsRequest {
  agreementVersion: string;
  privacyVersion: string;
  location: boolean;
  bgv: boolean;
}

export interface UploadedDocument {
  kind: RiderDocumentKind;
  status: DocumentStatus;
  uploadedAt: string;
}

// ============================================================================
// R2 contract — built against server/src/rider, confirmed against its
// landed controllers/services/DTOs
//
// R2 landed on the server WHILE this milestone was being built (it
// started as a documented-not-live contract; by the time this block was
// finished, `rider-duty.controller.ts`, `rider-jobs.controller.ts`,
// `rider-offers.controller.ts` and every DTO under `server/src/rider/dto/`
// existed). Every type below is now checked field-by-field against:
//   - `rider-jobs.mapper.ts` (`mapActiveJobForRider`, `mapJobHistoryForRider`,
//     `mapOfferForRider`) for every response shape,
//   - `rider-jobs.service.ts` for `pickupPhoto`/`dropPhoto`/`failedPhoto`'s
//     `{ stage, url }` upload response and for which transitions can
//     answer `null` (see point 3 below),
//   - `rider-duty.service.ts` for `setDuty`/`recordLocation`'s responses,
//   - `dispatch.service.ts` for `currentOffer`/`acceptOffer`/`declineOffer`,
//   - `dto/*.dto.ts` for every request body's exact field set.
// `POST /rider/sos` was R4's, not R2's — its request/response now follow
// the R4 server contract (see the "R4 contract" block at the end of this
// file).
//
// Four mapper/service facts worth reading before touching this block:
//   1. **`pay` is one number (`job.totalPay`), never a breakdown object.**
//      No rider-facing shape has basePay/distancePay/waitPay — that
//      breakdown is presumably admin/seller-only (R3's earnings screens).
//   2. **The rider is never sent the delivery OTP, at any status.**
//      `mapActiveJobForRider`'s own comment: "the code is the buyer's own
//      proof, read out to the rider, never read BY the rider from the
//      app." No `proofs` list either — "has this stage already been
//      photographed" is tracked locally, see `src/jobs/proofState.ts`.
//   3. **`GET /rider/jobs/active` only ever returns a job in
//      `accepted|at_pickup|picked_up|at_drop`.** `RiderJobsService#deliver`
//      and `#fail` both end by calling `this.active(user)` to build their
//      response — but by then the job they just moved has left that set
//      (`delivered`/`failed`), so **a successful `deliver`/`fail` call's
//      response body is `null`**, not the job that was just completed.
//      `jobs.ts#deliverJob`/`#failJob` are typed `Promise<ActiveDeliveryJob
//      | null>` for exactly this reason — every other transition
//      (`arrivedPickup`, `pickedUp`, `arrivedDrop`) lands on a status still
//      inside that set, so those stay non-null.
//   4. **The failed-attempt proof route is `.../failed-photo`, not
//      `.../fail-photo`.** `RiderJobsController`'s own comment: this route
//      isn't in docs/RIDER-APP.md §4's literal list at all — the doc names
//      only `pickup-photo`/`drop-photo`, but its OWN cross-cutting rule
//      requires a `failed_attempt` proof before `POST .../fail` succeeds,
//      so the server added a third upload route with the same shape.
//
// Every call that reads or writes one of these lives in `src/api/duty.ts`,
// `src/api/location.ts`, `src/api/offers.ts`, `src/api/jobs.ts`,
// `src/api/jobPhotos.ts`, or `src/api/sos.ts`.
// ============================================================================

export type DeliveryJobStatus =
  | "unassigned"
  | "offered"
  | "accepted"
  | "at_pickup"
  | "picked_up"
  | "at_drop"
  | "delivered"
  | "failed"
  | "returned"
  | "cancelled";

export type DeliveryProofStage = "pickup_rider" | "pickup_chef" | "drop" | "failed_attempt";
export type DeliveryOfferStatus = "offered" | "accepted" | "declined" | "expired" | "withdrawn";

/**
 * `mapActiveJobForRider`'s `pickup` object (`server/src/rider/
 * rider-jobs.mapper.ts`) — present only while this rider holds the job
 * `accepted`/`at_pickup`, the THIRD surface for `VendorProfile.pickup*`
 * CLAUDE.md's M36b names two of. Every field but `vendorName`/`lat`/`lng`
 * is optional because the mapper itself reads it as `profile?.pickup… ??
 * undefined` — an approved-but-incomplete `VendorProfile` is real.
 */
export interface JobPickupParty {
  vendorName: string;
  addressLine1?: string;
  addressLine2?: string;
  landmark?: string;
  pincode?: string;
  phone?: string;
  lat: number;
  lng: number;
}

/** `mapActiveJobForRider`'s `drop` object — present only `picked_up`/`at_drop` (D14). `Address` columns are required on the model, so only `addressLine2`/`instructions` are optional here, matching the mapper. */
export interface JobDropParty {
  recipientFirstName: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  pincode: string;
  instructions?: string;
  phone: string;
  lat: number;
  lng: number;
}

/** `GET /rider/jobs/active`'s shape (`mapActiveJobForRider`) — `null` when the rider holds no job right now. No `deliveryOtp`, no `proofs` — see the block comment above for why. */
export interface ActiveDeliveryJob {
  id: string;
  jobNumber: string;
  status: DeliveryJobStatus;
  distanceKm?: number;
  /** Present only when the order is COD; absent for a prepaid order. */
  codAmount?: number;
  /** `job.totalPay` — one figure, not a breakdown (see the block comment). Absent until dispatch has priced the job. */
  pay?: number;
  offeredAt?: string;
  acceptedAt?: string;
  arrivedPickupAt?: string;
  pickedUpAt?: string;
  arrivedDropAt?: string;
  pickup?: JobPickupParty;
  drop?: JobDropParty;
}

/**
 * `GET /rider/jobs?page` history rows (`mapJobHistoryForRider`) —
 * CLAUDE.md/R2 cross-cutting rule: "history response contains no pickup
 * line," area labels only.
 */
export interface DeliveryJobHistoryRow {
  id: string;
  jobNumber: string;
  status: DeliveryJobStatus;
  pickupArea: string;
  dropArea: string;
  distanceKm?: number;
  codAmount?: number;
  pay?: number;
  offeredAt?: string;
  acceptedAt?: string;
  arrivedPickupAt?: string;
  pickedUpAt?: string;
  arrivedDropAt?: string;
  deliveredAt?: string;
  cancelReason?: string;
  failureReason?: string;
  createdAt: string;
}

/** `RiderJobsService#history`'s exact return — confirmed against `server/src/rider/rider-jobs.service.ts` (R2 has landed its controller/service since this block was first written). */
export interface JobHistoryPage {
  items: DeliveryJobHistoryRow[];
  page: number;
  pageSize: number;
  total: number;
}

/** `GET /rider/offers/current`'s shape (`mapOfferForRider`) — `null` when nothing is being offered right now. No `offeredAt`: the mapper doesn't return one, so the offer modal's countdown ring uses the moment IT (the modal instance, keyed on `offer.id`) first rendered as its start — see `components/OfferModal.tsx`'s own doc, not a server timestamp. */
export interface DeliveryOfferSummary {
  id: string;
  jobId: string;
  status: DeliveryOfferStatus;
  expiresAt: string;
  pickupArea: string;
  dropArea: string;
  distanceToPickupKm?: number;
  /** `job.distanceKm` — named `routeDistanceKm` in the mapper (the road-factor haversine estimate), not `distanceKm`, to tell it apart from `distanceToPickupKm` at a glance. */
  routeDistanceKm?: number;
  pay?: number;
  /** Present only for a COD job — the offer modal's COD badge reads presence, not a boolean, same shape as `codAmount` everywhere else in this contract. */
  codAmount?: number;
}

/** `SetDutyDto` — `lat`/`lng` are DTO-optional but `RiderDutyService#setDuty` 400s when `online: true` arrives without both ("A location fix is needed to go online."). */
export interface DutyRequest {
  online: boolean;
  lat?: number;
  lng?: number;
}

/** `RiderDutyService#setDuty`'s exact return. */
export interface DutyResponse {
  isOnline: boolean;
  onlineSince?: string;
}

/** `LocationPingDto` — `jobId` is "present while the rider is on a job, absent between jobs" per the DTO's own comment; `src/location/currentJob.ts` is what supplies it. */
export interface LocationPingBody {
  lat: number;
  lng: number;
  accuracyM?: number;
  speedMps?: number;
  recordedAt: string;
  jobId?: string;
}

/** `RiderDutyService#recordLocation`'s exact return — a count, not an echo of what was stored. Not currently read by this app (a failed batch is retried whole; see `src/location/queueStore.ts`), kept accurate for whoever reads it next. */
export interface LocationBatchResponse {
  accepted: number;
  total: number;
}

/** `ArrivedDto` — used for both `arrived-pickup` and `arrived-drop`. */
export interface ArriveRequest {
  lat: number;
  lng: number;
}

/** `RiderJobsService#pickupPhoto`/`#dropPhoto`/`#failedPhoto`'s exact return — no `takenAt` (an earlier draft of this type guessed one; the server doesn't send it). */
export interface UploadedJobProof {
  stage: DeliveryProofStage;
  url: string;
}

/** `DeliverJobDto`. `otp` is exactly 4 characters server-side (`@Length(4, 4)`) — `src/jobs/otp.ts#isCompleteOtp` enforces the same client-side before this is ever called. */
export interface DeliverRequest {
  otp: string;
  cashCollected?: boolean;
}

/** `FailJobDto` — 1–300 characters, and the DTO's own comment: "sent to support on the delivery's row, so it needs a real sentence." Never a terse reason code — see `job.unavailableReasonSentence` in `src/i18n/strings.ts`. */
export interface FailJobRequest {
  reason: string;
}

export interface SosRequest {
  /** Absent when no fix arrived in time — never 0,0, which is a real place in the Gulf of Guinea. */
  lat?: number;
  lng?: number;
  jobId?: string;
}

/** `POST /rider/sos`'s response — see the "R4 contract" block below. */
export interface SosResponse {
  id: string;
  status: "open";
  createdAt: string;
  /**
   * The number the app offers to dial after sending: the rider's OWN emergency contact (given at onboarding,
   * so in the form the server stores it — `+91…`), falling back to the platform's number (`112` unless another
   * is configured) when they gave none. `SosButton` therefore also offers `112` whenever the two differ.
   */
  emergencyContactPhone: string;
  /** `null` until `PlatformSettings` `rider.supportPhone` is set. */
  supportPhone: string | null;
  /**
   * `true` when this rider already had an open (not yet acknowledged) SOS
   * from the last TEN minutes: the server hands that one back, refreshes its
   * position and sends NO second notification, so the screen says "already
   * sent a moment ago" rather than claiming a fresh alert went out. An alert
   * an admin has acknowledged never counts — the next press is a new
   * emergency and this is `false`.
   */
  duplicate: boolean;
}

// ============================================================================
// R3 contract — CONFIRMED against server/src/rider (2026-09-15)
//
// R3 landed on the server while this milestone was being built. Every
// shape below is checked field-by-field against the real, landed code —
// `rider-cash.controller.ts` (`GET /rider/cash`, `POST /rider/cash/
// deposits`, `PUT /rider/settlement-mode`, `GET /rider/earnings`, all four
// on one controller, all `@Roles('rider')`), `rider-cash.service.ts` for
// every response shape, `dto/create-deposit.dto.ts` /
// `dto/set-settlement-mode.dto.ts` / `dto/list-cash-entries.query.dto.ts` /
// `dto/list-earnings.query.dto.ts` for every request shape, and
// `rider-jobs.mapper.ts#mapEarningsJobForRider` for `EarningsJobRow`. This
// replaces an earlier documented-not-confirmed version of this block — see
// the build report for exactly what changed underneath it (three real
// differences from that first draft, not zero).
//
// Two things worth flagging even though they're now confirmed rather than
// guessed:
//   1. `GET /rider/earnings` ALWAYS answers a real object — an empty
//      range comes back as `{ jobs: [], totals: { jobCount: 0,
//      totalEarnings: 0 }, payouts: [] }`, never an empty 200 body. So
//      unlike `offers.ts#getCurrentOffer`/`jobs.ts#getActiveJob`, there is
//      no genuine "empty body -> null" case here — `getEarnings` still
//      applies that coercion (`?? null`), kept as the same defensive
//      shape every GET in this app uses rather than assuming today's
//      confirmed behaviour never changes; it is provably inert against
//      the real endpoint (a defined response always passes straight
//      through) and is unit-tested as such in `test/moneyApi.spec.ts`.
//   2. `POST /rider/cash/deposits`' `amount` (and therefore
//      `CreateDepositRequest.amount`) is **not** restricted to a whole
//      rupee server-side — `@Min(0.01)` on `CreateDepositDto` allows any
//      positive amount to two decimal places. `src/cash/ledger.ts
//      #isValidDepositAmount` matches that; the deposit sheet's own input
//      still only takes whole rupees, which is a UI simplification for a
//      rider typing an amount of physical cash, not a validation gap —
//      typing "500.50" is refused by the keypad before it ever reaches
//      the validator, never by a mismatched rule silently rejecting a
//      value the server would have accepted (the identifier-parser
//      direction CLAUDE.md warns about the opposite of).
// ============================================================================

/** `RiderCashEntryType` — sign convention lives in the server's `cash-ledger.ts`, not here: `cod_collected` positive (the rider owes the platform), `deposit`/`payout_deduction` negative, `adjustment` either. */
export type CashEntryType = "cod_collected" | "deposit" | "payout_deduction" | "adjustment";

/** `RiderCashService#getCash`'s `entries.items` row, exactly — no `jobNumber` (an earlier draft of this type guessed one; the mapper doesn't send it). */
export interface CashLedgerEntry {
  id: string;
  type: CashEntryType;
  /** Rupees, signed per `CashEntryType`'s own comment. */
  amount: number;
  note?: string;
  createdAt: string;
}

/** `RiderCashService#getCash`'s `pendingDeposits` row — every one of these is, by construction, `status: 'pending'` (the service filters on it before mapping), so the row carries no `status`/`note` field at all; an earlier draft of this type guessed both. */
export interface PendingDeposit {
  id: string;
  /** Rupees. */
  amount: number;
  utr: string;
  createdAt: string;
}

/** `GET /rider/cash?page&pageSize` — `RiderCashService#getCash`'s exact return. */
export interface CashSummary {
  balance: number;
  limit: number;
  codBlocked: boolean;
  /** Confirmed present here too (an earlier draft of this type expected the rider to have to read it off `RiderMe.cash.settlementMode` instead — both now carry it; this is the one the Cash tab reads, since it's already on the same response as the balance it sits next to). */
  settlementMode: CashSettlementMode;
  pendingDeposits: PendingDeposit[];
  entries: { items: CashLedgerEntry[]; page: number; pageSize: number; total: number };
  /** `rider.companyUpiId` `PlatformSetting` — explicitly `null`, never omitted, when nothing is configured on `/admin/settings` yet. The service's own comment: "the app hides the pay button and says 'Ask support how to deposit' instead of rendering a placeholder VPA nobody should actually pay." */
  companyUpiId: string | null;
}

/** `POST /rider/cash/deposits` — `CreateDepositDto`, exactly. See point 2 in the block comment above: `amount` allows two decimal places server-side. */
export interface CreateDepositRequest {
  /** Rupees, `> 0` (server: `@Min(0.01)`) and no more than the rider's current balance (refused with the amount owed in the sentence). */
  amount: number;
  /** UPI RRN — exactly 12 digits (server: `@Matches(/^\d{12}$/)`), unique on `RiderDeposit` — a re-submitted UTR is a 409 naming "already been submitted", never silently deduplicated. */
  utr: string;
}

export type RiderDepositStatus = "pending" | "verified" | "rejected";

/** `RiderCashService#createDeposit`'s exact return. */
export interface DepositResult {
  id: string;
  amount: number;
  utr: string;
  status: RiderDepositStatus;
  createdAt: string;
}

export interface SettlementModeRequest {
  mode: CashSettlementMode;
}

/** `RiderCashService#setSettlementMode`'s exact return — the ONLY field on it. */
export interface SettlementModeResponse {
  settlementMode: CashSettlementMode;
}

/**
 * `mapEarningsJobForRider`'s exact return — no `id` (`jobNumber` is the
 * only identifier a rider-facing earnings row carries; it's unique, so
 * screens key lists on it) and no `distanceKm`, both guessed by an
 * earlier draft of this type. The four pay fields are never optional —
 * the mapper defaults each to `0` rather than omitting it — so a screen
 * can always render "Base / distance / wait / incentive" without an
 * `undefined` check, unlike the ACTIVE-job contract above (R2 block,
 * point 1), which really does carry only one number.
 */
export interface EarningsJobRow {
  jobNumber: string;
  pickupArea: string;
  dropArea: string;
  basePay: number;
  distancePay: number;
  waitPay: number;
  incentivePay: number;
  totalPay: number;
  /** Always present in practice (`earnings()` only queries `status: 'delivered'` jobs) but typed optional because the mapper itself reads `job.deliveredAt ? … : undefined`. */
  deliveredAt?: string;
}

export type RiderPayoutStatus = "pending" | "paid" | "rejected";

/** One rider's settlement for one Mon-Sun period — `RiderCashService#earnings`'s `payouts` row, exactly. `periodStart`/`periodEnd` are date-only (`YYYY-MM-DD`, sliced server-side), not a full timestamp. `net` can be negative — "it carries forward … and never becomes a debit against the rider's bank account" (docs/RIDER-APP.md §2.4). */
export interface PayoutRow {
  id: string;
  periodStart: string;
  periodEnd: string;
  earnings: number;
  cashDeducted: number;
  adjustments: number;
  net: number;
  status: RiderPayoutStatus;
  /** The bank-transfer reference an admin records on `POST /admin/rider-payouts/:id/pay` — a DIFFERENT field from a deposit's `utr` (that's `PendingDeposit.utr`, a rider-submitted UPI RRN); this is whatever the admin typed after actually paying out. */
  reference?: string;
  paidAt?: string;
}

/**
 * `GET /rider/earnings?from&to`'s exact return (`RiderCashService#earnings`) —
 * NOT the `{ from, to, totalPay, totalDeliveries, jobs, payouts }` shape
 * an earlier draft of this type guessed: no `from`/`to` are echoed back,
 * and the count/total sit under `totals`, not at the top level.
 */
export interface EarningsSummary {
  jobs: EarningsJobRow[];
  totals: { jobCount: number; totalEarnings: number };
  payouts: PayoutRow[];
}

// ============================================================================
// R4 contract — safety, support, compliance (docs/RIDER-APP.md §10, R4)
//
// Built against the R4 server contract the orchestrator handed every agent
// (the server half was being built concurrently): `GET /rider/legal`,
// `POST /rider/sos`, the rider side of `/support/tickets`,
// `POST /rider/me/deletion-request` (+ `/cancel`) and `GET /rider/me/export`.
// Every one of those is `@Roles('rider')` at the class and answers for ANY
// `RiderStatus` — a safety or legal route never refuses a rider with "you
// are not approved yet". The live-server pass reconciles these shapes.
// ============================================================================

/**
 * `GET /rider/legal` — the ONLY source of the consent versions the app
 * sends and of the document/support numbers it shows. The app used to ship
 * placeholder version strings and `homekrafted.in/rider/...` URLs; a
 * version the app invented is a consent record for a document nobody
 * showed the rider, so none of those constants exist any more.
 */
export interface RiderLegal {
  agreementVersion: string;
  privacyVersion: string;
  /** `YYYY-MM-DD`. */
  effectiveDate: string;
  /** Absolute https URL of the public Rider Agreement page. */
  agreementUrl: string;
  /** Absolute https URL of the public Rider Privacy Policy page. */
  privacyUrl: string;
  /** `null` until an admin sets `rider.supportPhone` — a null hides "Call support" and leaves tickets. */
  supportPhone: string | null;
  emergencyPhone: string;
}

/** The seven rider categories (`RIDER_SUPPORT_CATEGORIES` on the server). */
export type SupportCategory =
  | "payout"
  | "cash_deposit"
  | "order_problem"
  | "app_problem"
  | "safety_accident"
  | "account_documents"
  | "other";

export type SupportChannel = "chat" | "call" | "email";

/** The server hyphenates `in-progress` (Prisma `@map`); `support.mapper.ts` is the authority. */
export type SupportTicketStatus = "open" | "in-progress" | "resolved" | "closed";

export interface SupportMessage {
  id: string;
  ticketId: string;
  /** Derived server-side from the caller's role, never client-supplied. */
  sender: "user" | "agent";
  body: string;
  createdAt: string;
}

/** `GET /support/tickets`, `GET /support/tickets/:id` — `support.mapper.ts#mapTicket` plus R4's `category`. */
export interface SupportTicket {
  id: string;
  userId: string;
  subject: string;
  channel: SupportChannel;
  status: SupportTicketStatus;
  /** `null` for a ticket raised before R4, or from the shopper app. */
  category?: string | null;
  orderRef?: string;
  createdAt: string;
  updatedAt: string;
  messages: SupportMessage[];
}

/** `POST /support/tickets` — `CreateSupportTicketDto` plus R4's optional `category`. */
export interface CreateSupportTicketRequest {
  subject: string;
  channel: "chat";
  category: SupportCategory;
  message: string;
}

/** `POST /rider/me/deletion-request` — `reason` is optional, at most 500 characters. */
export interface DeletionRequestBody {
  reason?: string;
}

export interface DeletionRequestResponse {
  requestedAt: string;
  /** `true` when a request was already open — the response then carries THAT request's time, not now. */
  alreadyRequested: boolean;
}

export interface CancelDeletionResponse {
  cancelled: true;
}

/**
 * `GET /rider/me/export` — the rider's own data. The app never parses the
 * sections: it pretty-prints the whole object into the OS share sheet, so
 * an added section on the server needs no app release. It carries no
 * storage keys, no buyer name/phone/address, no pickup address and no
 * delivery OTP (pinned by a server spec, not by anything here).
 */
export interface RiderDataExport {
  generatedAt: string;
  [section: string]: unknown;
}

// ============================================================================
// R6a contract — push for riders (docs/RIDER-APP.md §10, R6a)
//
// Two routes, both `@Roles('rider')` at the class and answering for ANY
// `RiderStatus` (registering before approval is harmless: what a rider is sent
// is decided by dispatch eligibility, not by holding a token). Built to the
// shapes the server agent was handed while it was being built alongside this;
// the contract story (`test/contract/rider-story.contract.ts`) is what checks
// them against the real server.
// ============================================================================

/**
 * `PUT /rider/me/device` — one row per registered FCM token. Upsert by token:
 * a token another rider already held moves to the caller (never a 409 that
 * says whose it was), and a rider holds at most five (the sixth registration
 * evicts the least recently seen). `platform` is a closed set of one.
 *
 * The token is a credential-shaped identifier: 20 to 512 printable characters
 * with no whitespace, never returned by any API, never written to a log in
 * full (`registerDevice` sends it and nothing echoes it back).
 */
export interface RegisterDeviceRequest {
  token: string;
  platform: "android";
  /** At most 32 characters. Omitted rather than sent blank. */
  appVersion?: string;
}

export interface RegisterDeviceResponse {
  registered: true;
}

/** `POST /rider/me/device/unregister` — `removed: false` for a token the caller does not hold (someone else's, or unknown): never an error. */
export interface UnregisterDeviceResponse {
  removed: boolean;
}
