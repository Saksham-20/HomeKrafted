/**
 * What the rider app's TypeScript types (`src/api/types.ts`, `src/api/auth.ts`)
 * say each response looks like, written out as runtime checks.
 *
 * **Derived by hand from the types, not from the server.** That is the
 * point: the server's mapper is the thing being checked against, so a check
 * built from the mapper would agree with it by construction. Where a type
 * says `field?: T` this says `optional(T)` (the key may be missing, `null`
 * is a disagreement); where it says `field: T | null` this says
 * `nullable(T)`; where it says `field?: T | null` this says
 * `optionalNullable(T)`. Read the comment above each block for the type it
 * mirrors — if the type changes, this file changes with it, and the run
 * says which server response no longer fits.
 *
 * **Each check is annotated with the app type it mirrors** (`Check<RiderMe>`),
 * so this file cannot drift from `src/api/types.ts` quietly: `tsc` refuses a
 * check whose accepted type is not assignable to the app's. (One direction: it
 * catches a check that is looser than the type, and a type that gained a
 * field the check does not know. A check that is stricter than the type —
 * `nonEmptyString` for a `string` — is deliberate.)
 */
import type {
  ActiveDeliveryJob,
  CancelDeletionResponse,
  CashSummary,
  DeletionRequestResponse,
  DeliveryOfferSummary,
  DepositResult,
  DutyResponse,
  EarningsSummary,
  JobHistoryPage,
  LocationBatchResponse,
  RiderDataExport,
  RiderLegal,
  RiderMe,
  RegisterDeviceResponse,
  RiderZone,
  SettlementModeResponse,
  SosResponse,
  SupportTicket,
  UnregisterDeviceResponse,
  UploadedDocument,
  UploadedJobProof,
} from "@/api/types";
import type { AuthResult, TokenPair } from "@/api/auth";
import { optionalNullable, t, type Check } from "./shape";

export const RIDER_STATUS = ["applied", "under_review", "approved", "rejected", "suspended", "deactivated"] as const;
export const VEHICLE_TYPE = ["bicycle", "ev_bike", "scooter", "motorcycle"] as const;
export const DOCUMENT_KIND = [
  "selfie",
  "aadhaar_front",
  "aadhaar_back",
  "pan",
  "dl_front",
  "dl_back",
  "vehicle_rc",
  "vehicle_insurance",
  "vehicle_photo",
  "bank_proof",
] as const;
export const JOB_STATUS = [
  "unassigned",
  "offered",
  "accepted",
  "at_pickup",
  "picked_up",
  "at_drop",
  "delivered",
  "failed",
  "returned",
  "cancelled",
] as const;

const riderStatus = t.oneOf(...RIDER_STATUS);
const vehicleType = t.oneOf(...VEHICLE_TYPE);
const documentKind = t.oneOf(...DOCUMENT_KIND);
const documentStatus = t.oneOf("pending", "approved", "rejected");
const settlementMode = t.oneOf("deduct_from_payout", "deposit");
const jobStatus = t.oneOf(...JOB_STATUS);

/** `PublicUser` in `src/api/auth.ts`, plus the token pair `AuthResult` adds. */
export const authResult: Check<AuthResult> = t.object({
  accessToken: t.nonEmptyString,
  refreshToken: t.nonEmptyString,
  user: t.object({
    id: t.nonEmptyString,
    name: t.string,
    email: optionalNullable(t.string),
    phone: optionalNullable(t.string),
    role: t.string,
    createdAt: t.string,
  }),
});

/** `TokenPair`, what `POST /auth/refresh` answers. */
export const tokenPair: Check<TokenPair> = t.object({ accessToken: t.nonEmptyString, refreshToken: t.nonEmptyString });

/** `RiderMe` (which extends `RiderApplicationFields`), `RiderConsentState`, `RiderDocumentState`, `RiderCashSummary`. */
export const riderMe: Check<RiderMe> = t.object({
  id: t.nonEmptyString,
  status: riderStatus,
  statusNote: t.optional(t.string),

  fullName: t.optional(t.string),
  dateOfBirth: t.optional(t.isoDate),
  gender: t.optional(t.string),
  email: t.optional(t.string),
  homeLine1: t.optional(t.string),
  homeLine2: t.optional(t.string),
  homeCity: t.optional(t.string),
  homePincode: t.optional(t.string),
  languages: t.optional(t.arrayOf(t.string)),
  emergencyName: t.optional(t.string),
  emergencyRelation: t.optional(t.string),
  emergencyPhone: t.optional(t.string),
  vehicleType: t.optional(vehicleType),
  vehicleNumber: t.optional(t.string),
  dlNumber: t.optional(t.string),
  dlExpiry: t.optional(t.isoDate),
  aadhaarLast4: t.optional(t.string),
  panNumber: t.optional(t.string),
  bankAccountName: t.optional(t.string),
  bankAccountNumber: t.optional(t.string),
  bankIfsc: t.optional(t.string),
  upiId: t.optional(t.string),
  tshirtSize: t.optional(t.string),
  homeZoneId: t.optional(t.string),

  consents: t.object({
    agreementVersion: t.optional(t.string),
    agreementAcceptedAt: t.optional(t.isoDateTime),
    privacyVersion: t.optional(t.string),
    privacyAcceptedAt: t.optional(t.isoDateTime),
    locationConsentAt: t.optional(t.isoDateTime),
    bgvConsentAt: t.optional(t.isoDateTime),
  }),
  documents: t.arrayOf(
    t.object({ kind: documentKind, status: documentStatus, note: t.optional(t.string), uploadedAt: t.isoDateTime }),
  ),
  missingDocuments: t.arrayOf(documentKind),
  cash: t.object({ balance: t.number, limit: t.number, settlementMode }),
  deliveredCount: t.number,
  rating: t.optional(t.number),
  submittedAt: t.optional(t.isoDateTime),
  approvedAt: t.optional(t.isoDateTime),
  isOnline: t.boolean,
  deletionRequestedAt: optionalNullable(t.isoDateTime),
  exitedAt: optionalNullable(t.isoDateTime),
  createdAt: t.isoDateTime,
  updatedAt: t.isoDateTime,
});

/** `UploadedDocument`. */
export const uploadedDocument: Check<UploadedDocument> = t.object({ kind: documentKind, status: documentStatus, uploadedAt: t.isoDateTime });

/** `RiderZone`. */
export const riderZone: Check<RiderZone> = t.object({
  id: t.nonEmptyString,
  name: t.string,
  city: t.string,
  centerLat: t.number,
  centerLng: t.number,
  radiusKm: t.number,
});

/** `RiderLegal` (`GET /rider/legal`). */
export const riderLegal: Check<RiderLegal> = t.object({
  agreementVersion: t.nonEmptyString,
  privacyVersion: t.nonEmptyString,
  effectiveDate: t.isoDate,
  agreementUrl: t.nonEmptyString,
  privacyUrl: t.nonEmptyString,
  supportPhone: t.nullable(t.string),
  emergencyPhone: t.nonEmptyString,
});

/** `DutyResponse`. */
export const dutyResponse: Check<DutyResponse> = t.object({ isOnline: t.boolean, onlineSince: t.optional(t.isoDateTime) });

/** `LocationBatchResponse`. */
export const locationBatch: Check<LocationBatchResponse> = t.object({ accepted: t.number, total: t.number });

/** `DeliveryOfferSummary`. */
export const offerSummary: Check<DeliveryOfferSummary> = t.object({
  id: t.nonEmptyString,
  jobId: t.nonEmptyString,
  status: t.oneOf("offered", "accepted", "declined", "expired", "withdrawn"),
  expiresAt: t.isoDateTime,
  pickupArea: t.string,
  dropArea: t.string,
  distanceToPickupKm: t.optional(t.number),
  routeDistanceKm: t.optional(t.number),
  pay: t.optional(t.number),
  codAmount: t.optional(t.number),
});

/** `{ declined: true }`, what `declineOffer` is typed to return. */
export const declineResponse: Check<{ declined: true }> = t.object({ declined: t.literal(true) });

/** `ActiveDeliveryJob`, `JobPickupParty`, `JobDropParty`. */
export const activeJob: Check<ActiveDeliveryJob> = t.object({
  id: t.nonEmptyString,
  jobNumber: t.nonEmptyString,
  status: jobStatus,
  distanceKm: t.optional(t.number),
  codAmount: t.optional(t.number),
  pay: t.optional(t.number),
  offeredAt: t.optional(t.isoDateTime),
  acceptedAt: t.optional(t.isoDateTime),
  arrivedPickupAt: t.optional(t.isoDateTime),
  pickedUpAt: t.optional(t.isoDateTime),
  arrivedDropAt: t.optional(t.isoDateTime),
  pickup: t.optional(
    t.object({
      vendorName: t.string,
      addressLine1: t.optional(t.string),
      addressLine2: t.optional(t.string),
      landmark: t.optional(t.string),
      pincode: t.optional(t.string),
      phone: t.optional(t.string),
      lat: t.number,
      lng: t.number,
    }),
  ),
  drop: t.optional(
    t.object({
      recipientFirstName: t.string,
      addressLine1: t.string,
      addressLine2: t.optional(t.string),
      city: t.string,
      pincode: t.string,
      instructions: t.optional(t.string),
      phone: t.string,
      lat: t.number,
      lng: t.number,
    }),
  ),
});

/** `UploadedJobProof`. The url must be non-empty: the app falls back to `url: ""` on an empty body, which would hide a server that sent nothing. */
export const uploadedJobProof: Check<UploadedJobProof> = t.object({
  stage: t.oneOf("pickup_rider", "pickup_chef", "drop", "failed_attempt"),
  url: t.nonEmptyString,
});

/** `DeliveryJobHistoryRow` / `JobHistoryPage`. */
export const jobHistoryPage: Check<JobHistoryPage> = t.object({
  items: t.arrayOf(
    t.object({
      id: t.nonEmptyString,
      jobNumber: t.nonEmptyString,
      status: jobStatus,
      pickupArea: t.string,
      dropArea: t.string,
      distanceKm: t.optional(t.number),
      codAmount: t.optional(t.number),
      pay: t.optional(t.number),
      offeredAt: t.optional(t.isoDateTime),
      acceptedAt: t.optional(t.isoDateTime),
      arrivedPickupAt: t.optional(t.isoDateTime),
      pickedUpAt: t.optional(t.isoDateTime),
      arrivedDropAt: t.optional(t.isoDateTime),
      deliveredAt: t.optional(t.isoDateTime),
      cancelReason: t.optional(t.string),
      failureReason: t.optional(t.string),
      createdAt: t.isoDateTime,
    }),
  ),
  page: t.number,
  pageSize: t.number,
  total: t.number,
});

/** `EarningsSummary`, `EarningsJobRow`, `PayoutRow`. */
export const earningsSummary: Check<EarningsSummary> = t.object({
  jobs: t.arrayOf(
    t.object({
      jobNumber: t.nonEmptyString,
      pickupArea: t.string,
      dropArea: t.string,
      basePay: t.number,
      distancePay: t.number,
      waitPay: t.number,
      incentivePay: t.number,
      totalPay: t.number,
      deliveredAt: t.optional(t.isoDateTime),
    }),
  ),
  totals: t.object({ jobCount: t.number, totalEarnings: t.number }),
  payouts: t.arrayOf(
    t.object({
      id: t.nonEmptyString,
      periodStart: t.isoDate,
      periodEnd: t.isoDate,
      earnings: t.number,
      cashDeducted: t.number,
      adjustments: t.number,
      net: t.number,
      status: t.oneOf("pending", "paid", "rejected"),
      reference: t.optional(t.string),
      paidAt: t.optional(t.isoDateTime),
    }),
  ),
});

/** `CashSummary`, `CashLedgerEntry`, `PendingDeposit`. */
export const cashSummary: Check<CashSummary> = t.object({
  balance: t.number,
  limit: t.number,
  codBlocked: t.boolean,
  settlementMode,
  pendingDeposits: t.arrayOf(t.object({ id: t.nonEmptyString, amount: t.number, utr: t.string, createdAt: t.isoDateTime })),
  entries: t.object({
    items: t.arrayOf(
      t.object({
        id: t.nonEmptyString,
        type: t.oneOf("cod_collected", "deposit", "payout_deduction", "adjustment"),
        amount: t.number,
        note: t.optional(t.string),
        createdAt: t.isoDateTime,
      }),
    ),
    page: t.number,
    pageSize: t.number,
    total: t.number,
  }),
  companyUpiId: t.nullable(t.string),
});

/** `DepositResult`. */
export const depositResult: Check<DepositResult> = t.object({
  id: t.nonEmptyString,
  amount: t.number,
  utr: t.string,
  status: t.oneOf("pending", "verified", "rejected"),
  createdAt: t.isoDateTime,
});

/** `SettlementModeResponse`. */
export const settlementModeResponse: Check<SettlementModeResponse> = t.object({ settlementMode });

/** `SosResponse`. */
export const sosResponse: Check<SosResponse> = t.object({
  id: t.nonEmptyString,
  status: t.literal("open"),
  createdAt: t.isoDateTime,
  emergencyContactPhone: t.nonEmptyString,
  supportPhone: t.nullable(t.string),
  duplicate: t.boolean,
});

/** `SupportMessage`. */
const supportMessage = t.object({
  id: t.nonEmptyString,
  ticketId: t.nonEmptyString,
  sender: t.oneOf("user", "agent"),
  body: t.string,
  createdAt: t.isoDateTime,
});

/** `SupportTicket`. */
export const supportTicket: Check<SupportTicket> = t.object({
  id: t.nonEmptyString,
  userId: t.nonEmptyString,
  subject: t.string,
  channel: t.oneOf("chat", "call", "email"),
  status: t.oneOf("open", "in-progress", "resolved", "closed"),
  category: optionalNullable(t.string),
  orderRef: t.optional(t.string),
  createdAt: t.isoDateTime,
  updatedAt: t.isoDateTime,
  messages: t.arrayOf(supportMessage),
});

/** `DeletionRequestResponse`. */
export const deletionRequestResponse: Check<DeletionRequestResponse> = t.object({ requestedAt: t.isoDateTime, alreadyRequested: t.boolean });

/** `CancelDeletionResponse`. */
export const cancelDeletionResponse: Check<CancelDeletionResponse> = t.object({ cancelled: t.literal(true) });

/** `RegisterDeviceResponse` — `PUT /rider/me/device`. */
export const registerDeviceResponse: Check<RegisterDeviceResponse> = t.object({ registered: t.literal(true) });

/** `UnregisterDeviceResponse` — `POST /rider/me/device/unregister`. */
export const unregisterDeviceResponse: Check<UnregisterDeviceResponse> = t.object({ removed: t.boolean });

/**
 * One row of the export's `devices` section (R6a): the platform, the app version the phone reported
 * (missing or `null` when it did not), when it was registered and when it was last seen — and nothing else. The
 * push token is left out on purpose (`notIncluded` says so); `story` asserts by key AND by value that
 * it never appears.
 */
export const exportedDevice = t.object({
  platform: t.literal("android"),
  appVersion: optionalNullable(t.string),
  registeredAt: t.isoDateTime,
  lastSeenAt: t.isoDateTime,
});

/**
 * `RiderDataExport` is `{ generatedAt, [section]: unknown }` in the app
 * because it only pretty-prints the object. The R4 contract nonetheless
 * names nine sections, so the run checks that they are there and of the
 * right kind: an export that quietly dropped `cashEntries` would be a
 * rider's data right honoured in part.
 */
export const dataExport: Check<RiderDataExport> = t.object({
  generatedAt: t.isoDateTime,
  profile: t.object({}),
  consents: t.object({}),
  documents: t.arrayOf(t.object({ kind: documentKind, status: documentStatus, uploadedAt: t.isoDateTime })),
  jobs: t.arrayOf(t.object({ id: t.nonEmptyString })),
  cashEntries: t.arrayOf(t.object({})),
  deposits: t.arrayOf(t.object({})),
  payouts: t.arrayOf(t.object({})),
  sosEvents: t.arrayOf(t.object({ id: t.nonEmptyString, status: t.string, createdAt: t.isoDateTime })),
  devices: t.arrayOf(exportedDevice),
  supportTickets: t.arrayOf(
    t.object({ id: t.nonEmptyString, subject: t.string, category: optionalNullable(t.string), status: t.string, createdAt: t.isoDateTime }),
  ),
});
