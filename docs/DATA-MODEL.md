# Data model

The entities below (`lib/types/`) are the schema contract. **As of M8.0
this is no longer aspirational** — `server/prisma/schema.prisma` mirrors
every entity below field-for-field (see "M8.0 Prisma mapping" at the
bottom of this doc for the full model list, notable relations, and every
place the Prisma model deviates from the literal TS shape). All ids are
`ID` (opaque string — `cuid()` in Prisma); all dates are `ISODateString`
(→ Prisma `DateTime`).

## Shared (`lib/types/shared.ts`)

| Entity | Key fields | Relationships |
|---|---|---|
| `User` | name, email?, phone?, authProviders[], referralCode, role (`consumer`\|`seller`\|`admin`), suspended? (M11a) | 1:1 `Wallet` (`walletId`), 1:1 `LoyaltyAccount` (`loyaltyAccountId`) |
| `Address` | label, recipientName, phone, line1/2, city, state, pincode, isDefault, **archivedAt? (2026-09-06)** | belongs to `User` (`userId`); eight tables reference it under `Restrict`, so deleting **archives** — see below |
| `Review` | targetType (`product`\|`vendor`\|`service`), targetId, rating 1–5, body, verifiedPurchase, flagged? (M11b), hidden? (M11b) | belongs to `User`; polymorphic target; **unique on `(userId, targetType, targetId)`** (M15 — one review per person per thing) |
| `Notification` | channel (`sms`\|`whatsapp`\|`email`\|`inapp`), category, read | belongs to `User`; optional polymorphic ref (`refType`/`refId`) |
| `NotificationPreference` | one row per (user, category): sms/whatsapp/email/inapp booleans | belongs to `User` |
| `Referral` | code, refereeName?, status (`pending`\|`joined`\|`rewarded`), rewardAmount? | belongs to referrer `User` |
| `LoyaltyAccount` | tier (`bronze`\|`silver`\|`gold`\|`platinum`), points, lifetimePoints | belongs to `User` |
| `SupportTicket` (+`SupportMessage`) | subject, channel (`chat`\|`call`\|`email`), status, **category? (R4 — written for a rider's ticket only; see "Rider fleet")**, messages[] | belongs to `User` |
| `CorporateInquiry` | companyName, contactName, estimatedQuantity, status | standalone (no user FK — inquiry may predate an account) |
| `SellerApplication` (M7b; lifecycle extended M11a; **placement reworked M36**) | businessName, contactName, category (`maker`\|`baker`\|`artist`\|`other`), city, **`pincode`** (M36 — six digits, any Indian pincode; the field the form now asks and the reason supply is national), `area?` (**legacy** — the pre-M36 closed list of 21 tricity areas plus `"other"`, now nullable because the form stopped asking), description, status (`new`\|`reviewing`\|`waitlisted`\|`approved`\|`rejected`) | standalone (no user FK — an application may predate an account); `/admin/sellers`' approval queue treats every non-terminal status as "pending" — see notes below |

## Wallet (`lib/types/wallet.ts`)

| Entity | Key fields | Relationships |
|---|---|---|
| `Wallet` | balance, pendingCashback, lifetimeSaved, payWithWalletDefault | belongs to `User`. **`pendingCashback` and `lifetimeSaved` are legacy columns since 2026-09-19** (order cashback was removed): `pendingCashback` was never written by anything, and `lifetimeSaved` is a frozen running total of cashback already credited that only a legacy reversal can still lower. Nothing new writes either, no web screen renders them, and they stay because the API still returns them to installed native builds. They never drove a loyalty tier — no server code writes `LoyaltyAccount` from them. `LaundryBooking.walletCashback` (withdrawn module) is legacy in the same way. |
| `WalletTransaction` | direction (`credit`\|`debit`), category (`topup`\|`cashback` (**legacy since 2026-09-19** — kept because rows already carry it: the old "Cashback — Order #…" credits, their reversals, and the 3% top-up bonus, which is filed under it too; no new order-cashback row is written)\|`refund`\|`payment`\|`referral`\|`loyalty`\|`adjustment` (M11b)), amount, **balanceAfter** (server-authoritative running total), refType/refId | belongs to `Wallet` |
| `AutoTopupRule` | enabled, trigger (`below-threshold`\|`scheduled`), thresholdAmount?, topupAmount | belongs to `Wallet` |

## Marketplace (`lib/types/marketplace.ts`)

| Entity | Key fields | Relationships |
|---|---|---|
| `Vendor` | type (`maker`\|`baker`\|`artist`\|`homekrafted`), rating, followerCount | has many `Product`, has one `VendorProfile`, has many `VendorPhoto` |
| `VendorProfile` (M16) | 1:1 with `Vendor`, PK is `vendorId`. tagline, story, knownFor[], languages[], prepTimeMins, responseTimeMins, capacityPerDay, minOrderValue, workingDays[] (0 = Sun), opensAt/closesAt (`HH:MM` strings), cancellationPolicy, returnPolicy, customOrderPolicy, acceptsCustomOrders, packagingNote, hygieneNote, **fssaiNumber, fssaiExpiry, fssaiVerified, identityVerified, addressVerified, verifiedAt, verificationNote**, four social URLs | belongs to `Vendor` (cascade delete) |
| `VendorBlackoutDate` (M16) | vendorId, date (`@db.Date`, whole days only), reason?; `@@unique([vendorId, date])` | belongs to `Vendor` (cascade delete) |
| `VendorPhoto` (M16) | vendorId, url, caption?, kind (`kitchen`\|`process`\|`team`\|`award`), sortOrder | belongs to `Vendor` (cascade delete) |
| `Category` | name, productCount | referenced by `Product.categoryId` |
| `Occasion` | name, initial, **celebratedOn? / tagline? / imageSrc? (M16)** | referenced by `Product.occasionIds[]`, `Collection.occasionId` |
| `Collection` | title, productIds[], **imageSrc? / featured / sortOrder (M16)** | many-to-many with `Product` (by id list, not a join table yet) |
| `Product` | vendorId, categoryId, occasionIds[], dietary[], prepTimeMins? (2026-09-05 — minutes of notice **this listing** needs; NULL is "not stated", never zero, and drives the buyer-facing "Pre-order" badge and nothing else. Deliberately not resolved against `VendorProfile.prepTimeMins`, which is the kitchen default and falls back to 90 minutes when unstated — reading the badge through it would stamp it on nearly every food listing), images[], weightOptions[{sku,price,mrp,stock}], defaultWeightSku, tags[] (**written only by an admin since 2026-09-19** — `POST`/`PATCH /admin/catalog/products`; the seller routes ignore the field, `server/src/seller/listing-tags.ts`), isPackaged, cashbackPct (**inert since 2026-09-19** — order cashback was removed; kept so existing values round-trip, nothing computes or renders from it), moderationStatus? (`pending`\|`active`\|`rejected`\|`hidden`\|`flagged` — **defaults to `pending` since M22**), moderationNote?/moderatedAt?/submittedAt? (M22), featured? (M11b — admin merchandising: leads the default browse), **featuredRank Int? (2026-09-19)** — where a featured listing sits among the others: **lower is earlier, NULL = featured but unranked and sorts after every ranked one**, only meaningful while `featured = true`; every writer keeps "not featured ⇒ no rank" (`unfeature` and `PUT /admin/catalog/featured` both clear it). Written by an admin and nobody else, and never by a seller DTO. Read by the default browse order `featured DESC, featuredRank ASC NULLS LAST, rating DESC, reviewCount DESC, id` (`server/src/catalog/browse-order.ts`), which is why there is a new index `Product_default_browse_featured_idx` on `(moderationStatus, isAvailable, featured DESC, featuredRank ASC, rating DESC, reviewCount DESC, id)`, kept **beside** the M23 index (price/distance browses and the portal lists still use that one). Its name is set explicitly with `map:` because Prisma's generated one would be 84 characters and Postgres truncates identifiers past 63. Migration `20260919120000_product_featured_rank` is additive (one nullable column, one index, nothing backfilled). **featuredUntil DateTime? (2026-12-13)** — when a paid placement stops featuring the listing; NULL while featured = no end; cleared by every unfeature; admin-only, never on a buyer or maker payload | belongs to `Vendor` |
| "Bring a maker" (2026-12-13) | `SellerApplication.invitedByCode` (the inviter's `User.referralCode`, upper-cased), `Seller.invitedBySellerId` (resolved at approval; indexed) + `Seller.inviteRewardedAt` (when both got 7 free featured days, at 5 live listings), `VendorProfile.communityMakerSince` (3 live friends → "Community maker" achievement). No cash. Migration `20261213220000_bring_a_maker` (additive). `PlatformSetting` `makerOfTheWeek` (JSON) and `sellerWeekly.lastSentWeek` need no migration | `Seller`, `VendorProfile` |
| `WishlistItem.awaitingRestock` (2026-12-13) | Boolean, default false. True while the saved listing is out of stock; `BackInStockService` sends one "is back" notification and clears it once the listing can be bought again. Set at save time for a listing saved while sold out. Migration `20261213200000_wishlist_back_in_stock` (additive) | belongs to `WishlistItem` |
| `FeaturedPlacement` (2026-12-13) | A paid featured placement, sold off the site and recorded by an admin: productId (cascade), vendorId (snapshot), startsAt, endsAt, amount Decimal(12,2) rupees GST-incl. (0 = free trial), reference?, note?, createdById, createdAt. The money record; the listing's `featured`/`featuredUntil` is what ordering reads. **Admin-only — HomeKrafters see nothing of it (owner, 2026-12-13).** Migration `20261213180000_featured_placements` (additive) | belongs to `Product` |
| `Cart` (+`CartItem`) | items[{productId?, sku?, hamperId?, quantity, giftWrap?, addressId?}] | belongs to `User`; a line is *either* a product (`productId`+`sku`) *or* an assembled hamper (`hamperId`), never both — see "Polymorphic cart/order lines" below; `CartItem.addressId` enables multi-address checkout |
| `Wishlist` | items[{productId, addedAt}] | belongs to `User` |
| `HamperBox` | name, maxItems, price | referenced by `Hamper.boxId` |
| `Hamper` | boxId, items[{productId,quantity}], giftNote?, wrap?, ribbon?, nameCard?, recipientAddressId?, hidePrice | belongs to `User`; optional `Address` (recipient) — **M3 note:** the recipient/hide-price fields exist on this type but aren't set by the Hamper builder UI; gift-to-recipient is Checkout's order-wide `Order.gift`, not per-hamper (see CHANGELOG M3) |
| `Order` (+`OrderItem`, +`OrderShipment`) | status (7-state), shippingAddressIds[], shipments[{addressId, deliveryDate?}], gift? {isGift, recipientAddressId?, hidePrice, message?}, walletApplied, cashbackEarned (**legacy since 2026-09-19: `0` on every new order**, a legacy figure on older ones — it is a checkout *snapshot*, so the credit and reversal paths still read it and an order quoted a cashback before the removal is credited if paid and reversed if cancelled), refundStatus, **refundReason?/refundRequestedAt?/cancelledAt?/deliveredAt? (M15)**, **abandonedAt? (2026-09-19 — the buyer took an unpaid order back into their basket; see "`Order.abandonedAt`" below)**, paymentMethod (`wallet`\|`razorpay`\|`cod`) | belongs to `User`; `OrderItem` is the same product-or-hamper polymorphism as `CartItem`; `OrderItem.addressId` ties each line to one of `shippingAddressIds`; `shipments` carries that address's own delivery date (M3 — replaces a single order-wide `deliveryDate`). **The markup commission model (2026-09-16):** `OrderItem.price` is the buyer-charged figure (the maker's base plus Homekrafted's fee plus GST on the fee); `sellerAmount?/commissionAmount?/gstAmount?/commissionPct?/gstPct?` snapshot the split at checkout, NULL on pre-2026-09-16 rows where `price` never carried a fee. A payout sums `COALESCE(sellerAmount, price)` — a marketplace line is never deducted a second time at payout, whichever era it was placed in. |

## Laundry (`lib/types/laundry.ts`)

| Entity | Key fields | Relationships |
|---|---|---|
| `LaundryService` | pricingModel (`per-kg`\|`per-item`\|`per-hour`), price, unitLabel | referenced by `LaundryBooking.lines[].serviceId`, `LaundrySubscription.serviceId` |
| `LaundryDay` / `LaundrySlot` | day/date/isoDate; label | availability data, not booking state |
| `LaundryBooking` | bookingNumber ("LB1042", same id/number split as `Order`), lines[], pickupSlot, deliverySlot (separate — two-slot scheduling), addressId, photos[], specialInstructions?, subscriptionId?, paymentMethod, status (6-state), partnerId? (M10b) | belongs to `User`; optional `LaundrySubscription`; `partnerId` (M10b) assigns it to a `Seller` (`type: "laundry"`) for `/seller/pickups` — optional since M0–M7's booking flow predates partner assignment |
| `LaundrySubscription` | plan (`weekly`\|`biweekly`\|`monthly`), slot, active, nextPickup | belongs to `User`; references `LaundryService` |

## Food (`lib/types/food.ts`)

| Entity | Key fields | Relationships |
|---|---|---|
| `Snack` | category (`savoury`\|`sweet`\|`baked`\|`namkeen`), diet (`veg`\|`non-veg`), price, available, sellerId? (M10b) | standalone catalog item; `sellerId` scopes it to a `Seller` (`type: "snack"`) for `/seller/menu` CRUD — optional since the consumer `/snacks` grid predates seller-scoping and doesn't filter by it |
| `SnackList` (+`SnackListItem`) | items[], estimateTotal, whatsappPayload, status (6-state incl. WA timeline states) | optionally belongs to `User`; **never becomes an `Order`** — Snacks has no on-site checkout (`lib/channel.ts`) |
| `SnackOrder` (M10b) | sellerId, customerName, customerPhone, items (`SnackListItem[]`), total, channel (`"whatsapp"`, one-value union), status (`received`\|`accepted`\|`out-for-delivery`\|`delivered`) | belongs to a `Seller` (`type: "snack"`); **not** a real consumer-placed entity — see notes below |
| `MealPromo` | title, description, appStoreUrl, playStoreUrl | standalone; single promo record, no user relationship |

## Seller portal (`lib/types/seller.ts`, M10a; extended M10b)

| Entity | Key fields | Relationships |
|---|---|---|
| `Seller` | userId, type (`maker`\|`laundry`\|`snack`), vendorId? (maker only), displayName, status (`pending`\|`approved`\|`suspended`), rating?/reviewCount? (M10b, laundry/snack only) | belongs to a `User` (role `"seller"`, a separate demo account per type — not a permission flag on the consumer `User`); a maker additionally owns a `Vendor` via `vendorId` — laundry/snack have no `Vendor`, so their rating lives directly on `Seller` instead |
| `Payout` | sellerId, amount, periodStart/End, status (`pending`\|`paid`\|**`rejected`** — M15), paidAt?, **reference?/note?/decidedById?/decidedAt? (M15)** | belongs to a `Seller` — `/seller/payouts` and `SellerPayoutsClient` are specialty-agnostic. `reference` is the bank/UPI id the transfer actually moved under: settlement happens **outside this system**, so it is the only link between a row marked paid and a real transfer. **`amount` is the payable figure.** Since the markup commission model (2026-09-16) a marketplace line is *never* deducted here — its fee was already collected from the buyer at checkout (`OrderItem.sellerAmount`) — so `amount` is marketplace net **plus** whatever the legacy streams (laundry/snacks, never migrated to markup pricing) still owe after `computePayoutSplit`'s deduction, applied only to them, only while `PlatformSetting.commissionEnabled` is on. `grossAmount?/commissionAmount?/commissionPct?` record that legacy-only split (0 when the payout has no legacy component); NULL on pre-M37 rows, where `amount` was always gross. `gstAmount?/gstPct?` (2026-09-02) record GST on the fee, same NULL/0 rule. Pending-balance maths subtracts `COALESCE(grossAmount, amount)` over prior payouts as a combined running total, then `allocateClaimedGross` (`server/src/seller/payout-split.ts`) splits that total back into a marketplace share and a legacy share — an estimate, safe in the direction that never double-pays marketplace (see `docs/LAUNCH-READINESS.md` §3b) |

## Notes for the M8 Prisma pass

- `WalletTransaction.balanceAfter` must only ever be written server-side
  inside the same transaction that mutates `Wallet.balance` — never
  trust a client-submitted value.
- `Order.paymentMethod` and `LaundryBooking.paymentMethod` share the
  `PaymentMethod` union (`wallet`\|`razorpay`\|`cod`) — one Prisma enum,
  reused.
- `Collection.productIds` and `Cart`/`Wishlist` item lists are modeled as
  id arrays in the mock layer for simplicity; Prisma will likely want real
  join tables (`CollectionProduct`, `CartItem` as its own table — already
  modeled that way, `WishlistItem` similarly).
- Polymorphic refs (`Review.targetType`/`targetId`,
  `Notification.refType`/`refId`, `WalletTransaction.refType`/`refId`)
  are not FK-enforced at the type level — decide in M8 whether Prisma
  models these as loosely-typed columns (as here) or split into
  per-target tables.
- **Polymorphic cart/order lines (M3):** `CartItem`/`OrderItem` now have
  optional `productId`/`sku` *or* `hamperId` instead of a required
  `productId` — a line is one or the other, app-level XOR, same pattern
  as the polymorphic refs above. Prisma will want two nullable FKs
  (`productId Int?`, `hamperId Int?`) with a `CHECK` constraint (or
  application-level enforcement) that exactly one is set, rather than a
  NOT NULL `productId`.
- **`Order.shipments` (M3)** replaced a single order-wide `deliveryDate?`
  — multi-address checkout needs one delivery date per address, not one
  per order. `shippingAddressIds` stays as a denormalized convenience
  list; `shipments` is the source of truth for per-address dates. In
  Prisma this is naturally an `OrderShipment` join table
  (`orderId`, `addressId`, `deliveryDate`).
- **Address book (M3):** `lib/data/user.ts` now seeds 3 addresses
  (`addresses[]`) instead of the single M0 `demoAddress`, enough for
  Checkout's multi-address split to be real. Checkout's inline "add
  address" only appends to this in-memory list for the session — full
  address-book CRUD (edit/delete, persistence) is M7.
- **`LaundryBooking.bookingNumber` (M4)** — added the same id/human-number
  split `Order` already had (`id` internal, `orderNumber` display), since
  the booking confirmation screen needs something short and human-
  readable ("Booking #LB1042") the way Checkout's confirmation shows
  "Order #HK2043". Sequenced independently from `Order.orderNumber`
  (`lib/data/laundry.ts`'s `nextBookingNumber()`, "LB" prefix) so the two
  never collide once M7 unifies both into one order-history list. Every
  other M4 booking field (`pickupSlot`/`deliverySlot`, `photos`,
  `specialInstructions`, `subscriptionId`, `paymentMethod`) was already
  present on the type from M0, ahead of this milestone's build.
- **Wallet ledger wired (M6):** `lib/wallet/WalletContext.tsx` is the
  first real read/write implementation of the `WalletTransaction` ledger
  described above — client-side and `localStorage`-persisted only (no
  backend yet, same caveat as `CartContext`), but every op
  (`topUp`/`pay`/`refund`; it also had `earnCashback` until order cashback was removed on 2026-09-19) appends a row shaped exactly
  like the `WalletTransaction` interface, computing `balanceAfter`
  client-side for now. **This is the one thing that must change at M8:**
  the note two bullets up ("`balanceAfter` must only ever be written
  server-side... never trust a client-submitted value") is not yet true
  of this milestone's implementation — it's the explicit target M8 must
  hit, not a description of M6. `lib/data/wallet.ts` also gained a
  `defaultAutoTopupRule` seed (`AutoTopupRule`, off by default,
  `below-threshold` trigger) and two new ledger rows (a `refund` and a
  `loyalty` transaction) so the seeded history exercises all 6
  `WalletTransactionCategory` values, not just the original 4.
- **Account core wired (M7a):** no type changes — `User`, `Address`, and
  `Wishlist`/`WishlistItem` were already fully modeled in M0. Three new
  implementations sit on top of the existing shapes: (1)
  `lib/wishlist/WishlistContext.tsx` — the third real `localStorage`-
  persisted client store after `CartContext`/`WalletContext`, dealing only
  in `WishlistItem[]` (no client-side `Wishlist.id`/`userId` wrapper — that's
  a server concern once M8 lands); (2) `lib/api/addresses.ts` — full CRUD
  (`createAddress`/`updateAddress`/`deleteAddress`/`setDefaultAddress`)
  over the same in-memory `addresses` array `lib/api/site.ts#getAddresses`
  already read, mutated in place — same session/module-instance-scoped
  mock-mutation pattern as `createOrder`/`createBooking`, now extended to
  address book edits; (3) `lib/auth/AuthContext.tsx` — a `localStorage`-
  persisted `isSignedIn` flag over the single seeded `currentUser` (no
  real session/credential model yet, Auth.js lands in M8) and
  `lib/api/site.ts#updateUser` — a mock `Object.assign` mutation of that
  same `currentUser` record for Profile edits. `lib/api/history.ts`
  introduces a **query-only, non-persisted** `OrderHistoryEntry` shape
  (union of `Order`/`LaundryBooking` fields, not itself a new domain
  entity) that merges `lib/data/orders.ts#seedOrders` +
  `lib/data/laundry.ts#seedLaundryBookings` with whatever
  `createOrder`/`createBooking` placed live in the current session —
  `/account/orders`'s single read model for the unified history list.
- **HomeKrafter portal:** `Seller`/`Payout` model the single supply-side
  account layer — one `Seller` row per signed-in HomeKrafter, always with a
  `vendorId` (storefront). **`Seller.type` was removed in M12**; it gated
  module access and is replaced by `Seller.specialties: SellerSpecialty[]`,
  which is discovery/display only and must never decide access. No portal
  screen branches on it for *access*. **M22 widened the enum** past its
  five food values and lone `crafts` bucket to cover the craft half —
  candles, ceramics, textiles, jewellery, art & prints, bath & body,
  stationery, home decor, personalised, plus `beverages`. Existing
  `crafts` rows were deliberately left alone (relabelled "Other
  handmade"): nothing records whether a given one pours candles or throws
  pots, and a guess would mislabel a real storefront. The one legitimate
  branch on a specialty is what a form *asks* — an FSSAI licence is only
  requested of a HomeKrafter who sells food. Related additions are id-reference
  fields on *existing* domain types rather than new join tables:
  `LaundryBooking.partnerId` and `Snack.sellerId`/`SnackOrder.sellerId`
  all point at `Seller.id` directly — no separate "laundry partner
  profile" or "vendor" entity was introduced, since `Seller` itself
  already carries `displayName`/`status`/(now) `rating` and a maker's
  analogous per-type profile (`Vendor`) is the one exception, not the
  pattern to replicate. **`SnackOrder` is the one new M10b entity**,
  and it's a deliberate stand-in, not a real consumer-facing type: Snacks
  has no on-site checkout (`lib/channel.ts`), so a real order only ever
  exists as a WhatsApp message today — M9's WhatsApp Cloud API
  integration is expected to create real `SnackOrder` rows from inbound
  messages and push `status` changes back out as WhatsApp replies,
  without changing this shape. Owner-scoping (`vendorId`/`partnerId`/
  `sellerId` trusted from the client) is simulated exactly like every
  other M10a mock mutation — M8 must re-derive all three from a verified
  server session.
- **Admin panel (M11a):** no new `lib/types` file — two targeted
  extensions to existing shared types instead of a parallel "admin"
  schema. (1) `SellerApplicationStatus` gained two terminal values,
  `approved`/`rejected`, alongside `/sell`'s pre-existing
  `new`/`reviewing`/`waitlisted` — `lib/api/admin.ts#getPendingSellerApplications`
  treats all three pre-existing values as one "pending" bucket, so no
  data migration was needed for `/sell`'s existing seed/live
  applications. (2) `User.suspended?: boolean` — a mock flag
  `/admin/users` sets/clears; it does not yet block sign-in (no real
  session to gate one against until M8). **`SellerApplication` lifecycle:**
  submitted via `/sell` (status `waitlisted`) or seeded directly
  (`lib/data/sell.ts#seedSellerApplications`, M11a — 3 pending across
  the 3 pre-decision statuses + 1 pre-seeded `rejected`, so the admin
  queue and its decided-history aren't empty on first load) → admin
  approves (`lib/api/admin.ts#approveSellerApplication`: status →
  `approved`, mints a new `Vendor` from the application's business
  details — `SellerApplicationCategory` maps onto `VendorType` 1:1
  except `"other"`, which becomes a plain `"maker"` storefront — plus a
  new `approved`-status `Seller`, `type: "maker"`, pointing at that
  `Vendor`) or rejects (status → `rejected`, terminal, no `Seller`
  created).

  **M36 — placement, and why the waitlist went.** A submission used to
  pick from 21 curated tricity areas or answer `"other"`, and `"other"`
  filed a `waitlisted` row that `approveApplication` refused. The endpoint
  that could resolve it (`PATCH /admin/sellers/applications/:id/area`) had
  existed since M19 and **nothing in the browser ever called it**, so an
  applicant outside Chandigarh was accepted by the public form and could
  never be approved by anybody. `SellerApplication.pincode` replaces
  `area` (now nullable, kept for pre-M36 rows and pre-M36 native clients),
  and every valid Indian pincode is approvable.

  Three consequences worth holding on to. **A pincode is an identity, not
  a coordinate** — the bundled GeoNames table is authoritative for
  district and state, but its centroid is trustworthy for only 44% of
  pincodes (median internal spread 12.4 km), so `Vendor.lat`/`lng` is
  *seeded* from it and confirmed by a person — an admin through
  `PATCH /admin/sellers/:id/coords`, or since 2026-08-18 the kitchen
  itself through `PATCH /seller/profile/coords` (a GPS fix,
  plausibility-checked against its own pincode/area, clears
  `addressVerified`, audited). `Vendor.pinConfirmedAt` records that
  confirmation; NULL means the coordinates are still the approval seed,
  which the profile completion meter names as a gap. **`Vendor.area` now carries two
  kinds of value** — a curated area id where one applies, otherwise the
  pincode; nothing filters on it (it is search and display only), which is
  what lets one column do both. **Nothing was backfilled**: pre-M36 rows
  keep their `area` and a NULL `pincode`, because guessing a pincode from
  a curated area would write a wrong one onto a real storefront and look
  authoritative.

  **M36b — the pickup address, and why it is a separate field.**
  `SellerApplication.addressLine1/addressLine2/landmark/pickupPhone` are
  collected on `/sell` and carried onto `VendorProfile.pickup*` at
  approval. They are a home cook's **home address**, asked for under an
  explicit on-form promise that buyers never see them.

  That promise is structural, not editorial. `Vendor.location` — the
  public storefront line — stays a coarse area label ("Sector 35,
  Chandigarh") and must never be merged with these; `PublicVendorProfile`
  has no address field at all; and `vendor-privacy.spec.ts` fails the
  build if `src/catalog`'s public region reads the columns. Two surfaces
  may render them: the admin verification panel, which owns the
  `addressVerified` flag and previously could not show the address it was
  verifying, and the HomeKrafter's own profile, because an address they
  cannot see is one they cannot notice is wrong.

  The new `Seller.userId` is a synthetic placeholder id (no
  real account exists yet for an application-origin seller) — flagged in
  code rather than silently wrong; M8's real onboarding must create the
  `User` (invite/verification) before the `Seller` row, not synthesize an
  id after it. **Orders oversight is a display-only aggregation, not a
  new entity:** `lib/api/admin.ts#AdminOrderSummary` unifies `Order` +
  `LaundryBooking` + `SnackOrder` into one list/detail shape for
  `/admin/orders`, keyed `${type}:${id}` to stay unique across the 3
  source tables — same "read-model, not a domain type" pattern
  `lib/api/history.ts`'s `OrderHistoryEntry` already established for
  `/account/orders` in M7a. Every admin query reads every row
  unscoped (no `vendorId`/`sellerId`/`userId` filter) — trusted purely by
  which screens call it (`AdminShell`'s client-side role gate) exactly
  like every other mock data layer in this codebase; **M8 must enforce
  real admin-role RBAC server-side and audit-log every unscoped
  read/write** `lib/api/admin.ts` makes today.
- **Admin panel completed (M11b: moderation, wallet/refunds, CMS,
  analytics):** four targeted type extensions, no new `lib/types` file.
  (1) `Product.moderationStatus?` (`active`\|`hidden`\|`flagged`, absent
  reads as `active`) + `Product.featured?` — `/admin/catalog`'s
  approve/hide/flag/feature actions (`lib/api/admin.ts#moderateProduct`).
  `lib/api/products.ts`'s browse/listing getters (`getProducts`,
  `getProductsByCategory/Occasion/Vendor`, `getFeatured`) filter out
  `"hidden"` products and `getFeatured` now derives from `.featured`
  instead of a hardcoded id list (**no page calls `getFeatured` today** —
  `featured` leads the default browse and is ranked by `featuredRank`, see
  the `Product` row above). (2) `Review.flagged?`/`Review.hidden?`
  — `/admin/catalog/reviews`' moderation queue
  (`lib/api/admin.ts#moderateReview`); `lib/api/reviews.ts#getProductReviews`/
  `getVendorReviews` filter out `hidden` reviews. (3)
  `WalletTransactionCategory` gained `"adjustment"`, distinct from
  `"refund"` — an admin manual credit/debit needs its own audit category
  separate from an order-tied refund. (4) No type change for Collections:
  `upsertCollection` (`lib/api/admin.ts`) creates/edits a `Collection`
  in place (title, occasionId, `productIds[]` — array order is the
  collection's real display order, so reordering is just resubmitting the
  array); the home page's two promo bands became a real (if
  small) config type, `HomePromoBandContent` (`lib/data/site.ts`,
  **not** a `lib/types` entity — site-chrome copy, same tier as
  `AnnouncementItem`/`FooterColumn`), editable via
  `/admin/collections/promo` → `lib/api/admin.ts#updateHomePromoBand`.
  **Wallet oversight introduces one new mock-only construct, not a schema
  change:** `adminWalletsByUser`/`adminWalletTransactionsByUser`
  (`lib/data/admin.ts`, `Record<userId, Wallet | WalletTransaction[]>`) —
  M0–M11a only ever modeled **one** `Wallet` (`user-demo`'s); `/admin/wallet`
  needs a wallet per account to show real per-user balances, so M11b
  seeds one `Wallet` + a short ledger for every account in `users[]`
  (reusing the existing `user-demo` wallet/ledger verbatim, not
  duplicating it). **This is explicitly a separate ledger from the
  consumer's own `WalletContext`** (client `localStorage`, M6) — the two
  can drift within one mock session since there's no shared server yet;
  M8's real wallet ledger is the one table both surfaces read/write
  through, closing that gap. `issueRefund`/`adjustWallet` append a new
  `WalletTransaction` (`category: "refund"`/`"adjustment"`) and update
  `Wallet.balance` — same shape `WalletContext.refund` already writes
  client-side, just on this separate admin-side ledger. `OrderDetailClient`'s
  (M11a) previously-stubbed refund button is now wired for marketplace
  and laundry orders (`AdminOrderSummary.customerUserId`, newly added —
  `undefined` for `SnackOrder`s, which have no registered account/wallet
  to refund, being WhatsApp-only). **Analytics is 100% a read-model, no
  new entity:** `lib/api/admin.ts#getAnalytics` derives GMV-by-day,
  orders-by-module, top sellers (by `Vendor` revenue for makers, by
  `Seller` revenue for laundry/snack), top products, new-users-by-month,
  and wallet-flow-by-category entirely from existing arrays — same
  "display-layer aggregation" status as `AdminOrderSummary`/
  `AdminDashboardSnapshot`. **Known mock-architecture limit (not new to
  M11b, but newly hit by it):** `/admin/catalog`, `/admin/catalog/reviews`,
  and `/admin/collections/promo` are `"use client"` screens mutating
  `lib/data` arrays in the *browser's* module graph; the consumer pages
  reading those same arrays (`/shop`, `/`, `/product/[slug]`,
  `/storefront/[vendor]`, `/collections/[occasion]`) are Server
  Components that fetch in the *Next.js server's* module graph — a
  separate JS runtime. A moderation/feature/CMS action is instantly
  visible to every other admin client component in the same browser tab
  (same pattern `setUserSuspended`/`setSellerStatus` already document),
  but never reaches a server-rendered consumer page without a real
  backend round-trip. M8's real API removes this gap entirely.
- **Admin panel made real (M8.3c, `server/src/admin/`):** every gap the
  two bullets above flagged is now closed server-side. Real
  `@Roles('admin')` RBAC (not a client-side screen gate) backs every
  `/admin/*` route; `Product.moderationStatus`/`featured` and
  `Review.hidden`/`flagged` writes land in Postgres, so a hide/feature/
  flag is visible to every surface (server-rendered consumer pages
  included) on its next read, not just the same browser tab. Wallet
  oversight now reads the *one* real per-user `Wallet`/`WalletTransaction`
  table every other surface shares (no more parallel
  `adminWalletsByUser` mock ledger) — `adjust`/`issueRefund` funnel
  through `WalletService`'s row-locked ledger primitive. The seller
  approval flow mints a **real** `User` account (`Seller.userId` is a
  live FK in this schema) rather than a synthetic placeholder id. Every
  mutation writes a new `AdminAuditLog` row (see "Full model list" below)
  — the audit trail the M11a/M11b notes above called out as owed. Full
  endpoint contract: `docs/API.md`'s "Admin panel (M8.3c)" section.

## M8.0 Prisma mapping

`server/prisma/schema.prisma` is the real implementation of everything
above, `provider = postgresql`. Every model in the file traces back to one
of the tables in this doc; only auth infrastructure (below) has no
`lib/types` counterpart. An ERD is a reasonable follow-up via the
`/diagram` skill once the schema has real write traffic against it — this
section is the prose reference until then.

### Full model list

**The schema has 67 models; the groups below stopped being exhaustive
after M8.0.** They were written as a complete enumeration and the heading
said "44 models" until M50 — which was true the day it was written and
has been wrong for every milestone since, because each one added tables
without coming back here. Treat this as a guided tour of the shapes that
needed explaining, not an inventory: `server/prisma/schema.prisma` is the
list, and every model in it carries its own doc comment. Correcting the
enumeration properly is a follow-up worth doing on its own.

**Auth infrastructure (no `lib/types` counterpart — server-only):**
`RefreshToken`, `PhoneOtp`, `SocialAccount`.

**Admin (M8.3c; no `lib/types` counterpart — server-only):** `AdminAuditLog`
— one row per admin mutation (`server/src/admin/audit-log.service.ts`),
loosely pointed (not FK-enforced) at whatever row it touched via
`targetType`/`targetId`, since one log table spans many unrelated target
tables.

**Shared/account:** `User`, `Address`, `Review`, `Notification`,
`NotificationPreference`, `Referral`, `LoyaltyAccount`, `SupportTicket`,
`SupportMessage`, `CorporateInquiry`, `SellerApplication`.

**Wallet:** `Wallet`, `WalletTransaction`, `AutoTopupRule`.

**Marketplace:** `Vendor`, `VendorProfile`, `VendorPhoto`,
`VendorFollow`, `Category`, `Occasion`,
`Collection`, `CollectionProduct`, `Product`, `ProductOccasion`,
`ProductImage`, `WeightOption`, `Cart`, `CartItem`, `Wishlist`,
`WishlistItem`, `HamperBox`, `Hamper`, `HamperItem`, `Order`, `OrderItem`,
`OrderShipment`.

**Laundry:** `LaundryDay`, `LaundrySlot`, `LaundryService`,
`LaundryBooking`, `LaundryBookingLine`, `LaundrySubscription`.

**Snacks/food:** `Snack`, `SnackList`, `SnackListItem`, `SnackOrder`,
`SnackOrderItem`, `MealPromo`.

**Seller portal:** `Seller`, `Payout`.

Enums mirror every TS union 1:1 (34 enums) — hyphenated literals
(`"per-kg"`, `"in-progress"`, `"below-threshold"`, `"non-veg"`, etc.)
use Prisma's `@map(...)` so the DB still round-trips the exact string the
frontend contract expects even though the Prisma enum *identifier* has to
be a valid symbol (underscored, e.g. `per_kg @map("per-kg")`).

### Modeling decisions made translating TS → Prisma

- **`User.walletId`/`User.loyaltyAccountId` collapsed.** The mock has
  `User` pointing "down" at `Wallet`/`LoyaltyAccount` by id, and those
  types also carry `userId` pointing back — a redundant bidirectional FK.
  Prisma models this as a single 1:1 relation declared from the
  `Wallet`/`LoyaltyAccount` side (`Wallet.userId @unique`); `User.wallet`/
  `User.loyaltyAccount` are back-relations, not stored columns.
- **`occasionIds`/`Collection.productIds` (id-array many-to-manys) became
  real join tables** (`ProductOccasion`, `CollectionProduct`) rather than
  Postgres array columns — these are genuine many-to-many relationships
  with real query patterns ("products for this occasion"), unlike
  `dietary`/`tags`, which stayed native Postgres enum arrays
  (`DietaryTag[]`, `ProductTag[]`) since they're small fixed tag sets, not
  full entities. `CollectionProduct.sortOrder` preserves the array's
  display order, per this doc's existing note on `Collection.productIds`.
- **`CartItem`/`OrderItem` polymorphism (product-or-hamper)** stayed
  exactly as this doc already recommended: two nullable FKs
  (`productId`/`hamperId`) with the XOR enforced at the application layer
  (M8.1's cart/order service), not a DB `CHECK` constraint yet — a
  reasonable follow-up once there's real write traffic to protect.
- **`Order.shipments`** became the `OrderShipment` join table this doc
  already anticipated (`orderId`, `addressId`, `deliveryDate`);
  `Order.shippingAddressIds` stayed a denormalized `String[]` convenience
  list, exactly as recommended.
- **`OrderGift` (embedded object) flattened onto `Order`** as
  `gift`-prefixed columns (`giftIsGift`, `giftRecipientName`,
  `giftRecipientAddressId`, `giftHidePrice`, `giftMessage`) — present
  together or not at all, mirroring the mock's `gift?: OrderGift`
  optionality (`giftIsGift: false` is the "no gift" state).
- **`LaundryBooking.pickupSlot`/`deliverySlot` (embedded `{date, slotId}`
  objects) flattened** to a `DateTime` column + a `LaundrySlot` FK each,
  named by relation (`"PickupSlot"`/`"DeliverySlot"`) since both point at
  the same `LaundrySlot` model.
- **Polymorphic refs stayed loosely-typed, not FK-enforced** — exactly as
  this doc already flagged as an open decision:
  `Review.targetType`/`targetId`, `Notification.refType`/`refId`,
  `WalletTransaction.refType`/`refId` are enum-typed "kind" columns plus a
  plain `String` id column, no `@relation`. `SnackOrder.channel` (a
  one-value TS union, `"whatsapp"`) became a one-value Prisma enum for
  the same reason its own doc comment gives — a future channel is a value
  addition, not a shape change.
- **One new model with no `lib/types` origin: `VendorFollow`.**
  `Vendor.isFollowing` is a per-viewer derived boolean in the mock with
  nothing backing it; a real "follow" feature needs a join table
  (`userId`, `vendorId`, unique together), added now since it's a
  one-line addition rather than a later migration.
- **`SnackOrderItem` is a distinct table from `SnackListItem`**, even
  though both share the same `{snackId, name, quantity, price}` shape in
  `lib/types` (`SnackListItem` reused by both `SnackList` and
  `SnackOrder`) — they belong to different parent tables (`SnackList` vs
  `SnackOrder`) with different lifecycles, so Prisma gets two tables with
  the same column shape rather than one polymorphic-parent table.
- **Money fields are `Decimal`** (`@db.Decimal(12,2)` for wallet/order
  totals, `@db.Decimal(10,2)` for line-item prices, `@db.Decimal(4,2)`
  for `cashbackPct`, an inert column since 2026-09-19), not `Float` — avoids floating-point rounding on
  currency, standard practice `lib/types`' plain `number` didn't need to
  specify but a real column does.
- **Auth infrastructure (`RefreshToken`, `PhoneOtp`, `SocialAccount`) has
  no `lib/types` counterpart** — these are server-only implementation
  detail behind the auth flows the M8.0 milestone brief specified (JWT
  access+refresh, phone OTP, stub social), not part of the frontend's
  schema contract. `RefreshToken.tokenHash`/`PhoneOtp.codeHash` store only
  hashes, never raw tokens/codes. **`RefreshToken.replacedByTokenId` is written on
  every rotation (2026-09-19)** — the old row's successor, a plain string with no
  foreign key, set in the same transaction as the new row — and is what reuse
  detection walks (bounded to 1,000 hops) to revoke a replayed token's own
  chain without touching the user's other sessions. It is `NULL` on rows rotated
  before that date, and replaying one of those revokes nothing beyond itself.

### Notes for M8.1–M8.3

- **The wallet-write path landed in M8.2**, exactly as targeted earlier in
  this doc: `WalletService.postLedgerEntryTx` (`server/src/wallet/`) is
  the only code that ever writes `Wallet.balance`/
  `WalletTransaction.balanceAfter`, row-locking the wallet (`SELECT ...
  FOR UPDATE`) before computing the new balance server-side. M8.2 also
  adds three server-only tables with no `lib/types` counterpart (same
  "auth infrastructure" pattern as `RefreshToken`/`PhoneOtp` above — not
  part of the frontend schema contract):
  - `IdempotencyKey` — one row per `(userId, scope, key)` claim on a
    money-mutating op, see `docs/ARCHITECTURE.md`'s "Payment & ledger
    flow" for the exact mechanics.
  - `WebhookEvent` — dedup ledger for inbound Razorpay webhook deliveries
    (`(provider, eventId)` unique).
  - `RazorpayOrder` — one row per Razorpay order opened, tracking
    `purpose`/`amount`/`userId`/`orderId?`/`walletId?` so the webhook
    handler never has to trust anything in the webhook payload beyond the
    payment id itself. `status` is one of `created`, `captured`, `failed`;
    **`failed` is written since 2026-09-19** (by `return-to-cart`, on the
    order's open `created` rows) — nothing wrote it before. It is not what
    stops a late payment (the order's own status does); it makes the row
    recognisable afterwards, and `PaymentInFlightService` reads only
    `created` rows.
- Every seller/admin-scoped query in M8.1–M8.3 must resolve its scoping id
  (`vendorId`/`sellerId`/`userId`) from the verified JWT
  (`RequestUser.sellerId`/`.userId`, `server/src/common/types/jwt-payload.type.ts`)
  via the helpers in `server/src/common/scoping/ownership.util.ts` — never
  from a client-submitted value, closing the gap this doc's M10/M11 notes
  above flag as still owed.
- `docs/API.md` has the endpoint-level contract (request/response shapes,
  error envelope, auth model) for what M8.0 actually implemented
  (auth + users/addresses) — this doc stays the entity/relationship
  reference.
### Notes for M16 — HomeKrafter profiles

- **`VendorProfile` is a separate table, not columns on `Vendor`.**
  `Vendor` is read by every product card, every distance filter and every
  follow check; none of those need a shop's story or its return policy.
  The 1:1 optional row also makes "has this kitchen filled anything in"
  answerable by the row's existence.
- **The three verification flags are admin-write-only.**
  `UpdateSellerProfileDto` does not declare them, and the global
  `ValidationPipe`'s `forbidNonWhitelisted` rejects an attempt with a
  `400` rather than dropping it silently.
  `PATCH /admin/sellers/:id/verification` is the only path, and it audits
  the before/after state. A seller who could set their own badge would
  make the badge worthless, which is the whole reason a buyer trusts a
  stranger's kitchen.
- **`fssaiNumber` never reaches the public payload.** A buyer needs the
  verified fact; the licence identifier belongs to the HomeKrafter.
  Submitting a *changed* number resets `fssaiVerified` to `false` —
  otherwise editing the thing being verified would preserve the badge
  that verified it.
- **Trust score, achievements and profile completion are computed on
  read** (`VendorProfileService`) from verification flags, review
  aggregates, delivered/cancelled order counts and tenure. Nothing is
  stored, for the same reason M15 recomputes rating aggregates rather
  than incrementing them: a stored score has no owner and quietly stops
  being true. `stats.cancellationRate` is `null` until something has
  closed — an unknown rate, not a perfect one. Orders with `abandonedAt`
  set are not counted (see "`Order.abandonedAt`" below).
### Notes for M16 — platform settings (M5)

- **`PlatformSetting` is key/value, not a wide single row.** Each setting
  is read by a different part of the system, and a wide row would mean
  every reader pulling every column.
- **A missing row falls back to a default**, so a database that has never
  had a setting written behaves exactly like the constants this replaced.
- **Nothing lives here that nothing reads.** `commissionPct` drives the
  analytics commission line (modelling only — payouts are gross and
  settlement is manual, and every surface says so);
  `defaultDeliveryRadiusKm` is read at seller approval. Feature flags
  deliberately stayed build-time — see the changelog for why.

### Notes for M16 — pre-order availability (M2)

- **`VendorBlackoutDate` is a list of specific dates, not a recurrence
  rule.** The weekly pattern already exists as
  `VendorProfile.workingDays`; this is the exception to it. A recurrence
  here would collide with that and make "am I open on the 14th"
  answerable two different ways.
- **Three separate switches, none of them merged**: `workingDays` (the
  pattern), `blackouts` (the exceptions), `prepTimeMins` (how much
  notice). Same reasoning that keeps `Product.isAvailable` and
  `moderationStatus` apart — merging any two means one silently overrides
  the other.
- **Absence is never a closure.** No `workingDays` means open every day,
  not closed every day; no `prepTimeMins` means the platform's 90-minute
  default, not zero. A HomeKrafter who has filled in nothing must not
  silently stop taking orders — the same rule location filtering follows.
- **Public availability returns only today-forward blackouts.** A past
  one is history, and shipping them all would grow the payload for every
  year a kitchen stays open. The seller's own list keeps them.
- **Closed days render, struck through, with their reason** rather than
  being dropped from the picker. A date that just isn't there reads as a
  bug; "closed for Diwali" is information.

### Notes for M16 — occasion hub and gift guides (H8)

- **`Occasion.celebratedOn` is an absolute date, not a recurrence rule.**
  Diwali, Raksha Bandhan and Karwa Chauth are lunisolar and land on a
  different Gregorian date every year, so a `MM-DD` column or a "repeats
  yearly" flag would be wrong for exactly the occasions this feature
  exists for. A person rolls them forward each year
  (`PATCH /admin/collections/occasions/:id`).
- **`null` means evergreen, not missing.** A birthday has no season.
  `/collections` lists dated occasions as a countdown and evergreen ones
  separately; sorting a birthday into a countdown would invent an urgency
  it does not have.
- **A `Collection` is a gift guide in its own right now.** It has its own
  page (`/guides/[slug]`), its own `imageSrc`, and its own `sortOrder`.
  `occasionId` stays optional — a standalone guide is a normal case, not
  an orphan — and the occasion page still uses a collection's hand-picked
  ordering where one is attached. Keeping the two routes separate is what
  lets an occasion eventually carry more than one guide.
- **The countdown is never stored and never computed by the API.**
  `client/lib/occasions.ts` takes `now` as a parameter, so a Server
  Component computes it once and ships text — nothing recomputes "today"
  during hydration (the M12 React #418 lesson). `/` and `/collections`
  set `revalidate = 3600` so a static prerender cannot freeze a countdown
  at build time.

### Notes for M50 — asking for a shelf or an occasion

- **`TaxonomySuggestion` is an ask, not a draft row.** A HomeKrafter had
  nowhere in the product to say "there is no shelf for what I make" — the
  picker's empty state read *"ask us to add it"* and there was nobody to
  ask. It is a separate table rather than a `pending` status on `Category`
  and `Occasion` for two reasons: those two tables are read by every
  browse query in the catalogue and a status column there is one more
  filter every one of them can forget (the M22 `{ not: 'hidden' }`
  lesson), and an ask carries fields a real row never should — who asked,
  from which storefront, and what they said they make.
- **`group` is stored on the ask, not decided at review.** It is the
  listing form's own "something to eat / something to keep" answer, so an
  approved shelf lands on the right half of the catalogue without an
  admin guessing at what somebody meant. `null` for an occasion, which
  has no side.
- **`decisionNote` is the refusal, and it is sent verbatim** — the M22
  rule. `resultCategoryId`/`resultOccasionId` record what approval
  created, so the queue can link to the live row and a second identical
  ask can be answered with it.
- **Nothing cascades from a decision.** Approving mints a new row; it
  does not touch any listing already filed under the closest shelf. A
  HomeKrafter re-files their own listing if they want to move it, which
  re-queues it through the normal M22 gate.

- **`VendorPhoto` is a list, not columns**, because the count is
  open-ended and ordering matters — the same reasoning as `ProductImage`.
  Capped at 12 server-side. Deleting a row does not delete the file (M14,
  see `docs/DEPLOY.md`).

### Notes for M19 — meal subscriptions

Three models, `MealPlan` → `MealSubscription` → `MealDelivery`. They
replace `LaundrySubscription`, which recorded intent and generated
nothing before laundry was withdrawn.

- **A cycle is prepaid.** `amountPaid` is debited from the wallet in one
  entry (`refType: 'mealSubscription'`) inside the same transaction that
  writes the subscription and its deliveries. There is no saved card and
  no recurring mandate, so nothing charges in the background — and the
  milestone this shipped in opened by removing a path that credited
  balance nobody paid for. `amountPaid` + `mealsRemaining` is the seam to
  convert against when UPI AutoPay lands.
- **`MealSubscription.pricePerMeal` is denormalised on purpose**, and it
  is the opposite case to M15's rating aggregates: those are recomputed
  from rows precisely so they cannot drift, this one is *frozen* so it
  cannot. Re-reading `MealPlan.pricePerMeal` each cycle would protect the
  kitchen and silently change what the buyer pays for tomorrow's lunch.
- **`MealDelivery` is a row per meal, not a counter.** Skip, pause and a
  kitchen blackout all become facts with dates and reasons. A counter
  cannot answer "why do I have 11 meals left when I paid for 14", which
  on a daily-food product is the question that gets asked.
  `@@unique([subscriptionId, scheduledFor])` is what makes the scheduler
  safe to re-run — a paused-then-resumed subscription can land on a date
  it already has a cancelled row for.
- **`endDate` moves.** It is derived from the last scheduled delivery, not
  from `startDate + n days`, because a skipped meal is owed rather than
  lost. The buyer paid for a number of meals, not a number of days.
- **`MealPlan.sellerId` is required**, unlike `Snack.sellerId`. A
  subscription commits a kitchen to cooking on a schedule, so a plan whose
  fulfilment owner is unknown cannot be honoured — and a nullable column
  would let one be created and only fail on the first delivery.
- **`MealSubscription.addressId` is required.** A meal has to go
  somewhere; the same reason `OrderItem.addressId` is.
- **`MealPlan.maxSubscribers` is the first capacity ceiling the platform
  actually enforces.** `VendorProfile.capacityPerDay` has existed since
  M16 and is read in sixteen places, none of them the order path. This one
  is counted inside the subscribe transaction, so two simultaneous
  subscribers cannot both take the last seat. `null` means uncapped — a
  choice a kitchen makes, not a default they never saw.
- **`status` splits `paused` from `cancelled` because only one gives the
  seat back.** Somebody away for a week has not given up their tiffin.

### Notes for M37 — dated menus + the menu lock

- **`MealPlanDayMenu` is the difference between a rotation and a
  promise.** `MealPlan.weeklyMenu` stays the undated marketing rotation a
  browsing buyer reads; a `MealPlanDayMenu` row (`@@unique([planId,
  date])`, `lines String[]`) is what a specific date actually serves,
  which is what lets a subscriber answer "what arrives tomorrow" and lets
  a kitchen change one day without re-marketing (or re-queueing) the
  plan. A **7-line** `weeklyMenu` is read Monday→Sunday as the per-date
  fallback; any other line count opts out — the field never had weekday
  anchoring, and guessing one would show wrong dishes with confidence.
- **Lock state is computed on read, never stored.** A date locks at
  `PlatformSettings.menuLockTime` IST the evening before
  (`meals/menu-lock.ts`, pure functions that take `now`). No scheduler
  exists and none is needed: the seller editor, the buyer's skip and the
  pause all ask the same pure function. Past the lock, the kitchen's
  write is refused, the buyer's skip is a 409 ("this one will still be
  delivered"), a pause leaves the locked rows `scheduled`, and only the
  audited admin override (`meal_plan.menu_override`) can change the menu
  — which still notifies the affected subscribers.
- **A blackout now cascades (first writer of
  `MealDeliveryStatus.unavailable`).** Adding a `VendorBlackoutDate`
  marks that date's `scheduled` deliveries `unavailable` with the
  kitchen's reason, appends a replacement past the cycle's end on the
  buyer's own days (owed, not lost — the same mechanics as skip), moves
  `endDate` with it, and tells the subscriber on the `meals` category.
  Removing the blackout un-marks nothing: recorded facts stay, and the
  replacement is already owed.
- **`NotificationCategory.meals`** carries the subscription lifecycle
  (created/paused/resumed/cancelled/skip confirmations) and menu-change
  messages. Transactional — the non-promo default channels apply.

### Notes for M50 — gifting an order you keep

- **`Order.giftIsGift` and "ships to the recipient" stopped being the same
  bit.** `giftRecipientAddressId` is the switch that redirects the
  parcel; `giftIsGift` records that gifting was asked for at all, which
  since the product page's "Make it a gift" block became real controls
  includes a **message card on an order the buyer keeps**. Collapsing the
  two meant a card could only ride on a parcel posted to somebody else,
  which is not the commonest gift there is. The recipient columns stay
  present-together-or-not-at-all.
- **`OrderItem.giftWrap` finally has a writer.** The column, the payload
  field and both order screens' "· gift wrapped" line all shipped years
  before anything set them: the product page advertised gift wrap "at
  checkout" and checkout had no control for it. It is set order-level at
  checkout, not per line — a per-line control would be a cart feature, and
  no endpoint writes `CartItem.giftWrap`.
- **2026-12-13 — the extras columns.** `CartItem.personalisation` and
  `OrderItem.personalisation` (G4: the buyer's words, only on an
  `isPersonalisable` listing; a cart line's identity is product + size +
  personalisation). `OrderItem.giftWrapFee` / `personalisationFee` are per-unit
  snapshots of what part of `price` the extras were — gift wrap is the maker's
  money (also inside `sellerAmount`, no commission), the personalisation fee is
  the marked-up figure. `Vendor.onBreakUntil` (exclusive) pauses a shop's new
  orders. `User.deletedAt` marks a shopper who deleted their account; the row
  stays for the orders that point at it. Migration
  `20261213120000_personalisation_breaks_deletion`, all nullable.

### Notes for M20 — the gifts vertical

`Product.kind` (`food | craft`) and `Product.shippingScope`
(`local | national`), plus `Category.group` and `Category.sortOrder`. All
four are additive with defaults, so every pre-M20 row keeps its meaning
without a backfill.

- **One column, not a second model.** `Product` was food-shaped throughout
  — `dietary`, `ingredients`, `shelfLife`, `storageInstructions`,
  `isPackaged`, `defaultWeightSku` — because everything sold here was
  food. A candle is not. But a craft still needs a vendor, photos, price
  tiers, availability, moderation, reviews, cart, checkout and search, and
  a parallel `CraftProduct` would re-derive every one of those and then
  drift from them. This is the same call M18 made for hampers, for the
  same reason. The food-only fields simply go unused and the UI branches.
- **`shippingScope` is explicit, not derived from `kind`.** A kitchen
  shipping pickles across India is a real case; deriving the scope would
  forbid it. It is also the only field that changes what a *query* does:
  `ProductsService.list` skips the radius gate entirely for `national`
  rows, so they appear with or without buyer coordinates. Distance is
  still computed for display where it means something, but it never
  excludes.
- **This extends the M12 location rule rather than breaking it.** Location
  was never a gate; now some listings are not even radius-eligible.
- **`Category.group` exists because the header splits the catalogue.**
  Twelve tiles ordered by `sortOrder`, two nav columns grouped by
  `group`. Ties fall back to name so an unset `sortOrder` is stable
  rather than random.

### Notes for M20 — generalising the sections

The sections of the site stopped being closed sets. Before this, adding a
new kind of subscription or a new snack meant a migration:
`MealPlan.mealType` was a required `breakfast|lunch|dinner` enum, and
`Snack` was an entirely separate table from `Product`.

- **`Product.isSnack`** follows the pattern `isHamper` established in M18:
  one catalogue entity, capability flags, and each section of the site is
  a *filter* over it. The alternative — a table per section — is exactly
  what produced `Snack`, which now needs its own availability, its own
  seller resolution and its own moderation and only partly has them. A
  HomeKrafter sets the flag on `POST/PATCH /seller/listings`; an admin
  overrides through `moderationStatus`, same as any listing.

  There was briefly an `isSubscribable` beside it. **It was dropped**:
  `MealPlan.productId` already records that a listing is sold on
  subscription *and which plan*, so the flag was a second and weaker
  source of truth for one fact — and nothing ever read it.

  **A flag with no write path is decoration.** `kind`, `shippingScope` and
  `isSnack` all shipped with readers and nothing that could set them, so
  `/gifts` was live and permanently empty for two commits. When adding a
  section flag, ship the DTO field in the same change as the column.
- **`MealPlan.mealType` is nullable, with `slotLabel` beside it.** A
  kitchen wanting to sell a monthly pickle box should not wait for us to
  ship an enum value. When `mealType` is set, the plan still gets that
  meal's sensible delivery window; when it is `null`, windows come from
  the kitchen's own hours and fall back to a normal working day.
  `bracketsFor(null)` is the generalised path.
- **`MealPlan.productId` is optional, `onDelete: SetNull`.** A plan can be
  backed by an existing listing instead of retyping it — and deleting that
  listing must never delete subscriptions people have already paid for.
- **The seeded `Snack` rows keep working.** `SnacksService.list` merges
  them with flagged products rather than replacing them, so nothing a
  kitchen already listed disappears. New items should go through
  `Product`; don't add a third table.
- **An untagged product reads as non-veg on the snacks menu**, not veg.
  Absence is genuinely unknown — and the two guesses are not symmetric. A
  vegetarian buyer relies on that label, so the wrong "veg" is harmful
  and the wrong "non-veg" is only unhelpful.

  `DietaryTag` gained **`non_vegetarian`** and **`contains_egg`** on
  2026-09-05, so the guess above is now only for rows written before
  that date. Nothing is backfilled: a listing carrying neither member
  reads as "we never asked", `dietOf()` (`client/lib/diet.ts`) answers
  `undefined` for it, no mark is drawn on its card, and it appears under
  **neither** the Veg nor the Non-veg browse filter. Contradictory data
  (both members present) resolves to non-veg — the reading that cannot
  mislead. Egg is deliberately *not* a third mark: FSSAI's own scheme has
  two, and whether egg counts as vegetarian is answered differently by
  different people, so it rides as a filterable fact and leaves the mark
  where the maker left it.

## Indexes (M37 perf pass)

Postgres does **not** index foreign-key columns automatically, and Prisma
only creates indexes it is asked for. Until M37 twenty-eight FK columns
(`CartItem.productId`, `OrderItem.addressId`, every `Hamper`/`Snack`/
`Laundry` line table, `RazorpayOrder.orderId`, …) had none — every
delete/update on the referenced row, and every join through one, was a
sequential scan on tables that only grow. `20260815150000_m37_perf_indexes`
adds all of them plus `SellerApplication @@index([status, createdAt])`
(the admin queue's exact read). Each carries an `// M37 perf pass` comment
in `schema.prisma`. Cold FK columns that only an admin's rare lookup ever
touches (`decidedById`, `moderatedById`) were deliberately left unindexed.

## Consignment / ConsignmentEvent (M57)

`Consignment` — one parcel: `(orderId, vendorId, addressId)` unique, which
is what makes booking safe to re-run. Carries `clientOrderId` (minted
before the carrier is called, so a timed-out booking retries against the
same id instead of creating a second parcel), `awbNumber` (unique, the
carrier's waybill, `NULL` until a booking succeeds), a coarse
`ConsignmentStatus`, the carrier's raw `courierStatus`, rider identity,
`trackingUrl`, and `failureReason` + `bookAttempts` for the despatch queue.

**There is no pickup address on this table, deliberately.** It is a home
cook's home address (M36b). It is read from `VendorProfile.pickup*` at
booking time, put in the carrier request, and never stored or served.

`ConsignmentEvent` — every carrier callback and every polled history row,
kept. Unique on `(consignmentId, courierStatus, eventAt)`, which is the
idempotency key shared by the push and poll channels. **`eventAt` is
non-null on purpose**: Postgres treats NULLs in a unique index as
distinct, so a nullable column would let a redelivered callback with no
timestamp insert a second event and re-drive the order.

Both enums (`ShippingProvider`, `ConsignmentStatus`) and both tables are
**additive** — the M57 migration touches no existing table.

**A `Consignment` is only ever minted for a gift (2026-09-06, owner.)**
`server/src/shipping/courier-eligibility.ts` is the one place that
decides, and the predicate is `Product.kind = 'craft'` — the same one
`/gifts` browses on, so the catalogue a buyer sees under "Handcrafted
Gifts" is exactly the set a rider collects. Not `shippingScope`, which
answers how far a listing may travel and would have pulled in a jar of
pickle marked `national`. Food keeps the pre-M57 pipeline: the kitchen
marks packed, shipped and delivered itself.

The consequence to hold on to is the **mixed basket** — a candle and a
curry from one kitchen, one order, one parcel. `Order.status` is then a
statement about lines the courier is not carrying, so
`reconcileOrderStatus` refuses to drive it (a rider must not stamp
`deliveredAt` and start the return window on food still in an oven) and
`hasParcelInFlight` answers `false` so the kitchen can still close the
order by hand. The two are one rule read from both ends; changing either
alone strands a real order.

## Address archiving (2026-09-06)

`Address.archivedAt` exists because `DELETE /users/me/addresses/:id`
could not delete. Eight tables reference `Address`, five of them
`RESTRICT` (`OrderItem`, `OrderShipment`, `Consignment`,
`LaundryBooking`, `MealSubscription`) and three `SET NULL` (`CartItem`,
`Hamper`, `Order.giftRecipientAddressId`) — verified against
`pg_constraint`, not inferred. So an address that had ever been ordered to
raised a foreign-key violation, which the global filter renders as a bare
`500 Something went wrong`; and had it succeeded, the `SET NULL` three
would have silently forgotten which address a gift order was posted to.

Archiving keeps both halves: the row survives so history can still say
where a parcel went, and the address leaves every list and every picker.
**Every read that offers an address to choose filters `archivedAt: null`**
— the address book, the default-address fallback at checkout, cart line
assignment, hamper recipients and meal subscriptions. A read that
*displays* a past order must not filter, or the history goes blank.

## Category tree + ProductCategory (M58)

`Category.parentId` — a self-relation, **one level only**, refused from
both ends (`AdminCategoriesService`). Subcategories inherit their parent's
`group`; uniqueness is scoped to `(name, group, parentId)`.

`ProductCategory` — the join that lets a listing sit on several shelves.
It carries the **complete** set including `Product.categoryId`, which
stays required and primary. The M58 migration backfills one row per
existing product; without it the catalogue disappears from browse the
moment queries move to the join.

`TaxonomySuggestion.parentCategoryId` — which shelf a requested
subcategory would sit under. `null` is a top-level ask, and an admin may
still change it at approval.

## Product.allergens + the per-family listing form (2026-09-14)

`Product.allergens String[]` — the "Contains" line, stored as the label
names a buyer recognises ("Peanut", "Milk", "Sesame"), never a code.

**It already existed on `CreateListingDto` and on the client's `Product`
type, and nowhere else** — no column, no write, no read, and a product
page that rendered `product.allergens` as warning chips against a field
nothing ever filled. A HomeKrafter could have declared peanuts and the
answer would have been dropped at the API boundary, which is worse than
never asking. The migration is additive and defaults to `[]`.

- **Separate from `ingredients` on purpose.** A "Contains" statement is
  what FSSAI requires and what somebody with an allergy scans for, and it
  cannot be derived from free text: "ghee" does not contain the word milk,
  and no parser should stand between a peanut and a person who reacts to
  one.
- **An empty array is ambiguous by construction** — it is both "nothing
  from that list" and "we never asked", and every row written before this
  column is the second. The form carries an explicit **"None of these"**
  value, stored like any other, and `splitAllergens`
  (`client/lib/sell/listing-families.ts`) is the one place it is taken back
  out. Never render a bare empty array as a safety claim in either
  direction, and never let the sentinel reach a "Contains ___" line — that
  prints a red chip saying the opposite of what the maker answered.
- **A contradiction resolves toward the allergen.** A list holding both the
  sentinel and a real allergen reads as the allergen. Same asymmetry as the
  veg mark: one direction is unhelpful, the other reaches somebody who
  reacts.
- **It is asked, never blocking.** Making it required would stop a
  HomeKrafter editing the price of a listing they made months ago until
  they answered a question nobody ever put to them — the exact failure
  4363698 shipped with `ingredients`. It becomes required for the food
  families once the live catalogue is backfilled, the same retroactive-gate
  rule M22 applies to moderation status.

**What the form asks is now decided by a family, not by `kind`.**
`client/lib/sell/listing-families.ts` resolves one of seven families
(`cooked · baked · jarred · worn · room · skin · general`) and
`FAMILY_FIELDS` names which questions each gets and at what strength.
Etsy serves a per-category attribute set and Amazon a per-product-type
schema; this is the same idea at this catalogue's scale. No schema change
— it decides which existing columns are asked for.

- **The category on THIS listing beats the specialties on the account**,
  because one kitchen sells both a thali and a jar of pickle and the
  account tag cannot tell those apart. `kind` is the floor.
- **A recipient shelf is not a product type.** "For her" says who a gift is
  for; reading it as a family would ask a candle maker about shelf life
  with more confidence, not less. `RECIPIENT_SLUGS` names them so the
  resolver can say "I cannot tell" out loud, and the form says so too,
  pointing at the M58 second shelf that would unlock the rest.
- **The two ends the old `kind === "food"` binary got wrong**, both fixed
  by this: a thali was asked for a shelf life it does not have, and a bar
  of soap — filed as `craft` — was asked for no ingredients at all.
- **`validateListingForm(values, family)` takes the family as a required
  argument.** Not defaulted: a default would be `cooked`/`general`, and a
  caller that simply had not been updated would quietly validate a jar of
  pickle against the rules for a thali. All three editors (seller, admin
  create, admin edit) pass it; forgetting is a compile error.
- **Anything a family declares required must be refusable and reachable.**
  `dietary` was declared required by three families and checked by nothing,
  while the form marked it "Optional" — a field claiming to block and not
  blocking is the unfindable-refusal bug one layer down. It is `encouraged`
  now (the veg mark's documented rule is that blank means "we never
  asked"), and `listing-families.spec.ts` fails the build on any required
  field the validator does not enforce or `LISTING_FIELD_ORDER` cannot jump
  to.

## Gift departments + attributes (G1, 2026-09-16)

`docs/GIFTING-REWORK.md` §4. All additive — every new column is nullable or
defaulted and every new table starts empty, so a live catalogue is unchanged
until the seeds and the admin screens fill them.

**`Category` gained five columns.** `icon` (a committed icon id an admin
picks — a column and *not* a slug-to-icon map in code, which is what left 17
of 26 live tiles drawing the same basket), `description` (one buyer-facing
sentence, also the grounding text a later suggestion is matched against),
`synonyms` (`achaar`, `kada`, `diya` — read by search and the keyword
suggester, never rendered as a name), `archivedAt` (retired but still
resolving: this is how M58's recipient shelves stop being categories once
recipient is a facet — **archived, never deleted**, because their slugs are
in shared URLs) and `mergedIntoId` (the live "Home Décor"/"Home Decor" pair
folds into one, and the old slug 301s).

**Four tables carry what a shelf asks**, and the split is the point:

| Table | What it is |
|---|---|
| `AttributeDefinition` | the question — `key` (stable, never renamed), `label` (renameable), `kind`, `unit`, `filterable`, `trustSensitive`, `material` |
| `AttributeOption` | an allowed answer — `value` stable, `label` renameable, `synonyms`, `hex` for swatches |
| `CategoryAttribute` | which shelf asks it, and how strongly (`required`/`encouraged`/`optional`) |
| `ProductAttributeValue` | one listing's answer — one row per chosen option, so a facet count is a `GROUP BY` |

Rules that ride on the model:

- **Rows, not a JSONB blob.** A facet count is a `GROUP BY optionId`, an
  option's label can be renamed without rewriting every listing that chose
  it, and "did this edit change something material" is a set comparison —
  the shape `ProductCategory` already uses. The M15 rule holds: counts are
  computed from rows, **never incremented**.
- **Absence is not an answer.** A listing with no row for "metal" matches
  *no* metal filter and is never read as "none of them". A facet is offered
  only once at least half the listings in view have answered it, and the
  sheet says how many have not.
- **`trustSensitive` is never filled in by a machine** (§8.2) — allergens,
  nickel-free, vegan, age suitability, shelf life, 925 silver. A wrong guess
  there is the platform making a safety claim on a maker's behalf.
- **`material` means M22's material change**: editing that answer re-queues
  a live listing. Most attributes are not — a colour swatch must not take
  one off sale.
- **A child inherits its parent's questions and may override them**
  (`inheritedSpecs`), so dropping one from a department drops it from every
  subcategory at once.
- **Admin-only**, pinned by `test/unit/attribute-admin-only.spec.ts`. A
  seller who could add a question would be writing the form every other
  maker on that shelf fills in. `ProductAttributeValue` is deliberately
  exempt — that is the maker answering.

**`Product` gained the gift facts.** `fulfilment` (`ready_to_ship` /
`made_to_order`; NULL is "nobody was asked" and matches neither filter —
**how long it takes stays `prepTimeMins`**, asked in days and stored in
minutes, because a second lead-time column is a second source of truth for
the Pre-order badge), `isPersonalisable` + `personalisationPrompt` /
`personalisationMaxChars` / `personalisationFee` (D11; the buyer-facing half
is G4), `packedWeightGrams`, and `heatSafePacked`.

**`heatSafePacked` is D10's whole mechanism.** Chocolates stayed on the
gifts side rather than moving to `food`, which would have taken fourteen
live listings off sale while `foodOrdersOpen` is off — so `kind === 'craft'`
is no longer the whole courier predicate. A listing filed under
**Chocolates & Edible Gifts** travels only when its maker has marked it
packed heat-safe; the default `false` keeps it on local delivery, which is
the safe direction (`src/shipping/courier-eligibility.ts`,
`test/unit/courier-edible-gifts.spec.ts`).

**The compliance columns (D13, §3.6)** — `netQuantity` + `netQuantityUnit`,
`genericName`, `countryOfOrigin`, alongside the existing `madeIn`. Not legal
advice; the Legal Metrology and E-Commerce Rules references are in the plan.
All nullable, because a blank on a pre-G1 row reads as "nobody was asked"
rather than as a declaration of nothing. **Nothing here publishes a pickup
address** — the "geographic address" question went to counsel and the
owner's interim answer is city + state only, so M36b stands untouched.

## Rider fleet (R1–R4, docs/RIDER-APP.md)

Own-fleet delivery for the Chandigarh tricity. `UserRole.rider` and
`AdminScope.riders` are new; every other enum and table below is new too.
Landed as **two migrations run back to back**
(`20260914140000_r1_rider_fleet_enums`,
`20260914140100_r1_rider_fleet_tables`) rather than one — Postgres refuses
to *use* an enum value added by `ALTER TYPE … ADD VALUE` inside the same
transaction that added it (the same split `20260806090000_m22_moderation_states`
used for `ProductModerationStatus`), and this migration both adds
`AdminScope.riders` and backfills it onto every existing admin
(`UPDATE "User" SET "adminScopes" = array_append(…)`) in the same file
family.

**The whole §3 shape landed in one pass (R1); R2 and R3 put the rest of
those tables to work — no schema change needed for either.** `Rider`,
`RiderDocument`, `DeliveryZone`, `DeliveryJob`, `DeliveryOffer`,
`DeliveryProof` and `RiderLocationPing` (R2), then `RiderCashEntry`,
`RiderDeposit` and `RiderPayout` (R3) all have real services and routes
now. R4 (safety, support, compliance) put `RiderSosEvent` to work and made three small
schema changes in one migration — see "R4 — one migration, and what the rider tables now mean" below.

- **`Rider` is 1:1 with `User`, the way `Seller` is** — a rider signs in
  through the same account system, and `role` flips `consumer -> rider` at
  `POST /rider-enrolment` (`RiderEnrolmentService`), never at registration.
  Two separate FKs to `User` (`userId`, `approvedById`) need explicit
  Prisma relation names (`"RiderAccount"`, `"RiderApprovedBy"`) — the only
  place in this section that does, since every other FK to `User` from a
  rider table is the only one of its kind between that pair of models.
- **Every identity/vehicle/bank field is nullable**, deliberately — the
  onboarding form saves one screen at a time
  (`PUT /rider/me/application`), so a half-finished application has to
  persist without failing validation on fields not reached yet.
  Completeness (and the required-document set, which depends on
  `vehicleType`) is enforced in `RiderOnboardingService`, not by a
  `NOT NULL` constraint.
- **D12 — never a full Aadhaar number.** `aadhaarLast4 CHAR(4)`; a
  12-digit submission is refused with its own message
  (`application-fields.ts#checkAadhaarLast4`), not silently truncated.
- **Cash never gets a stored balance.** `Rider.cashLimit` is the ceiling;
  the balance itself is `SUM(RiderCashEntry.amount)`, computed on read —
  the same rule as every other aggregate in this codebase (ratings,
  `followerCount`). R1's `GET /rider/me` already read it this way before
  anything wrote a row; R2 adds the first writer (`cod_collected` on
  delivery — the rider's own `deliver`, or an admin's `override-deliver` when the
  admin says the cash was collected; both write it in the flip's transaction) and R3 the rest (`deposit` on a verified `RiderDeposit`,
  `payout_deduction`/`adjustment` from the payout queue) — every one of
  them goes through `src/rider/cash-ledger.ts`, R3's single pure module
  for the sign convention and the dispatch/payout arithmetic built on it.
- **`RiderDocument` is one row per `(riderId, kind)`** — a re-upload
  replaces it and resets `status` to `pending`, never accumulates rows.
  `storageKey` is a path under `RIDER_KYC_DIR`
  (`<riderId>/<kind>-<uuid>.webp`), never a URL, and **no API response
  anywhere returns it** — the only read is a streamed, audited, admin-only
  route.
- **`DeliveryZone` is a circle (D5) and, since R7, a set of cells** (`DeliveryZoneCell`,
  below): `centerLat`/`centerLng`/`radiusKm` (3–10, default 6), `isActive` — closed, never
  deleted, since a real rider or job may already point at one. `zoneFor`
  (`src/rider/zones.ts`) is pure: the nearest zone whose circle actually *contains* the
  point, never a bare nearest-centre lookup, and it excludes inactive zones. **It is what
  decides dispatch until `RIDER_ZONES_H3` is on**; then `zoneForCell` does, and the circle
  columns are only the map's opening view and the starter set.
- **`DeliveryJob` snapshots its pickup/drop coordinates** rather than
  joining live to `Vendor`/`Address` — both can move after a job exists,
  and a rider mid-delivery has to keep navigating to the point they
  accepted. Unique on `(orderId, vendorId, addressId)`, the same shape
  `Consignment` uses and for the same reason: safe to re-run creation.
  Deliberately a **separate object from `Consignment`** (D4): a
  `Consignment` is a gifts-only courier record fed by an unsigned
  callback; a fleet job carries food, an OTP, photos, a rider, cash and
  pay.
- **Money columns are `Decimal(12,2)`**, matching every other money column
  in this schema (`Payout.amount`) — never a float, and (per the R1–R4
  brief's cross-cutting rule) code that computes pay does so in integer
  paise internally before it is ever written to one of these columns.
- **`RiderCashEntry.amount` is signed** — `cod_collected` positive (the
  rider owes the platform), `deposit`/`payout_deduction` negative,
  `adjustment` either way (R3's `cash-ledger.ts`).
- **Nothing here is exempt from the M47 rule.** `AdminScope.riders` was
  backfilled onto every *existing* admin, not only ones with the full
  set — an intentionally-scoped sub-admin (say, `support`-only) gets it
  too. That is the literal reading of "backfill every existing admin",
  the same call M47's own migration made when it invented the concept;
  it is not "every scope a new admin section adds auto-grants to every
  sub-admin going forward" as an ongoing rule — only this one-time
  migration does it.

### R2's one schema change

`DeliveryJob.otpAttempts Int @default(0)` (`20260914150000_r2_delivery_jobs`)
is the only column R2 needed beyond what R1 already carried. It counts
wrong guesses at `POST /rider/jobs/:id/deliver`; `src/rider/otp-lock.ts
#isOtpLocked` compares it to `MAX_OTP_ATTEMPTS` (5) and the job's
`failureReason` is set to a fixed sentence once it locks — the job's
`status` does **not** change, so an admin's `override-deliver` (or a
future support flow) is still working with a job in its real state, not
one auto-failed out from under a rider mid-delivery.

- **Pay is computed twice, in paise, never as JS floats.**
  `src/rider/rider-pay.ts#payFor({ distanceKm, waitMinutes, settings })`
  is pure — distance billed in whole 0.1km beyond `settings.freeKm`,
  rounded half-up; wait billed in whole minutes beyond
  `settings.freeWaitMin`. `RiderJobsService` calls it once at job
  creation (distance known, wait assumed 0 — the offer's displayed
  estimate) and again at `picked-up` (the real wait, from
  `arrivedPickupAt` to now), converting to rupees (`/100`) only at the
  point it writes `DeliveryJob.basePay/distancePay/waitPay/totalPay`.
  `incentivePay` is a column with no writer yet — an admin manual bonus
  is unbuilt.
- **`rider.*` settings are `PlatformSetting` rows, read through
  `RiderSettingsService`, not `AdminSettingsService`.** Same underlying
  mechanism (missing row → the brief's own default), deliberately a
  separate reader: these eight numbers (`basePay`, `perKm`, `freeKm`,
  `waitPerMin`, `freeWaitMin`, `arriveRadiusM`, `offerTimeoutSec`,
  `unassignedAlertMin`) are dispatch internals, still with no admin screen
  and no route (an operator changes one with SQL — DEPLOY.md, "Rider fleet"; `RiderSettingsService.get`
  reads them on every use, so a change applies at once). The three *contact* keys (`rider.supportPhone`,
  `rider.emergencyPhone`, `rider.companyUpiId`) are the exception: R4 put them on `/admin/settings`.
- **`DeliveryOffer.riderId` is the only place a candidate is recorded
  before acceptance.** `DeliveryJob.riderId` stays `NULL` while
  `status = 'offered'` — it is written only inside the accept
  transaction, alongside `status → accepted`. A rider therefore never
  "has" a job by virtue of an outstanding offer; `hasActiveJob` in
  `dispatch.ts` and "one offer at a time" both read *both*
  `DeliveryJob.riderId` (active statuses) and any `DeliveryOffer` row
  still `status = 'offered'` for that rider, anywhere.
- **`allocateCodAmount` (`src/rider/cod-split.ts`) is pure and
  rounding-exact.** Every group but the last is rounded independently;
  the last absorbs whatever is left, so `Σ shares === totalCod` to the
  rupee even though the proportional shares individually would not sum
  exactly. Used twice per COD job creation: once across every vendor on
  the order, once across one vendor's own (vendor, address) groups.
- **`DeliveryOrderReconcileService` is `ShippingService
  .reconcileOrderStatus` read for a different carrier**, shared by
  `RiderJobsService` and `AdminDeliveriesService` rather than kept twice.
  Same weakest-job and mixed-basket rules, same never-backwards rank
  table, same `void`-and-swallow on the buyer notification.

### R4 — one migration, and what the rider tables now mean (2026-09-25)

`20260925100000_rider_safety_support` is **additive: nothing backfilled, nothing
dropped**, hand-written and confirmed with `npm run prisma:check-drift` ("No difference
detected"). Its three changes:

- **`RiderSosEvent.lat` / `.lng` are nullable.** A rider in trouble is not made to wait for
  a fix, and NULL means "no position" — never `0,0`, a real place in the Gulf of Guinea that
  would put a marker on the admin's map and read as an answer. A new alert takes the position
  the rider sent (a finite pair inside the real ranges and not exactly `0,0`; half a pair is
  dropped, not refused), else their newest ping if it is under 15 minutes old, else NULL. A
  repeat press refreshes it: a position sent now replaces the stored one, a ping only ever
  fills a blank. Loosening `NOT NULL` cannot fail on live rows, and every existing row keeps
  its coordinates.
- **`RiderSosEvent.acknowledgedById` / `.acknowledgedAt`**, beside `resolvedById` /
  `resolvedAt`: the admin who sees an alert is often not the one who closes it. Two FKs to
  `User` from one table need names, so the relations are `RiderSosAcknowledgedBy` and
  `RiderSosResolvedBy`; both are `ON DELETE SET NULL` (deleting an admin must not delete a
  safety record). `status` runs `open → acknowledged → resolved`, and **`resolve` accepts
  `open` too**, so a resolved alert can have `acknowledgedAt` NULL. `note` is the closing note
  (1–1000 characters), written only at resolve. `riderId` is `ON DELETE CASCADE` like every
  rider child table; nothing hard-deletes a `User` or a `Rider` today, so no SOS record has
  ever been removed.
- **`SupportTicket.category TEXT NULL`.** The closed set — `payout`, `cash_deposit`,
  `order_problem`, `app_problem`, `safety_accident`, `account_documents`, `other`
  (`RIDER_SUPPORT_CATEGORIES`, `support/dto/create-support-ticket.dto.ts`) — is checked at the
  DTO, **not by an enum**, so adding a category is a code change and no migration. It is
  written **only when the caller is a rider**: a well-formed value from anyone else is
  accepted and dropped (a shared client that always sends it must not start failing), a value
  outside the list is a 400 for everyone. So NULL is what every pre-R4 ticket and every
  shopper's or HomeKrafter's ticket holds, and **a present value also means "a rider wrote it"**
  — the admin queue reads it that way, which makes a rider ticket filed with no category
  indistinguishable from a shopper's. `safety_accident` is a routing tag and not a substitute
  for SOS: a ticket is read on the desk's schedule.

The three compliance columns R1 already put on `Rider` needed no migration; what they mean is
decided by the code that writes them:

- **`deletionRequestedAt`** is set once by `POST /rider/me/deletion-request` (a guarded
  `updateMany … WHERE deletionRequestedAt IS NULL`, so two taps cannot stamp two instants) and
  **stays after an admin deactivates the rider**, as the record that it was asked. Only the
  rider's own cancel clears it, and that is refused once `status = 'deactivated'`. It is a
  *request*, not an erasure — **nothing is deleted or anonymised** (below). While it is set the
  rider is offline, cannot go online, is not offered work, cannot accept an offer already in
  their hands, cannot be the target of a reassign, and their location batches are dropped
  (`accepted: 0`, nothing stored, not even the last-known position). The server holds that
  door shut; a hidden button would not.
- **`exitedAt`** is stamped by `deactivate` when the rider was ever approved (`approvedAt`
  set). It stays NULL for an applicant who was closed only because they asked: they were never
  onboarded, so there is nothing to report as an exit. It is the gig-worker registry's exit date.
- **`govRegisteredAt`** is **one timestamp per rider, not per event**, stamped by
  `POST /admin/riders/:id/gov-registered` — an operator's note that they uploaded the registry
  CSV by hand. It records; it reports nothing (there is no registry API). 409 when already set
  or the rider was never approved. Two things follow from "per rider": the CSV's `reported_on`
  reads it for the onboarding row *and* the exit row, so a rider stamped at onboarding shows that
  date against a later exit too and the exit cannot be recorded as reported separately; and the
  admin screen offers the button only while the rider is `approved`, so a rider deactivated
  before being marked cannot be marked from the panel although the API would allow it.
- **`deliveredCount` is recomputed, never incremented.** `recomputeDeliveredCount`
  (`rider-stats.ts`) sets it to the count of that rider's `delivered` `DeliveryJob` rows, after
  each path that delivers a job (`RiderJobsService.deliver`, `AdminDeliveriesService.overrideDeliver`).
  It had readers (Home's "All-time deliveries", the admin list, the export) and no writer until R4,
  so every rider read 0. Nothing is backfilled: a rider's count corrects itself the next time one
  of their jobs is delivered.

- **`RiderPayout.periodStart` / `.periodEnd` are labels, not the window that was counted.** They
  hold the two instants the request's ISO-8601 strings parsed to (a bare `2026-09-14` is
  `2026-09-14T00:00:00.000Z`; the admin panel sends `<from>T00:00:00.000Z` and
  `<to>T23:59:59.999Z`), and the API returns them as `YYYY-MM-DD`, the UTC date of the stored
  instant. The deliveries paid are the `delivered` ones inside `payoutDeliveredAtWindow`
  (`earnings-range.ts`): when both ends are whole UTC days — a bare date, a UTC midnight start, a
  `…23:59:59.999Z` end — their dates name **whole IST days, the last one included**, the same days
  the rider's own Earnings screen counts, so the payout and the app show one figure for one week;
  any other pair of instants is taken exactly, `to` inclusive. Rules that ride on that:
  - *The period must be over* — its last IST day is before today, because a delivery made later
    today would belong to no payout (the next period starts tomorrow).
  - *No day is paid twice.* A rider with a `pending` or `paid` payout covering any of the IST days
    is skipped as `overlaps_existing`, compared by `storedPayoutWindow` from the stored labels (a
    stored end at exactly a UTC midnight reads as the whole day it names, which errs toward
    refusing more, never toward paying a day twice). The unique key
    `(riderId, periodStart, periodEnd)` is on the **stored instants**, so the same week spelled two
    ways is two keys; the overlap check is what stops it.
  - *Generation is serialised per rider* (`FOR UPDATE` on the `Rider` row, in id order).
  - **A `rejected` payout claims no days**, so a different overlapping period is allowed, **but its
    exact key stays taken**: that week can never be regenerated as that same period
    (`already_generated`). Lifting it needs a schema change and is an owner decision, not built.
  - **A payout is cut for anyone who has ridden** — `approved`, `suspended` or `deactivated`
    (`RIDDEN_STATUSES`) — because it is settled for the days worked, not for who the rider is
    today. It lands `pending`, where finance can still reject it (which reverses the deduction).

- **What the retention purge deletes: one table.** `RiderLocationRetentionService` removes
  `RiderLocationPing` rows whose `recordedAt` is **strictly older than 30 days**
  (`PING_RETENTION_DAYS`, the figure the rider privacy text prints; a spec ties the two — a ping
  exactly 30 days old stays), hourly, the first run ten minutes after boot, on **its own timer and
  independent of `RIDER_DISPATCH_ENABLED`**. It used to ride the dispatch tick, which is off on every
  box until riders are live, so pings were kept for ever while the policy promised 30 days. It is one
  unbatched `deleteMany` on an indexed column; batch it if the table ever holds millions of rows. **It
  touches nothing else:** not `Rider.lastLat` / `lastLng` / `lastLocationAt` (the current fix), not the
  coordinates on an SOS or a `DeliveryProof`, not the proof rows or their files, not a `DeliveryJob`'s
  pickup/drop snapshot, and not a KYC file (only a re-upload removes the previous one).
- **Nothing deletes or anonymises a rider, and nothing is scheduled to.** `deactivate` is a status
  change, and the ping purge above is the only automatic deletion in the fleet. Statutory retention
  (KYC for the engagement plus the legal period; proofs — `docs/RIDER-APP.md` §7 proposes 180 days)
  needs a lawyer's answer before any row is erased. **The 180-day proof figure is not enforced and is
  deliberately not printed in the rider privacy text**: no job removes a `DeliveryProof`. Those photos
  go through the *public* upload pipeline (`purpose: 'delivery'`, under `UPLOAD_DIR`, served by nginx),
  so anybody holding a proof's URL can open the file. The URL appears in exactly one response — the
  admin delivery detail (`proofs[].url`); no buyer or kitchen response carries it — unlike a KYC photo,
  which lives in `RIDER_KYC_DIR` and is streamed only to an admin, audited and `no-store`.
- **Aadhaar photographs are not masked server-side.** D12's "never a full number" holds for the typed
  field (`aadhaarLast4`); the image is only sniffed, stripped of metadata and re-encoded. The rider is
  asked to cover the first 8 digits, the reviewer is told to reject a card that shows more, and whether
  the image should be collected at all is counsel's call.
- **The export copies named fields and cannot serialise a column it was never handed.**
  `GET /rider/me/export` (`rider-export.mapper.ts`) takes narrow, explicit row types — no storage key,
  no buyer or kitchen identity, no pickup address, no delivery code — and
  `rider-export-privacy.spec.ts` fails the build if one appears in the mapper or the service's queries.
  It carries the rider's own location (last-known fix, SOS and proof positions, and a *summary* of the
  ping trail — a count and its span, never the points) and says inside the file what it leaves out.

### R7 — H3 zone cells, one migration (2026-09-26)

`20260926120000_rider_zone_cells` is **additive: nothing backfilled**, generated with
`prisma migrate diff` against a scratch database and confirmed with `npm run
prisma:check-drift`. It holds R7 statements only (one table, four columns, four indexes, one
foreign key). Cells are res 7 (a zone tile, ~5.16 km²) except `RiderLocationPing.cell`, res 9
(the demand bucket, ~0.11 km²); both resolutions are constants in `src/rider/h3.ts` and
changing one is a data migration.

- **`DeliveryZoneCell(id, zoneId → DeliveryZone ON DELETE CASCADE, cell CHAR(15) UNIQUE,
  createdAt)`, indexed on `zoneId`.** `cell` is unique **on its own, not per zone**: that
  is what deletes the circles' overlap tie-break. A cell id is a 15-character lowercase hex
  string, **never a number** (64 bits do not fit a JS number) and never printed on a screen
  or in a sentence. A closed zone **keeps** its cells — they stop matching and stay taken.
- **`Rider.lastCell`** (res 7, written in the same guarded update as every fix),
  **`DeliveryJob.pickupCell` / `dropCell`** (res 7, snapshotted with the coordinates,
  `pickupCell` indexed) and **`RiderLocationPing.cell`** (res 9, indexed). All four are
  **caches**: readers fall back to computing the cell from the stored coordinates, so a row
  from before R7 needs no backfill, and a coordinate that cannot be placed leaves the column
  NULL and never fails a ping, a job or a location update.
- **`h3-js` has one import site**, `src/rider/h3.ts`. Never `gridRingUnsafe` (it can return
  wrong answers near the 12 pentagons); `neighbourCells` is `gridDisk` minus the cell itself.

### R6a — `RiderDevice`, one migration (2026-09-26)

`20260926180000_rider_devices` is **additive: nothing backfilled**, generated with `prisma migrate diff`
against a scratch database and confirmed with `npm run prisma:check-drift`.

- **`RiderDevice(id, riderId → Rider ON DELETE CASCADE, token UNIQUE, platform, appVersion?, lastSeenAt,
  createdAt)`**, indexed on `riderId`. `token` is an FCM registration token — **unique on its own**, so a phone
  passed to the next rider moves the row rather than doubling it. `platform` is a text column checked in the DTO
  (`android`), not an enum, so adding one is a code change and no migration.
- **A token is a credential-shaped identifier.** It is never returned by any API, never written to an audit row,
  never in the rider's data export (the export lists `platform`, `appVersion`, `registeredAt`, `lastSeenAt`), and
  never logged in full (`…` plus its last six characters).
- **Deleted** on an FCM answer that names the token (`UNREGISTERED`, or a 400 whose field violation is
  `message.token`), on sign-out, and on an admin **deactivate**. **A deletion request keeps them** — cancelling the
  request must not silently drop notifications; a rider with a request standing is forced offline and offered
  nothing anyway.

## `Order.deliveryMode` (2026-09-17)

`standard` | `isb_campus` (wire value `isb-campus`), default `standard`,
additive, nothing backfilled — no order placed before this existed was
hand-carried onto a campus.

`standard` is what every order already was: a courier parcel for a gift
(M57) or the kitchen's own delivery for food. `isb_campus` is
hand-delivery onto the ISB campus by Homekrafted — `shippingFee` forced
to 0 whatever the platform charges, and no `Consignment` ever booked.

The destination is **not** a column: a campus order points at a normal
`Address` row that the server writes, labelled `ISB campus`, one per
buyer, with the buyer's drop detail ("AC4, room 212") in `line2`. That
keeps every order, parcel label and old receipt rendering a real
destination with no new relation — at the cost that the row shows up in
the buyer's address list, which is why
`client/lib/checkout/campus-delivery.ts` filters it out of every picker
(picking it under "deliver to me" would place a standard order to campus,
with a fee and a courier).

Rules live in `server/src/common/delivery/isb-campus.ts`; CLAUDE.md has
the reasoning.

## `Order.abandonedAt` (2026-09-19)

`DateTime?`, nullable, no default, nothing backfilled — NULL is what every
existing order is, and what every order still is unless the buyer takes it
back. Migration `20260919180000_order_abandoned_at` is one additive
`ALTER TABLE "Order" ADD COLUMN "abandonedAt" TIMESTAMP(3)`.

**Every order is written at `pending-payment` before it is paid**, and the
cart is emptied in the same transaction. `POST /orders/:id/return-to-cart`
is the buyer's way to say "I changed my mind": it cancels the order,
restocks it, rebuilds the basket, and sets `abandonedAt` **together with**
`status: cancelled` + `cancelledAt` (never alone). The column is the
difference between "cancelled" — a real event, a kitchen may have started —
and "this never happened": the row stays only because it is the one record
that can trace a payment that lands late.

**What it excludes, and how.** Every read that counts orders or
cancellations must exclude it, and the predicate lives in exactly one file,
`server/src/common/orders/order-money.ts`: `notAbandonedWhere`
(`{ abandonedAt: null }`), `notAbandonedSql(alias?)` for `$queryRaw`, and
the two whole-rule fragments `revenueOrderSql(alias?)` /
`countedOrderSql(alias?)`. `countedOrderWhere` and `revenueOrderWhere`
**carry it themselves**, so a call site that picks either constant gets the
whole rule and cannot take half of it. It rides *beside* the status sets
rather than inside them because `cancelled` is still in
`COUNTED_ORDER_STATUSES` — a cancellation somebody caused keeps showing.
Anything that counts orders **without** going through that file (a bare
`order.count`, a raw join on `"Order"`) owes the same predicate; grep
`abandonedAt`. Today that is the buyer's `GET /orders` and
`/orders/history`, the kitchen's order list, the admin order list/count/CSV
export (a `q` search is the exception — support must be able to find it),
both dashboards' revenue and order counts and the seller detail, a listing's
"units ordered", a kitchen's public `cancellationRate` and its analytics
first-order lookup. The by-id reads (`GET /orders/:id`,
`GET /seller/orders/:id`, the admin summary) still resolve it, as `cancelled`.

`POST /orders/:id/cancel` does **not** set it: cancelling an unpaid order
that way is an ordinary cancellation and counts as one.
`PATCH /admin/orders/:type/:id/status` and the order refund routes
(`POST /orders/:id/refund`, `POST /admin/orders/:type/:id/refund`) refuse an
abandoned order.

Pinned by `server/test/unit/order-money.spec.ts` (the predicate, in both
Prisma and SQL shapes, including that an alias is a plain identifier),
`admin-orders-abandoned.spec.ts` and `e2e/return-to-cart.e2e-spec.ts`.

## Delivery slots, express and waitlists (2026-11-29)

One migration, `20261129120000_occasion_slots_and_interest` — **unshipped;
needs the owner's go-ahead and a backup in the turn it ships**, like every
production migration. Every change is additive with a default, so the API
built before it keeps working against the migrated database.

- **`Category.scheduledDelivery Boolean @default(false)`** — an admin's
  switch on a shelf (`ShelfEditor`, "Buyer picks a delivery slot"). A
  listing on a flagged shelf, or on a child of one, makes checkout ask for a
  delivery date and a time slot. A shelf flag, not a product flag: "cakes,
  flowers and gift combos" is a property of the aisle, and a maker cannot
  turn it off for one listing. `resolveCartLine` reads it from the primary
  category and every `ProductCategory` placement (`ResolvedLine.scheduledDelivery`).
- **`OrderShipment.deliverySlot String?`** — `morning`, `afternoon`,
  `evening`, `night` or `express`. A string, not an enum, so a slot can be
  added or retired in `common/delivery/slots.ts` without a migration; the
  DTO is what refuses an unknown one. `null` on every shipment that was not
  scheduled. Rides beside the existing `deliveryDate`.
- **`Order.expressDelivery Boolean @default(false)`** — the buyer paid for
  same-day. The fee itself is inside `shippingFee` (the platform's line, never
  the maker's), so payouts and the commission split are untouched.
- **`PlatformSetting expressDeliveryFee`** — a key in the existing table, not
  a column; default 0, which is express off.
- **`InterestSignup`** — `{ id, topic, name?, email?, phone?, city?, message?,
  createdAt }`, indexed `(topic, createdAt)`. `topic` is the new enum
  **`InterestTopic { app, salt_magic, home_services, franchise }`**. No
  `userId`: a waitlist is for people who have no account yet, the same as
  `CorporateInquiry`. One row per person per topic (the service dedupes on
  email or phone; there is no unique index because either may be absent).
- **`SellerSpecialty` gains `florist`, `event_decor`** (craft — listed under
  the gifts group) **and `home_services`** (in `SERVICE_SPECIALTIES`, beside
  the withdrawn laundry/cleaning values: an applicant can say it, nothing can
  be listed under it until Home Services opens). `ALTER TYPE … ADD VALUE`
  cannot be rolled back inside a transaction; leaving an unused enum value is
  the rollback.
