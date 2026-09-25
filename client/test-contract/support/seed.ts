/**
 * The rows the admin story needs that no route creates — riders in every
 * status, a kitchen with a pickup address, a buyer with a pinned address, paid
 * orders, delivered jobs to be paid for, an SOS alert, cash and deposits — all
 * written straight to the database, and **all registered with `Scratch`** so
 * `cleanup` removes them and the row-count diff proves nothing was left.
 *
 * **What is seeded rather than made through the API, and why that is honest.**
 * The subject of this run is the admin panel's `lib/api` reading and changing
 * these rows. How a rider *arrived* in `under_review` (a phone, an OTP, an
 * eleven-step application) is the rider app's contract run's subject
 * (`rider/`), not this one's; repeating it here would multiply the run's
 * length without testing one more admin call. The single exception is the KYC
 * photo, which goes through the real `POST /rider/documents/:kind` so the
 * admin's document stream reads back a file the server itself wrote and
 * re-encoded.
 *
 * Money and time are written as hand-chosen constants: every expected figure in
 * the story is worked out from the numbers here, never read back from the
 * server.
 */
import type { Db, Scratch } from "./db";

let seq = 0;
export const uniq = (): string => `${Date.now().toString(36)}${(seq += 1).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export interface Point {
  lat: number;
  lng: number;
}

/** Sector 34, Chandigarh — the kitchens' pickup point. */
export const PICKUP: Point = { lat: 30.7196, lng: 76.7601 };
/** About 1.3 km away in Sector 35 — the buyer's pinned address. */
export const DROP: Point = { lat: 30.7266, lng: 76.7554 };

// ---------------------------------------------------------------------
// Kitchens, a buyer, orders
// ---------------------------------------------------------------------

export interface SeededKitchen {
  vendorId: string;
  productId: string;
  productName: string;
  name: string;
}

/** A kitchen with a pickup address and one listed product, wired the way an approved application leaves it. */
export async function seedKitchen(db: Db, scratch: Scratch, tag: string, name: string): Promise<SeededKitchen> {
  const vendor = await db.vendor.create({
    data: {
      slug: `contract-${tag}-${uniq()}`,
      name,
      type: "maker",
      bio: "Seeded by the admin contract run.",
      avatarPlaceholder: "avatar",
      bannerPlaceholder: "banner",
      location: "Sector 34, Chandigarh",
      area: "chd-sector-34",
      lat: PICKUP.lat,
      lng: PICKUP.lng,
    },
  });
  scratch.track("Vendor", vendor.id);

  const sellerUser = await db.user.create({
    data: { name, email: `contract-kitchen-${uniq()}@example.test`, role: "seller", referralCode: `REF${uniq().toUpperCase()}` },
  });
  scratch.track("User", sellerUser.id);
  await db.seller.create({ data: { userId: sellerUser.id, vendorId: vendor.id, displayName: name, status: "approved", specialties: ["pickles_preserves"] } });
  await db.vendorProfile.create({
    data: { vendorId: vendor.id, pickupAddressLine1: "H.No. 7, Sector 34", pickupPincode: "160034", pickupPhone: "9000000001" },
  });

  const category = await db.category.create({ data: { slug: `contract-cat-${uniq()}`, name: "Contract pickles", imagePlaceholder: "pickles" } });
  scratch.track("Category", category.id);

  const sku = `sku-${uniq()}`;
  const product = await db.product.create({
    data: {
      slug: `contract-product-${uniq()}`,
      vendorId: vendor.id,
      categoryId: category.id,
      name: "Contract mango pickle",
      kind: "food",
      defaultWeightSku: sku,
      description: "Seeded by the admin contract run.",
      moderationStatus: "active",
    },
  });
  scratch.track("Product", product.id);
  await db.weightOption.create({ data: { productId: product.id, sku, label: "250 g", price: 250, mrp: 250, stock: 100 } });

  return { vendorId: vendor.id, productId: product.id, productName: product.name, name };
}

export interface SeededBuyer {
  userId: string;
  addressId: string;
}

/** A buyer with one pinned address — a delivery job refuses an address with no map pin. */
export async function seedBuyer(db: Db, scratch: Scratch): Promise<SeededBuyer> {
  const user = await db.user.create({
    data: { name: "Contract Buyer", email: `contract-buyer-${uniq()}@example.test`, role: "consumer", referralCode: `REF${uniq().toUpperCase()}` },
  });
  scratch.track("User", user.id);
  const address = await db.address.create({
    data: {
      userId: user.id,
      label: "Home",
      recipientName: "Priya Sharma",
      phone: "9123456789",
      line1: "H.No. 42, Sector 35-B",
      city: "Chandigarh",
      state: "Chandigarh",
      pincode: "160035",
      lat: DROP.lat,
      lng: DROP.lng,
    },
  });
  scratch.track("Address", address.id);
  return { userId: user.id, addressId: address.id };
}

/** A visitor-readable order number, unique to this run: `HKC` and the last digits of the clock. */
export function orderNumber(): string {
  return `HKC${uniq().toUpperCase().slice(-8)}`;
}

/**
 * An order with one line from each of `kitchens`, at `status`, paid by wallet
 * unless `cod`. Each line costs `amount` rupees (default 200), so the order's
 * total — and, for a cash order the server dispatches, the cash-on-delivery
 * amount on its job — is `amount` × the number of kitchens: a step that needs a
 * particular figure asks for it instead of reading one back from a run.
 */
export async function seedOrder(
  db: Db,
  scratch: Scratch,
  args: { buyer: SeededBuyer; kitchens: SeededKitchen[]; status?: string; method?: "cod" | "wallet"; number?: string; amount?: number },
): Promise<{ id: string; orderNumber: string }> {
  const unit = args.amount ?? 200;
  const total = unit * args.kitchens.length;
  const number = args.number ?? orderNumber();
  const order = await db.order.create({
    data: {
      orderNumber: number,
      userId: args.buyer.userId,
      status: args.status ?? "placed",
      subtotal: total,
      total,
      paymentMethod: args.method ?? "wallet",
      shippingAddressIds: [args.buyer.addressId],
      items: {
        create: args.kitchens.map((kitchen) => ({
          productId: kitchen.productId,
          name: kitchen.productName,
          quantity: 1,
          price: unit,
          addressId: args.buyer.addressId,
          sku: `sku-${uniq()}`,
        })),
      },
    },
  });
  scratch.track("Order", order.id);
  return { id: order.id, orderNumber: number };
}

// ---------------------------------------------------------------------
// Riders
// ---------------------------------------------------------------------

export interface SeededRider {
  riderId: string;
  userId: string;
  /** E.164 as stored, or `null` for a rider whose account has none. */
  phone: string | null;
  /** The name a search finds them by — unique to this run. */
  fullName: string;
}

export interface RiderOptions {
  status: "applied" | "under_review" | "approved" | "rejected" | "suspended" | "deactivated";
  /** A word made unique per run, put in the rider's name so a search can find exactly this rider. */
  fullName?: string;
  vehicleType?: "bicycle" | "ev_bike" | "scooter" | "motorcycle";
  zoneId?: string;
  deletionRequestedAt?: Date;
  settlementMode?: "deduct_from_payout" | "deposit";
  /** Fill in the whole application (a rider who has reached review has). */
  application?: boolean;
  /** `null` is a rider whose account has no phone number (an email-only sign-up that then enrolled). Default: a generated number. */
  phone?: string | null;
  /** A rider who was approved at some point has an `approvedAt`. */
  approvedAt?: Date | null;
}

/** A rider's phone as the server stores it: E.164, unique to this run. */
export function riderPhone(): string {
  return `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
}

/** A completed application: every field the review screen shows, and the four consent stamps. */
export function applicationData(fullName: string): Record<string, unknown> {
  return {
    dateOfBirth: new Date("1995-03-14"),
    gender: "male",
    email: `rider-app-${uniq()}@example.test`,
    homeLine1: "H.No. 12, Phase 3",
    homeCity: "Mohali",
    homePincode: "160059",
    languages: ["hi", "pa"],
    emergencyName: "Sunita Kumar",
    emergencyRelation: "mother",
    emergencyPhone: "+919812345678",
    aadhaarLast4: "4821",
    panNumber: "ABCDE1234F",
    bankAccountName: fullName,
    bankAccountNumber: "123456789012",
    bankIfsc: "HDFC0001234",
    upiId: "rider@okhdfc",
    tshirtSize: "M",
    agreementVersion: "2026-09-01",
    agreementAcceptedAt: new Date("2026-09-10T08:00:00.000Z"),
    privacyVersion: "2026-09-01",
    privacyAcceptedAt: new Date("2026-09-10T08:00:00.000Z"),
    locationConsentAt: new Date("2026-09-10T08:00:00.000Z"),
    bgvConsentAt: new Date("2026-09-10T08:00:00.000Z"),
    submittedAt: new Date("2026-09-10T09:00:00.000Z"),
  };
}

export async function seedRider(db: Db, scratch: Scratch, opts: RiderOptions): Promise<SeededRider> {
  const phone = opts.phone === undefined ? riderPhone() : opts.phone;
  const fullName = opts.fullName ?? `Contract Rider ${uniq()}`;
  const user = await db.user.create({
    data: { name: fullName, email: `contract-rider-${uniq()}@example.test`, phone, role: "rider", referralCode: `REF${uniq().toUpperCase()}` },
  });
  scratch.track("User", user.id);

  const neverApproved = opts.status === "applied" || opts.status === "under_review";
  const rider = await db.rider.create({
    data: {
      userId: user.id,
      status: opts.status,
      fullName,
      vehicleType: opts.vehicleType ?? "bicycle",
      homeZoneId: opts.zoneId,
      settlementMode: opts.settlementMode,
      deletionRequestedAt: opts.deletionRequestedAt,
      approvedAt: opts.approvedAt === undefined ? (neverApproved ? null : new Date()) : opts.approvedAt,
      ...(opts.application ? applicationData(fullName) : {}),
    },
  });
  return { riderId: rider.id, userId: user.id, phone, fullName };
}

/** Pending document rows for `kinds`, with a storage key that points at nothing — enough to be reviewed, not to be streamed. */
export async function seedDocuments(db: Db, riderId: string, kinds: string[]): Promise<void> {
  for (const kind of kinds) {
    await db.riderDocument.create({ data: { riderId, kind, storageKey: `${riderId}/${kind}-contract-fixture.webp`, status: "pending" } });
  }
}

// ---------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------

export async function seedCashEntry(db: Db, riderId: string, type: "cod_collected" | "deposit" | "adjustment" | "payout_deduction", amount: number, extra: Record<string, unknown> = {}): Promise<string> {
  const entry = await db.riderCashEntry.create({ data: { riderId, type, amount, ...extra } });
  return entry.id;
}

let utrSeq = 0;
/** A 12-digit UPI reference, unique to this run (the column is unique). */
export function utr(): string {
  utrSeq += 1;
  return `${Date.now().toString().slice(-8)}${String(utrSeq).padStart(4, "0")}`;
}

export async function seedDeposit(
  db: Db,
  riderId: string,
  amount: number,
  status: "pending" | "verified" | "rejected",
  createdAt?: Date,
): Promise<string> {
  const deposit = await db.riderDeposit.create({ data: { riderId, amount, utr: utr(), status, ...(createdAt ? { createdAt } : {}) } });
  return deposit.id;
}

// ---------------------------------------------------------------------
// Deliveries and SOS
// ---------------------------------------------------------------------

export interface JobOptions {
  order: { id: string };
  kitchen: SeededKitchen;
  addressId: string;
  status: string;
  riderId?: string;
  totalPay?: number;
  deliveredAt?: Date;
  otpAttempts?: number;
  zoneId?: string;
  codAmount?: number;
}

/** A delivery job written straight to the table, in whatever state a step needs. */
export async function seedJob(db: Db, o: JobOptions): Promise<{ id: string; jobNumber: string }> {
  const jobNumber = `HKD-CONTRACT-${uniq().toUpperCase()}`;
  const job = await db.deliveryJob.create({
    data: {
      jobNumber,
      orderId: o.order.id,
      vendorId: o.kitchen.vendorId,
      addressId: o.addressId,
      riderId: o.riderId ?? null,
      zoneId: o.zoneId ?? null,
      status: o.status,
      pickupLat: PICKUP.lat,
      pickupLng: PICKUP.lng,
      dropLat: DROP.lat,
      dropLng: DROP.lng,
      distanceKm: 1.3,
      deliveryOtp: "4821",
      otpAttempts: o.otpAttempts ?? 0,
      basePay: o.totalPay ?? 25,
      totalPay: o.totalPay ?? 25,
      codAmount: o.codAmount ?? null,
      deliveredAt: o.deliveredAt ?? null,
    },
  });
  return { id: job.id, jobNumber };
}

export async function seedSos(
  db: Db,
  riderId: string,
  opts: { jobId?: string; lat?: number; lng?: number; status?: "open" | "acknowledged" | "resolved"; createdAt?: Date; note?: string; acknowledgedById?: string; resolvedById?: string } = {},
): Promise<string> {
  const now = new Date();
  const status = opts.status ?? "open";
  const event = await db.riderSosEvent.create({
    data: {
      riderId,
      jobId: opts.jobId ?? null,
      lat: opts.lat ?? null,
      lng: opts.lng ?? null,
      status,
      note: opts.note ?? null,
      createdAt: opts.createdAt ?? now,
      ...(status !== "open" ? { acknowledgedAt: now, acknowledgedById: opts.acknowledgedById ?? null } : {}),
      ...(status === "resolved" ? { resolvedAt: now, resolvedById: opts.resolvedById ?? null } : {}),
    },
  });
  return event.id;
}

// ---------------------------------------------------------------------
// Days, in India
// ---------------------------------------------------------------------

const IST_MS = (5 * 60 + 30) * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** `YYYY-MM-DD` of an instant on the IST calendar — how the server names a payout day. */
export function istDay(instant: Date): string {
  return new Date(instant.getTime() + IST_MS).toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` of the IST day `daysAgo` before `now`. */
export function istDayAgo(daysAgo: number, now = new Date()): string {
  return istDay(new Date(now.getTime() - daysAgo * DAY_MS));
}

/** 12:00 noon IST on `YYYY-MM-DD` — safely inside that day whichever way a window is read. */
export function istNoon(day: string): Date {
  return new Date(Date.parse(`${day}T12:00:00.000Z`) - IST_MS);
}
