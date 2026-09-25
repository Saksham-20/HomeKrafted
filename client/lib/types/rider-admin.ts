/**
 * Admin-side rider types (R4) — what `/admin/riders*` and `/admin/sos`
 * answer with.
 *
 * **Mirrors the server, name for name.** `server/src/admin/riders/
 * riders.mapper.ts` builds the rider shapes and writes an absent value as
 * `undefined`, which JSON drops — so an optional field here is *absent*,
 * not `null`. The three R4 compliance fields (`deletionRequestedAt`,
 * `exitedAt`, `govRegisteredAt`) are typed `string | null | undefined`
 * because the contract says "ISO or null" and the mapper's habit is
 * "omitted"; a screen must treat all three of `undefined`, `null` and `""`
 * as "never happened" and use `hasStamp()` from `lib/admin-riders`.
 *
 * Own file, not `types/index.ts`: the rider fleet types are only ever read
 * by the rider admin screens, so they do not need the barrel.
 */

export type RiderStatus =
  | "applied"
  | "under_review"
  | "approved"
  | "rejected"
  | "suspended"
  | "deactivated";

export type RiderVehicleType = "bicycle" | "ev_bike" | "scooter" | "motorcycle";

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
  | "bank_proof"
  | "police_verification";

export type RiderDocumentStatus = "pending" | "approved" | "rejected";

/** `CashSettlementMode` in the schema. */
export type RiderSettlementMode = "deduct_from_payout" | "deposit";

/** A timestamp the server may send as an ISO string, `null`, or leave out. */
export type MaybeStamp = string | null | undefined;

/** One row of `GET /admin/riders`. */
export interface AdminRiderSummary {
  id: string;
  status: RiderStatus;
  fullName?: string;
  email?: string;
  phone?: string;
  vehicleType?: RiderVehicleType;
  zoneName?: string;
  submittedAt?: string;
  approvedAt?: string;
  createdAt: string;
  deletionRequestedAt?: MaybeStamp;
  exitedAt?: MaybeStamp;
  govRegisteredAt?: MaybeStamp;
}

/**
 * Rows per status, and how many riders have asked to be deleted — what the
 * queue's filter prints beside each label.
 *
 * **Counted from rows on the server and unaffected by any filter or search**
 * (round-2 contract S-2), so "Approved 12" stays 12 while somebody searches
 * inside it. The screen prints these and never derives a count from the page
 * in hand: that is the "increment a denormalised aggregate" mistake, and it
 * reads "0 waiting" the moment somebody filters. `deletionRequested` spans
 * every status — a rider who asked to leave is usually approved or suspended.
 */
export interface RiderQueueSummary {
  applied: number;
  under_review: number;
  approved: number;
  rejected: number;
  suspended: number;
  deactivated: number;
  deletionRequested: number;
}

/**
 * `GET /admin/riders`. `total` is the size of the filter (and search) in
 * view; `summary` is the size of every status regardless.
 *
 * `summary` is optional only because a server older than round 2 omits it;
 * absent means the filter prints no counts, never zeros.
 */
export interface AdminRiderPage {
  items: AdminRiderSummary[];
  total: number;
  page: number;
  pageSize: number;
  summary?: RiderQueueSummary;
}

export interface AdminRiderDocument {
  kind: RiderDocumentKind;
  status: RiderDocumentStatus;
  note?: string;
  reviewedAt?: string;
  uploadedAt: string;
}

export interface AdminRiderConsents {
  agreementVersion?: string;
  agreementAcceptedAt?: string;
  privacyVersion?: string;
  privacyAcceptedAt?: string;
  locationConsentAt?: string;
  bgvConsentAt?: string;
}

/** `GET /admin/riders/:id` — every field, because this is the panel verifying them. */
export interface AdminRiderDetail {
  id: string;
  status: RiderStatus;
  statusNote?: string;

  fullName?: string;
  /** `YYYY-MM-DD`. */
  dateOfBirth?: string;
  gender?: string;
  email?: string;
  phone?: string;
  homeLine1?: string;
  homeLine2?: string;
  homeCity?: string;
  homePincode?: string;
  languages: string[];

  emergencyName?: string;
  emergencyRelation?: string;
  emergencyPhone?: string;

  vehicleType?: RiderVehicleType;
  vehicleNumber?: string;
  dlNumber?: string;
  /** `YYYY-MM-DD`. */
  dlExpiry?: string;

  aadhaarLast4?: string;
  panNumber?: string;

  bankAccountName?: string;
  /** Masked (`•••• 1234`) unless the request carried `?reveal=bank`. */
  bankAccountNumber?: string;
  bankIfsc?: string;
  upiId?: string;

  tshirtSize?: string;
  zoneId?: string;
  zoneName?: string;

  /** Rupees. */
  cashLimit: number;
  /**
   * `SUM(RiderCashEntry.amount)` in rupees, summed from ledger rows on the
   * server and never a stored counter (round-2 contract S-1).
   *
   * **The sign is the ledger's** (`server/src/rider/cash-ledger.ts`):
   * positive is cash the rider holds that belongs to Homekrafted — what they
   * *owe* — and negative means they have paid in (or had deducted) more than
   * they collected, so they are *in credit*. Read it through
   * `cashBalanceFacts` and never print the raw sign.
   *
   * Optional only for a server older than round 2: absent means the cash
   * panel says nothing about it, never "owes ₹0".
   */
  cashBalance?: number;
  /**
   * Rupees the rider has submitted as deposits that nobody has verified yet.
   * Already paid in effect — verifying takes exactly this off `cashBalance`.
   */
  pendingDepositsAmount?: number;
  /** Payouts generated for the rider and not yet paid or rejected — money still owed *to* them. */
  pendingPayoutsCount?: number;
  settlementMode: RiderSettlementMode;

  consents: AdminRiderConsents;
  documents: AdminRiderDocument[];

  deliveredCount: number;
  rating?: number;

  submittedAt?: string;
  approvedAt?: string;
  approvedById?: string;
  isOnline: boolean;

  deletionRequestedAt?: MaybeStamp;
  exitedAt?: MaybeStamp;
  govRegisteredAt?: MaybeStamp;

  createdAt: string;
  updatedAt: string;
}

/** `PUT /admin/riders/:id/cash-adjustment` — the ledger row that was written. */
export interface RiderCashAdjustmentResult {
  id: string;
  /** Signed rupees. Positive adds to what the rider owes. */
  amount: number;
  note?: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// SOS
// ---------------------------------------------------------------------------

export type SosStatus = "open" | "acknowledged" | "resolved";

export type SosFilter = SosStatus | "all";

export interface AdminSosPerson {
  id: string;
  name: string;
}

export interface AdminSosRider {
  id: string;
  name: string;
  /**
   * `null` for a rider whose account signed up by email and never gave a
   * number (`User.phone` is nullable). Found by `npm run contract:admin`: the
   * type said `string`, so the SOS card printed an empty "Phone" line for the
   * one alert where somebody most needs to be told there is nobody to call.
   */
  phone: string | null;
  vehicleType: RiderVehicleType | null;
  zoneName: string | null;
}

export interface AdminSosJob {
  id: string;
  orderRef: string | null;
  status: string;
}

export interface AdminSos {
  id: string;
  status: SosStatus;
  createdAt: string;
  /** `null` when the rider's phone gave no fix and no recent ping existed — never `0,0`. */
  lat: number | null;
  lng: number | null;
  note: string | null;
  acknowledgedAt: string | null;
  acknowledgedBy: AdminSosPerson | null;
  resolvedAt: string | null;
  resolvedBy: AdminSosPerson | null;
  rider: AdminSosRider;
  job: AdminSosJob | null;
}

/** Counted from rows on the server and **unaffected by the filter** — the segments print these. */
export interface AdminSosSummary {
  open: number;
  acknowledged: number;
  resolved: number;
}

export interface AdminSosPage {
  items: AdminSos[];
  total: number;
  page: number;
  pageSize: number;
  summary: AdminSosSummary;
}
