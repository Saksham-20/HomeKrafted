/**
 * Shared platform types — the account layer every module (Marketplace,
 * Laundry, Snacks) sits on top of. This is the schema contract: these
 * types become the Prisma models in M8, so field names and unions here
 * should be treated as the source of truth, not the mock data shape.
 */

/** All entity ids are opaque strings (cuid/uuid once Prisma lands). */
export type ID = string;

/** ISO 8601 date or date-time string, e.g. "2026-07-19" or a full timestamp. */
export type ISODateString = string;

// ---------------------------------------------------------------------------
// User & address
// ---------------------------------------------------------------------------

export type AuthProvider = "phone" | "email" | "google" | "apple";

/**
 * Role surface (M10a) — which route group + login a user belongs to.
 * `consumer` is the default for every shopper-facing account created via
 * `/login`; `seller` gates `/seller/*` (see `lib/auth/AuthContext.tsx` +
 * `middleware.ts`); `admin` is reserved for M11 (`/admin/*`) and has no
 * seed data yet. A given `User` row is one role today — the plan's
 * "seller = homemaker with their own account" model, not a permission
 * a consumer account can toggle on itself (that's what `/sell` →
 * `SellerApplication` → admin approval is for).
 */
export type UserRole = "consumer" | "seller" | "admin";

export interface User {
  id: ID;
  name: string;
  email?: string;
  phone?: string;
  avatarPlaceholder?: string;
  /**
   * The shopper's own picture (2026-09-04) — an uploaded photo
   * (`/uploads/profile/...`) or one of the chef characters
   * (`/images/avatars/*.webp`), a path either way, the same shape as
   * `Vendor.avatarSrc`.
   *
   * Absent means they have not chosen one, and stays that: the
   * initial-letter disc is the fallback rather than a face nobody picked
   * (the M38b rule).
   */
  avatarSrc?: string;
  authProviders: AuthProvider[];
  createdAt: ISODateString;
  walletId: ID;
  loyaltyAccountId: ID;
  referralCode: string;
  referredByCode?: string;
  /** Defaults to "consumer" for every M0–M7 seed user; see `UserRole`. */
  role: UserRole;
  /**
   * M11a — set by `/admin/users`' suspend/reactivate action
   * (`lib/api/admin.ts#setUserSuspended`). Undefined/false for every
   * pre-M11a seed user (active by default); a suspended user isn't
   * actually blocked from signing in yet (no real session/auth to gate
   * — M8 wires that up), this only drives the admin-facing badge + list
   * filter today.
   */
  suspended?: boolean;
  /**
   * The password on this account was set by an admin (a newly approved
   * HomeKrafter given sign-in details over the phone) and must be
   * replaced before the account can be used — M32. Absent means no.
   */
  mustChangePassword?: boolean;
  /**
   * M47 — which parts of the admin panel this admin covers. Only
   * meaningful when `role` is `"admin"`.
   *
   * The shell reads it to hide sections a sub-admin cannot reach. **It is
   * not the gate** — `AdminScopeGuard` refuses every admin route
   * regardless, and reads the database row rather than the token so a
   * revoked scope bites immediately. Hiding a link is a courtesy; the
   * server is what decides.
   *
   * An empty array means no access at all, not full access. Every admin
   * predating M47 was backfilled with the whole set precisely so this
   * could be the safe direction.
   */
  adminScopes?: AdminScope[];
}

/**
 * A section of the admin panel (M47). One value per part an operator is
 * actually handed — "you handle the review queue", "you settle payouts" —
 * rather than a permission per endpoint, which reads as more rigorous and
 * ends with everybody holding every checkbox.
 *
 * Mirrors the server's `AdminScope` enum. A drift costs a hidden nav item
 * or a 403 with a clear sentence, never access.
 */
export type AdminScope =
  | "catalog"
  | "sellers"
  | "orders"
  | "support"
  | "finance"
  | "users"
  | "settings"
  | "analytics"
  | "riders";

export interface Address {
  id: ID;
  userId: ID;
  label: string; // "Home", "Office", ...
  recipientName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  isDefault: boolean;
  instructions?: string;
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

export type ReviewTargetType = "product" | "vendor" | "service";

export interface Review {
  id: ID;
  targetType: ReviewTargetType;
  targetId: ID;
  /**
   * Absent from the server's public payload since M37 — a stable account
   * id on an unauthenticated route let anybody cross-reference every
   * review one buyer ever wrote. Mock data still sets it; nothing in the
   * UI reads it (own-review detection uses the owner-scoped
   * `GET /reviews/mine`).
   */
  userId?: ID;
  userName: string;
  rating: 1 | 2 | 3 | 4 | 5;
  title?: string;
  body: string;
  createdAt: ISODateString;
  helpfulCount: number;
  verifiedPurchase: boolean;
  /**
   * Seller/maker reply (M10a `/seller/reviews`) — at most one reply per
   * review, authored by the vendor's seller account. Optional so every
   * pre-M10a review (none replied to yet) needs no data migration.
   */
  sellerReply?: {
    body: string;
    createdAt: ISODateString;
  };
  /** User-reported flag (M11b) — surfaces the review in `/admin/catalog/reviews`'s moderation queue. Independent of `hidden`: a flagged review stays publicly visible until a moderator actually acts on it. */
  flagged?: boolean;
  /** Moderator action (M11b, `/admin/catalog/reviews`) — hidden reviews are excluded from `getProductReviews`/`getVendorReviews` (`lib/api/reviews.ts`), same client/server module-graph caveat as `Product.moderationStatus` (see `lib/api/admin.ts`'s "Catalog & review moderation" section header). */
  hidden?: boolean;
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export type NotificationChannel = "sms" | "whatsapp" | "email" | "inapp";
export type NotificationCategory =
  | "order"
  | "laundry"
  | "snacks"
  | "wallet"
  | "promo"
  | "account"
  /** M37 — meal-subscription lifecycle + dated-menu changes. */
  | "meals";

export interface Notification {
  id: ID;
  userId: ID;
  channel: NotificationChannel;
  category: NotificationCategory;
  title: string;
  body: string;
  read: boolean;
  createdAt: ISODateString;
  refType?: "order" | "sellerOrder" | "laundryBooking" | "walletTransaction" | "support";
  refId?: ID;
}

/** One row per (user, category) — which channels the user allows for it. */
export interface NotificationPreference {
  userId: ID;
  category: NotificationCategory;
  sms: boolean;
  whatsapp: boolean;
  email: boolean;
  inapp: boolean;
}

// ---------------------------------------------------------------------------
// Referral & loyalty
// ---------------------------------------------------------------------------

export type ReferralStatus = "pending" | "joined" | "rewarded";

export interface Referral {
  id: ID;
  referrerUserId: ID;
  code: string;
  refereeName?: string;
  refereeUserId?: ID;
  status: ReferralStatus;
  rewardAmount?: number;
  createdAt: ISODateString;
}

export type LoyaltyTier = "bronze" | "silver" | "gold" | "platinum";

export interface LoyaltyAccount {
  id: ID;
  userId: ID;
  tier: LoyaltyTier;
  points: number;
  lifetimePoints: number;
  pointsToNextTier?: number;
}

// ---------------------------------------------------------------------------
// Support
// ---------------------------------------------------------------------------

export type SupportChannel = "chat" | "call" | "email";
export type SupportTicketStatus = "open" | "in-progress" | "resolved" | "closed";

export interface SupportMessage {
  id: ID;
  ticketId: ID;
  sender: "user" | "agent";
  body: string;
  createdAt: ISODateString;
}

export interface SupportTicket {
  id: ID;
  userId: ID;
  subject: string;
  channel: SupportChannel;
  status: SupportTicketStatus;
  orderRef?: string;
  /**
   * What a rider's ticket is about (R4) — one of the server's closed list, e.g.
   * `payout` or `safety_accident`. `null` on every other ticket: the server
   * stores it for a rider only, so its presence also means a rider wrote it.
   * Optional because an older server omits it. Read it through
   * `lib/support/ticket-category.ts`.
   */
  category?: string | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  messages: SupportMessage[];
}

// ---------------------------------------------------------------------------
// Corporate / bulk gifting inquiry
// ---------------------------------------------------------------------------

export type CorporateInquiryStatus = "new" | "contacted" | "quoted" | "closed";

export interface CorporateInquiry {
  id: ID;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  occasion?: string;
  estimatedQuantity: number;
  budgetRange?: string;
  message: string;
  status: CorporateInquiryStatus;
  /** M20. Absent reads as `"corporate"` — the form only asked about client gifting before. */
  orderType?: CorporateOrderType;
  createdAt: ISODateString;
}

/**
 * "50 hampers for Diwali clients" and "20 kg of namkeen for a wedding" are
 * different conversations — different lead time, different person,
 * different margin.
 */
export type CorporateOrderType = "corporate" | "bulk";

/** The admin view. Adds what only they see. */
export interface AdminCorporateInquiry extends CorporateInquiry {
  /** Never shown to the customer — the one place an admin can write freely. */
  internalNotes?: string;
  updatedAt: ISODateString;
  quoteCount: number;
}

export interface AdminCorporateInquiryDetail extends AdminCorporateInquiry {
  quotes: CorporateQuote[];
}

export type CorporateQuoteStatus = "draft" | "sent" | "accepted" | "declined" | "expired";

export interface CorporateQuoteLine {
  id: ID;
  productId?: string;
  productName?: string;
  vendorId: ID;
  vendorName: string;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface CorporateQuote {
  id: ID;
  inquiryId: ID;
  status: CorporateQuoteStatus;
  validUntil: ISODateString;
  notes?: string;
  subtotal: number;
  taxAmount: number;
  deliveryFee: number;
  /** What they will actually be invoiced. `subtotal` alone is not a total. */
  total: number;
  /**
   * Whether an accept link is live. **Never the token** — that is returned
   * exactly once, into the email, and never stored in a readable form.
   */
  hasLiveLink: boolean;
  sentAt?: ISODateString;
  revokedAt?: ISODateString;
  acceptedAt?: ISODateString;
  acceptedName?: string;
  declinedAt?: ISODateString;
  createdAt: ISODateString;
  lines: CorporateQuoteLine[];
}

export interface CorporateQuoteLineInput {
  productId?: string;
  /** Required even on a custom line — a line naming no kitchen is unfulfillable. */
  vendorId: ID;
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface CorporateQuoteInput {
  validUntil: string;
  notes?: string;
  taxAmount?: number;
  deliveryFee?: number;
  lines: CorporateQuoteLineInput[];
}

/**
 * What a logged-out procurement manager sees.
 *
 * Deliberately narrower than `CorporateQuote`: no internal notes, no
 * inquiry id, and **no vendor names** — which kitchen supplies which line
 * is our commercial arrangement, not theirs.
 */
export interface PublicCorporateQuote {
  /** Derived from the clock server-side, so `expired` is always current. */
  status: "valid" | "accepted" | "declined" | "expired";
  companyName: string;
  contactName: string;
  occasion?: string;
  validUntil: ISODateString;
  notes?: string;
  subtotal: number;
  taxAmount: number;
  deliveryFee: number;
  total: number;
  acceptedAt?: ISODateString;
  acceptedName?: string;
  lines: { description: string; quantity: number; unitPrice: number; lineTotal: number }[];
}

// ---------------------------------------------------------------------------
// Seller onboarding (future) — M7b adds this type. Not modeled at M0
// because the plan's `/sell` line item is explicitly future-flagged
// ("seller onboarding *(future)* — info + form, wired but disabled"); the
// M7b brief calls for a real application form + mock submit, so this is a
// genuinely missing field per CLAUDE.md's "extend lib/types only if a
// field is missing" allowance — modeled the same shape as
// `CorporateInquiry` (standalone, no user FK — an application may predate
// an account).
// ---------------------------------------------------------------------------

/**
 * Mirrors the Prisma enum.
 *
 * **Nothing asks for this any more (M22).** The `/sell` form used to make
 * every applicant pick one before saying what they made — a food-shaped
 * taxonomy that sent a candle maker to `other` — and its only consumer
 * was a `VendorType` no screen renders. The server now derives it from
 * `specialties`; see `categoryForSpecialties` below and
 * `server/src/seller-applications/specialty-taxonomy.ts`. The type stays
 * because existing rows carry it and the endpoint still accepts it from
 * an older native client.
 */
export type SellerApplicationCategory = "home_chef" | "maker" | "baker" | "artist" | "other";
/**
 * `new`/`reviewing`/`waitlisted` are `/sell`'s own pre-decision framing
 * (a submitted application defaults to `waitlisted` today, see
 * `lib/api/sell.ts#createSellerApplication`'s comment — onboarding
 * itself is future-flagged, so nothing actually reviews these yet).
 * `approved`/`rejected` are M11a's admin-decision terminal states —
 * `/admin/sellers`' approval queue treats every non-terminal status
 * (`new`/`reviewing`/`waitlisted`) as "pending", see
 * `lib/api/admin.ts#getPendingSellerApplications`.
 */
export type SellerApplicationStatus =
  | "new"
  | "reviewing"
  | "waitlisted"
  | "approved"
  | "rejected";

/**
 * What a HomeKrafter makes or offers.
 *
 * A **display/discovery tag, not a role.** There is one supply-side role —
 * HomeKrafter — and every one of them gets every portal module. Nothing may
 * branch on this to decide access; it exists so buyers can filter and so a
 * kitchen can say what it does. Mirrors `SellerSpecialty` in the Prisma
 * schema.
 */
export type SellerSpecialty =
  // Food
  | "homemade_food"
  | "bakery"
  | "pickles_preserves"
  | "snacks"
  | "sweets"
  | "beverages"
  // Everything else homemade (M22). Before this, `crafts` was the single
  // non-food value on a marketplace that sells everything homemade — so a
  // candle maker, a potter and a jeweller were indistinguishable, to
  // buyers filtering and to the applicant trying to describe themselves.
  | "candles"
  | "ceramics"
  | "textiles"
  | "jewellery"
  | "art_prints"
  | "bath_body"
  | "stationery"
  | "home_decor"
  | "personalised"
  | "crafts"
  // The Become a Home Entrepreneur tracks (2026-11-29).
  | "florist"
  | "event_decor"
  // Withdrawn module (M19). Kept so existing rows still render.
  | "laundry"
  | "cleaning"
  // Home Services is coming soon (2026-11-29): applicable, not yet pickable.
  | "home_services";

/** Human labels for `SellerSpecialty`, for chips and the apply form. */
export const SPECIALTY_LABELS: Record<SellerSpecialty, string> = {
  homemade_food: "Homemade food",
  bakery: "Bakery",
  pickles_preserves: "Pickles & preserves",
  snacks: "Snacks",
  sweets: "Sweets",
  beverages: "Drinks & beverages",
  candles: "Candles & fragrance",
  ceramics: "Pottery & ceramics",
  textiles: "Textiles & apparel",
  jewellery: "Jewellery",
  art_prints: "Art & prints",
  bath_body: "Bath & body",
  stationery: "Paper & stationery",
  home_decor: "Home decor",
  personalised: "Personalised & custom",
  // Relabelled, not remapped. Existing rows keep this value because there
  // is no way to tell whether a given one pours candles or throws pots,
  // and a guess would print the wrong thing on a real storefront.
  crafts: "Other handmade",
  florist: "Flowers & bouquets",
  event_decor: "Event decor",
  laundry: "Laundry",
  cleaning: "Cleaning",
  home_services: "Home services",
};

/**
 * The two halves of the marketplace, for grouping the apply form's chips.
 *
 * A flat list of eighteen is a wall; grouped, an applicant finds their own
 * side immediately. `laundry`/`cleaning` are in neither — the module is
 * withdrawn, so they are never offered, only rendered on legacy rows.
 */
export const SPECIALTY_GROUPS: { label: string; values: SellerSpecialty[] }[] = [
  {
    label: "Food",
    values: ["homemade_food", "bakery", "pickles_preserves", "snacks", "sweets", "beverages"],
  },
  {
    label: "Handmade & craft",
    values: [
      "candles",
      "ceramics",
      "textiles",
      "jewellery",
      "art_prints",
      "bath_body",
      "stationery",
      "home_decor",
      "personalised",
      "florist",
      "event_decor",
      "crafts",
    ],
  },
];

/**
 * The apply form's groups (2026-11-29): the two above plus Home Services,
 * which a professional may apply for while it is coming soon. Kept apart
 * from `SPECIALTY_GROUPS` because a live HomeKrafter choosing tags must not
 * be offered it — the server refuses it there (`isWithdrawnSpecialty`).
 */
export const APPLY_SPECIALTY_GROUPS: { label: string; values: SellerSpecialty[] }[] = [
  ...SPECIALTY_GROUPS,
  { label: "Home services — coming soon", values: ["home_services"] },
];

/**
 * The coarse bucket, derived from what they make rather than asked.
 *
 * Mirrors `server/src/seller-applications/specialty-taxonomy.ts` — that is
 * the authority, and this exists so mock mode produces the same shape.
 * Derived from `SPECIALTY_GROUPS` rather than a second hardcoded list, so
 * adding a specialty to a group is the only edit needed.
 */
export function categoryForSpecialties(
  specialties: SellerSpecialty[],
): SellerApplicationCategory {
  if (makesFood(specialties)) return "home_chef";
  if (specialties.some((s) => SPECIALTY_GROUPS[1].values.includes(s))) return "artist";
  return "other";
}

/**
 * Does this HomeKrafter sell food?
 *
 * Used to decide whether a **food-specific** question is worth asking —
 * an FSSAI licence number above all. Asking a candle maker for a food
 * licence is not a cosmetic wrong: it reads as a requirement they cannot
 * meet, on the screen that decides whether they finish setting up.
 *
 * It decides what a form *asks* and (2026-12-18, owner) what the portal
 * *shows* — never what a HomeKrafter may *access*: every module's route
 * still resolves, so a maker with a meal plan in flight can finish it.
 */
export function makesFood(specialties: SellerSpecialty[]): boolean {
  return specialties.some((s) => SPECIALTY_GROUPS[0].values.includes(s));
}

/**
 * Should the HomeKrafter portal show its food tools (Snacks menu, Meal
 * plans, "kitchen" wording)? A gift-only maker was shown a kitchen status,
 * a "Today's menu" and two food modules, and was confused by all of it
 * (2026-12-18). No specialties on record means we do not know, so the
 * food tools stay — hiding a cook's menu is the worse mistake.
 */
export function showsFoodTools(specialties: SellerSpecialty[]): boolean {
  return specialties.length === 0 || makesFood(specialties);
}

export interface SellerApplication {
  id: ID;
  businessName: string;
  contactName: string;
  email: string;
  phone: string;
  category: SellerApplicationCategory;
  /** What they intend to offer — becomes `Seller.specialties` on approval. */
  specialties?: SellerSpecialty[];
  city: string;
  /**
   * **Legacy since M36** — a tricity area id from
   * `lib/geo.ts#TRICITY_AREAS`, or the literal `"other"`.
   *
   * The form stopped asking: it was a closed list of 21 curated areas, so
   * every applicant outside the tricity answered `"other"`, and
   * `"other"` could not be approved — a real home cook could sit on a
   * waitlist that no screen could move them off. Present on rows filed
   * before M36, absent on everything since.
   */
  area?: string;
  /**
   * Where they work from (M36) — six digits, any Indian pincode. This is
   * what made the supply side national: every valid pincode is
   * approvable, so nobody is waitlisted for living outside the launch
   * city.
   *
   * It is **not** the source of the kitchen's coordinates. The bundled
   * pincode table's centroid is trustworthy for only 44% of India's
   * pincodes, and those coordinates decide which buyers can see a
   * storefront at all — so an admin confirms the point at approval. See
   * `server/src/common/pincodes.ts`.
   */
  pincode?: string;
  /** The locality they typed, present only on a pre-M36 `"other"` row. */
  areaLabel?: string;
  /**
   * Where a rider collects — the applicant's **home address** (M36b).
   *
   * **Never shown to a buyer, and the form promises exactly that.** It
   * appears only on admin screens and on the HomeKrafter's own portal.
   * The public vendor payload has no address field at all; the buyer sees
   * `Vendor.location`, a coarse area label ("Sector 35, Chandigarh"),
   * which is a different thing on purpose. `server/test/unit/
   * vendor-privacy.spec.ts` fails the build if that stops being true.
   */
  addressLine1?: string;
  addressLine2?: string;
  landmark?: string;
  /** A second number for the rider, if the account's phone isn't the one at the door. */
  pickupPhone?: string;
  /** How far they'll deliver, km. Editable later from storefront settings. */
  deliveryRadiusKm?: number;
  description: string;
  status: SellerApplicationStatus;
  /** M32 — the standardised form's extra questions. Absent on anything filed before it existed. */
  instagramUrl?: string;
  websiteUrl?: string;
  /** Asked only of food applicants. Recorded, never verified here — the badge is admin-only (M16). */
  fssaiNumber?: string;
  yearsMaking?: number;
  capacityPerDay?: number;
  /** "Bring a maker" (2026-12-13): the invite code they applied with — whose link brought them. */
  invitedByCode?: string;
  /** Set when an admin rejects or waitlists — shown back to the applicant. */
  decisionNote?: string;
  createdAt: ISODateString;
  /**
   * Set when this applicant **already has** a HomeKrafter account (M32).
   *
   * Admin surfaces only. The server has refused to approve one of these
   * since M19 — `Seller.userId` is unique — but the refusal only arrived
   * after the click, on the one screen where a click sends somebody a
   * welcome message. Somebody who does not hear back and applies again is
   * the ordinary way it happens.
   */
  existingSeller?: {
    id: ID;
    displayName: string;
    /** Inlined rather than imported: `SellerStatus` lives in `seller.ts`, which imports this file. */
    status: "pending" | "approved" | "suspended";
    since: ISODateString;
  };
}

// ---------------------------------------------------------------------------
// Reels (short-form video)
// ---------------------------------------------------------------------------

/**
 * Which surface a reel belongs to — mirrors `ChannelKey` in `lib/channel.ts`
 * minus `full-meals` (no web menu to link into, see the channel table in
 * CLAUDE.md). Drives the card's chip colour and where its CTA points.
 */
export type ReelModule = "marketplace" | "snacks" | "laundry";

/**
 * A short vertical (9:16) video posted by a maker or by Homekrafted —
 * "behind the batch" clips, packing shots, laundry before/afters. Modeled
 * as a real row (it becomes a `Reel` table in M8, owned by a `Vendor` and
 * optionally deep-linking to one `Product`), not a UI convenience blob.
 *
 * `videoSrc` is optional on purpose: until real footage is shot, a reel
 * renders as its poster still with a play affordance, and the viewer shows
 * a "clip coming soon" state rather than a broken <video>. Never fill this
 * with generated footage — real supplied assets only (CLAUDE.md).
 */
export interface Reel {
  id: ID;
  slug: string;
  module: ReelModule;
  title: string;
  caption: string;
  /** Author line — a `Vendor.id` for maker-posted reels, absent for Homekrafted's own. */
  vendorId?: ID;
  /**
   * Who to credit when the clip is neither a vendor's nor ours — a
   * creator's own handle, for an Instagram reel somebody else posted.
   * Falling through to "Homekrafted" would put our name on their work.
   * Ignored when `vendorId` resolves.
   */
  authorLabel?: string;
  /** Poster still label, used as the `ImageSlot` fallback + the video's a11y label. */
  posterPlaceholder: string;
  /** Real poster photo, e.g. "/images/products/besan-ladoo.jpg". */
  posterSrc?: string;
  /** Real footage, e.g. "/videos/reels/besan-ladoo.mp4". Absent until shot — see above. */
  videoSrc?: string;
  /**
   * A short, muted, low-bitrate cut of `videoSrc` for the rail card's
   * hover / in-view preview (M52) — first eight seconds at 360px, no
   * audio track, ~300 KB. The card falls back to `videoSrc` when this is
   * absent, which costs a phone the full clip for a 208px thumbnail; set
   * it whenever `videoSrc` is set.
   */
  previewSrc?: string;
  /**
   * An Instagram post/reel URL, when the clip lives there rather than on
   * our disk. The viewer plays it through Instagram's own embed —
   * `lib/instagram.ts` records why that is the only anonymous way in, and
   * why the poster frame must never be mirrored.
   *
   * Takes precedence over `videoSrc` in the viewer if both are somehow
   * set; they are not expected together.
   */
  instagramUrl?: string;
  /** Runtime in seconds, shown as the card's `0:24` chip. */
  durationSeconds: number;
  likeCount: number;
  viewCount: number;
  /** Deep link out of the reel — a product, the snacks menu, the laundry booker. */
  ctaLabel: string;
  ctaHref: string;
  publishedAt: ISODateString;
}

/**
 * One row in a `<Combobox>` list.
 *
 * Lives here, not beside the component, because `lib/taxonomy-actions.ts`
 * needs it and `client/lib` may not import from `client/components` — the
 * native app compiles the same `lib/` files, and an `import type` reaching
 * into a component is not elided by `tsc`, so it followed the chain into a
 * CSS module whose ambient declaration lives in the untracked
 * `next-env.d.ts` and broke the app's typecheck on a fresh clone
 * (2026-09-06). `components/ui/Combobox` re-exports it, so every existing
 * import site still works.
 */
export interface ComboboxOption {
  value: string;
  label: string;
  /** Optional second line — a date, a count, whatever disambiguates two similar names. */
  hint?: string;
}
