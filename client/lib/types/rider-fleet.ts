/**
 * Rider-fleet admin types — zones and deliveries (R4 web, `docs/RIDER-APP.md`
 * §4 and §10).
 *
 * **Mirrors the server's output, field for field.** Every shape below is the
 * return value of a mapper in `server/src/admin/riders/`:
 * `mapZone` (riders.mapper.ts), `mapDeliverySummary` / `mapDeliveryDetail`
 * (deliveries.mapper.ts) and `mapRiderSummary` (riders.mapper.ts). The server
 * writes `x ?? undefined`, and JSON drops an `undefined`, so an absent field is
 * *missing*, never `null` — which is why the optional fields here are `?`
 * rather than `| null`. A mapper that changes shape means this file changes
 * with it.
 *
 * Money is rupees (a JS number the mapper made from a `Decimal`), never paise.
 */

// ---------------------------------------------------------------------------
// Zones — a named set of map cells (R7, `docs/RIDER-APP.md` §3a). The circle
// (centre + radius) stays as the map's opening view and the starter set a new
// zone is created with; it decides nothing once cells are switched on.
// ---------------------------------------------------------------------------

/** One `DeliveryZone`, as `GET /admin/riders/zones` returns it. */
export interface AdminZone {
  id: string;
  name: string;
  city: string;
  centerLat: number;
  centerLng: number;
  /** A whole number of kilometres, straight-line. */
  radiusKm: number;
  isActive: boolean;
  /**
   * How many cells the zone holds (R7). **Optional on the wire — an older
   * server does not send it — and missing means "unknown", never 0**: a zone
   * with no cells and a server that did not say are different facts, and only
   * the first should read as "no cells yet".
   */
  cellCount?: number;
  createdAt: string;
  updatedAt: string;
}

/** A point on the map. */
export interface ZoneLatLng {
  lat: number;
  lng: number;
}

/**
 * One candidate cell of `GET /admin/riders/zones/grid`.
 *
 * **`cell` is an opaque key and is never shown** — not in a title, a tooltip, a
 * live region or an error (`docs/RIDER-APP.md` §3a: a cell id on a screen is the
 * `Vendor.type` mistake with worse ergonomics). It is a 15-character string,
 * never a number: the index is 64 bits and a JS number holds 53. The server
 * sends the outline (`boundary`, vertices in order) because **`h3-js` never
 * leaves the server** — nothing here computes a hexagon.
 *
 * `zoneId` is whichever zone holds the cell, **open or closed** (a cell has at
 * most one holder, and a closed zone keeps its cells), or `null` for none.
 */
export interface ZoneGridCell {
  cell: string;
  center: ZoneLatLng;
  boundary: ZoneLatLng[];
  zoneId: string | null;
}

/** `GET /admin/riders/zones/grid` — the tricity's cells plus every held cell, in a stable order. */
export interface ZoneGrid {
  cells: ZoneGridCell[];
}

/** A kitchen no open zone covers. Name and the coarse area label only — never a pickup address, never coordinates. */
export interface ZoneCoverageKitchen {
  vendorId: string;
  name: string;
  location: string;
}

/**
 * `GET /admin/riders/zones/coverage`.
 *
 * `cellsDecide` is the server's `RIDER_ZONES_H3` flag: which geometry decides
 * who is offered a delivery. `cellsHeld` counts cells held by **open** zones.
 * `kitchensOutside` is capped at 50 (name ascending) and `kitchensOutsideTotal`
 * is the real count, so the screen can say "and N more".
 */
export interface ZoneCoverage {
  cellsDecide: boolean;
  activeZones: number;
  cellsHeld: number;
  kitchensOutside: ZoneCoverageKitchen[];
  kitchensOutsideTotal: number;
  unzonedOpenJobs: number;
}

/** `PUT /admin/riders/zones/:id/cells` — a **full replacement**: the array is the whole set. */
export interface SetZoneCellsInput {
  cells: string[];
}

/** `POST /admin/riders/zones`. `radiusKm` is optional on the wire (the server defaults it); the form always sends one. */
export interface AdminZoneInput {
  name: string;
  city: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
}

/** `PATCH /admin/riders/zones/:id` — every field optional; `isActive: false` is how a zone is closed (never a delete). */
export type AdminZonePatch = Partial<AdminZoneInput> & { isActive?: boolean };

// ---------------------------------------------------------------------------
// Deliveries
// ---------------------------------------------------------------------------

/** The Prisma `DeliveryJobStatus` enum, verbatim (snake_case on the wire). */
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

/**
 * The queue groups the server understands (`GET /admin/deliveries?group=`,
 * round-2 contract S-5). A group wins over `status`, and "all" is simply no
 * group. **A group is not a status**: `needs_hand` is `unassigned`, `failed`
 * and a job at the door whose delivery code has locked, which no single
 * status filter can express — the reason the round-1 screen read one request
 * per status and merged them in the browser.
 */
export type DeliveryGroup = "needs_hand" | "active" | "delivered" | "cancelled";

/** Rows per group, counted on the server and unaffected by the filter — the chips print these. */
export interface DeliverySummaryCounts {
  needsHand: number;
  active: number;
  delivered: number;
  cancelled: number;
}

/**
 * One row of `GET /admin/deliveries`.
 *
 * `orderNumber` is the buyer-facing order number (HK2042) — `null` when the
 * job's order could not be resolved, never an internal id. `needsHand` is
 * the server's own answer to "is a person needed": `unassigned`, `failed`, or
 * `at_drop` with the delivery code locked. The screen reads it rather than
 * re-deriving it, because the lock is a fact about the code's attempts that
 * the row does not carry.
 */
export interface AdminDeliverySummary {
  id: string;
  jobNumber: string;
  orderNumber?: string | null;
  needsHand?: boolean;
  status: DeliveryJobStatus;
  vendorName: string;
  dropCity: string;
  zoneName?: string;
  riderId?: string;
  riderName?: string;
  codAmount?: number;
  /** What the rider is paid for this job, in rupees. */
  pay?: number;
  createdAt: string;
}

/**
 * `GET /admin/deliveries` — a group (or one status, or neither) and a page.
 * `summary` is counted from rows on the server and ignores the filter;
 * optional only for a server older than round 2.
 */
export interface AdminDeliveriesPage {
  items: AdminDeliverySummary[];
  page: number;
  pageSize: number;
  total: number;
  summary?: DeliverySummaryCounts;
}

export interface AdminDeliveryPickup {
  addressLine1?: string;
  addressLine2?: string;
  landmark?: string;
  pincode?: string;
  phone?: string;
  lat: number;
  lng: number;
}

export interface AdminDeliveryDrop {
  recipientName: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  pincode: string;
  phone: string;
  instructions?: string;
  lat: number;
  lng: number;
}

export interface AdminDeliveryPay {
  basePay?: number;
  distancePay?: number;
  waitPay?: number;
  incentivePay?: number;
  totalPay?: number;
}

export type DeliveryProofStage = "pickup_rider" | "pickup_chef" | "drop" | "failed_attempt";

/**
 * A proof photo's record. **`url` is deliberately never rendered** — there is
 * no admin route that streams a proof photo, and the stored path is a public
 * `/uploads/` one, so the screen lists *that* a photo exists and when, and
 * says it cannot be viewed here yet.
 */
export interface AdminDeliveryProof {
  id: string;
  stage: DeliveryProofStage;
  url: string;
  lat?: number;
  lng?: number;
  takenAt: string;
}

export type DeliveryOfferStatus = "offered" | "accepted" | "declined" | "expired" | "withdrawn";

export interface AdminDeliveryOffer {
  id: string;
  riderId: string;
  riderName: string;
  status: DeliveryOfferStatus;
  offeredAt: string;
  expiresAt: string;
  respondedAt?: string;
}

/** A GPS ping for the job, newest first. Only its recency is shown. */
export interface AdminDeliveryPing {
  lat: number;
  lng: number;
  accuracyM?: number;
  recordedAt: string;
}

/** `GET /admin/deliveries/:id` and the answer to every write on one. */
export interface AdminDeliveryDetail {
  id: string;
  jobNumber: string;
  status: DeliveryJobStatus;
  /** The internal order id — not the order number. The order's own page is `/admin/orders/marketplace/:orderId`. */
  orderId: string;
  /** The buyer-facing order number (HK2042); `null` when it could not be resolved. */
  orderNumber?: string | null;
  vendor: { id: string; name: string };

  pickup: AdminDeliveryPickup;
  drop: AdminDeliveryDrop;

  zoneName?: string;
  distanceKm?: number;
  codAmount?: number;
  /** The buyer's four-digit delivery code. Shown only behind a reveal. */
  deliveryOtp?: string;
  otpAttempts: number;

  pay: AdminDeliveryPay;

  rider?: { id: string; name: string; vehicleType?: string };

  offeredAt?: string;
  acceptedAt?: string;
  arrivedPickupAt?: string;
  pickedUpAt?: string;
  arrivedDropAt?: string;
  deliveredAt?: string;
  cancelReason?: string;
  failureReason?: string;

  proofs: AdminDeliveryProof[];
  offers: AdminDeliveryOffer[];
  pings: AdminDeliveryPing[];

  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// The rider picker, and the "create a delivery from an order" lookups
// ---------------------------------------------------------------------------

/** One row of `GET /admin/riders` (`mapRiderSummary`) — all the reassign picker needs. */
export interface AdminRiderPickerRow {
  id: string;
  status: string;
  fullName?: string;
  email?: string;
  phone?: string;
  vehicleType?: string;
  zoneName?: string;
  submittedAt?: string;
  approvedAt?: string;
  createdAt: string;
}

export interface AdminRiderPickerPage {
  items: AdminRiderPickerRow[];
  page: number;
  pageSize: number;
  total: number;
}

/**
 * The slice of a unified admin order row (`GET /admin/orders`) the create form
 * reads — and only after the server has said an order has several kitchens,
 * to turn their names into ids.
 */
export interface AdminOrderLookupRow {
  id: string;
  reference: string;
  customerName: string;
  status: string;
  /** Vendor *names*, not ids — the order list does not carry the ids the create route needs. */
  sellerNames: string[];
  abandoned?: true;
}

/**
 * `POST /admin/deliveries` — the order is named by the number an operator has
 * (`orderNumber`) or by its internal id, and `vendorId` is asked for only when
 * the order has more than one kitchen (the server answers 400 with a sentence
 * naming them). Never both order fields.
 */
export type CreateDeliveryInput =
  | { orderNumber: string; orderId?: undefined; vendorId?: string }
  | { orderId: string; orderNumber?: undefined; vendorId?: string };

/**
 * `POST /admin/deliveries/:id/override-deliver` (R4 round 4).
 *
 * **`cashCollected` is optional on the wire and required by the server in one
 * case:** a delivery that has a cash-on-delivery amount **and** a rider (a 400
 * naming the amount otherwise). `true` records the rider's cash-on-delivery
 * collection on their ledger — the delivery's own `codAmount`, never a typed
 * figure — in the same step as the flip; `false` records nothing. **Absent and
 * `false` are different answers**: an absent key means "this delivery has no
 * cash question", and `false` is somebody having said no cash changed hands, so
 * neither may ever be built from the other (`lib/fleet/delivery-override.ts`).
 */
export interface OverrideDeliveryInput {
  reason: string;
  cashCollected?: boolean;
}

/** A kitchen the create form can offer: an id from `GET /vendors`, plus what tells two of the same name apart. */
export interface KitchenCandidate {
  id: string;
  name: string;
  slug: string;
  location: string;
}
