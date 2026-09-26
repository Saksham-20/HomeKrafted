# Homekrafted Rider — the delivery partner app (plan, 2026-09-14)

Own-fleet delivery for Chandigarh tricity. **Android first.** The website's
"quick delivery for food orders" comes *after* this app works end to end.

Status: **R1 (server), R5a (app shell + onboarding) built 2026-09-14; R2
(server), R5b (duty, offers, job flow), R3 (server, cash and payouts) and
R5c (money, account, help) built 2026-09-15 and committed. R4 (safety,
support, compliance — server, web and app) built 2026-09-25: §10 "R4 — as
built" says what exists, where it differs from the brief and what is still
open. R4 is not deployed; whether production already has the R1–R3
migrations is unconfirmed (`docs/DEPLOY.md`, "R4 ships with"). R6
(production readiness) is next. §3a (H3 hexagon zones, D16–D18) is planned
and unbuilt as of 2026-09-25; it supersedes D5.** Every number marked
*(placeholder)* is a business decision, editable in admin settings, not a
constant in code.

---

## 0. Decisions taken (and why) — confirm or overturn

| # | Decision | Why |
|---|---|---|
| D1 | **Separate app, `rider/`** (package `in.homekrafted.rider`), not a role inside `mobile/` | Background location + a location foreground service put an app under Play's sensitive-permission review. Doing that to the shopper app risks the shopper listing for a feature no shopper uses. Riders also get a different listing, audience and release cadence. |
| D2 | `rider/` does **not** compile `client/lib` | The shared-code contract (`docs/APP.md` §4–5) exists for catalogue/cart code a rider never touches. The rider app has its own ~200-line API client. One less set of Metro aliases to break. |
| D3 | New `UserRole.rider`; sign-in is **phone OTP** | Riders are phone-first. Same `/auth/otp` flow, same JWT, `@Roles('rider')` on every `/rider/*` controller. |
| D4 | New `DeliveryJob`, **not** a `Consignment` with a new provider | Consignment is a carrier record fed by untrusted callbacks and is **gifts-only** (`courier-eligibility.ts`). A fleet job carries food, has OTPs, photos, a rider, cash and pay. Different object. |
| D5 | ~~**Zones are circles**, centre + radius~~ — **superseded 2026-09-25 by D16**: a zone is a set of **H3 res-7 hexagons** | Circles were cheap to type and are wrong at the edges: two of them overlap (so `zoneFor` has to pick a winner) and three of them leave a gap that belongs to nobody. See §3a. The circle columns stay for the map default and the migration. |
| D6 | Dispatch = **one offer at a time**, nearest eligible online rider in the job's zone, 45 s to accept *(placeholder)* | What Zomato/Swiggy do. Broadcasting to all riders creates a race, and losers learn to ignore pings. |
| D7 | **Polling first, FCM next** | FCM needs a Firebase project (config, not code). Online riders poll `/rider/offers/current` every 5 s from a foreground service. FCM data-message ring is milestone R6. Full-screen intents are **not available** to delivery apps on Android 14+ (Play revokes it) — we use a high-importance channel with a custom ring sound instead. |
| D8 | **COD cash is a ledger, never a counter** | `RiderCashEntry` rows (collected / deposit / payout deduction / adjustment); balance is computed from rows — same rule as rating aggregates (M15). |
| D9 | Cash settlement: **rider chooses** "deduct from payout" (default) or "I'll deposit" | User's brief. Either way, over the cash limit ⇒ no new COD offers (prepaid still allowed) — Zomato's model. |
| D10 | Deposit v1 = **UPI to company VPA + rider submits UTR → admin verifies**. Razorpay collect in R3b | Works with zero integration on day one. Razorpay test keys exist; adding `RazorpayOrderPurpose.rider_deposit` is a follow-up. |
| D11 | KYC documents go to a **private directory never served by nginx**, streamed only to admins | Aadhaar/DL/PAN photos under public `/uploads` (UUID-obscured) is not acceptable. |
| D12 | **Never store a full Aadhaar number.** Last 4 digits only; the rider is asked to cover the first 8 digits of the card in each photo — **nothing masks the image server-side** (built R4; §8 item 20) | UIDAI rules for non-authorised entities. DigiLocker verification later. |
| D13 | The chef's pickup address is shown to **the assigned rider only, only while the job is active** (accepted → picked up) | This is a deliberate **third** surface for `VendorProfile.pickup*` (CLAUDE.md M36b names two). A rider cannot collect without it. It disappears from the rider's history once picked up. |
| D14 | Buyer phone is shown to the assigned rider only until delivered/failed. Call masking (Exotel/Knowlarity) in R6 | Riders must be able to call a customer who is not answering the door. Masking is a provider key. |
| D15 | Photos are **camera-only** (no gallery) for proofs, re-encoded and EXIF-stripped server-side like every upload | A gallery pick is not proof of anything. GPS from the phone is sent as separate fields, not left in EXIF. |
| D16 | **A zone is a named set of H3 cells at resolution 7**, not a circle (owner asked after reading about Uber's H3, 2026-09-25) | The grid tiles the tricity with no gaps and no overlap, membership is a pure function of a coordinate (no distance query), and neighbours are addressable — which is what makes "one cell outside the zone" a rankable state instead of a cliff. §3a is the whole design. |
| D17 | **H3 stays on the server.** `h3-js` may not enter `client/lib`, `mobile/` or `rider/` | It is a 464 KB Emscripten build with no tree-shaking — importing one function ships all of it. The apps send `lat`/`lng` and the server answers with a **zone name**; nothing on a phone needs to know what a cell is. |
| D18 | **Hexagons order and route supply. They never decide whether somebody may order** | M12's "location is never a gate" and M36's `servicedPincodePrefixes` rule, arriving by a third door. A buyer outside every zone still sees the whole catalogue; what they lose is fleet delivery, and the screen says so. |
| D19 | **FCM HTTP v1 over `fetch`, signed with `jose` — not `firebase-admin`** (R6a) | One POST and one OAuth exchange do not need a ~30 MB dependency tree; `jose` is already here (M27). The seam is `FcmClient`, which tests replace. **Never exercised against real Google** — `server/scripts/verify-fcm.mjs <token>` is the first proof, and it needs a service account. |
| D20 | **A push is a notification *and* data, not data-only** (R6a; the D7 sketch said data message) | A data-only message cannot ring an app Android has killed without a headless task. The hybrid is displayed by the system on the `offers` channel with the channel's own sound, and the same data reaches the app's handler in the foreground. `ttl` is the seconds left on the offer, so a stale ring never arrives. |
| D21 | **A lock screen is a public surface** (R6a) | A push carries the job number, an id or a time — never an address, a name, a phone, an amount or a code. A structural spec fails the build if the builders read those fields. Title and body are English only (a wrong Punjabi sentence on a lock screen is worse than an English one). |
| D22 | **Rider push is a third notification path, and preferences do not apply** (R6a — confirm or overturn) | It is an operational alert about live work, not a message a person opts out of by category; a rider who has switched off "account" email must still learn that a delivery was assigned. `docs/NOTIFICATIONS.md` §3. |

---

## 1. What competitors do (research summary)

Sources at the end. Items marked *(unverified)* came from secondary blogs.

**Onboarding (Swiggy/Zomato):** download → phone OTP → personal details →
upload Aadhaar, PAN, driving licence (bicycle riders exempt from DL/RC) →
bank details → selfie → pick zone → online training → kit (T-shirt, bag;
Zomato charges a refundable/one-time kit fee) → verification takes 2–5 days.
Emergency contact and vehicle RC are collected.

**Zones & shifts:** rider picks a home zone; logs in/out ("online"); shifts
and peak slots (lunch/dinner) pay more; orders ping only while online.

**Order flow:** ping with pickup distance + earnings + timer → accept →
navigate (Google Maps intent) → "arrived at restaurant" → order ID match →
"picked up" → navigate → "reached" → customer OTP (Zomato/Swiggy use
OTP on high-value / flagged orders) → mark delivered. Customer unreachable
flow: call, wait timer, then support-approved "undeliverable" → return.

**COD / floating cash (Zomato):** limit ≈ ₹1,000–1,500 for new riders,
₹2,000–3,000 for experienced *(unverified)*. Over the limit the app stops
COD pings (or pauses all), shows a restriction screen; paying via UPI
unblocks within seconds. Outstanding cash is **auto-deducted from the
weekly payout**. No office cash deposits in 2026 *(unverified)*.

**Earnings:** per-order base + distance + wait + surge/rain; weekly payout
with instant-withdraw option; earnings history per day/week.

**Support & safety:** Profile → Help → chat/call; SOS button; accident
insurance (Zomato: ₹10 L accident, ₹1 L medical — provided via insurer
partner). Rider rating by customers.

**Settings (union of both apps):** profile, language, documents, vehicle,
bank/UPI, zone change, ID card, notification sounds, referral, earnings
statements, insurance, T&C, privacy policy, help, delete account, logout.

**Law that binds us (not legal advice — get a lawyer to review §7):**
- **Social Security (Central) Rules, notified 8 May 2026**: aggregators
  register on the government portal, upload existing gig workers within 45
  days, report onboarding/exit in real time (or daily), refresh quarterly;
  contribute 1–2 % of turnover (capped at 5 % of payouts to workers).
  ⇒ we must export rider onboard/exit events. Built into the data model.
- **DPDP Act 2023**: notice + consent per purpose, right to access/correct/
  erase, grievance officer, breach notification. ⇒ consent timestamps per
  purpose, data-export and delete-request flows.
- **Google Play**: background location needs a prominent in-app disclosure
  *before* the OS prompt, a declaration form + video, and a
  `foregroundServiceType="location"` service; the store description must
  say location is collected when the app is closed.
- **Android 14+**: `USE_FULL_SCREEN_INTENT` is revoked for non-call/alarm
  apps, so the order ping must work as a heads-up notification.

---

## 2. Rider journeys

### 2.1 Onboarding (target: 8 minutes of typing, the rest is photos)

1. Language (English / हिंदी / ਪੰਜਾਬੀ) → phone OTP.
2. **Consents** (separate checkboxes, timestamped): Rider Agreement,
   Privacy Policy, location while on duty, background verification.
3. Personal: full name (as on Aadhaar), DOB (18+ enforced), gender
   (optional), email (optional), home address + pincode, languages spoken.
4. Emergency contact: name, relation, phone (≠ own phone).
5. Vehicle: bicycle / e-bike / scooter / motorcycle; registration number
   (not for bicycle); DL number + expiry (not for bicycle).
6. Identity: Aadhaar last 4 digits, PAN.
7. Bank: account holder name, account number (typed twice), IFSC; or UPI ID.
8. **Documents (camera):** selfie, masked Aadhaar front/back, PAN, DL
   front/back, RC, vehicle insurance, vehicle photo with plate, cancelled
   cheque/passbook. Required set depends on vehicle type.
9. Zone: map/list of zones, pick home zone.
10. T-shirt size (kit). → **Submit → "Under review"** screen with what
    happens next.

Admin reviews each document (approve / reject with reason, sent verbatim
— the M22 rule), then approves the rider. Rejected docs reopen just that
step in the app.

### 2.2 A shift

Home → **Go online** (disclosure first time → location permission →
battery-optimisation exemption prompt) → foreground notification "You're
online — Homekrafted is using your location" → waiting screen with today's
earnings, cash in hand, zone. Go offline any time unless mid-job.

### 2.3 A delivery

| Step | Rider sees | Rider does | Server records |
|---|---|---|---|
| Offer | pickup area + distance to pickup, drop area + distance, **pay**, COD amount if any, 45 s ring | Accept / Decline | `DeliveryOffer` |
| Go to pickup | kitchen name, **pickup address**, chef phone, map button | "Arrived at pickup" (must be ≤ 300 m, *placeholder*) | `arrivedPickupAt`, GPS |
| Pickup | order number, item count, pickup code to show chef | **Photo of parcel**; chef takes **handover photo** in seller app/portal | `DeliveryProof(pickup_rider)`, `(pickup_chef)` |
| Picked up | — | "Picked up" (requires rider photo) | `pickedUpAt`; `Order.status → shipped` + buyer message |
| Go to drop | buyer first name, address, instructions, call button, map | "Arrived" (≤ 300 m) | `arrivedDropAt` |
| Drop | COD amount in big type if COD | enter **4-digit delivery OTP** from buyer; confirm cash collected; **drop photo** | `DeliveryProof(drop)`, `RiderCashEntry(cod_collected)`, `deliveredAt`; `Order.status → delivered` |
| Can't deliver | — | call buyer → 10 min wait timer *(placeholder)* → "Customer unavailable" with photo of door | `failed_attempt`; support decides return |

Delivery OTP is minted when the job is created and shown to the buyer (order
page + WhatsApp/SMS). A delivery without OTP is possible only with an admin
override (the buyer lost their phone is real).

### 2.4 Cash & payouts

- **Cash in hand** card on home: balance, limit, bar.
- Over the limit ⇒ banner "Deposit ₹X to get cash orders again"; prepaid
  offers still arrive.
- **Deposit**: shows company UPI ID + QR + amount → rider pays in any UPI app
  → enters UTR → `pending` → admin verifies → balance drops.
- **Settlement preference**: "Deduct from my payout" / "I'll deposit".
  Weekly payout (Mon–Sun, paid Wednesday *placeholder*):
  `net = earnings + incentives + adjustments − (cash still in hand if
  deduct-mode, or cash older than 7 days in deposit-mode)`. A deduction is
  itself a ledger entry, so the balance and the payout explain each other.
  Negative net carries forward; never goes to the bank as a debit.
- Earnings tab: today / week, per-job breakdown (base, distance, wait,
  incentive), payout history with UTR.

### 2.5 Support, safety, settings

- **Help**: ticket categories (payment, cash, order issue, app problem,
  documents, accident, other) — reuse `SupportTicket` with a rider category;
  call support; FAQ.
- **SOS** (always one tap from the job screen): records GPS + job, alerts
  admins, offers dial 112 and emergency contact.
- **Settings**: profile, language, documents (status per doc, re-upload),
  vehicle change (re-verification), bank/UPI change (re-verification, payouts
  held until approved), zone change request, settlement preference,
  notification sound test, digital ID card, battery/permission health check,
  Rider Agreement, Privacy Policy, download my data, delete account request,
  logout.

> **Built state (R4, 2026-09-25):** SOS, support tickets, download-my-data,
> the deletion request and the two legal pages are built (§10 "R4 — as
> built"). **Vehicle, bank/UPI and zone changes after approval are not** —
> a support ticket (`account_documents`) is the only route today, and
> nothing re-verifies or holds a payout for a changed bank account.

---

## 3. Data model (Prisma)

```
enum UserRole          + rider
enum RiderStatus       applied | under_review | approved | rejected | suspended | deactivated
enum VehicleType       bicycle | ev_bike | scooter | motorcycle
enum RiderDocumentKind selfie | aadhaar_front | aadhaar_back | pan | dl_front | dl_back |
                       vehicle_rc | vehicle_insurance | vehicle_photo | bank_proof | police_verification
enum DocumentStatus    pending | approved | rejected
enum CashSettlementMode deduct_from_payout | deposit
enum DeliveryJobStatus unassigned | offered | accepted | at_pickup | picked_up | at_drop |
                       delivered | failed | returned | cancelled
enum DeliveryOfferStatus offered | accepted | declined | expired | withdrawn
enum DeliveryProofStage pickup_rider | pickup_chef | drop | failed_attempt
enum RiderCashEntryType cod_collected | deposit | payout_deduction | adjustment
enum RiderDepositStatus pending | verified | rejected
enum RiderPayoutStatus  pending | paid | rejected
enum SosStatus          open | acknowledged | resolved

DeliveryZone   id, name, city, centerLat, centerLng, radiusKm, isActive, timestamps
Rider          userId@unique, status, profile/emergency/vehicle/identity/bank fields,
               homeZoneId, isOnline, onlineSince, lastLat, lastLng, lastLocationAt,
               cashLimit, settlementMode, consent timestamps + versions, statusNote,
               approvedAt/ById, deliveredCount, rating, timestamps
RiderDocument  riderId, kind, storageKey (private), status, note, reviewedById/At  @@unique(riderId, kind)
DeliveryJob    jobNumber@unique, orderId, vendorId, addressId, zoneId?, riderId?, status,
               pickup/drop coords snapshot, distanceKm, codAmount, deliveryOtp,
               pay breakdown (basePay, distancePay, waitPay, incentivePay, totalPay),
               step timestamps, cancelReason, failureReason, timestamps
               @@unique(orderId, vendorId, addressId)
DeliveryOffer  jobId, riderId, status, offeredAt, expiresAt, respondedAt  @@unique(jobId, riderId)
DeliveryProof  jobId, stage, url, lat?, lng?, takenAt, uploadedById
RiderLocationPing riderId, jobId?, lat, lng, accuracyM?, speedMps?, recordedAt  (retain 30 days)
RiderCashEntry riderId, type, amount (signed), jobId?, depositId?, payoutId?, note, createdById?
RiderDeposit   riderId, amount, utr@unique, status, note, decidedById/At
RiderPayout    riderId, periodStart, periodEnd, earnings, cashDeducted, adjustments, net,
               status, reference, paidAt, decidedById
RiderSosEvent  riderId, jobId?, lat, lng, status, note, resolvedById/At
```

`Order`, `Vendor`, `Address`, `User` gain back-relations only. No existing
column changes meaning.

---

## 3a. Zones are H3 hexagons (plan 2026-09-25; **built 2026-09-26 as R7, switched off** — §10 "R7 — as built")

The owner asked whether Uber's H3 grid can replace the circles. It can, and
it should, but **not by making a hexagon the zone** — by making a hexagon
the *tile* a zone is painted out of. The named zone stays exactly what it is
today: the thing a rider picks, an admin staffs, and a payout is reported
against. Only its geometry changes.

### Why the circles have to go

`zoneFor` (`server/src/rider/zones.ts`) tests a point against every circle
and, when several contain it, picks the nearest centre. Two failures follow
from the shape, not from the code:

- **Overlap needs a tie-break, and the tie-break is arbitrary.** A kitchen
  700 m inside Zone A and 900 m inside Zone B is filed under A because its
  centre happens to be closer, which is not an operational decision anybody
  made.
- **Three circles always leave a gap.** A pickup in one is unzoned, and
  `DispatchService.isZoneEligible` then **fails open** — `if (!job.zoneId)
  return true`, deliberately, so the job is not stuck — so a gap silently
  turns a zoned city into an unzoned one for that order.

A hex grid has neither property: every point on earth is in exactly one cell
at a given resolution, and a cell belongs to at most one zone.

### The resolutions, and why these two

H3 is hierarchical, so a fine cell rolls up to a coarse parent
(`cellToParent`) and one stored value serves both readings.

| Res | Avg area | Avg edge | What it is here |
|---|---|---|---|
| 6 | 36.13 km² | 3.72 km | ~one whole zone in one cell — too coarse to draw a boundary anywhere |
| **7** | **5.16 km²** | **1.41 km** | **the zone tile.** 6–8 of them ≈ 31–41 km², which is the 5–7 km-wide area the local aggregator advised; the tricity is ~60 cells, a set an admin can actually curate |
| 8 | 0.74 km² | 0.53 km | finer edges (one side of a highway), but ~400 cells to paint for the same city |
| **9** | **0.11 km²** | **0.20 km** | **the demand bucket** — heatmaps, and later surge, per ~380 m across |

`ZONE_RESOLUTION = 7` and `DEMAND_RESOLUTION = 9` live in one module. They
are **stored constants, not tunables**: changing either invalidates every
cell already written, so it is a data migration with a backfill, never an
edit to a number.

### What it buys beyond tidiness

- **Membership becomes arithmetic.** `latLngToCell(lat, lng, 7)` is a pure
  function (~430k ops/s) plus a map lookup — no per-candidate distance pass
  over every zone on every dispatch tick.
- **A soft edge instead of a cliff.** `gridDisk(jobCell, 1)` names the six
  neighbouring cells, so a rider just outside the zone becomes *eligible and
  ranked lower* rather than invisible. That is the current rule's worst
  behaviour: a rider 200 m outside a circle loses an order to one 6 km away
  inside it.
- **Demand is countable without inventing a grid.** `GROUP BY` the res-9
  cell on `DeliveryJob`/`RiderLocationPing` and the heatmap, the "busy
  areas" screen and any future surge all read the same key. Uber's own use
  of H3 is exactly this — supply and demand measured per hexagon — and
  their reason for rejecting postal polygons applies to our sectors too:
  odd shapes and sizes that change for reasons unrelated to delivery.

### Rules that are easy to undo by accident

- **A cell id is a 15-character hex string, never a number.** An H3 index is
  64 bits and a JS number holds 53 — `Number(bigint)` truncates silently and
  the result is still a plausible-looking id. `h3-js` already returns
  strings; store `Char(15)`, index it, and never parse it. No Postgres
  extension: `h3-pg` is not installed on the box and must not become a
  deploy prerequisite.
- **A cell is plumbing, and no human-facing surface may show one.** Riders,
  kitchens and admins see the zone's name. `8618b0c2fffffff` on a screen is
  the `Vendor.type` mistake with worse ergonomics.
- **Never hand-roll ring traversal.** Use `gridDisk`; `gridRingUnsafe` is
  documented to return *silently wrong* results when a ring encircles one of
  the 12 pentagons without touching it (uber/h3 #1241), and a silent wrong
  answer in dispatch is a rider who never gets offers. H3's icosahedron is
  oriented to put those pentagons in the ocean — **prove it for our grid
  with a script rather than trusting the sentence**, since the whole cost of
  being wrong lands on one city.
- **Adjacency is not drivability.** Two cells sharing an edge can be a
  4 km drive apart with the Sukhna choe or a railway between them. Hexagons
  answer *which zone* and *how much demand*; the distance a rider is ranked
  on stays haversine × `ROAD_FACTOR`. Don't let a k-ring become an ETA.
- **Keep both eligibility tests.** Today a rider matches on their **home
  zone** *or* their live position's zone; a home-zone match is what keeps
  somebody eligible while their GPS is briefly stale or they are a street
  outside. The hex version must keep both, or riders lose offers on a bad
  fix.
- **A zone's cell set can still have a hole even though the grid cannot.**
  An unassigned cell must keep the current fail-open behaviour *and* be
  visible: the despatch queue says "no zone covers this kitchen", because
  the alternative is a quietly unzoned city nobody notices.
- **Uniqueness is the feature.** One active zone per cell, enforced by a
  unique constraint — that is what deletes the overlap tie-break. A second
  zone claiming a cell is a **409 naming the zone that already holds it**
  (the M43 rule).

### Data model

```
DeliveryZoneCell   zoneId, cell Char(15)   @@unique([cell])  @@index([zoneId])
DeliveryZone       keeps name/city/isActive; centerLat/centerLng/radiusKm stay
                   as the map's default view and the migration source, and stop
                   deciding anything
Rider              + lastCell Char(15)?      (res 7, written with every ping)
DeliveryJob        + pickupCell, dropCell Char(15)?   (res 7, snapshot at creation)
RiderLocationPing  + cell Char(15)?          (res 9 — the demand bucket)
```

Nothing is backfilled beyond the migration's own derivation (M36's rule): a
pre-R7 ping has no cell, which correctly reads as "we did not compute one".

### Migration, and the way back

1. **Derive, don't redraw.** For each existing zone, take the circle and
   keep the res-7 cells whose centroid falls inside it (`polygonToCells` over
   the circle, or `gridDisk` from the centre cell to `round(radiusKm /
   1.41)` rings). A cell claimed by two circles goes to the nearer centre —
   the old rule, applied **once**, at migration time, by a script whose
   output an admin reviews, instead of on every dispatch tick forever.
2. **Shadow first.** `RIDER_ZONES_H3` (off by default, the
   `SHADOWFAX_ENABLED`/`RIDER_DISPATCH_ENABLED` shape). While off, compute
   both answers on every tick and log the disagreements; flip it when the log
   is boring. The old code path is deleted only after that.
3. **The admin paints cells on a map.** `/admin/zones` gets a
   cell editor: click to add or remove, the zone's cells tinted, unclaimed
   cells hollow, a warning listing cells no zone holds. `cellToBoundary`
   gives the outline for a Leaflet/MapLibre layer — **no Google Maps key**,
   and `images.remotePatterns` stays empty, so any tile source is a decision
   with a licence attached (OSM's usage policy, or a static export).

### What this does *not* change

Buyer-side serviceability (kitchen radius, `servicedPincodePrefixes`, the
pincode table), the `ROAD_FACTOR` distance ranking, pay, the cash ledger,
every rider-app screen, and the app's own contract — a job still carries a
zone **name**.

## 4. API surface

All `/api/v1`. `/rider/*` is `@Roles('rider')` at the class (added to
`rbac-structure.spec.ts`). A rider who is not `approved` may use only the
onboarding, documents, support and account routes.

**Rider**
```
GET    /rider/me                         profile + status + doc checklist + cash summary
PUT    /rider/me/application            onboarding fields (partial, step by step)
POST   /rider/me/consents                { agreementVersion, privacyVersion, location, bgv }
POST   /rider/me/submit                  applied → under_review (validates completeness)
POST   /rider/documents/:kind            multipart image → private store
GET    /rider/zones                      active zones
POST   /rider/duty                       { online: boolean, lat, lng }
POST   /rider/location                   batch of pings (≤ 50)
GET    /rider/offers/current             the one live offer, or null
POST   /rider/offers/:id/accept | decline
GET    /rider/jobs/active                current job with pickup/drop details
GET    /rider/jobs?page                  history (no addresses)
POST   /rider/jobs/:id/arrived-pickup    { lat, lng }
POST   /rider/jobs/:id/pickup-photo      multipart
POST   /rider/jobs/:id/picked-up
POST   /rider/jobs/:id/arrived-drop      { lat, lng }
POST   /rider/jobs/:id/drop-photo        multipart
POST   /rider/jobs/:id/deliver           { otp, cashCollected }
POST   /rider/jobs/:id/fail              { reason } (needs failed_attempt photo)
GET    /rider/cash                       balance, limit, entries
POST   /rider/cash/deposits              { amount, utr }
PUT    /rider/settlement-mode            { mode }
GET    /rider/earnings?from&to           per-job pay + payouts
POST   /rider/sos                        { lat, lng, jobId? }
GET    /rider/legal                      versions in force, document URLs, support + emergency numbers (R4)
POST   /rider/me/deletion-request        { reason? } — a request, not an erasure (R4)
POST   /rider/me/deletion-request/cancel                                       (R4)
GET    /rider/me/export                  the rider's own data, JSON, no-store   (R4)
```
**Support:** the shopper app's `/support/tickets` routes, with one added optional field, `category`
(R4). Only a rider's own ticket may carry it; every other role's is ignored and stored `null`.
**Seller:** `POST /seller/deliveries/:jobId/handover-photo`, `GET /seller/orders/:id/delivery`.
**Buyer:** delivery OTP + rider first name + status on `GET /orders/:id`.
**Admin** (`@RequireAdminScope('riders')` — new scope): zones CRUD; rider
queue, detail, document stream + approve/reject, approve/reject/suspend
rider, cash limit; deliveries list, create from order (manual dispatch),
reassign, cancel, override deliver; deposits verify/reject; payouts
generate/pay/reject; SOS queue; gig-worker onboarding/exit CSV export.

---

## 5. Rider app (`rider/`)

Expo SDK 57 + expo-router, Android build via EAS. Native modules:
`expo-location` + `expo-task-manager` (background updates with a
`location` foreground service), `expo-image-picker` (camera only),
`expo-image-manipulator` (resize to 1600px before upload), `expo-secure-store`,
`expo-notifications` (R6), `@tanstack/react-query`, `expo-linking` (maps
`google.navigation:q=lat,lng`, `tel:`), `expo-keep-awake` during a job.

```
app/
  _layout.tsx                 auth gate → (onboarding) | (app)
  login.tsx                   phone → OTP
  (onboarding)/               language, consents, personal, emergency, vehicle,
                              identity, bank, documents, zone, kit, review, status
  (app)/(tabs)/index.tsx      duty toggle, today, cash card, offer modal, active job
  (app)/(tabs)/earnings.tsx
  (app)/(tabs)/cash.tsx
  (app)/(tabs)/account.tsx    settings list
  (app)/job/[id].tsx          step screen (pickup → drop)
  (app)/help/, sos, documents, bank, vehicle, zone, id-card, legal/[doc]
src/api, src/auth, src/location (task + disclosure), src/camera, src/i18n, src/theme
```

Design: Homekrafted tokens (pine/gold/white-first), but **big targets for
gloves and sunlight**: 56 px primary buttons, 18 px body, one primary
action per screen, high contrast, works in Hindi/Punjabi.

---

## 6. Milestones

| ID | Scope | Depends on |
|---|---|---|
| **R1** | Schema + migration; `rider` role; zones; onboarding + consents + private KYC documents; admin rider review/approve; seed tricity zones | — |
| **R2** | Delivery jobs: create from order (admin), dispatch/offers with timeout, rider job lifecycle, geofence checks, proofs, delivery OTP, order status + buyer notifications, location pings | R1 |
| **R3** | Cash ledger, cash limit gating, UTR deposits + admin verify, settlement mode, weekly payout generation with deduction, admin pay | R2 |
| **R4** ✅ | SOS, support tickets for riders, account deletion/data export requests, gig-worker CSV export, legal pages (`/rider/terms`, `/rider/privacy` on the website — Play needs public URLs). **Built 2026-09-25** (server, web, app, both contract harnesses; not deployed) — §10 "R4 — as built" | R1 |
| **R5** | Rider app: auth, onboarding, home/duty with background location, offers, job flow with camera, cash, earnings, account/settings, help/SOS, i18n (en/hi/pa) | R1–R4 APIs |
| **R6** | **R6a built 2026-09-26** (push tokens, the FCM sender, three triggers, the app's channel and registration, the Play Store pack, and the honest-words pass it forced — §10 "R6a — as built"); **R6b open** (call masking, the Razorpay UPI deposit, the Firebase project and a real-device proof, the Play submission). Original scope: FCM ring + heads-up channel, call masking, Razorpay UPI deposit, admin web screens polish, Play Store: listing, data-safety form, background-location declaration video, internal → closed testing (Play requires 12 testers × 14 days for new personal accounts) | R5 |
| **R7** ✅ | **H3 zones (§3a) — built 2026-09-26, `RIDER_ZONES_H3` off, not deployed:** `DeliveryZoneCell`, cell columns, `latLngToCell` membership + `gridDisk` spillover ranking, the derive-from-circles migration behind `RIDER_ZONES_H3`, the admin cell editor, demand buckets on pings and jobs | R2 (schedulable any time after R4; **before** any heatmap or surge work) |
| **W1** | Website: quick delivery for food at checkout (zone check against kitchen + buyer), COD at checkout with a per-order cap, live rider status on order page, seller handover photo in portal | R6 |

---

## 7. Legal documents (drafts ship with R4 — **lawyer review required before launch**)

**Rider Agreement** must cover: independent-contractor status (no
employment), eligibility (18+, valid DL for motor vehicles, own vehicle,
insurance, helmet), onboarding verification + consent to background check,
per-order fee schedule and that it may change with notice, weekly payouts
and TDS where applicable, **cash collected is held in trust for Homekrafted**,
cash limit, deposit timelines, deduction from payouts, consequences of
non-deposit; food-safety handling (closed bag, no tampering), conduct,
traffic law compliance, accident insurance (if/when provided) and claims,
deactivation grounds + notice + appeal, grievance redressal (named officer,
timelines), gig-worker social-security registration, data use (link to
privacy policy), limitation of liability, governing law (Chandigarh courts),
changes to terms.

**Rider Privacy Policy** must cover: data collected (identity docs, bank,
selfie, precise location **only while online/on a job**, photos, device
info, call logs are **not** collected), purposes, legal basis/consent under
DPDP, sharing (buyers see first name + live status; chefs see first name;
government portal for gig-worker registration; payment/insurance partners),
retention (location pings 30 days; KYC for the engagement + statutory
period; proofs 180 days), rights (access, correction, erasure, withdraw
consent, nominate), grievance officer contact, security, children (18+),
changes.

---

## 8. Open questions for the owner

1. Pay per delivery: base, per-km, wait pay, incentives? *(placeholders: ₹25 base, ₹6/km after 2 km, ₹1/min after 10 min wait)*
2. Default cash limit? *(placeholder ₹1,500 new, admin can raise)*
3. Payout day and whether instant withdrawal is offered.
4. Company UPI ID for deposits (and business bank account).
5. Zone centres: seeded as Chandigarh Central, Chandigarh South, Manimajra,
   Mohali, Kharar, Panchkula, Zirakpur at 6 km — correct them in admin.
6. Kit (T-shirt/bag): free, fee, or refundable deposit?
7. Insurance partner (accident cover is expected by riders and by the 2026 rules).
8. Google Play developer account: organisation account (needs D-U-N-S) — who owns it?
9. Firebase project for push (R6) and Exotel/Knowlarity for call masking.
10. Police verification: required at onboarding or within 30 days?
11. **Zone shapes (§3a):** the migration derives cells from today's seven
    circles, which nobody has checked against how riders actually move. Who
    walks the tricity map once and says where a zone really ends — and is a
    six-cell zone (~31 km²) the right size for one rider pool?
12. A map basemap for the admin cell editor: MapLibre against OSM tiles
    (usage policy applies), a paid tile key, or a committed static image?
    **R7 shipped with none:** the editor is an SVG plot of the hexagons over the
    21 curated `TRICITY_AREAS` landmarks, no tile server and no third-party
    host. Still open: whether the people painting zones can do it well enough
    without streets under the hexagons (11 and 12 are one question in practice).

**Recorded in R4 — decisions taken and gaps found, to confirm, overturn or
schedule.** The detail and the code that shows each is in §10 "R4 — as built".

13. **SOS pages admins holding the `riders` scope, not `support`** (the R4
    brief said `support`). Whoever runs the fleet desk holds `riders`; a
    `support`-only admin is not paged. Confirm, or add `support` as a second
    recipient scope.
14. **A suspended rider mid-delivery keeps the delivery in front of them**
    — the buyer's address and phone included — until an admin cancels,
    reassigns or overrides it. Suspend takes them offline and stops them
    going online; it does not touch a job they hold, and no job route checks
    the rider's status. (Deactivate, by contrast, is refused while a delivery
    is in flight.) Should suspend refuse, or release the job?
15. **Vehicle, bank/UPI and zone changes after approval (§2.5) are not
    built.** A support ticket is the only route.
16. **A failed, cancelled or returned `DeliveryJob` can never get a second
    rider.** One job per (order, kitchen, address) is unique, so creating it
    again is a 409 ("a parcel keeps a single delivery job … a rider cannot be
    sent for it again from here"). Nothing in the panel recovers it. Should an
    ended job be re-openable?
17. **Rejecting a payout does not free its period.** `RiderPayout` is unique
    on rider + period and Generate skips a rejected one as
    `already_generated`, so a rejected week cannot be re-cut for the same
    dates. Needs a "free the period" action or a different key.
18. **Delivery proof photos go through the public upload pipeline**
    (`UploadsService.storeImage(…, 'delivery', …)`) and nothing purges
    them. They show a kitchen and a buyer's home, they are served from
    `/uploads/` without a login (an unguessable URL is the only guard), and
    the admin delivery detail returns their URLs. §7's "proofs 180 days" is
    **not enforced**, and the privacy text names no period for them. Move
    them to a private directory with a retention job, or state the gap to
    the rider.
19. **No erasure tooling exists.** Deactivate deletes and anonymises
    nothing; what statutory retention requires is a lawyer's procedure, not
    a button. The privacy text says a person handles an erasure request and
    that nothing erases a rider's rows by itself.
20. **Aadhaar photographs are not masked server-side.** The rider is told to
    cover the first 8 digits; the image is kept as taken and a whole number
    that shows is kept as it shows. Counsel decides whether to collect the
    image at all (D12 was written as if masking were guaranteed).
21. **The gig-worker registry CSV's column set is a guess.** Nobody has held
    the government portal's upload template
    (`GIG_REGISTRY_COLUMNS_VERIFIED_AGAINST_PORTAL = false`).
22. **An idempotent replay of deposit-verify, payout-pay or a cash
    adjustment still writes a second audit row and re-notifies the rider**
    (the stored result is returned, so no money moves twice). Pinned as a
    known defect in the admin contract run.
23. **Rider legal drafts, and the business details they print, need a
    lawyer and the owner** — see `docs/LAUNCH-READINESS.md` §0.5.

---

## Sources

- Zomato floating cash limits and auto-deduction — https://alphareach.tech/blog/zomato-floating-cash-limit/
- Swiggy delivery partner onboarding — https://alphareach.tech/blog/swiggy-delivery-partner-job/ , https://www.registrationwala.com/knowledge-base/post/learning/how-to-become-swiggy-delivery-partner
- Swiggy Delivery Partner on Play — https://play.google.com/store/apps/details?id=in.swiggy.deliveryapp
- Zomato Delivery Partner FAQ (insurance, support path) — https://zomatodeliverypartner.com/faq.html
- Play background location policy — https://support.google.com/googleplay/android-developer/answer/9799150
- Play sensitive permissions — https://support.google.com/googleplay/android-developer/answer/16558241
- Full-screen intent limits (Android 14) — https://source.android.com/docs/core/permissions/fsi-limits , https://support.google.com/googleplay/android-developer/answer/13392821
- Social Security Code gig-worker obligations — https://www.indianhrm.com/guides/gig-workers-social-security-code , https://amlegals.com/platform-economy-under-scrutiny-analysing-social-security-compliance-for-gig-workers-in-india/
- Karnataka Platform-Based Gig Workers Act 2025 — https://prsindia.org/bills/states/the-karnataka-platform-based-gig-workers-social-security-and-welfare-bill-2025
- H3 cell statistics per resolution (areas, edge lengths, 12 pentagons) — https://h3geo.org/docs/core-library/restable/
- Uber on why hexagons and not postal polygons, and surge measured per cell — https://www.uber.com/us/en/blog/h3/
- `gridRing` silently wrong when a ring encircles a pentagon — https://github.com/uber/h3/issues/1241
- H3 v4 API renames (`latLngToCell`, `gridDisk`, `polygonToCells`) and the Emscripten single-bundle build — https://github.com/uber/h3-js , https://www.npmjs.com/package/h3-js
- H3 grid traversal (`gridDisk` vs the unsafe ring) — https://h3geo.org/docs/api/traversal/
- Swiggy's serviceability resolved from an in-memory geohash index *(secondary source, unverified)* — https://www.bnxt.ai/blog/the-ultimate-guide-to-swiggys-real-time-order-allocation-system

---

## 9. Standing blocker the app cannot code around

**Riders sign in by SMS OTP, and no SMS provider is configured**
(`docs/LAUNCH-READINESS.md`). On production today an OTP reaches nobody and
`OTP_TEST_PHONES` is empty. Before the first external rider installs the
app, one of these must exist: an SMS provider with **DLT-registered** sender
+ template (MSG91/Twilio India), or WhatsApp Cloud API OTP (the WhatsApp
module exists; needs an approved authentication template). Until then,
internal testers go on `OTP_TEST_PHONES` — **never** add rider numbers
permanently (CLAUDE.md M18: that list is an auth bypass).

---

## 10. Milestone briefs (for the building agents)

Every brief assumes the builder has read `CLAUDE.md`, this file, and — for
`rider/` — `docs/APP.md` §6–7. Build exactly the brief; do not start the
next milestone. Report back: files changed, decisions needing confirmation,
test output verbatim.

### Cross-cutting rules (all milestones)

- **Money is `Decimal` in Postgres and integer paise or `Prisma.Decimal` in
  code.** Never JS float arithmetic on rupees.
- **Aggregates are computed from rows** (cash balance, delivered count,
  earnings). Never increment a column and trust it.
- **No clock reads inside pure functions** (`dispatch.ts`, `rider-pay.ts`,
  `cash-limit.ts` take `now`). CLAUDE.md M12 rule.
- **Every state transition is one guarded `updateMany where status = from`**
  and checks `count === 1`, so two taps / two riders cannot both win.
- **A refusal carries a sentence** saying what to do next (400/409 with a
  message the app shows verbatim). Never a bare 403 for a business rule.
- **No `catch { return undefined }` on a write**, server or app (M36 rule).
- **Addresses:** a rider sees the pickup address and buyer address/phone
  **only** for a job they hold in `accepted | at_pickup` (pickup) and
  `picked_up | at_drop` (drop). History responses carry area labels only.
  Add a structural spec, `test/unit/rider-address-privacy.spec.ts`, that
  fails if `rider-jobs.mapper.ts` reads `pickup*` outside the active-job
  mapper. Update CLAUDE.md's M36b paragraph: **three** surfaces now.
- **Audit** every admin write in `AdminAuditLog` (existing service).
- Docs upkeep per CLAUDE.md table: `docs/API.md`, `docs/DATA-MODEL.md`,
  `CHANGELOG.md` entry per milestone, `docs/TESTING.md` for anything
  clickable.

### R1 — Riders exist (server)

**Schema** (one migration, `prisma/migrations/2026091412xxxx_rider_fleet`):
everything in §3, all enums, **including R2/R3 tables** so the model lands
once. Generate SQL with `prisma migrate diff --from-migrations
./prisma/migrations --to-schema-datamodel ./prisma/schema.prisma
--shadow-database-url <scratch db> --script` against a **scratch** database
(`createdb hk_scratch_rider`) — the local dev DB has diverged from
migrations (memory: local-dev-db-lineage). Add `AdminScope.riders`; the
migration must **backfill every existing admin with `riders`** (M47 rule:
empty means nothing, and existing full admins must not lose the section).

Field details for `Rider` (all nullable until submit unless noted):
`fullName, dateOfBirth (Date), gender?, email?, homeLine1, homeLine2?,
homeCity, homePincode, languages String[], emergencyName, emergencyRelation,
emergencyPhone, vehicleType, vehicleNumber?, dlNumber?, dlExpiry?,
aadhaarLast4 (Char(4)), panNumber?, bankAccountName?, bankAccountNumber?,
bankIfsc?, upiId?, tshirtSize?, homeZoneId?, status (default applied),
statusNote?, submittedAt?, approvedAt?, approvedById?, cashLimit Decimal
default 1500, settlementMode default deduct_from_payout, isOnline default
false, onlineSince?, lastLat?, lastLng?, lastLocationAt?,
agreementVersion?, agreementAcceptedAt?, privacyVersion?,
privacyAcceptedAt?, locationConsentAt?, bgvConsentAt?,
deletionRequestedAt?, govRegisteredAt?, exitedAt?`.

**Enrolment** — `src/rider/rider-enrolment.controller.ts`,
`POST /rider-enrolment` with `@Roles('consumer', 'rider')`: creates the
`Rider` row for the caller, flips `User.role` consumer → rider, returns a
**fresh token pair** (role is a JWT claim; reuse `AuthService`'s signer via
a new public method). Idempotent for an existing rider. A `seller` or
`admin` account gets **409** "This number already has a HomeKrafter/admin
account — use a different number to ride." Allowlist this file in
`rbac-structure.spec.ts` with that reason; add a new assertion that every
other `src/rider/*.controller.ts` has `@Roles('rider')` at the class.

**Onboarding API** (`rider.controller.ts`, `@Roles('rider')`): `GET
/rider/me`, `PUT /rider/me/application` (partial; DTO validation: 18+ from
DOB, 6-digit pincode, Indian mobile for emergency ≠ own phone, vehicle
number `^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$` after uppercase/strip spaces, PAN
`^[A-Z]{5}\d{4}[A-Z]$`, IFSC `^[A-Z]{4}0[A-Z0-9]{6}$`, Aadhaar **exactly 4
digits** — reject 12-digit input with "Only the last 4 digits"; editable
only while `applied | rejected`), `POST /rider/me/consents`, `POST
/rider/me/submit` (validates completeness **and** required documents per
vehicle type: all need selfie, aadhaar_front, aadhaar_back, pan,
bank_proof; motor vehicles also dl_front, dl_back, vehicle_rc,
vehicle_insurance, vehicle_photo; `ev_bike` under 250 W needs no DL/RC —
treat `ev_bike` like bicycle and say so in a comment; returns a list of
missing items as a 400 body `{ message, missing: string[] }`), `GET
/rider/zones`.

**Private documents** — `src/rider/rider-documents.service.ts`: `POST
/rider/documents/:kind` multipart, reuse `sniffImage` + `processImage`
from uploads (same EXIF strip), write to `RIDER_KYC_DIR` (config, default
`/var/lib/homekrafted/private/rider-kyc`, dev default `./.private/rider-kyc`
gitignored) at `<riderId>/<kind>-<uuid>.webp`; upsert `RiderDocument`
(re-upload resets to `pending`, deletes the old file). **No URL is ever
returned** — only `{ kind, status, uploadedAt }`. Path built from ids only.

**Zones** — `src/admin/riders/zones.controller.ts` (`@Roles('admin')`,
`@RequireAdminScope('riders')`): list/create/update (radius 3–10, lat
29–32, lng 75–78 for now with a comment that it is a tricity sanity
bound). Seed script `prisma/seed-rider-zones.ts` (additive, idempotent by
name): Chandigarh Central (Sector 17), Chandigarh South (Sector 43),
Manimajra, Mohali (Phase 7), Kharar, Panchkula (Sector 9), Zirakpur (VIP
Road) — coordinates from `server/src/common/geo.ts` `TRICITY_AREAS`, 6 km.
Pure `zoneFor(point, zones)` in `src/rider/zones.ts` → nearest zone whose
circle contains the point, else null.

**Admin review** — `src/admin/riders/riders.controller.ts`: `GET
/admin/riders?status&zoneId&page` (default filter `under_review`, counts
summary from server), `GET /admin/riders/:id` (all fields; bank account
masked to last 4 unless `?reveal=bank` which is audited), `GET
/admin/riders/:id/documents/:kind/file` (streams the webp,
`Cache-Control: no-store`, audited `rider.document_view`), `PATCH
/admin/riders/:id/documents/:kind` `{ status, note }` (reject requires
note), `POST /admin/riders/:id/approve` (requires all required docs
approved; sets `approvedAt/ById`), `POST .../reject` `{ reason }`, `POST
.../suspend` `{ reason }` (also forces offline), `POST .../reinstate`,
`PATCH .../cash-limit` `{ amount }` (0–20000). Rider is notified of
approve/reject/doc-reject through `NotificationsDeliveryService`
(`account` category), reason verbatim.

**Tests:** unit — validators, `zoneFor`, required-docs-by-vehicle, rbac
structure; e2e (`test/e2e/rider-onboarding.e2e-spec.ts`) — consumer enrols
→ token role rider → fills application → uploads docs (tiny fixture
image) → submit refused with missing list → complete → submit → admin
approves docs → approve; seller enrol → 409; rider cannot fetch document
file; admin without `riders` scope → 403; no response body anywhere
contains a document path.

**DoD:** `npm run typecheck && npm run lint:check && npm test` green;
e2e for rider specs green against a scratch `TEST_DATABASE_URL`;
`prisma:check-drift` clean; docs updated; `.private/` gitignored.

### R2 — Deliveries move (server)

**Pure modules** (unit-tested with hand-computed numbers):
- `rider-pay.ts`: `payFor({ distanceKm, waitMinutes, settings })` →
  `{ basePay, distancePay, waitPay, totalPay }` in paise. Defaults from
  `PlatformSetting` keys `rider.basePay`=2500, `rider.perKm`=600,
  `rider.freeKm`=2, `rider.waitPerMin`=100, `rider.freeWaitMin`=10.
  Distance billed in whole 0.1 km, rounded half-up.
- `dispatch.ts`: `rankCandidates({ job, riders, now, settings })` → eligible
  = approved, online, `lastLocationAt` within 120 s, no active job, not
  previously offered this job, and (if `codAmount > 0`) `cashBalance +
  codAmount <= cashLimit`; within the job's zone circle **or** home zone =
  job zone; sorted by straight-line distance to pickup, ties by fewest
  deliveries today (spread the work).
- `geofence.ts`: `withinMetres(a, b, m)`; `rider.arriveRadiusM` = 300.

**Job creation** — `DeliveryJobsService.createForOrder(orderId, vendorId,
{ actor })`: snapshot pickup coords from `Vendor.lat/lng` (**precise**,
server-side only), drop coords from `Address.lat/lng` (if null → 400 "This
address has no map pin; ask the buyer to pin it or deliver by hand"),
`zoneId = zoneFor(pickup)`, `distanceKm` haversine × 1.3 road factor
(comment: straight-line undercounts city roads; replace with a routing API
later), `codAmount` = order total − walletApplied when `paymentMethod ===
cod` (split per vendor by that vendor's line subtotal share, rounded to
the rupee, last vendor takes the remainder), `deliveryOtp` = 4 random
digits (crypto), `jobNumber` `HKD-<yymmdd>-<base36>`. Idempotent on the
unique key. Admin route `POST /admin/deliveries { orderId, vendorId }`
(scope `orders`). **Not** wired to seller "packed" yet — that is W1.

**Dispatcher** — `DispatchService` with a `setInterval` tick every 5 s
(disabled when `RIDER_DISPATCH_ENABLED !== 'true'`, like Shadowfax; e2e
calls `tick(now)` directly): expire offers past `expiresAt` (→ `expired`,
job back to `unassigned`), then for each `unassigned` job create an offer
for the top candidate with `expiresAt = now + rider.offerTimeoutSec (45)`.
A job with no candidate for `rider.unassignedAlertMin` (10) raises an admin
notification once. Offer accept: guarded update offer `offered →
accepted` **and** job `offered → accepted` with `riderId` in one
transaction; decline → `declined`, job `unassigned`, next tick re-offers.

**Rider job routes** (§4): each transition checks ownership, from-state,
geofence where noted (refusal names the distance: "You are 1.2 km from the
kitchen — tap Arrived when you are there"), required proof present
(`pickup_rider` before `picked-up`, `drop` before `deliver`,
`failed_attempt` before `fail`). `deliver` compares OTP in constant time;
5 wrong attempts lock the job to support (`failureReason`). Proof photos
use the **public** upload pipeline under a new purpose `delivery` (they are
shown to buyer/chef/admin in disputes) — add to both purpose lists.
`picked-up` → `Order.status` `shipped` (only when every job of the order
is at least picked up), `deliver` → `delivered` + `deliveredAt` (only when
every job delivered) — always via `OrderNotificationsService`, `void`ed.
Reuse the mixed-basket lesson: an order line not covered by any job
blocks the order status change, same as `reconcileOrderStatus`.

**Location** — `POST /rider/duty` (going online requires approved, no
open cash block on *all* orders — COD block only filters offers — and a
fix; going offline refused while holding a job), `POST /rider/location`
(≤ 50 pings, drop points older than 10 min or with accuracy > 100 m,
update `lastLat/lng/At` from the newest). Pings older than 30 days are
purged by `RiderLocationRetentionService` on its own hourly timer (R4; this
line said "on the dispatcher's interval", which meant never while
`RIDER_DISPATCH_ENABLED` was off).

**Seller + buyer** — `POST /seller/deliveries/:jobId/handover-photo`
(seller owns vendor, job in `at_pickup | accepted`), `GET
/seller/orders/:id/delivery` (rider first name, status, vehicle type — no
rider phone). Buyer `GET /orders/:id` gains `delivery: { status,
riderFirstName, otp }` where otp is shown only before delivered.

**Admin** — `GET /admin/deliveries?status`, `GET /admin/deliveries/:id`
(proofs, offer history, pings for the job), `POST .../reassign {
riderId? }` (withdraws live offer / removes rider, back to unassigned or
direct-assigns), `POST .../cancel { reason }`, `POST .../override-deliver
{ reason, cashCollected? }` (required on a cash job a rider holds; `true` writes
the `cod_collected` entry in the flip's transaction).

**Tests:** unit — pay table (e.g. 5.34 km, 13 min wait = 2500 + 3.3×600
rounded + 3×100 = 4780 paise), ranking, geofence, otp lockout; e2e — full
happy path COD order: create job → tick → offer to nearest of two riders →
decline → tick → second rider → accept → arrive too far refused → arrive →
picked-up refused without photo → photo → picked up (order shipped) →
deliver wrong otp → right otp → order delivered, `RiderCashEntry
cod_collected` written, pay computed; two concurrent accepts → one wins;
history response contains no pickup line.

### R3 — Cash and payouts (server)

- `cash-ledger.ts` pure: `balanceOf(entries)`, `isCodBlocked(balance,
  limit)`. Sign convention: `cod_collected` positive (rider owes us),
  `deposit` and `payout_deduction` negative, `adjustment` either.
- `POST /rider/cash/deposits { amount, utr }` — UTR 12 digits (UPI RRN),
  unique; amount ≤ balance; creates `pending` deposit **without** a ledger
  entry. Admin `GET /admin/rider-deposits?status`, `POST .../:id/verify`
  (writes `deposit` entry in the same transaction), `POST .../:id/reject {
  reason }`. Scope `finance`. Idempotency key on verify.
- `GET /rider/cash` → `{ balance, limit, codBlocked, pendingDeposits,
  entries(page), companyUpiId }` (`rider.companyUpiId` setting; null → the
  app hides the pay button and says "Ask support how to deposit").
- `PUT /rider/settlement-mode`.
- Payouts: `POST /admin/rider-payouts/generate { periodStart, periodEnd }`
  (scope `finance`, idempotent per rider+period) → per approved rider:
  earnings = Σ `totalPay` of jobs delivered in period; deduction =
  `deduct_from_payout` ? min(balance, earnings) : min(balance of entries
  older than 7 days, earnings); writes `payout_deduction` entry +
  `RiderPayout` in one transaction; skips zero rows. `POST .../:id/pay {
  reference }`, `POST .../:id/reject { reason }` (reverses the deduction
  entry with an `adjustment`). Rider `GET /rider/earnings?from&to`.
- **Tests:** ledger math, generate twice = one payout, deduction capped at
  earnings, reject restores balance, blocked rider receives prepaid offers
  but not COD offers (e2e through `tick`).

### R4 — Safety, support, compliance (server + web)

- `POST /rider/sos` → `RiderSosEvent` + admin notification (all admins
  with `support` scope, every channel) + response includes emergency
  contact phone for the app to dial. Admin SOS queue acknowledge/resolve.
- Support: add `SupportTicket.category String?` (migration) and allow
  riders on existing `/support` routes; rider categories enumerated in DTO.
- `POST /rider/me/deletion-request` (sets `deletionRequestedAt`, forces
  offline, refused while cash balance > 0 with the amount in the sentence);
  `GET /rider/me/export` (JSON of their own data, no other person's data).
- `GET /admin/riders/export/gig-registry?from&to` CSV of onboard (approvedAt)
  and exit (`exitedAt`/deactivation) events with name, DOB, gender, phone,
  Aadhaar last 4, vehicle, zone — the fields the government portal asks for
  (mark the column set as "verify against the portal's upload template").
- Web: `client/app/rider/terms/page.tsx` and `client/app/rider/privacy/page.tsx`
  (public, in sitemap, `pageMetadata`), drafted from §7 with a visible
  version + effective date, and a banner comment in source "Draft — requires
  legal review before public launch" (not visible to users). Versions
  exported as constants the server's consent DTO validates against
  (`RIDER_AGREEMENT_VERSION`, `RIDER_PRIVACY_VERSION`, mirrored in server
  config). Also `client/app/rider/page.tsx` — a "Ride with Homekrafted"
  recruitment page with the Play Store link placeholder.
- Admin web screens (portal kit, CLAUDE.md "The portal kit"): Riders queue +
  detail with document viewer, Zones, Deliveries, Deposits, Rider payouts,
  SOS. Add `riders` to `AdminShell` nav with the scope map.

### R4 — as built (2026-09-25)

**Built: server, web and app, plus two contract harnesses. Not deployed.**
One migration, `20260925100000_rider_safety_support` — additive
(`RiderSosEvent` gains `acknowledgedAt`, `acknowledgedById` and one FK, its
`lat`/`lng` become nullable; `SupportTicket` gains a nullable `category`),
nothing backfilled. The deploy checklist and env vars are `docs/DEPLOY.md`
"R4 ships with"; the routes are `docs/API.md`; how it is proved is
`docs/TESTS.md` "The rider fleet"; the tester click paths are
`docs/TESTING.md` "The rider fleet (R4)"; the app's half, with its rules, is
`rider/README.md`. The brief above is what was asked for. This is what exists.

**Server**

- **`GET /rider/legal`** — the versions in force (`2026-09-25.1` for both at
  the time of writing), `effectiveDate`, the two document URLs (absolute,
  built from the server's `siteUrl` so a staging box never links production),
  `supportPhone` (`null` until `rider.supportPhone` is set) and
  `emergencyPhone` (`112` until `rider.emergencyPhone` is). Open to a rider in
  any status. `POST /rider/me/consents` refuses a version that is not current
  with a sentence saying what to do and **records nothing**; there is no
  re-consent flow, so an older accepted version stays as recorded and only a
  new acceptance is held to the current one. The constants live in
  `server/src/rider/legal-versions.ts` and `client/lib/rider-legal/versions.ts`
  and a spec holds the two equal; the app carries none (§10 rules below).
- **`POST /rider/sos`** — a safety report is **never refused over an optional
  field and never checks the rider's status**, so an applicant, a rejected
  rider and a deactivated one can all raise it. An unusable position (`0,0`,
  out of range, half a pair) or a `jobId` that is not the rider's is *dropped*,
  not refused; with no position the newest ping from the last fifteen minutes
  stands in, and if there is none the alert says so and stores `null`, never
  `0,0`. Answers 201 with the numbers to dial (the rider's own emergency
  contact, else `112`) and `duplicate`. A second press while the rider's
  earlier alert is still `open` and under **ten minutes** old is the same
  emergency (the position is refreshed, nobody is paged twice); an
  acknowledged alert never absorbs a press. A repeat press at least fifteen
  seconds after a first press that **reached nobody** re-runs the
  notification. **Recipients are admins holding the `riders` scope** — the
  brief said `support` (§8 item 13) — in their inbox and on email, SMS and
  WhatsApp wherever they have the contact detail; a failing provider is logged
  and never fails the alert; the rider's free text goes through as one plain
  line. Throttled to five presses a minute **per verified rider**, on top of
  the per-IP limit, never in place of it.
- **The admin SOS queue** — `GET /admin/sos` (opens on `open`, counts that do
  not move with the filter, open first then newest, paged), `POST
  /admin/sos/:id/acknowledge` and `/resolve` (a note is required; one of two
  simultaneous acknowledgements wins; a second is a 409 naming the first
  admin). Scope `riders`.
- **Support tickets** — the existing routes plus `category` (`payout ·
  cash_deposit · order_problem · app_problem · safety_accident ·
  account_documents · other`). It is optional and applies to riders only.
- **`POST /rider/me/deletion-request`** (+ `/cancel`) — sets
  `deletionRequestedAt`, takes the rider **offline**, withdraws offers they had
  not answered and puts that job back on the queue. It is **refused, all
  clauses at once and with the amounts in rupees**, while a cash balance is
  owed (or is in credit), a delivery is in flight, a deposit awaits
  verification or a payout is pending — the brief named only the first.
  Idempotent (the first timestamp is kept). While it stands the server
  **refuses to put the rider back on duty and to accept an offer**, and
  dispatch skips them. It can be cancelled until an admin closes the account,
  then it is a 409. Asking and cancelling share **six an hour** per rider; the
  admins are told once a day per rider, however often it is asked; the
  rider's own words are cleaned to one plain line first. It is a request, not
  an act.
- **`GET /rider/me/export`** — the rider's own data as `no-store` JSON: three an
  hour per rider. It carries no storage key, buyer detail, pickup address,
  delivery code, admin id or note, or other rider's row; the ping trail is a
  count and a span, never the points; a proof is a fact (which delivery,
  which stage, when), never the file; the Aadhaar is its last four digits. It
  says inside the file what it does not contain and how to ask for it. Pinned by
  `rider-export-privacy.spec.ts`.
- **`POST /admin/riders/:id/deactivate`** — `approved | suspended →
  deactivated`, `exitedAt` stamped (the registry's exit date), offline,
  unanswered offers withdrawn, **every refresh token revoked**, reason required
  and sent to the rider word for word, audited. Also accepted for a rider in
  **any** status who has asked to leave (no exit date if they were never
  approved). **Refused with a 409 naming the job while a delivery is in
  flight**, and then nothing has changed. It **deletes and anonymises
  nothing**. `POST /admin/riders/:id/gov-registered` stamps the date once,
  audited, refuses a never-approved rider, and is allowed after deactivation
  (their exit is what is being reported).
- **`GET /admin/riders/export/gig-registry?from&to`** — a CSV attachment, header
  row first: `event_type, event_date, rider_id, full_name, date_of_birth,
  gender, phone, aadhaar_last4, vehicle_type, vehicle_number, zone,
  reported_on`; one row per onboarding (`approvedAt`) and per exit
  (`exitedAt`) in range, dates as whole IST days inclusive, spreadsheet
  formulas neutralised, audited with the range and the row count and **never a
  name, id or phone**. A hand-off file — the operator uploads it and then
  presses "Mark as reported". **The column set is unverified** (§8 item 21).
- **Location retention** — `RiderLocationRetentionService` deletes pings older
  than 30 days (`PING_RETENTION_DAYS`), first ten minutes after boot and then
  hourly, **whatever `RIDER_DISPATCH_ENABLED` says**. It is the only automatic
  deletion in the fleet.
- **Console round 2** — the queue and lists carry the server's own summary
  counts; riders search by name, phone or id (a search spans every status);
  `GET /admin/riders/:id` sums what the rider owes from the ledger; deposits
  and payouts filter `pending | verified/paid | rejected | all`, and each row
  says which rider it is for. **Payout generation** counts only **finished IST
  days** (the end date must be before today — the same days the rider's own
  Earnings screen counts), covers every rider who has ridden (approved,
  suspended or deactivated — the brief said "approved"), skips a rider with a
  payout for exactly that period or a pending/paid one that overlaps
  (`already_generated`, `overlaps_existing`, each named in the response), and a
  payout whose net is zero can be recorded without a reference. **Deliveries**:
  four tabs that partition every job (`needs_hand`, `active`, `delivered`,
  `cancelled` — `returned` counts as cancelled, a code-locked `at_drop` job as
  needs-a-hand); create by **order number** (`orderNumber` *or* `orderId`,
  never both; `vendorId` only when the order has several kitchens; live orders
  only); reassign vets the target first and moves the job and its offer
  together; **reading a live job's detail writes a `delivery.otp_view` audit
  row** — the code is the buyer's proof. The three contact settings
  (`rider.supportPhone`, `rider.emergencyPhone`, `rider.companyUpiId`) are on
  `/admin/settings` (scope rules in `docs/DEPLOY.md`). The dashboard carries
  riders under review, open SOS alerts and pending deposits.

**Web**

- **The Fleet group in the admin nav** — Riders, Rider deliveries, Zones, SOS
  alerts, Rider deposits, Rider payouts. Deposits and payouts are scope
  `finance`; the rest `riders`. Every screen needs the live API and says so in
  mock mode.
- **`/rider`, `/rider/terms`, `/rider/privacy`** — public, indexable, in both
  sitemaps, on the ordinary shopper chrome (`/rider` is not a portal prefix; a
  path under `/seller` would have lost the header and footer). Our own drafts, held as
  data in `client/lib/rider-legal/`, **not** among the client's sixteen
  reviewed policies. `LocationPrompt` is suppressed on them. Each prints
  "Version X · Effective <date>" and, while `lib/legal.ts` still holds a
  placeholder, the "not published yet" banner naming what is missing.
  `rider-legal.spec.ts` keeps them from saying what the product does not do:
  one retention period, 30 days, read off `PING_RETENTION_DAYS`; proofs kept "as
  long as needed", no period; Aadhaar last four digits kept and the photo **not**
  claimed masked; no earnings figure, approval time, insurance claim or store URL.

**App** (`rider/`, detail in `rider/README.md`)

- **Consent versions come from `GET /rider/legal`**; until it answers every
  box is disabled and unchecked, a failed read is a Notice with Try again, and
  a rider who accepted an older version starts unticked. No version constant and
  no hardcoded document URL remain in the app.
- **One `SosButton`** on the job screen and on Home while online — an inline
  two-step, a quick position fix capped at 2 s, the send capped at 10 s, **Call
  112 on screen while it sends**, and three outcomes: sent, already sent,
  **"Your alert was NOT sent"** with Call 112 and Try again. A 429 reads as a
  failed send. 112 is a constant in the app.
- **Support tickets** with the seven categories, opened pre-chosen from Cash,
  Earnings and the SOS follow-up.
- **Your data** — a copy (JSON through the phone's own `Share` sheet: no file, no
  new native module) and the deletion request with its two-step, the server's
  refusal shown verbatim, "Requested on …" and Cancel request.
- **A closed account** (`deactivated` or `exitedAt`) lands on its own screen, not
  the "paused" copy. Home re-reads the rider on foreground and every 60 s so a
  deactivation reaches an open app, stops the location service, and follows the
  server's own "on duty" rule (online **and** approved **and** no deletion
  request). The status screen also stops a foreground service the OS kept alive
  across an app kill for a rider who is not on duty (`useStopStrayTracking`).
  With a deletion request open Home disables Go online up front.
- **The Aadhaar photo tile says "Cover the first 8 digits of your Aadhaar
  number before you take the photo"**, in en, hi and pa.

**What R4 closed of the R5c gap list** (`rider/README.md`, "Known gaps"): the SOS
route (the button had nothing to call); the placeholder consent version
`draft-2026-09-14` the app posted as a real acceptance; the missing support
ticket screens; the "coming soon" download-my-data and delete-account panels;
and the placeholder support number. What R5c left and R4 did not touch — no
offline queue for transitions (on purpose), proof-photo state tracked locally,
scaffold brand assets, the `@types/jest` pin — is still in that list.

**Rules the two contract harnesses add** (`docs/TESTS.md`)

- **A change to an `api` function needs a story step**, or `npm run contract` /
  `contract:admin` fails: each derives every route and function its modules
  can call and demands the story reach it.
- **Shapes are typed against the app's own types** (`Check<RiderMe>`, the
  client's `rider-{admin,fleet,money}` types): a type that moves stops the
  checker compiling, a payload that moves fails it at run time. `optional` means
  the key may be missing and `null` is a disagreement.
- **A client validator is looser than the server's, never stricter.** The
  rider run probes every phone form against the server; its `KNOWN_STRICTER`
  registry is empty and a new case fails the run.
- **A run leaves zero rows behind** — cleanup walks the foreign keys and a
  row-count comparison fails the run on anything it did not know about.
- **The app carries no legal-version literal**; a parity spec fails if one
  appears, or if the server and client constants disagree.

**Naming note — `/admin/zones` is the page, `/admin/riders/zones` is the API.**
The plan text said `/admin/deliveries/zones` for the admin page (§3a, R7); that is
corrected above. The web page is `/admin/zones` (a nested path would light "Rider deliveries" and "Zones"
together, because the nav highlights by prefix); `GET/POST/PATCH
/admin/riders/zones` is the API. Other Fleet pages share their name with their
API prefix (`/admin/deliveries`, `/admin/rider-deposits`, `/admin/rider-payouts`,
`/admin/sos`).

**Known gaps after R4** — the owner-facing ones are §8 items 13–23. In addition:

- **The deletion-requested view and count include already-deactivated
  riders** — the request stamp survives deactivation.
- **The delivery page lists proof photos and does not show them** ("Proof
  photos are not viewable here yet"), although the API returns their URLs.
- **A 429 on SOS reads as "NOT sent" in the app**, which is the safe direction
  and can be wrong.
- **A very large export may not open in the Share sheet** (`Share.share` rides
  an Android intent); the fix is a file plus a sharing module, which the
  native-module ledger does not have.
- **The Hindi and Punjabi wording is a working translation** (`rider/README.md`
  says so of the Aadhaar line; no doc records a review of the rest), and most of
  the Support and Your data strings have no Punjabi at all — they fall back to
  English.
- **One `govRegisteredAt` covers both registry events.** The file has an
  onboarding row and an exit row, but the stamp is a single date, pressed once
  (a second press is a 409), and both rows print it as `reported_on`. Once
  onboarding is recorded, an exit cannot be. The panel also offers "Mark
  reported" only for an **approved** rider, so a suspended or deactivated
  rider cannot be marked from the screen at all — although the server allows
  it for anyone who was ever approved (its test names the exit as the reason).
- **The legal wording changed after the version strings were set**; both are
  still `2026-09-25.1`. Nothing is lost while no rider has accepted them — bump
  both, in the same commit, before the first rider does.
- **Play developer account, Firebase/FCM, call masking and a live UPI deposit
  are R6**, not built.

### R5 — The rider app (`rider/`)

Built against the §4 contract. Split into three sub-briefs so each is
reviewable:

**R5a — Shell, auth, onboarding.** `npx create-expo-app rider --template
blank-typescript` then match `mobile/`'s SDK 57 versions exactly
(`npx expo install`). `app.json`: name "Homekrafted Rider", package
`in.homekrafted.rider`, scheme `hkrider`, orientation portrait, permissions
`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`,
`ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE`,
`FOREGROUND_SERVICE_LOCATION`, `CAMERA`, `POST_NOTIFICATIONS`,
`WAKE_LOCK`; `blockedPermissions` for `READ_MEDIA_IMAGES`,
`READ_EXTERNAL_STORAGE`, `RECORD_AUDIO` (camera-only proofs; smaller Play
declaration). `expo-location` plugin with `isAndroidBackgroundLocationEnabled`
and `isAndroidForegroundServiceEnabled`. `eas.json` with `development`,
`preview` (APK, internal) and `production` (AAB) profiles, API URL env.
Theme: generate from `client/styles/tokens.css` + `tokens.extend.css` the
way `mobile/scripts/generate-theme.mjs` does (copy the script, point it at
`rider/src/theme`). Fonts: Fraunces for display, Hanken Grotesk body (it was IBM Plex Sans
until 2026-09-16).
`src/api/http.ts`: fetch wrapper, bearer from SecureStore, refresh on 401
once, `ApiError { status, message, body }`, **network failure is not a
sign-out** (CLAUDE.md 2026-09-06 rule), 15 s timeout. `src/i18n`: tiny
key → { en, hi, pa } table + `useT()`, language persisted; ship en + hi
complete, pa for onboarding + job flow at minimum, English fallback.
Screens: language → phone → OTP → enrol (`POST /rider-enrolment`, store
new tokens) → onboarding steps (§2.1), each a screen saving with `PUT
/rider/me/application` so a rider can quit and resume; document capture
screen with a guide overlay per kind (frame the card, no glare), camera via
`ImagePicker.launchCameraAsync({ quality: 0.8 })` then
`ImageManipulator` resize longest edge 1600 → upload multipart; review
screen listing missing items from the server's 400; status screen (under
review / rejected with reason and "fix" buttons). Components: `Screen`,
`Text`, `Button` (56 px, primary/secondary/danger), `Field` (18 px input,
label above, error below), `StepHeader` (step x of y), `Notice`,
`PhotoTile`. Tests (jest-expo): validators, http refresh-once, i18n
fallback, onboarding resumes at the first incomplete step.

**R5b — Duty, offers, job flow.** Home tab (duty toggle, today's pay +
jobs, cash card, zone). Background location: `src/location/task.ts`
registers `TaskManager.defineTask` at module scope in the entry file;
`startLocationUpdatesAsync` with `accuracy: High`, `timeInterval: 10000`,
`distanceInterval: 25`, `foregroundService: { notificationTitle: "You're
online", notificationBody: "Homekrafted Rider is using your location to
send you nearby orders", killServiceOnDestroy: false }`; queue pings in
AsyncStorage and flush in batches ≤ 50; stop on offline. **Prominent
disclosure screen** before requesting background permission — full-screen,
states exactly what is collected, when (only while online or on a job), why
(nearby orders, arrival checks, customer ETA, safety), and that it stops
when offline; buttons "Continue" / "Not now". Permission health check
(location always, notifications, battery optimisation via
`IntentLauncher` to `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` settings).
Offers: while online poll `/rider/offers/current` every 5 s (React Query,
`refetchIntervalInBackground: true`), full-screen modal with countdown
ring, pickup/drop areas and distances, pay, COD badge, Accept (big) /
Decline; play a looping ring (`expo-audio`, bundled asset) and vibrate
until answered/expired. Job screen `app/job/[id].tsx`: a vertical stepper
driven by `job.status`; each step one primary action; "Navigate" opens
`google.navigation:q=lat,lng` falling back to a geo URL; "Call" `tel:`;
camera steps; OTP entry (4 large boxes, numeric keyboard); COD confirm
("I have collected ₹640 in cash" checkbox); can't-deliver flow with a 10
min timer shown after the first call attempt; SOS button pinned top-right.
`expo-keep-awake` during a job. Offline queue for transitions is **not**
built — if a request fails the button shows the server/network sentence
and a retry (a queued "delivered" that lands an hour later is worse).

**R5c — Money, account, help.** Earnings tab (today/week segmented, per-job
rows with pay breakdown, payouts with UTR). Cash tab (balance vs limit
bar, blocked banner, deposit sheet: amount, company UPI ID with copy +
`upi://pay?pa=…&pn=Homekrafted&am=…&cu=INR&tn=Cash%20deposit` intent, UTR
entry; pending deposits; ledger list; settlement mode toggle with an
explanation of each). Account tab: profile, digital ID card (photo = selfie
is **not** returned by API — show name, rider ID, zone, vehicle, status,
QR of rider ID), documents (status per kind, re-upload), vehicle, bank/UPI
(masked), zone change request (support ticket), language, notification
sound test, permission health, help (FAQ + tickets + call support), legal
(open `https://homekrafted.in/rider/terms` and `/privacy` in an in-app
browser), download my data, delete account, logout.

**R5 DoD:** `npm run typecheck && npm run lint && npm test` green; `npx
expo-doctor` clean; `eas build -p android --profile preview` config valid
(`npx expo prebuild -p android --no-install` succeeds and the generated
manifest contains the foreground service type `location`); screenshots of
every screen from an Android emulator against a local server with
`RIDER_DISPATCH_ENABLED=true`; `docs/APP.md` gains a short "`rider/` is a
second app" section and `docs/RIDER-APP.md` a run guide.

### R6 — Production readiness

FCM via `expo-notifications` (data message `offer`, Android channel
`offers` importance MAX with custom sound; server `PushService` using
`firebase-admin`, env-gated like every provider — no key = logged stub);
store `RiderDevice { riderId, expoPushToken|fcmToken, platform,
lastSeenAt }`. Call masking provider (env-gated). Razorpay UPI deposit
(`RazorpayOrderPurpose.rider_deposit`, webhook writes the `deposit` entry).
Play Store: listing copy with the location sentence, data-safety answers
(precise location, photos, name, phone, financial info, government ID —
collected, not shared except as §7), background-location declaration with
a 30 s video of disclosure → online → offer, content rating, target API per
current Play requirement, closed testing track.

### W1 — Website quick delivery (after R6)

Checkout offers "Quick delivery by a Homekrafted rider" for food lines when
kitchen pin and buyer pin are in an active zone and within the kitchen's
radius; COD for those orders up to `rider.codOrderCap` (placeholder ₹1,500);
seller "packed" creates the job automatically; order page shows rider
status and the delivery OTP; seller portal gets the handover photo button.
Courier (gifts) path unchanged.

### R7 — H3 zones (server + admin web)

Read §3a first; it is the design and the reasoning, and every rule in its
"easy to undo by accident" list is a requirement. Scope is the geometry
underneath zones — **no pay, cash, app-screen or buyer-side change**.

**Server.**
- `npm i h3-js` in `server/` only. Add `h3-js` to the banned-import list in
  `client/lib/shared-boundary.spec.ts` (with the 464 KB reason, per D17) and
  assert it appears in neither `mobile/package.json` nor `rider/package.json`
  — a spec, not a comment, or the ban is decoration.
- `src/rider/h3.ts`: `ZONE_RESOLUTION = 7`, `DEMAND_RESOLUTION = 9`,
  `zoneCellFor(coords)`, `demandCellFor(coords)`, `neighbourCells(cell,
  rings)`, `cellsForCircle(centre, radiusKm)`. Pure, no clock, no Prisma.
  Wrap every `h3-js` call here so the library has exactly one import site.
- One migration (`prisma migrate diff` against a scratch DB — never
  `migrate dev` on the local `homekrafted` DB, which has diverged):
  `DeliveryZoneCell` with `@@unique([cell])`, plus `Rider.lastCell`,
  `DeliveryJob.pickupCell`/`dropCell`, `RiderLocationPing.cell`. Nothing
  backfilled by the migration itself.
- `zones.ts` gains `zoneForCell(cell, cellMap)` and keeps `zoneFor` until the
  flag is deleted. `DispatchService`: rider eligible when their `lastCell`
  or `homeZoneId` is in the job's zone (**keep both** tests), or within
  `neighbourCells(job.pickupCell, settings.spilloverRings)`; an out-of-zone
  neighbour sorts **after** every in-zone rider — extend `rankCandidates`
  with a boolean `inZone` as the first sort key, ahead of distance, and pin
  it with a hand-computed unit case.
- New platform settings, through `RiderSettingsService`: `rider.spilloverRings`
  (default **1**), and `RIDER_ZONES_H3` as an **env flag**, not a setting —
  it selects a code path, not a business number.
- Write `lastCell` in the location endpoint, `pickupCell`/`dropCell` in
  `DeliveryJobsService.createForOrder`, `cell` on every accepted ping.
- `prisma/backfill-zone-cells.ts`: derives each zone's cells from its circle,
  prints the set and every contested cell with the winner, `--apply` to
  write. Read-only by default. It is operator-run, like
  `migrate-to-markup-prices.ts`, and its header says so.
- Shadow mode: while `RIDER_ZONES_H3` is off, compute both zone answers per
  tick and `logger.warn` only on disagreement (job id, both zone names).

**Admin web.** `/admin/zones` — the portal kit, a cell editor over
a map: a zone's cells tinted from `cellToBoundary`, unclaimed cells hollow, a
"cells no zone covers" list, click to add/remove, `SaveBar` with
`isDirty`, a 409 rendered as "that cell is already in ‹zone›". Tiles: MapLibre
+ an OSM-policy-compliant source, or a committed static basemap — **decide and
write down which**, and don't add a Google Maps key.

**Tests.** Unit: `zoneCellFor` stability (a known Chandigarh coordinate →
a fixed cell), `cellsForCircle` covering a 6 km circle in the expected ring
count, `zoneForCell` on a hole returning null, the in-zone-before-distance
ranking, spillover with `rings: 0` behaving exactly like today. E2E
(`rider-zones-h3.e2e-spec.ts`): two zones sharing a border, a rider one cell
outside getting the offer only when nobody inside is available; a pickup in an
unclaimed cell still dispatching (fail-open) and appearing in the admin
"uncovered" list; a second zone claiming a held cell → 409 naming the first.
Plus the pentagon check as a **script**, not a test — run `gridDisk` over
every tricity cell once and record in the changelog that no pentagon is
within two rings.

**DoD.** `cd server && npm run typecheck && npm run lint:check && npx jest
test/unit`; the rider e2e specs (onboarding, deliveries, cash, zones) green on
the scratch DB; drift check clean but for the known `Product.allergens` line;
`cd client && npm run build`; docs updated (`docs/API.md`,
`docs/DATA-MODEL.md`, `docs/DEPLOY.md` for `RIDER_ZONES_H3` + the backfill
script, `CHANGELOG.md`, and **`CLAUDE.md`'s Rider fleet section** — D5 is
superseded and the file still says circles). Report: the derived cell set per
seeded zone, every disagreement shadow mode logged, and the map tile decision.

### R7 — as built (2026-09-26)

Server and admin web, one migration, **`RIDER_ZONES_H3` off by default** — circles
decide exactly as before until an operator has derived, reviewed and watched the
cells. Committed, **not deployed**. Verified on a clean checkout of HEAD plus the
commit: server unit 123 suites / 1,264 tests, the full server e2e 62 suites / 968 tests (the rider specs
and `rider-zones-h3` among them), client jest 114 suites / 1,831 tests, and the admin contract
harness 127 tests against the real built server.

**What it is.** A zone is still a named thing a rider picks and a payout reports
against; its geometry is now a set of res-7 H3 hexagons in `DeliveryZoneCell`, with
`cell` **unique across every zone** (a second zone claiming one is a 409 naming the
zone that holds it). `centerLat`/`centerLng`/`radiusKm` stay: where the map opens,
the starter set a new zone is painted from, and the deciding geometry while the flag
is off. `Rider.lastCell`, `DeliveryJob.pickupCell`/`dropCell` (res 7) and
`RiderLocationPing.cell` (res 9, the demand bucket) are **caches** — every reader falls
back to computing the cell from the stored latitude/longitude, so rows from before R7
work with no backfill. The columns are written, and circles-vs-cells compared, **whichever
way the flag is set**.

**Dispatch with the flag on.** A job's zone is the zone holding its pickup cell. A rider
is *in* it when their **home zone** matches **or** their live cell is one of the zone's
(both tests, kept). A rider within `rider.spilloverRings` (default 1, clamped 0–3) cells
of the pickup is *eligible* but sorts after every in-zone rider — `inZone` is
`rankCandidates`' first key, then haversine × `ROAD_FACTOR`, then deliveries today.
Adjacency never becomes an ETA. `rings: 0` is the hard edge, i.e. today's behaviour. A
pickup in a cell **no open zone holds still fails open** (dispatched to everybody) and is
listed on the admin coverage panel. Shadow mode logs `Zone shadow disagreement on job …:
circles say "X", cells say "Y"` once per job per process.

**Decisions, and where the brief was overridden** (`scratchpad` contract, recorded here):
1. **No basemap** — SVG plot over the curated landmarks (owner question 12 stays open).
2. **`h3-js` is server-only, with one import site** (`src/rider/h3.ts`,
   `h3-import-boundary.spec.ts`), banned from `client/lib` and absent from the client,
   rider and mobile manifests (`shared-boundary.spec.ts`). The server sends each hexagon's
   `boundary`; nothing on the web computes one.
3. **Spillover includes the pickup's own cell.** `neighbourCells` excludes it; a rider
   standing on a pickup the job's zone no longer holds (closed, or repainted) must not be
   the one rider a soft edge leaves out.
4. **The PUT guard is distance, not a fixed box:** a cell whose centre is more than 40 km
   from the zone's own centre is a 400, so the same rule works for Ambala as for Mohali.
   The grid is the tricity box ∪ every held cell ∪ each zone's circle + 3 km, so a zone
   outside the box still has unclaimed neighbours to paint.
5. **A closed zone keeps its cells** — they stop matching but stay taken.
6. **No cell id is ever shown to a person.** The editor names a cell by the nearest curated
   landmark ("1.2 km NE of Sector 17, Chandigarh"); refusals name zones, never cells.

**The pentagon check** (`node scripts/verify-h3-grid.mjs`): `PASS — no pentagon within two rings of any of the 149 res-7 cells of the tricity box or the 133 res-9 cells around the seven zone centres; the control (a disk around a real pentagon) comes out at 16 cells, not 19, so the check can fail; the nearest of the 12 res-7 pentagons is 2,956 km from the nearest zone centre.`

**The seeded circles overlap heavily**, so `backfill-zone-cells.ts` is a review, not a
formality: on the seven launch zones it derives 83 cells, 45 of them claimed by more than
one circle (Central and South centres are ~3.2 km apart). The nearer centre wins, then
name ascending, and an open zone beats a closed one; the script prints every contested cell
with its position and both zone names. A res-7 tile is 5.16 km² on average, so once the
contested cells are resolved the seven zones hold 8–16 cells each (not "six to eight" — that
estimate assumed circles that do not overlap) — and the tricity is ~149 cells, not ~60.

**Not built:** drag-paint, bulk clear and a `beforeunload` guard in the editor; a settings
screen for `rider.spilloverRings`; a cell-level heatmap or surge (the demand column is
written, nothing reads it); deleting the circle code path (only once the flag has been on
and boring). `GET /rider/zones` (the app's list) is unchanged.

### R6a — as built (2026-09-26)

Push for riders, the honest-words pass a Play Store review forced, and the Play Store paperwork.
Committed, **not deployed**; one additive migration, `20260926180000_rider_devices` (`RiderDevice`; nothing
backfilled). Verified on a clean checkout of HEAD plus the commit: server unit 126 suites / 1,382 tests, the full server e2e
63 suites / 1,034 tests, client jest 114 suites / 1,879 tests, rider jest 51 suites / 743 tests (`npm run verify`), the admin contract harness 127 tests and the rider
contract harness 85 tests against the real built server, drift check clean, `next build`.
**Real FCM, a real phone and Android's notification dialogs were never exercised** — there is no device,
emulator, Firebase project or service account here. `rider/README.md` "Push (R6a)" says so.

**Push.** `PUT /rider/me/device` registers a token, `POST /rider/me/device/unregister` removes it (a POST
because some clients drop a `DELETE` body); a token held by another rider moves to the caller, a rider holds
at most five (the sixth evicts the oldest `lastSeenAt`). Three triggers, all `void` after the commit, all
swallowing every failure: **`offer`** (`DispatchService.offerNext`), **`job_assigned`** (an admin reassign —
the only way work reaches a rider while `RIDER_DISPATCH_ENABLED` is off) and **`job_cancelled`** (an admin
cancel of a job a rider is carrying). A device row is deleted **only on an answer that names the token**
(`UNREGISTERED`, or a 400 whose field violation is `message.token`) — a bare 404 also looks like a wrong
project id, and treating it as a dead token would wipe every registration on a misconfigured box. A stale
push is skipped (an offer already answered or past `expiresAt`; an assignment or cancellation whose job no
longer belongs to that rider). No `FCM_SERVICE_ACCOUNT_FILE` = a logged `[PUSH STUB …]` and the 5-second poll
carries on; a broken file is one ERROR at boot, then the stub.

**The app.** The `offers` Android channel (importance MAX, the bundled ring), token registration once the
rider is approved and the notification permission is already granted, a per-rider 24-hour de-dupe, re-register
on token rotation, unregister on sign-out (bounded to 3 s, before the session is cleared), a payload router
that treats `data` as untrusted, and foreground behaviour (an `offer` shows nothing and plays nothing — the
modal already rings; the two job types show a banner). Polling is never removed. **Android raw-resource names
allow only `a-z 0-9 _`**, so the channel's ring is `offer_ring.wav` (a second, byte-identical output of
`npm run ring`); `offer-ring.wav` still drives the in-app modal. **A channel's sound and importance are frozen
once created** — to change either, create `offers_v2`. `rider/app.config.js` adds `googleServicesFile` only
when `GOOGLE_SERVICES_JSON` is set, so a missing file cannot break `expo prebuild`.

**What the Play review found, and what was done about it** (`docs/RIDER-PLAY-LISTING.md`, §10):
- The disclosure and the OS permission strings said **"buyers can see your ETA"**. No buyer surface shows an ETA
  or a position. Removed everywhere; the disclosure now says what is collected, when, what for, and **who sees
  it** (staff who dispatch and handle safety alerts — not buyers, not kitchens).
- **No location prompt can precede the disclosure, on any path.** `goOnline()` only reads permissions; the
  disclosure's Continue records acceptance and then asks foreground, then background; the Permissions "Fix"
  button opens the disclosure; `requestForegroundPermission`/`requestBackgroundPermission` refuse to reach the OS
  until an acceptance is on record, and a structural spec fails the build if anything else names them.
- **The notification permission is asked once**, after the first successful Go online, never blocking it.
- **The privacy draft claimed things the product does not do:** the location "recorded with proof photos" (the
  server records none — `DeliveryProof.lat/lng` exist and are never written), location used "to show buyers the
  status", consent withdrawable "at any time" with no control for it. Rewritten; the push token and Firebase are
  now disclosed. Both legal versions were **bumped to `2026-09-26.1`** (effective 2026-09-26): nobody has accepted
  either, so no re-consent is owed, but the rule is to bump when the wording moves.
- **`/rider/delete-account`** now exists — Google requires a web page where a user can ask for deletion. It states
  no timeline, no retention period and no identity check, because none is decided. **Nothing erases anything yet**
  (`deactivate` deletes and anonymises nothing; no runbook executes the promise in privacy §7 and agreement §12) —
  counsel's and the owner's call, and the Play form's "deletion available" is true of the *request* only.
- The under-review screen promised "a couple of days" (the recruitment rule forbids an approval-time promise); the
  data-export copy repeated the false "where each photo was taken". Both reworded. A privacy link now sits on the
  login screen. `SYSTEM_ALERT_WINDOW` is blocked; **`WRITE_EXTERNAL_STORAGE` is deliberately not** —
  `expo-image-picker` requires it to open the camera on Android 9 and below, and every proof photo uses the camera.

**Not built, or open:** an admin reassigning a held job **away** from a rider sends that rider no push (they lose
it silently until the app refetches; a `job_removed` type needs server, app and privacy-text changes); a ringing
offer withdrawn by an admin action is cleared by the poll, not pushed; push text is English only; the Hindi and
Punjabi strings this pass wrote are **unreviewed by a native speaker**; a foreground `job_assigned` rings the
offer ring because every push rides the `offers` channel; the notification permission is asked nowhere but the
first Go online and Account → Permissions; call masking (vendor not chosen) and the Razorpay UPI deposit (another
session has uncommitted edits in `payments/`) are R6b. **Play blockers only the owner can clear:** reviewer access
without SMS (three options in the Play doc §7 — an owner decision), a real store icon (the file is Expo scaffold
art), the developer account and name, the Firebase project, signing keys, the lawyer's review, a working SMS.
