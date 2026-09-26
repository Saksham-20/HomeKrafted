/**
 * What the admin panel's TypeScript types (`lib/types/rider-admin.ts`,
 * `rider-fleet.ts`, `rider-money.ts`) say each response looks like, written out
 * as runtime checks.
 *
 * **Derived by hand from the types, not from the server.** That is the point:
 * the server's mapper is the thing being checked against, so a check built from
 * the mapper would agree with it by construction. Where a type says
 * `field?: T` this says `optional(T)` (the key may be missing, `null` is a
 * disagreement); where it says `field: T | null` this says `nullable(T)`; where
 * it says `field?: T | null` this says `optionalNullable(T)`.
 *
 * **Each check is annotated with the client type it mirrors** (`Check<AdminSos>`),
 * so this file cannot drift from the types quietly: `tsc` refuses a check whose
 * accepted type is not assignable to the client's. That catches a check that is
 * *looser* than the type, and a type that gained a field the check does not
 * know. A check that is **stricter** than the type is deliberate and is the
 * point of one group of them: several types say "optional only because a server
 * older than round 2 omits it" (`summary?`, `cashBalance?`, `needsHand?`), and
 * against the server in this tree that field is required — so the check
 * requires it, and a server that stopped sending it fails the run.
 */
import type {
  AdminDeliveriesPage,
  AdminDeliveryDetail,
  AdminDeliverySummary,
  AdminOrderLookupRow,
  AdminRiderPickerPage,
  AdminZone,
  KitchenCandidate,
  ZoneCoverage,
  ZoneGrid,
} from "@/lib/types/rider-fleet";
import type {
  AdminRiderDeposit,
  AdminRiderDepositPage,
  AdminRiderPayout,
  AdminRiderPayoutPage,
  AdminRiderRef,
  GenerateRiderPayoutsResult,
} from "@/lib/types/rider-money";
import type {
  AdminRiderDetail,
  AdminRiderPage,
  AdminRiderSummary,
  AdminSos,
  AdminSosPage,
  RiderCashAdjustmentResult,
} from "@/lib/types/rider-admin";
import type { RiderContactSettings } from "@/lib/admin-riders/rider-settings";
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
  "police_verification",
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

/** A cuid — every id the server mints. `nonEmptyString` is the contract; this only refuses an obviously wrong kind of id. */
const id = t.nonEmptyString;
/**
 * `MaybeStamp` in `rider-admin.ts` is `string | null | undefined`; the server's
 * `complianceDates` **always sends the key, and null when unset**, so the check
 * is the stricter "present, nullable" — an absent key would be a change.
 */
const stamp = t.nullable(t.isoDateTime);

// ---------------------------------------------------------------------
// Riders — `GET /admin/riders`, `GET /admin/riders/:id`
// ---------------------------------------------------------------------

/** `AdminRiderSummary`. */
export const riderSummary: Check<AdminRiderSummary> = t.object({
  id,
  status: riderStatus,
  fullName: t.optional(t.string),
  email: t.optional(t.string),
  phone: t.optional(t.string),
  vehicleType: t.optional(vehicleType),
  zoneName: t.optional(t.string),
  submittedAt: t.optional(t.isoDateTime),
  approvedAt: t.optional(t.isoDateTime),
  createdAt: t.isoDateTime,
  deletionRequestedAt: stamp,
  exitedAt: stamp,
  govRegisteredAt: stamp,
});

/** `RiderQueueSummary`. */
export const riderQueueSummary = t.object({
  applied: t.integer,
  under_review: t.integer,
  approved: t.integer,
  rejected: t.integer,
  suspended: t.integer,
  deactivated: t.integer,
  deletionRequested: t.integer,
});

/** `AdminRiderPage` — with the round-2 `summary` required. */
export const riderPage: Check<AdminRiderPage> = t.object({
  items: t.arrayOf(riderSummary),
  total: t.integer,
  page: t.integer,
  pageSize: t.integer,
  summary: riderQueueSummary,
});

/** `AdminRiderDocument`. */
export const riderDocument = t.object({
  kind: documentKind,
  status: documentStatus,
  note: t.optional(t.string),
  reviewedAt: t.optional(t.isoDateTime),
  uploadedAt: t.isoDateTime,
});

/** `AdminRiderConsents`. */
export const riderConsents = t.object({
  agreementVersion: t.optional(t.string),
  agreementAcceptedAt: t.optional(t.isoDateTime),
  privacyVersion: t.optional(t.string),
  privacyAcceptedAt: t.optional(t.isoDateTime),
  locationConsentAt: t.optional(t.isoDateTime),
  bgvConsentAt: t.optional(t.isoDateTime),
});

/** `AdminRiderDetail` — with the three round-2 money fields required. */
export const riderDetail: Check<AdminRiderDetail> = t.object({
  id,
  status: riderStatus,
  statusNote: t.optional(t.string),

  fullName: t.optional(t.string),
  dateOfBirth: t.optional(t.isoDate),
  gender: t.optional(t.string),
  email: t.optional(t.string),
  phone: t.optional(t.string),
  homeLine1: t.optional(t.string),
  homeLine2: t.optional(t.string),
  homeCity: t.optional(t.string),
  homePincode: t.optional(t.string),
  languages: t.arrayOf(t.string),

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
  zoneId: t.optional(t.string),
  zoneName: t.optional(t.string),

  cashLimit: t.number,
  cashBalance: t.number,
  pendingDepositsAmount: t.number,
  pendingPayoutsCount: t.integer,
  settlementMode,

  consents: riderConsents,
  documents: t.arrayOf(riderDocument),

  deliveredCount: t.integer,
  rating: t.optional(t.number),

  submittedAt: t.optional(t.isoDateTime),
  approvedAt: t.optional(t.isoDateTime),
  approvedById: t.optional(t.string),
  isOnline: t.boolean,

  deletionRequestedAt: stamp,
  exitedAt: stamp,
  govRegisteredAt: stamp,

  createdAt: t.isoDateTime,
  updatedAt: t.isoDateTime,
});

/** `RiderCashAdjustmentResult`. */
export const cashAdjustmentResult: Check<RiderCashAdjustmentResult> = t.object({
  id,
  amount: t.number,
  note: t.optional(t.string),
  createdAt: t.isoDateTime,
});

/** `AdminRiderPickerPage` — `GET /admin/riders?status=approved`, the reassign picker. */
export const riderPickerPage: Check<AdminRiderPickerPage> = t.object({
  items: t.arrayOf(
    t.object({
      id,
      status: t.string,
      fullName: t.optional(t.string),
      email: t.optional(t.string),
      phone: t.optional(t.string),
      vehicleType: t.optional(t.string),
      zoneName: t.optional(t.string),
      submittedAt: t.optional(t.string),
      approvedAt: t.optional(t.string),
      createdAt: t.string,
    }),
  ),
  page: t.integer,
  pageSize: t.integer,
  total: t.integer,
});

// ---------------------------------------------------------------------
// SOS — `GET /admin/sos`, `POST /admin/sos/:id/acknowledge|resolve`
// ---------------------------------------------------------------------

const person = t.object({ id, name: t.string });

/** `AdminSos`. */
export const sos: Check<AdminSos> = t.object({
  id,
  status: t.oneOf("open", "acknowledged", "resolved"),
  createdAt: t.isoDateTime,
  lat: t.nullable(t.number),
  lng: t.nullable(t.number),
  note: t.nullable(t.string),
  acknowledgedAt: t.nullable(t.isoDateTime),
  acknowledgedBy: t.nullable(person),
  resolvedAt: t.nullable(t.isoDateTime),
  resolvedBy: t.nullable(person),
  rider: t.object({
    id,
    name: t.string,
    // `User.phone` is nullable: an email-only account that enrolled as a rider has none.
    phone: t.nullable(t.string),
    vehicleType: t.nullable(vehicleType),
    zoneName: t.nullable(t.string),
  }),
  job: t.nullable(t.object({ id, orderRef: t.nullable(t.string), status: t.string })),
});

/** `AdminSosPage`. */
export const sosPage: Check<AdminSosPage> = t.object({
  items: t.arrayOf(sos),
  total: t.integer,
  page: t.integer,
  pageSize: t.integer,
  summary: t.object({ open: t.integer, acknowledged: t.integer, resolved: t.integer }),
});

// ---------------------------------------------------------------------
// Zones — `/admin/riders/zones`
// ---------------------------------------------------------------------

/** `AdminZone`. */
export const zone: Check<AdminZone> = t.object({
  id,
  name: t.nonEmptyString,
  city: t.string,
  centerLat: t.number,
  centerLng: t.number,
  radiusKm: t.integer,
  isActive: t.boolean,
  // Optional in the client type only because a server older than R7 omits it; the
  // server in this tree always sends it (list, create, patch and the cells write).
  cellCount: t.integer,
  createdAt: t.isoDateTime,
  updatedAt: t.isoDateTime,
});

const latLng = t.object({ lat: t.number, lng: t.number });

/** `GET /admin/riders/zones/grid` — the hexagons the cell editor draws. An id is an opaque 15-character key. */
export const zoneGrid: Check<ZoneGrid> = t.object({
  cells: t.arrayOf(
    t.object({
      cell: t.matching(/^[0-9a-f]{15}$/, "a 15-character lowercase hex cell id"),
      center: latLng,
      boundary: t.arrayOf(latLng),
      zoneId: t.nullable(t.nonEmptyString),
    }),
  ),
});

/** `GET /admin/riders/zones/coverage` — what the panel says about the map. A kitchen carries a coarse label only. */
export const zoneCoverage: Check<ZoneCoverage> = t.object({
  cellsDecide: t.boolean,
  activeZones: t.integer,
  cellsHeld: t.integer,
  kitchensOutside: t.arrayOf(t.object({ vendorId: id, name: t.nonEmptyString, location: t.string })),
  kitchensOutsideTotal: t.integer,
  unzonedOpenJobs: t.integer,
});

// ---------------------------------------------------------------------
// Deliveries — `/admin/deliveries`
// ---------------------------------------------------------------------

/** `AdminDeliverySummary` — with `orderNumber` and `needsHand` present. */
export const deliverySummary: Check<AdminDeliverySummary> = t.object({
  id,
  jobNumber: t.nonEmptyString,
  orderNumber: t.nullable(t.string),
  needsHand: t.boolean,
  status: jobStatus,
  vendorName: t.string,
  dropCity: t.string,
  zoneName: t.optional(t.string),
  riderId: t.optional(t.string),
  riderName: t.optional(t.string),
  codAmount: t.optional(t.number),
  pay: t.optional(t.number),
  createdAt: t.isoDateTime,
});

/** `AdminDeliveriesPage` — with `summary` required. */
export const deliveriesPage: Check<AdminDeliveriesPage> = t.object({
  items: t.arrayOf(deliverySummary),
  page: t.integer,
  pageSize: t.integer,
  total: t.integer,
  summary: t.object({ needsHand: t.integer, active: t.integer, delivered: t.integer, cancelled: t.integer }),
});

/** `AdminDeliveryDetail`. */
export const deliveryDetail: Check<AdminDeliveryDetail> = t.object({
  id,
  jobNumber: t.nonEmptyString,
  status: jobStatus,
  orderId: id,
  orderNumber: t.nullable(t.string),
  vendor: t.object({ id, name: t.string }),

  pickup: t.object({
    addressLine1: t.optional(t.string),
    addressLine2: t.optional(t.string),
    landmark: t.optional(t.string),
    pincode: t.optional(t.string),
    phone: t.optional(t.string),
    lat: t.number,
    lng: t.number,
  }),
  drop: t.object({
    recipientName: t.string,
    addressLine1: t.string,
    addressLine2: t.optional(t.string),
    city: t.string,
    pincode: t.string,
    phone: t.string,
    instructions: t.optional(t.string),
    lat: t.number,
    lng: t.number,
  }),

  zoneName: t.optional(t.string),
  distanceKm: t.optional(t.number),
  codAmount: t.optional(t.number),
  deliveryOtp: t.optional(t.string),
  otpAttempts: t.integer,

  pay: t.object({
    basePay: t.optional(t.number),
    distancePay: t.optional(t.number),
    waitPay: t.optional(t.number),
    incentivePay: t.optional(t.number),
    totalPay: t.optional(t.number),
  }),

  rider: t.optional(t.object({ id, name: t.string, vehicleType: t.optional(t.string) })),

  offeredAt: t.optional(t.isoDateTime),
  acceptedAt: t.optional(t.isoDateTime),
  arrivedPickupAt: t.optional(t.isoDateTime),
  pickedUpAt: t.optional(t.isoDateTime),
  arrivedDropAt: t.optional(t.isoDateTime),
  deliveredAt: t.optional(t.isoDateTime),
  cancelReason: t.optional(t.string),
  failureReason: t.optional(t.string),

  proofs: t.arrayOf(
    t.object({
      id,
      stage: t.oneOf("pickup_rider", "pickup_chef", "drop", "failed_attempt"),
      url: t.string,
      lat: t.optional(t.number),
      lng: t.optional(t.number),
      takenAt: t.isoDateTime,
    }),
  ),
  offers: t.arrayOf(
    t.object({
      id,
      riderId: t.string,
      riderName: t.string,
      status: t.oneOf("offered", "accepted", "declined", "expired", "withdrawn"),
      offeredAt: t.isoDateTime,
      expiresAt: t.isoDateTime,
      respondedAt: t.optional(t.isoDateTime),
    }),
  ),
  pings: t.arrayOf(
    t.object({
      lat: t.number,
      lng: t.number,
      accuracyM: t.optional(t.number),
      recordedAt: t.isoDateTime,
    }),
  ),

  createdAt: t.isoDateTime,
  updatedAt: t.isoDateTime,
});

/** What `POST /admin/deliveries` answers: one detail per address the kitchen's lines go to. */
export const deliveryDetailList: Check<AdminDeliveryDetail[]> = t.arrayOf(deliveryDetail);

/** `GET /admin/orders?type=marketplace&q=` — the slice `AdminOrderLookupRow` reads. */
export const orderLookupPage: Check<{ items: AdminOrderLookupRow[] }> = t.object({
  items: t.arrayOf(
    t.object({
      id: t.nonEmptyString,
      reference: t.nonEmptyString,
      customerName: t.string,
      status: t.string,
      sellerNames: t.arrayOf(t.string),
      abandoned: t.optional(t.literal(true)),
    }),
  ),
});

/** `KitchenCandidate` — what `findVendorsByName` returns after its own mapping. */
export const kitchenCandidate: Check<KitchenCandidate> = t.object({
  id,
  name: t.nonEmptyString,
  slug: t.nonEmptyString,
  location: t.string,
});

/** The public vendor rows `GET /vendors?q=` sends, as `findVendorsByName` reads them (`location?` is tolerated by the client, so only its type is checked). */
export const vendorRows = t.arrayOf(t.object({ id, name: t.nonEmptyString, slug: t.nonEmptyString, location: t.optional(t.string) }));

// ---------------------------------------------------------------------
// Money — `/admin/rider-deposits`, `/admin/rider-payouts`
// ---------------------------------------------------------------------

/** `AdminRiderRef` — both keys are always present on the wire, `null` when the rider has neither. */
export const riderRef: Check<AdminRiderRef> = t.object({ id, fullName: t.nullable(t.string), phone: t.nullable(t.string) });

/** `AdminRiderDeposit` — with `rider` and `riderCashBalance` present. */
export const deposit: Check<AdminRiderDeposit> = t.object({
  id,
  riderId: id,
  rider: riderRef,
  riderCashBalance: t.number,
  amount: t.number,
  utr: t.nonEmptyString,
  status: t.oneOf("pending", "verified", "rejected"),
  note: t.optional(t.string),
  decidedAt: t.optional(t.isoDateTime),
  createdAt: t.isoDateTime,
});

/** `AdminRiderDepositPage` — with `summary` required. */
export const depositPage: Check<AdminRiderDepositPage> = t.object({
  items: t.arrayOf(deposit),
  page: t.integer,
  pageSize: t.integer,
  total: t.integer,
  summary: t.object({ pending: t.integer, verified: t.integer, rejected: t.integer }),
});

/** `AdminRiderPayout` — with `rider` present. */
export const payout: Check<AdminRiderPayout> = t.object({
  id,
  riderId: id,
  rider: riderRef,
  periodStart: t.isoDate,
  periodEnd: t.isoDate,
  earnings: t.number,
  cashDeducted: t.number,
  adjustments: t.number,
  net: t.number,
  status: t.oneOf("pending", "paid", "rejected"),
  reference: t.optional(t.string),
  paidAt: t.optional(t.isoDateTime),
  createdAt: t.isoDateTime,
});

/** `AdminRiderPayoutPage` — with `summary` required. */
export const payoutPage: Check<AdminRiderPayoutPage> = t.object({
  items: t.arrayOf(payout),
  page: t.integer,
  pageSize: t.integer,
  total: t.integer,
  summary: t.object({ pending: t.integer, paid: t.integer, rejected: t.integer }),
});

/** `GenerateRiderPayoutsResult`. */
export const generateResult: Check<GenerateRiderPayoutsResult> = t.object({
  items: t.arrayOf(payout),
  skipped: t.arrayOf(
    t.object({
      riderId: id,
      riderName: t.string,
      reason: t.oneOf("already_generated", "overlaps_existing"),
    }),
  ),
});

// ---------------------------------------------------------------------
// Settings — `GET|PATCH /admin/settings`, the three `rider.*` keys
// ---------------------------------------------------------------------

/** What `getRiderContactSettings` and `updateRiderContactSettings` hand the screen. */
export const riderContactSettings: Check<RiderContactSettings> = t.object({
  supportPhone: t.string,
  emergencyPhone: t.string,
  companyUpiId: t.string,
});

/** The raw body: the three keys, spelled as the `PlatformSetting` rows are, always strings (`""` for unset — never absent, never `null`). */
export const rawSettingsRiderKeys = t.object({
  "rider.supportPhone": t.string,
  "rider.emergencyPhone": t.string,
  "rider.companyUpiId": t.string,
});

// `optionalNullable` is re-exported for the story's own one-off checks.
export { optionalNullable };
