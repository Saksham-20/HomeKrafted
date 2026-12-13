# Changelog

## 2026-12-13 (bring a maker) — HomeKrafters invite makers, Maker of the week, a Monday email

No cash (owner). Migration `20261213220000_bring_a_maker` (additive).
- **Invites:** `/sell?invite=CODE` (the HomeKrafter's `User.referralCode`)
  → `SellerApplication.invitedByCode` → `Seller.invitedBySellerId` at
  approval. Portal **Invite a maker** (`/seller/invite`, `GET /seller/invites`)
  with a WhatsApp share. `MakerInvitesModule` (own module: featuring is admin-only, never in `seller/`); `MakerInvitesService` (hourly): at 5 live listings
  both shops get 7 free featured days (shared `catalog/featured-placement.ts`,
  now also used by paid placements); 3 live friends → `communityMakerSince`
  and a "Community maker" achievement.
- **Maker of the week:** setting `makerOfTheWeek` (`common/maker-of-week.ts`),
  admin `/admin/collections/maker` with a social caption to copy, home
  `MakerOfWeekBand` above Bestsellers.
- **Monday email** (`SellerWeeklyEmailService`, 10:00 IST, once a week):
  orders, Maker of the week, invite link and progress; `account` category.
- Tests: server unit +10, e2e `bring-a-maker` 7; client `maker-of-week` 3.
  HomeKrafter walkthrough entry (`seller-whats-new.ts`) to add at deploy.

## 2026-12-13 (for you) — More like this, Picked for you, back-in-stock alerts, the app's shelves

- **"More like this"** (`lib/similar-products.ts#similarProducts`,
  `components/product/SimilarProducts.tsx`): same shelf, other makers,
  buyable, same delivery reach, ranked like the home rails, two per maker.
  The product page now reads the catalogue and the maker list once (was
  `getProductsByVendor` + `getVendorById`, each a full read).
- **"Picked for you"** (`#pickedForYou`) beside "You looked at these" in
  `ForYouRails` (was `RecentlyViewedRail`), from the latest three shelves
  looked at (`getProductsInCategories`); four or more. **Clear** forgets the
  device list. `BestsellerRail` gained a `footer` slot and its arrows name
  the rail instead of always saying "bestsellers".
- **Back in stock** (`wishlist/back-in-stock.service.ts`): a 15-minute
  sweep marks wishlist items whose listing ran out and sends one `account`
  notification ("X is back", email + in-app; button → the product) once it
  is buyable again. Migration `20261213200000_wishlist_back_in_stock`
  (additive, `WishlistItem.awaitingRestock`). e2e 4.
- **App:** home tab "You looked at these" (AsyncStorage, `src/recently-viewed.ts`,
  Clear) and "Picked for you"; product screen "More like this" and
  remembering the view. `test/home-screen.spec.tsx` +2.

## 2026-12-13 (what's new) — Admin "What's new", and "You looked at these" for shoppers

- **Admin → What's new** (`/admin/whats-new`, `client/lib/admin-whats-new.ts`):
  every feature since 2026-11-21 in plain words — date, who it is for,
  whether HomeKrafters can see it, and live or waiting, from one
  `LAST_RELEASED` date moved at deploy (`docs/DEPLOY.md`). Shown to every
  admin (nav items may now omit `scope`). Add an entry with every feature
  (CLAUDE.md, Docs upkeep).
- **"You looked at these"** on the home page: the products a shopper opened,
  newest first, kept in their own browser (`lib/recently-viewed.ts`,
  `RememberViewed` on the product page, `RecentlyViewedRail`); shown at two
  or more still buyable. `GET /products?ids=` (max 24) serves it. Web only;
  the app does not have it yet.

## 2026-12-13 (paid placements) — Featured placement a HomeKrafter can pay for, admin-only

- **Admin → Catalog → Paid placements.** An admin records a sale (listing,
  days 1–90, amount, payment reference) and the listing is featured until
  the period ends, then drops off by itself (`FeaturedPlacementsService`,
  every 5 minutes). Sales list with status and a running total. The
  Featured tab shows "Paid placement until …".
- **Hidden from HomeKrafters for now** (owner): no seller screen, endpoint
  or payload carries placements or `featuredUntil`; payment is taken off
  the site.
- Migration `20261213180000_featured_placements` (additive: `Product.featuredUntil`,
  table `FeaturedPlacement`). Tests: unit 5, e2e 6.

## 2026-12-13 (late night) — Security headers, Indian rules, home-page ranking, a real home-page editor

**Security.** The website sent no security headers (the API did): every page
now sends HSTS, `X-Frame-Options: SAMEORIGIN`, `nosniff`, `Referrer-Policy`,
a `Permissions-Policy` and a framing-only CSP, and no longer says
`x-powered-by: Next.js` (`client/next.config.ts`). Next 16.2.11 → 16.5.1
(critical image-optimiser advisory); server overrides for `body-parser`,
`multer`, `lodash`, `qs`, and `sharp` ^0.35.6 — no high or critical
advisories left on web or API. Server e2e: the one failure was a stale test
(an email-only buyer is reached on WhatsApp through the delivery address's
phone since the MSG91 switch) — fixed, plus a test for that path.

**Indian rules.** Product pages say "Inclusive of all taxes" (Legal
Metrology), show "Sold by" (maker and area, never a street address) and the
label declarations the maker entered — common name, net quantity, country of
origin — stored before but never sent. The grievance policy commits to
acknowledging within 48 hours and resolving within one month (E-Commerce
Rules 2020); policy date 13 December 2026. Sign-in, web and app, carries the
DPDP s.5 notice linking Terms and Privacy. Still the owner's: registered
address, grievance officer, support phone; whether a maker's area meets the
seller-address rule; FSSAI number display once food opens.

**Home-page ranking** (`client/lib/home-rails.ts`, shared with the app): ties
break **newest first** (most listings tie at no reviews, and the tie fell to
API order — new makers came last); **at most two listings per maker per rail,
never two side by side** (`diversifyByMaker`; fills from the skipped when
there are too few makers); **a shop on a break is out of every buy rail**
(`isPurchasable`). New **"Just added by our makers"** row under Bestsellers
(`newArrivalsRail`, shown with 4+). Products now carry `createdAt`. The app's
home uses the same rules.

**Admin home page.** `/admin/collections/promo` ("Home page words") wrote to
an in-memory mock the home page never read, and said "Saved — live on the
home page". It now saves `homeContent` through `PATCH /admin/settings`: hero
headline and sentence, launch banner, both row titles, both promo banners.
Each field shows the season's wording as its placeholder and a blank keeps
it; links must be paths on this site.

**App parity.** The app's product screen now says "Inclusive of all taxes"
and shows the same Details list as the web — ingredients, shelf life,
storage, net quantity, country of origin, "Sold by" — from one shared
function (`client/lib/product/specs.ts`), so the two can't drift. Contrast
sweep: 248 page visits, no contrast failures.

## 2026-12-13 (night) — Personalisation, ₹40 gift wrap, shop breaks, account deletion

Owner's picks after the marketplace research. **Carries a production
migration** (`20261213120000_personalisation_breaks_deletion`, additive,
nullable) — backup and go-ahead in the turn it ships.

- **Buyer personalisation (G4, Etsy's lead handmade feature).** Product page
  (web + app) asks the maker's prompt with their limit and fee; the words ride
  on `CartItem`/`OrderItem`, priced in `resolveCartLine` (fee after discount,
  marked up — D11). Two names are two lines. Shown on the basket, checkout,
  the buyer's order and the maker's order ("put this on it"). Return-to-cart
  keeps the words.
- **Gift wrap ₹40 per item, the maker's money.** `PlatformSettings.giftWrapFee`
  (public; 0 = not offered). Added to each wrapped line's price and
  `sellerAmount` — payouts pay it with no new code. Web and app checkouts show a
  Gift wrap row and total; the product chip says "+₹40 each".
- **Shop break (Etsy's vacation mode).** `PUT /seller/break`, a "Take a break"
  section on Shop page, `409 SHOP_ON_BREAK` on add-to-cart and order, "Back on …"
  on cards and the product page (web + app). Up to 90 days.
- **Shopper account deletion** (App Store / Play). `DELETE /users/me`; web
  Profile and app Profile. Refused with a sentence while an order is unfinished,
  a meal plan runs, the wallet holds money, or for HomeKrafter/team accounts.
  Scrubs the person, keeps orders/wallet/reviews; the guard refuses the account.
- **Checks:** server tsc + unit 1,546 (new: line-extras, cart-personalisation-break,
  account-deletion, shop-break); migration diffed against the schema on a scratch
  DB — no difference. Client tsc, lint, lib jest 1,937, `next build`. App tsc,
  lint, jest 729, iOS + Android export, bundle check. **Not run:** server e2e, a
  browser pass of the new screens, a device.
- **To do at deploy:** `seller-whats-new.ts` entries for personalisation and
  breaks; the mock `createOrder` does not add the wrap fee.

## 2026-12-13 (latest) — From other marketplaces: a first-week checklist, signed gift cards

Researched Etsy, Meesho, Amazon Karigar and iTokri for what smooths buying and
selling. Two changes needed no decision and no migration:

- **HomeKrafter dashboard: "Getting your shop ready"** (`components/seller/GettingStarted.tsx`,
  `lib/seller-getting-started.ts` + spec). Etsy's open-your-shop steps and Karigar's
  first-30-days hand-holding, as three steps from numbers the portal already reads:
  About you complete, first product added, 3 products on sale (with how many await
  approval). A step whose read failed is left out, never shown as undone; the card
  disappears once every step is done. Not in the app yet.
- **Message card asks to be signed**, web and app. Etsy sellers' commonest gift
  complaint is a card with no sender; the maker copies ours word for word.
- **Not added to `seller-whats-new.ts` yet** — that file is for what is live; add the
  checklist entry in the deploy that ships it.

## 2026-12-13 (later) — Apps working: lint clean, gift wrap saved, referral link, policy links

- **Gift wrap was never saved, web or app.** `POST /orders` takes `giftWrap`;
  every line of the order is marked wrapped. Web and app checkouts send it. Free:
  the product page still says "Gift wrap (+₹40)" and nothing charges ₹40 — an
  owner decision, left as it is.
- **Referral link 404'd.** Both account pages share `homekrafted.in/join?ref=CODE`,
  which had no page. `/join` now redirects to `/signup` with the query kept, and the
  sign-in form sends `ref` as `referredByCode` on the password route (the server
  only reads it when the account is created). The WhatsApp-code route still drops it
  — `VerifyOtpDto` has no such field.
- **App, shopper:** lint was 10 errors / 5 warnings, now clean. A real bug among
  them: Home called `useCategories` conditionally. The HomeKrafter profile screen
  no longer overwrites typing when its data refetches. HomeKrafter screens say
  "HomeKrafter"/"Your shop" instead of "Chef Mode"/"Kitchen Operations"/"KDS".
  A new "On the website" card links Products, Shop page, Sales & trends and What's
  new to the web portal. Account → Help links Privacy policy, Terms of use and
  Cancellations & returns (privacy also when signed out). Home's gift rail and the
  default sort on the gift and food grids put featured listings first
  (`@shared/home-rails`); the gift rail no longer needs a review to show a listing,
  so a new catalogue is not an empty rail. "Shipped across India" removed.
- **Checks:** app — typecheck, lint, 44 suites / 727 tests, iOS + Android export,
  bundle check. Rider — typecheck, lint, 51 suites / 743 tests, Android export.
  Server unit 137 suites / 1,526 tests. Client lib jest 1,933 tests. Nothing run on
  a device; server e2e not run.

## 2026-12-13 — App parity: checkout follows "Deliver to ISB only", theme regenerated

`mobile/` is still untracked, so this is local-only until it is committed.

- **Checkout** (`mobile/app/checkout.tsx`) now reads `client/lib/checkout/destinations.ts`
  and `checkoutModeOf`, as the web does. A gift basket shows "Who it's for" with
  "Deliver to me" and "Send as a gift" disabled and tagged Coming soon, and
  "Deliver to ISB" chosen: no address asked for, delivery Free, an optional
  handover phone, and `deliveryMode: "isb-campus"` with no shipments. A food basket
  is unchanged. Gift wrap and the message card show on every destination, as on the
  web. Three new cases in `test/checkout-screen.spec.tsx`.
- **Theme**: `npm run theme` picked up `--hk-pine-turn`, `--hk-r-control` and
  `--hk-r-tab`; `theme-parity.spec.ts` was failing on them.
- Two payment comments that said "there is no client verify endpoint" now say the
  app does not call it.
- App: typecheck clean, lint clean on the changed files, jest 44 suites / 724 tests.
  Not run on a device or simulator.

## 2026-12-13 — HomeKrafter portal: "What's new" walkthrough

- **`client/lib/seller-whats-new.ts`** is the list of portal changes,
  newest first, each a short walkthrough (what's new, steps to try it,
  where). `/seller` shows the ones a maker hasn't dismissed as a "New in
  your portal" card ("Got it" hides them, remembered per device);
  **`/seller/whats-new`** (nav, and More on phones) keeps them all. Seeded
  with the two live seller-facing changes: the phone bar (12-04) and the
  quicker Add a product (11-24). New rule in CLAUDE.md's docs-upkeep
  table: a change a HomeKrafter can see gets an entry once it is live.

## 2026-12-12 — Admin: several listings for one HomeKrafter on one screen

- **`/admin/catalog/bulk`** ("Add several for a HomeKrafter" on Catalog): an
  operator types up a maker's WhatsApp photos and prices as one card per
  product — photo, name, category, maker's price, how many they can make,
  description, plus only the questions the category requires; gifts ask
  days to make. Same `validateListingForm` / `toSellerListingInput` as the
  single form and the same `POST /admin/catalog/products`, so listings go
  live immediately. Created one at a time: a refusal lands on its own card,
  a retry never duplicates. No server change, no migration.

## 2026-12-04 — Mobile web: HomeKrafter portal dock, /sell on a phone, header and drawer

Audited at 390px (impeccable adapt + apple-design), then fixed:

- **HomeKrafter portal:** a bottom dock on phones (Today · Orders ·
  Products · Earnings · More) replaces the ten-item strip, which showed
  about two items and hid "Switch to shopping" below 560px. **More** is a
  bottom sheet (focus-trapped, Escape/scrim close, closes on navigation)
  with the remaining pages, Switch to shopping and Sign out. The dock is
  translucent, clears the home indicator, hides while typing; `SaveBar`
  rides above it via `--hk-dock-height`. Dashboard numbers are two-up;
  "+ Add an item" and the availability toggles are 44px targets.
- **/sell:** a "Start your application" jump button on phones; benefits
  as a swipe rail and steps as numbered rows (the form starts ~300px
  sooner); mono caps labels → Hanken sentence case per `DESIGN.md`; the
  two disclosure buttons and the specialty chips are 44px on touch; name,
  email, mobile and business name carry `autocomplete`.
- **Header:** inner pages below 1190px show the search field as its own
  row (it was only inside the drawer); search keyboards say "Search";
  icon controls are 44px on touch with press feedback.
- **Drawer:** Account · Wishlist · Wallet tiles sit under the search
  instead of after 17 rows; hover tints only where there is hover;
  `overscroll-behavior: contain`; safe-area padding; the "More ways to
  order" heading is Hanken, not mono caps.
- **Account section:** no strip on phones — the overview lists every
  section the tiles don't ("More in your account") and each page opens
  with a shared "‹ Account" back link (`AccountBackLink`), replacing the
  mono "ACCOUNT" eyebrow; Profile's Sign out lost its grey UA box.
- **Home page on phones:** the sticky bar tucks on scroll down and returns
  on scroll up (it was ~96px of every screen); the winter trio is a swipe
  rail and the achievements stay two-up (`/about` too) — 1,150px shorter;
  touch hit areas on the product-card heart and "+", Pause snow and the
  delivery line, with no visual change.
- `e2e/tests/portal-nav.spec.ts`: the seller case asserts the dock, the
  account case the section list and the way back.
- **Page-by-page phone sweep** (390px, every seller, account and shop
  route; overflow, squeezed text, sub-44px targets under touch). Products
  rows were the one real break (seen on an iPhone: the name squeezed to a
  letter, the stock line one word per line) — now photo + name/facts, then
  price + status, then actions, with 44px action buttons on touch. Also:
  Analytics numbers two-up; scroll shadows on the status filters and the
  form section strip; 4-across characters on the shop page; touch hit
  areas for back links, photo remove, colour swatches, the "+ N more"
  toggle, combobox token "×", the size-row bin, browse filter pills and
  the product pincode check; "Question 1 of 4" and size labels in Hanken
  instead of mono caps.

## 2026-12-04 — Admin panel: a search and the missing filters on every queue

- **Search box** on Payouts (HomeKrafter, shop, email, phone, bank
  reference), Support (subject, order reference, customer), Wallet (name,
  email, phone), Corporate & bulk (company, contact, email, phone,
  occasion), Waitlists (name, email, phone, city) and HomeKrafters (name,
  shop, and now email or phone). Users, Orders and Catalog already had one.
- **New filters:** Orders — one named status (Pending payment … Returned)
  next to Live; picking one switches the module to Marketplace, since
  snack orders have their own status words. Catalog — Handmade / Food.
  Reviews — a star rating, and Flagged / Hidden now filter **in SQL**
  (they used to narrow the loaded page of 50, so a flagged review on
  page 3 was invisible) with whole-table counts. Corporate — Corporate
  only / Bulk only.
- Every filter runs on the server; the queue-wide counts above each list
  (waiting, pending, liability) never move with the filter or the search.
  One shared `useDebouncedSearch` hook (`components/portal/`) — a settled
  term restarts at page one in the same render.
- Server: `q` on `GET /admin/payouts`, `/admin/support/tickets`,
  `/admin/wallet`, `/admin/corporate-inquiries`, `/admin/interest-signups`;
  `status`/`rating`/`q` + `summary` on `/admin/catalog/reviews`; `status`
  on `/admin/orders`; `type` on corporate; email/phone on `/admin/sellers`.
  No migration. Spec: `server/test/e2e/admin-filters.e2e-spec.ts`.

## 2026-12-02 — Home page: festive colour, photographed banners, a new Occasions band

The client's brief: less whitespace, more colour, a festive feel, beautiful
banners (some with gifts as backgrounds), a more beautiful Occasions
section. Copy, section order and data unchanged.

- **Tighter rhythm:** section gap 24–36px (was 40–64px), smaller heading
  margins; the mission statement is a mint banner instead of a headline on
  the paper.
- **Banners:** the Winter Edit launch strip is a photographed rani banner
  (gifts on the right, countdown in turmeric tiles); both promo cards and
  The Salt Magic are full-bleed photo banners with the words on the
  picture's plain side.
- **Occasions:** a white sheet under CSS bunting, six colour-blocked photo
  doors (FNP-style, `lib/occasion-tiles.ts`), the delivery promises as one
  strip; a swipe rail on phones.
- **Colour:** six festive pastels dealt out to the trust marks, mood
  labels, recipient badges and promise chips (`Swatches.module.css`); the
  frost badge lets a host tint its glyph (`--frost-ink`).
- **Generated art is allowed for banners, categories and decoration**
  (owner, 2026-12-02) — never for product photographs. Logged in
  `docs/IMAGE-LICENSES.md`.
- **Second pass, same day** (client's reference image; "more coloured
  sections", "less gradients, more banners, darker colours"):
  - Sections sit on translucent sheets (`Sheet.module.css`; client: "not
    every section should be solid… translucent", "a translucent gradient"):
    one hue fading from ~20% to ~5% over the paper, which shows through —
    mood tiles and the app panel on winter blue, bestsellers on cranberry,
    the recipient row on cinnamon. The trust strip is a raised white card;
    the Occasions and mission washes are gone.
  - Banners are dark: both promo cards (spruce food, plum gifts), a new
    winter trio — Secret Santa under ₹500, corporate quote, hampers — and
    Home Services joins The Salt Magic as a photo banner. Cream type,
    turmeric doors.
  - Recipients are FNP-style round pictures (generated category art).
  - Winter decoration: pine corners on the mood sheet, a pine garland
    either side of the Bestsellers title (in place of its hairlines), snow
    over the launch banner's gifts, and a faint tile of the site's own line
    icons (snowflakes, pines, gifts) on the page's paper.
  - Snow lies *on* things (client: "the snow should follow the shapes"):
    the Winter Edit band's and meal-plans card's caps rise above the edge,
    round over the corners and overhang the sides (`SnowCap` `.hug`); an
    icon badge's snow is a lifted copy of its own circle or rounded square
    (`FrostBadge`). The hero and footer keep the plain cap.

## 2026-12-01 — WhatsApp coverage: snack orders on MSG91, delivery codes, co-maker and rider notices

- **Snack orders arrive again**: `POST /whatsapp/webhook/msg91` reads MSG91's
  inbound payload (header-token auth, `MSG91_WEBHOOK_TOKEN`) into the
  existing snack-list parser and dedupe. Needs the webhook created in MSG91.
- **Doorstep code on WhatsApp**: when a rider picks up, the buyer gets
  "Order X is on its way" with the code (`notifyBuyerOfDeliveryCode`).
- **Shared orders**: when one HomeKrafter accepts or packs, the others on
  the order are told.
- **Riders** hear deposit/payout decisions on WhatsApp (category `wallet`);
  **admins** hear "a delivery has no rider yet" on WhatsApp (category `order`).
- No new templates: all ride `hk_order_notice` / `hk_wallet_notice`.
- **Food and gift orders read differently**: status messages say *home kitchen* / *cooked fresh* for an all-food order, *maker* for craft and hampers, and name a gift's recipient ("on its way to Meera"). Same template, copy chosen in `order-status-copy.ts`.

## 2026-12-01 — Home page polish: softer snow, frosted icons, even achievements

- **Snow** (`SnowCap`): one 600px tile of uneven 28px drifts drawn as
  smooth cubics (was a 160px tile of even scallops that read as a
  pattern), a breath of blur and a haze fading below it; each host starts
  at its own `--snow-shift` so the hero, Winter Edit band, meal-plans card
  and footer no longer match. Snow on top edges only — the hero's sill is
  gone (client).
- **Winter icons** (`components/season/FrostBadge.module.css`): the trust
  strip, recipient and coming-soon badges keep their pine line icons on a
  frosted ice disc with a snow cap, while `SEASON.theme === "winter"`.
- **Achievements**: every card has the same top row (stat, mark or a line
  icon for the two with no mark) and reads from the top; card shadow like
  the page's other cards. Backer marks untouched, sentences kept.
- Occasion taglines wrap to two lines instead of an ellipsis; coming-soon
  cards lose the dashed "unfinished" border; entrepreneur tracks get the
  page's press feedback.
- **Hero** fits one screen, Windows laptops included: the pane takes the
  viewport's remaining height (`100svh − 142px`, 400–700px). The sentence is
  lettered straight on the glass (no panel): cream Fraunces in the top-left
  over a soft dark corner fade, door titles a step under it (38px). Gifts
  moved to the left half (seam rests at 58%); the sentence scales down when
  food opens so it never crosses the seam. A snowflake disc sits on the
  middle of the mullion, placed from `--hp-seam`, so it rides the spring.
- **Home header compact** (~150px → 96px): "Delivering to …" moved into the
  top row beside a search icon that opens into the field on focus and the
  icons; slimmer logo and tabs. Home page only; inner pages keep the open
  field. The hero takes the space back (`100svh − 142px`).

## 2026-11-29 — Winter Edit launch, the client's menu, Home Entrepreneur onboarding, delivery slots

The client's ten-point brief. **Not committed or deployed; the migration
needs the owner's go-ahead and a backup.**

- **Home page.** `WinterLaunch` ("The Winter Edit 2026", a countdown to the
  next of Christmas / New Year / Lohri, ticking only after mount, the
  target date server-rendered in IST), `TrustStrip` (five promises),
  `OccasionsBand` (occasion doors + what a dated delivery includes),
  `MissionBand` ("Building India's largest home entrepreneur ecosystem",
  the 100,000+ vision, `Achievements` — backer marks untouched),
  `ComingSoonPair` (The Salt Magic, Home Services), `EntrepreneurBand`, and
  a waitlist form on `AppSoon`. The words live once in `lib/brand-story.ts`,
  `lib/coming-soon.ts`, `lib/entrepreneur-tracks.ts`, `SEASON.launch`.
- **Menu.** `primaryNav` is the client's list; the season's tab follows
  Home. The drawer shows all 13; the desktop strip folds the three
  `soon` items into a **Coming soon** tab (`/coming-soon` + dropdown) and
  steps down to 14px/16px gaps below 1340px. The landing bar's own five
  tabs are gone — `/` uses the site's strip. Footer "About" column updated.
- **Pages.** `/become-a-home-entrepreneur` (six tracks → `/sell?track=`,
  which pre-ticks the track's specialties), `/franchise`, `/coming-soon`,
  `/salt-magic`, `/home-services`, `/app`; `/corporate` retitled
  "Corporate & Bulk Orders" with use cases and quote steps; `/about` gains
  the vision and achievements. New specialties `florist`, `event_decor`,
  `home_services`.
- **Waitlists.** `InterestSignup` + `POST /interest-signups` (public,
  5/60s, deduped per email/phone per topic) and `GET /admin/interest-signups`;
  **Admin → Waitlists**. One `NotifyForm` for every "tell me when".
- **Delivery slots (occasions).** `Category.scheduledDelivery` (shelf
  switch in `ShelfEditor`) → `ResolvedLine.scheduledDelivery` → checkout asks
  for a day (tomorrow–+7 IST) and one of four slots, or **Express — today
  by 9 PM** (`PlatformSettings.expressDeliveryFee`, default 0 = off, until
  17:00 IST, once per order inside `shippingFee`). `planDelivery`
  (`server/src/common/delivery/slots.ts`, mirrored in
  `client/lib/delivery-slots.ts`) is the authority; `OrderShipment.deliverySlot`,
  `Order.expressDelivery`. Add-ons row from the admin's `add-ons`
  collection (same maker). Buyer, maker and admin order screens show the
  slot. **Dormant on production**: gift destinations are ISB-only and food
  is closed, so `doorstepDeliveryOpen` is false and the home page says
  "opening soon".
- **Fixed on the way:** gift wrap and the message card were shown and
  dropped on ISB orders; they are saved on every destination now.
- Migration `20261129120000_occasion_slots_and_interest` (additive).
  Tests: `delivery-slots.spec.ts` ×2, `interest-signup.spec.ts`,
  `occasion-slots.e2e-spec.ts`, `countdown.spec.ts`, `destinations.spec.ts`,
  header-capacity tab-strip checks at 1200/1280.

## 2026-11-28 — The food/gifts split is the hero again, dressed as a winter window

The diagonal food/gifts split from before the seasonal mockup is back as
the home page's hero (`components/homepage/SplitHero.tsx`, replacing
`SeasonHero`), under the season's sentence, and weighted toward gifts: the
seam rests at 42% so the gift half is wider, lit, and carries the only
filled action; on a phone gifts come first and taller. Food is not yet
buyable, so its half rests frosted over and cold-blue and thaws when you
lean toward it (or tab to it); the half you leave freezes. Winter is the
whole pane: snow on the top frame and the sill (the shared `SnowCap`
drawing, once each way up), a white mullion down the diagonal, SVG
hoarfrost in the upper corners, lamp light in the open half, snow falling
over the photographs and fading before the words, the global "Pause snow"
switch top-right. The rotated "01/02" rail and the eyebrow pills of the
old split did not come back. `SEASON.hero` keeps only its title and body
(gifts named first); the old hero photograph and buttons are gone.

**Refined the same day (apple-design pass).** The seam now rides a
critically damped spring (`lib/spring.ts`, Apple's response/damping, unit
tested) written straight to `--hp-seam`: it moves on the frame you lean
(the old ease-in-out had covered 1% of the way after 180ms), carries its
momentum when you change your mind mid-sweep, and drifts up to 3% toward
the pointer inside the neutral middle as a hint. One driver fixes a real
bug: the seam and both clip-paths ran separate CSS transitions, and a
mid-flight reversal tore a wide white gap between the halves. Each
photograph is now as wide as its half ever opens and pinned to its outer
edge, so opening uncovers more of the scene instead of re-cropping and
zooming it every frame; a shut half shrinks its title and action by
transform, not `font-size`, so nothing reflows ("Find a kitchen" no longer
breaks over two lines at 1024px). Frost became a material: backdrop blur
with the colour drained and the light lifted, sparser crystals, a ragged
turbulence-cut edge, a flat wash under `prefers-reduced-transparency`.
Warming and cooling cross-fade under reduced motion instead of cutting.
**Snow no longer melts into the paper:** wherever the `SnowCap` drawing
lies (hero, Winter Edit band, meal-plans card, footer) the host casts a
soft shadow up onto the page (`--snow-shadow`, added to each host's own
`box-shadow`) and the mounds cast a small one down onto the green.

## 2026-11-24 — After the first look: card arrows, the photo viewer, food out of Bestsellers, faster photos, more winter

The owner's review of the live page. **Card photo arrows opened the
product** instead of changing the photo, and the heart did the same: the
card's 3px hover lift is a transform, which made the photo a stacking
context painted under the card's stretched link. The photo is now its own
layer above the link with `pointer-events: none` (its buttons take clicks
back), and an e2e spec presses the arrow for real. **The product page's
photo viewer** sat under the "Pairs well" cards — the gallery is
`position: sticky`, which traps a fixed dialog — and is now portalled to
`<body>`. **Bestsellers carry no food while food orders are closed**
(gifts fill the row). **The phone menu says "Coming soon" beside Food.**
Product-card type is larger site-wide (name 19, maker 15, size 14, price
19px; phone steps too). **Photos load faster for a first visitor:** the
image optimiser serves WebP only (AVIF took 1.5–3.4 s per size to encode on
the 1-vCPU box; WebP ~5x faster for ~40% more bytes) and the hero goes at
q50, which it fades into the paper at anyway. **More winter:** the Winter
Edit band is now the page's window onto the night — deep pine, a cool
light from one corner, snow lying along its top edge and falling past four
photographs that glow warm — and the meal-plans card wears the same snow
cap as the footer (one shared `SnowCap` drawing). Then the home page
gained a last section, **"The Homekrafted app — coming soon"**: the app's
real tile, one line, and App Store / Google Play badges reading "Coming
soon on …" (`StoreBadges` with no store links, so labels rather than links
to nowhere; their accessible name now has the space between its two
lines). It sat in the footer for an hour first; the owner wanted it as a
section of its own.

## 2026-11-24 — The seasonal home page, and the site in winter dress

The client's "Winter Edit" mockup, built from the catalogue rather than
from the mockup's own pictures and listings (`components/homepage/`,
words and doors in `lib/season.ts`). `/` now opens on "Winter tastes
better when it's made at home." over a thali photograph that fades into
cream paper, then six "What are you in the mood for?" doors, the Winter
Edit band (`#winter-edit`), "Bestsellers this week" (the site's product
card, framed, on a native scroll-snap row with paging arrows), two promo
banners, and "Shop gifts by recipient" — six doors into `/gifts?recipient=`
(her, him, kids, couple, colleague, host) beside a dark meal-plans card.
The mockup's images were generated, so none are used: every picture is
logged Pexels stock or the owner's first-build catalogue photography, and
where neither fits (the recipient objects, the tiffin) a drawn line icon
stands in. The hero's photograph is a new 2400×1600 cut of the licensed
`hero-food` frame (`process-stock-images.mjs --hero`; logged) — the 3:1
banner strip looked squashed at the hero's height. Bestsellers are the
admin's `bestsellers-*` collections, else featured-then-top-rated; with
nothing live the row is absent. A category door narrows `/shop` only when
that shelf is live. The page's FAQPage JSON-LD went with its old visible
questions. Motion follows apple-design: press feedback, critically damped
easing, native momentum on the rows, nothing moving under reduced motion.
The hero's "The Winter Edit · 2026" pill was removed at the client's
request.

**Site-wide seasonal dress (`SEASON.theme`, one switch):** the home page's
paper on every header, a "Winter Edit" tab after Gifts, and snow (below).
The pine "The Winter Edit is here." bar that briefly sat above the header
was removed at the client's request. Nav labels are the mockup's:
Food, Gifts, Meal Plans, Bulk Orders. The home header is now a sticky,
translucent paper bar — logo, five tabs, search, icons — with a
"Delivering to …" line under it that reopens the location prompt. The
footer follows the mockup on every page: brand and "Made with love in real
homes", Explore / Customer Care / About Homekrafted, "Stay in the loop"
(an Instagram link — there is no newsletter list to put an email in), then
every policy document in one compact row and the legal line (GeoNames and
studio credits kept); its links are 26–30px targets. The old "On the
table" page stays in `components/landing/` (untracked) until the client
signs this off. e2e: the doors and logo-handover specs (old page) are
replaced by the Winter Edit anchor spec and a snow-pause spec.

**Snow, kept minimal (client: "snowy effects… professional and minimal"):**
small soft flakes fall slowly inside the hero photograph (44; 22 on a
phone) and in a band at the footer's top edge (26), which also wears a
static snow cap. CSS animation on transform and opacity only (`Snowfall`,
positions from a seeded generator in `lib/snow.ts` so server and client
agree), never over the headline or links. One "Pause snow" control, in the
hero and in every footer's legal line, stops it everywhere and is
remembered (WCAG 2.2.2); under reduced motion there is no snow and no
control. A light frost accent (`--hp-frost`, `--hp-ice` behind the
recipient icons). The desktop cart pill now reserves its height at the end
of the page, footer-pine, so it no longer covers the GeoNames credit or
the pause control.

## 2026-11-22 — Shopper pages and both portals take the landing page's shape

Owner asked for the rest of the site to match the landing page. Carried
over its shared grammar, not its festive colours (DESIGN.md keeps those on
`/`): buttons, search, quantity steppers, filter/sort controls and the size
choice are 6px rectangles instead of pills (`--hk-r-control`); the shop's
Kitchens/Dishes switch is the landing's framed tab group (`--hk-r-tab`);
the consumer nav uses the landing header's 600-weight tracked labels.
`<strong>`/`<b>` render at Hanken's real 600 instead of a synthesised
700. `/about`: the mission is a ruled pull-quote instead of a card with a
gold side stripe, and the four "what makes us different" boxes became the
same ruled columns as the section below. Sweep: 0 axe violations and no
horizontal scroll on the shopper routes at desktop and mobile.
Then the product card and the shop's category row: `ProductCard` (every
grid — gifts, shop, search, storefronts, collections, hampers, guides) is
now the landing's frameless card — an 8px photo that lifts 3px, the name,
"by {maker}" in plain type, an ink price — instead of a bordered white box
with a mono maker caption and a Fraunces price; wishlist, tags, pre-order,
quick add and sold-out are unchanged. The shop's category tiles dropped
their per-category pastels for one white face with pine marks, so the pine
selection is the only colour that means anything.
Then four follow-ups: the gifts department tiles lost their pastels too
(one paper ground, pine marks); `/gifts` and `/shop` titles take the
landing hero's turn — ink, then the second word in an upright lighter pine
(`--hk-pine-turn`) instead of italic terracotta — and their counts line
is in the reading face instead of mono; the product page's "Pairs well
from this maker" uses the real `ProductGridCard` (the hand-built copy had
a ₹199 fallback price, an optimised `next/image` on uploads, and an add
that swallowed its refusal); and a shared `MoreLink` (ink words, gold
underline, drawn arrow) replaces the typed "→" links on the shop's kitchen
cards, the gifts empty state and the account wallet card.
A third pass: mono is kept for recorded facts only — breadcrumbs (gifts,
shop, product), the product page's maker line and its "Size / Option",
"Make it a gift" and card-preview labels, the shop's "Quick filters"
label, `/search`'s kicker and the footer's column headings and legal row
are in Hanken now (the footer also renders on `/`, where DESIGN.md allows
no mono). `/search` and the product title take the ink title + pine turn.
The shop's kitchen cards hold frameless dishes (no card in a card), with
ink prices. And a phone bug: every admin page and `/seller/profile` was
~1106px wide at 390 — the `.hk-sr-only` labels inside the portals' nav
strips escaped the strip's scroll box because the strip was `position:
static`; `AdminShell`, `SellerShell` and `FormPage` strips are
`position: relative` now and every page sampled measures 390.
A fourth pass, into the HomeKrafter and admin portals: the shared portal
`Notice` drops its 3px coloured left stripe (one even border; the tinted
panel and icon carry the tone); `SegmentedFilter` takes the control
shape, with the selected option solid pine; the seller dashboard loses
its duplicate quick-links row and its typed arrows ("Finish today's
pickups", "Adjust capacity & hours" are `MoreLink`s); "View live
storefront" on `/seller/storefront` and `/seller/profile` is a `MoreLink`
with a new `newTab` option (up-right arrow, the new tab announced to
screen readers). The shop page's sale button no longer reads "Turn the
sale off" at 0% with no sale running: it reads "Start the sale" and stays
disabled until a percentage is in. Portal wayfinding is Hanken, sentence
case: sidebar group labels, the "Sections" nav title, the
"HomeKrafter"/"Admin" header tag, the sign-in gate's kicker and the
"Soon" tag (the admin nav count badge and the form step dots stay mono).
Fixes: the phone nav strip from the third pass inherited the desktop
sticky `top: 20px` and sat 20px down over the page title (`top: auto`
now); and the product gallery keyed thumbnails by photo URL, so a product
with the same photo uploaded twice threw a duplicate-key error (keyed by
position now). Full route sweep (230 page visits, mock): no horizontal
scroll, no axe violations, no dead links or broken images.
A fifth pass through the rest of both portals. Every remaining
mono-uppercase label in `components/seller`, `components/admin` and
`components/portal` (44 rules: status pills, stat labels, field and
section labels, kickers, tags) is Hanken 600 in sentence case, with
counts, step numbers and admin's system-vocabulary tags left in mono;
the admin `StatusPill` builds its words in sentence case ("Out for
delivery", was "Out For Delivery" under the caps). `SearchField` is 44px,
level with the filter and buttons beside it in every portal toolbar.
Typed "→" links are gone from the portals: section, card and notice links
are `MoreLink`s, the dashboard's "Open" pills and "Fix and resubmit" carry
a drawn arrow, and the curations filter button reads "Show outperforming
items" (it filters, it doesn't go anywhere). HomeKrafter order, snack-order
and pickup detail pages put "← Orders"/"← Pickups" in the page header like
the other portal detail screens, read the payment as "Card / UPI" /
"Paid from wallet" / "Cash on delivery" (was the raw `razorpay`; the map
moved from the shopper's order page to `lib/orders/payment-method.ts`;
admin keeps the raw value to search the provider by), and the advance
button reads "Mark as confirmed". On Sales & trends, "What sells" gives
each product name the full row width — every name read "Mango …".
Two HomeKrafter bugs from the same pass. **A refused review reply vanished:**
`replySellerReview` caught every error and resolved `undefined`, so the
card closed the form and dropped the typed reply with no word said (the
native app's error message never fired for the same reason). It rejects
now; `/seller/reviews` keeps the draft open with the reason under it, and
`silent-failure.spec` gained the `reply` verb in both of its scans, which
is how the swallow had slipped past it. **Request payout stayed live
while a request was pending**, though the server refuses (409) until that
one is settled; it is disabled now, with the card saying which request is
waiting. Also on reviews: a product review's tag names the product
("Review of Mango Thokku Pickle", from the HomeKrafter's own listings; it
falls back to "Product review" if that read fails), and Reply is sized to
its word instead of a full-width gold bar under every review.
And "Add a product" no longer focuses its first question on arrival (a
focus ring round the heading on every page load, and keyboard users past
the skip link); it still moves focus to each new question on Next/Back.
On "Today", the menu's tick box reads **Available** (was "On sale" — the
shoppers' "On sale" filter means discounted, and this portal also runs a
sale), its count line reads "Available right now: 1 of 1" (was "1 of 1
items are on sale") and "1 needs fixes" agrees. The shared `EmptyState`
action and `/search`'s empty-state button take the control shape (they
were the last pill buttons), and `/search`'s "Try" label is Hanken.

## 2026-11-22 — Adding a product: quicker, and no more dead-end submit

The guided "Add a product" flow now asks what the listing's family needs,
from the same table the long form and validator use. Before, earrings were
told size and material were optional and soap was never asked its
ingredients, then Submit refused them over fields the screen did not show.
Now each step blocks in place with the validator's own sentence.
Phone photos are shrunk to the server's 2000px ceiling in the browser before
upload (JPEG only), so a 4–6 MB camera shot goes up at well under 1 MB.
A new listing is kept in this browser until submitted, with "Start fresh"
(stopgap for GIFTING-REWORK D6 server drafts). Products list gains
**Duplicate**: a new listing pre-answered from an existing one, with name,
photos and SKUs cleared, opened on the one-page form. The name field's
rotating placeholder (a 3-second re-render of the whole form) is gone.
A blocked Next or Submit now scrolls to and focuses the field it names.
Server: a listing whose derived SKU (name + size) is already taken — two
makers both listing "Lemon pickle", or a Duplicate kept under the same
name — gets a suffixed SKU instead of `409 SKU "…" is already in use`.
Photo shrinking runs one image at a time so six picked at once cannot
exhaust a low-end phone's memory.

## 2026-11-21 — WhatsApp through MSG91: templates only, and phone OTP on WhatsApp

Outbound WhatsApp now goes through MSG91 (our BSP) instead of Meta's Graph
API, and only as approved templates — Meta drops free text outside the
24-hour window, so the old free-text fan-out would have reached almost
nobody. Five templates on the WABA: `hk_order_update`, `hk_sos_alert`,
`hk_otp` (authentication, copy-code, 5-minute expiry), `hk_order_notice`
and `hk_wallet_notice`. Meta classed both generic "account update"
templates as Marketing, so `account`, `meals` and `promo` notices are no
longer sent on WhatsApp at all — email and in-app carry them. Phone sign-in codes go by WhatsApp once
`MSG91_AUTHKEY` + `MSG91_WHATSAPP_NUMBER` are set; SMS (Twilio-shaped,
DLT pending) stays the fallback. Retired env: `WHATSAPP_TOKEN`,
`_PHONE_NUMBER_ID`, `_API_VERSION`, `_STATUS_TEMPLATE`, `_SOS_TEMPLATE`.
HomeKrafters now hear about every change somebody else makes to their
order — payment landed, picked up, delivered, an admin override, a return
closed (`notifyHomeKraftersOfStatus`); before, they were told only "new
order" and "cancelled". Buyers and HomeKrafters with no phone on their
account are reached on their delivery-address / pickup phone (never a gift
recipient's). Not done: inbound messages now reach MSG91, not our Meta-format webhook.

## 2026-11-21 — Landing page: type, colour and polish pass

Owner-approved: the landing page now speaks in the site's own pair —
Fraunces headings over Hanken Grotesk — instead of Public Sans, and the
Public Sans and Literata loads are gone from every page. Palette tightened:
the two walnut-brown bands are ink-green, the calendar headers and accent
are terracotta, the plaster wall is lighter. Undated occasions show a drawn
calendar mark instead of a big initial; "How this works" finally shows its
crossfading step word on desktop; categories are capped at two full rows
and become a swipe rail on phones; the Instagram band uses the width; press
feedback on buttons and pointer-only hover lifts. Dead `fonts.ts` (Eczar)
and `MagneticLink` deleted. Axe AA clean at 1440/390/360, no overflow,
production build passes.

## 2026-10-23 — Festive landing and gift-order controls

Refreshed the existing interactive landing page for Diwali without replacing
its real maker/product content: Public Sans Regular/Bold now owns `/`, the ISB
campaign banner has been replaced by a Diwali feature, and the festive edit
deliberately leads with live hampers, candles and crochet before filling from
the craft catalogue. “By Homekrafted” is now “Diwali hampers”, the homepage
states that the app is coming soon on Google Play, and warm marigold/madder
details make the page more festive while keeping pine and gold as the brand
anchors. Administrators now get a “Customise sequence” route from `/gifts` to
the existing persisted featured-order editor. Added focused festive-selection
tests; client typecheck, lint, targeted Jest tests and production build pass.

## 2026-09-26 — Rider fleet: R6a, push for riders, and the words made true

Push notifications for riders (server sender, device registry, three triggers, the app's channel and
registration), and — because a Play Store review of the app found the app's own words and permission flow
disagreeing with the product — the honest-words pass it forced, a public account-deletion page, and the Play Store
paperwork as a document (`docs/RIDER-PLAY-LISTING.md`, 57 sourced claims). **Committed, not deployed.** One
additive migration, `20260926180000_rider_devices` (`RiderDevice`; nothing backfilled); it needs the owner's
go-ahead and a backup **in the turn it ships** and runs before the API restarts. Plan: `docs/RIDER-APP.md` §10
"R6a — as built". **R6b is open:** call masking (vendor not chosen), the Razorpay UPI deposit (another session has
uncommitted edits in `payments/`), the Firebase project and a real-device proof, the Play submission.

**Push.** FCM HTTP v1 over `fetch` signed with `jose` (no `firebase-admin`), env-gated by `FCM_SERVICE_ACCOUNT_FILE`
(unset = a logged stub; broken = one ERROR at boot, then the stub). `PUT /rider/me/device` and
`POST /rider/me/device/unregister` (a token moves between riders, five per rider, 30 calls an hour). Three triggers
after the commit, all `void` and swallowing failure: an **offer**, an admin **assignment**, an admin **cancel** of a
held job. A hybrid notification + data message on the `offers` channel with `ttl` = the seconds left on the offer;
**nothing on the lock screen but a job number, an id or a time** (a structural scan enforces it). A device row is
deleted only on an FCM answer that names the token — a bare 404 looks like a wrong project id. The token is never
returned, exported, audited or logged in full. App: the `offers` channel, registration once approved and permitted,
a 24-hour de-dupe, rotation, unregister-before-sign-out, an untrusted-payload router, foreground behaviour, and
`app.config.js` adding `google-services.json` only when the EAS file secret is set. **Android raw-resource names
allow only `a-z 0-9 _`**: the plugin refuses `offer-ring.wav`, so the channel's ring is a second, byte-identical
`offer_ring.wav`. Polling is never removed.

**The words made true** (what the Play review found): "buyers can see your ETA" removed from the disclosure and all
four OS strings (no buyer surface shows an ETA or a position); **no location prompt can precede the disclosure on
any path** (the request functions refuse until an acceptance is recorded; a structural spec bans any other caller);
the notification permission asked once after the first Go online; the under-review "a couple of days" promise and the
data-export copy's "where each photo was taken" removed; a privacy link on the login screen; `SYSTEM_ALERT_WINDOW`
blocked (`WRITE_EXTERNAL_STORAGE` deliberately not — the camera needs it on Android 9 and below). The privacy draft
no longer claims location is recorded with proof photos (the server records none), used "to show buyers the status",
or withdrawable with a button that does not exist; it now discloses the push token and Firebase; **both legal versions
bumped to `2026-09-26.1`**. New public page **`/rider/delete-account`**, with no invented timeline, retention period or
identity check. **Nothing erases anything yet** — that promise (privacy §7, agreement §12, the in-app button) still
has no runbook behind it.

**Checked.** Verified on a clean checkout of HEAD plus this commit: server unit 126 suites / 1,382 tests; the full server e2e 63 suites / 1,034 tests; client
jest 114 suites / 1,879 tests; rider jest 51 suites / 743 tests; the admin contract harness 127 tests; the rider contract harness 85 tests (now with the device story);
drift check clean; server, client and rider typecheck and lint clean; `next build`. About 180 mutation checks across
the four packages, each caught (one e2e survivor — a removed rider-row lock — got a deterministic test). **Not
exercised: real FCM, a real phone, an emulator, Android's dialogs, the AAB's merged manifest, the axe run on
`/rider/delete-account`.** `rider/README.md` "Push (R6a)" says so plainly.

**Open.** An admin reassigning a held job *away* from a rider sends no push; push text is English only; the Hindi and
Punjabi written in this pass is unreviewed; `/rider/privacy` and `/rider/delete-account` are 404 on production until
the web deploys; **Play blockers only the owner can clear** — reviewer access without SMS (three options, an owner
decision), a real store icon (the file is Expo scaffold art), the developer account and name, the Firebase project,
signing keys, the lawyer's review of the drafts, a working SMS provider.

## 2026-09-26 — Rider fleet: R7, zones become H3 hexagons (switched off)

A zone is still a named thing a rider picks and a payout reports against; its
geometry is now a set of res-7 H3 hexagons an admin paints, instead of a circle
with a tie-break. **Committed, not deployed, `RIDER_ZONES_H3` off** — circles
decide exactly as before until the cells have been derived, reviewed and watched
in the shadow log. Plan: `docs/RIDER-APP.md` §3a; what was built and decided:
§10 "R7 — as built". One production migration, `20260926120000_rider_zone_cells`
(additive, nothing backfilled: one table, four nullable columns, four indexes,
one foreign key); it needs the owner's go-ahead and a backup **in the turn it
ships** and runs before the API restarts.

**Server.**
- `DeliveryZoneCell` (`cell` unique across all zones, so a second zone claiming
  one is a 409 naming the first), `Rider.lastCell`, `DeliveryJob.pickupCell`/
  `dropCell`, `RiderLocationPing.cell` (the res-9 demand bucket). All caches;
  every reader computes from the stored coordinates when one is missing.
- `src/rider/h3.ts` is the only file that imports `h3-js` (server-only;
  `h3-import-boundary.spec.ts`). Never `gridRingUnsafe`.
- Dispatch with the flag on: a job's zone is the zone holding its pickup cell; a
  rider is in it by **home zone or live cell** (both kept); a rider within
  `rider.spilloverRings` cells (default 1) is eligible and sorts **after** every
  in-zone rider; ranking is still haversine × `ROAD_FACTOR` — adjacency is not an
  ETA. A pickup in a cell no open zone holds still fails open and shows on the
  coverage panel. Shadow mode logs a circles-vs-cells disagreement once per job.
- Admin: `GET .../zones/grid`, `GET .../zones/coverage`, `PUT .../zones/:id/cells`
  (full replacement, all-or-nothing, audited with counts only), starter cells on
  create, `cellCount` on every zone.
- `prisma/backfill-zone-cells.ts` (operator-run, read-only by default, `--apply`
  additive and idempotent) and `scripts/verify-h3-grid.mjs`.

**Web.** `/admin/zones` gets an honesty banner (which geometry decides), a
coverage panel, and an SVG **cell editor** — no basemap and no third-party host
(the hexagons over the curated landmarks); keyboard-operable (roving tabindex,
arrows, Space/Enter, Escape); state never by colour alone; no cell id on any
screen, cells are named by the nearest landmark; a 409 shown verbatim with the
grid re-read. Rider deliveries say "No zone covers this pickup".

**Checked, and what was found.**
- The pentagon check: `PASS — no pentagon within two rings of any of the 149 res-7 cells of the tricity box or the 133 res-9 cells around the seven zone centres; the control (a disk around a real pentagon) comes out at 16 cells, not 19, so the check can fail; the nearest of the 12 res-7 pentagons is 2,956 km from the nearest zone centre.`
- On the seven seeded launch circles the derived set is **83 cells, 45 of them
  contested** (Central and South are ~3.2 km apart): Central 11, South 8, Kharar
  16, Manimajra 10, Mohali 12, Panchkula 10, Zirakpur 16. So the apply step is a
  review. A res-7 tile is 5.16 km² on average and the tricity is ~149 cells, not
  the plan's "~60"; "6–8 cells per zone" was a non-overlapping-circle estimate.
- Verified on a clean checkout of HEAD plus this commit: server unit 123 suites / 1,264 tests;
  full server e2e 62 suites / 968 tests; client jest 114 suites / 1,831 tests; the admin contract
  harness 127 tests (now with the zone-cell story, recomputing the coverage
  counts in SQL); drift check clean; server and client typecheck and lint clean;
  client `next build`. About 90 mutation checks across both halves, each caught.
- **Driven in a real browser** (Chromium, 1280 and 390 px wide, against the built API on a
  scratch database holding the seven seeded zones and their 83 derived cells): the list and
  coverage panel, the hexagon plot, arrow-key movement with one tab stop, Space and Enter
  toggling, the leave step on Escape, Save, and a 409 forced by claiming a cell for another zone
  mid-edit (the server's sentence verbatim, the map re-read, the stale cell dropped with a note).
  No cell id in any accessible name, no page overflow at 390 px, no console errors. That pass
  found one defect — "Discard changes and go back" stayed open over a saved map reading "You have
  0 unsaved changes" — fixed and pinned in the structure spec. **Not covered:** the Deliveries
  "No zone covers this pickup" line and any browser other than Chromium.

**Owner questions still open:** 11 (who checks the zone shapes on the ground) and
12 (a real street basemap under the hexagons). **Not built:** drag-paint, bulk
clear, a `beforeunload` guard, a settings screen for `rider.spilloverRings`, any
reader of the demand column, and deleting the circle path.

## 2026-09-25 — Rider fleet: R4 (safety, support, compliance, admin console) and the rider app R5a–R5c

R4 is what a rider needs when something goes wrong (an SOS, a support ticket,
the right to leave and to take their data with them), what the platform owes
the state (the gig-worker registry, two public legal documents) and the admin
screens that had been one API call each; the rider app is wired to all of it.
**Working tree, uncommitted — so not deployed — and it carries one production
migration:** `20260925100000_rider_safety_support`, additive, nothing
backfilled (`RiderSosEvent.lat/lng` nullable, `acknowledgedById` /
`acknowledgedAt`, `SupportTicket.category`). It needs the owner's go-ahead and
a backup **in the turn it ships**, and runs before the API restarts. The R1–R3
migrations are dated `20260914*`, before the `20260919*` ones production has:
`migrate deploy` applies any unapplied migration whatever its date, but the
lineage check on the box must say which rider tables production holds. The
rider app (R5a–R5c) is committed in `7bfb4eb`; its R4 wiring is not. Plan:
`docs/RIDER-APP.md`.

**Server.**

- **SOS.** `POST /rider/sos` is open to a rider in any status and never refused
  over an optional field (coordinates cleaned, never `0,0`; a job that is not
  the rider's dropped). The row commits first; every admin holding `riders`
  then gets an in-app row (before the response, preferences ignored) and email,
  SMS and WhatsApp best-effort. The WhatsApp template is optional; without one
  Meta delivers plain text only inside its 24-hour window, so email and SMS are
  what reliably arrive. Presses coalesce for ten minutes while an alert is open,
  and a repeat re-pages when no in-app row shows the first reached anybody.
  `/admin/sos`: open first, acknowledge, resolve with a required note.
- **Support.** Riders use the existing `/support` routes;
  `SupportTicket.category` is a closed list of seven, checked at the DTO and
  stored only for a rider.
- **Legal and consent.** `GET /rider/legal` (versions, page URLs, the support
  and emergency numbers); `POST /rider/me/consents` refuses a version that is
  not current.
- **The right to leave.** `POST /rider/me/deletion-request` and its cancel;
  `GET /rider/me/export` (the rider's own data, `no-store`, three an hour).
  Admin `deactivate` ends the engagement and **deletes nothing**;
  `gov-registered` records the hand-off to the portal;
  `GET /admin/riders/export/gig-registry` is the CSV of onboarding and exit
  events for a date range.
- **What the screens needed.** Summaries and `status=all` on riders, deposits
  and payouts, and `q` on riders; deliveries in four tabs, created by order
  number; dashboard attention counts; the three `rider.*` contact settings;
  `generate` answering `{ items, skipped }`; and `RiderLocationRetentionService`
  (30 days, hourly, its own timer, no dispatch flag).

**Web.** `/rider`, `/rider/terms` and `/rider/privacy` are our own drafts,
marked "Draft — requires legal review" in source, in `client/lib/rider-legal/`
with their own renderer so they never enter the client's sixteen documents or
the footer; each prints its version and effective date; they are indexable, in
`/sitemap.xml` and on `/sitemap`, and the location prompt does not open over
them. Admin gets a **Fleet** nav group — Riders (a Deletion requested view, the
registry download; detail with documents, decisions, cash, compliance stamp,
bank reveal), Rider deliveries, Zones, SOS alerts, Rider deposits and Rider
payouts (`finance`) — and a **Rider fleet** section on `/admin/settings` with its
own Save. `e2e/sweep.mjs` lists nine more routes (the three public rider pages and the six
fleet screens).

**The rider app (R5a–R5c, `7bfb4eb`).** A second Expo SDK 57 project,
`in.homekrafted.rider`, Android-first: phone OTP → `POST /rider-enrolment` →
eleven onboarding screens with camera-only capture of the ten document kinds;
duty with a location foreground service behind Play's prominent-disclosure
screen; a ringing offer modal; the geofenced job stepper (arrived → parcel
photo → picked up → 4-digit OTP → drop photo → cash); earnings, a cash tab with
a UPI deposit sheet, account and help. **R4's wiring:** consent versions from
`GET /rider/legal`; SOS on Home while online and in the job flow, dialling 112
itself when our server does not answer; tickets by category; **Your data**
(export through the share sheet, deletion request and cancel); a closed-account
screen; and a quiet `/rider/me` re-read on foreground and every 60 s, so a
suspension, deactivation or server-forced offline is followed and the location
service stops for a rider the server keeps no position for.

**Two contract harnesses.** `cd rider && npm run contract` and `cd client &&
npm run contract:admin` boot the built server on a scratch Postgres (every
migration from zero, a minimal environment, no provider key) and drive the
app's and the panel's real `api` modules through one story, checking every
response against the shape the client's types promise. They fail if a route the
client can call is never reached, or a row is left behind. They found what no
unit test had: `Rider.deliveredCount` had three readers and no writer (every
rider read 0); `GET /rider/earnings` read a bare `to=YYYY-MM-DD` as the start of
that day in UTC, so the week's last day fell out of it; the app typed a
phone-only rider's `email` as a string when the server sends `null`, and the
SOS card's `rider.phone` likewise; `deliverJob` and `failJob` resolved
`undefined` on an empty 200; the app's phone check refused `0`- and
`0091`-prefixed numbers the server accepts. They prove the API layer and the
server agree; no screen is rendered.

**What review caught.** Three build, review and fix rounds; every finding was
checked by a second reader before anything changed, and the fixes carry
regression tests. The ones that mattered:

- **The safety throttles could be bypassed.** They replaced the per-IP limit
  with one keyed on whatever `Authorization` header arrived, and the platform's
  throttle runs before auth: a random bearer per request was a fresh bucket and
  grew the limiter's memory without bound. Now a per-rider guard after auth, on
  top of the per-IP floor.
- **A deletion request was checked once and then ignored.** The rider could go
  back online, take offers and collect cash after asking; enforced now in going
  online, dispatch, accepting an offer and pings. A request from a never-approved
  rider, which no action could finish, can now be closed.
- **An SOS retry could be swallowed** (the window absorbed a repeat even when the
  first had paged nobody); and on the phone, an eight-second wait for a GPS fix,
  a send with no timeout (so the 112 fallback never ran on a hung request) and
  an auto-dial that fired once per mounted screen.
- **A payout could be cut for a day still running, or overlap an earlier one,**
  and skipped suspended and deactivated riders' earnings; the rider's Earnings
  week and the payout's week also disagreed by 5½ hours (IST against UTC days).
- **A typed order number was a pattern.** `HK20_2` resolved to a different live
  order and a rider could be dispatched for it; a rider search for `%` matched
  everyone. `escapeLike`.
- **Reassign withdrew the live offer before checking the new rider,** stranding a
  job nothing would re-offer; creating a delivery for a parcel whose job had
  ended returned the dead job as a 201.
- **A `settings`-only sub-admin could type their own UPI id** into the setting
  every cash deposit is sent to, or repoint the SOS number; each now needs the
  section that owns it.
- **Location was stored for a suspended rider, and a stray `jobId` failed the
  foreign key and dropped a whole batch as a 500.**
- **The privacy policy promised what no code did:** 30 days for location (the
  purge only ran in the dispatcher's tick, off everywhere), 180 days for proof
  photos (no job at all) and an Aadhaar photo "with the number masked" (nothing
  masks it). The purge got its own timer; the policy names a period only where
  one is enforced and asks the rider to cover the first 8 digits.
- **The app's consent screen posted a hardcoded `draft-2026-09-14`,** and Home
  followed only the rider's own last press, so a server-forced offline never
  showed and the location service kept running for a suspended rider.
- **Rider-typed text** (a name of up to 120 characters, a deletion reason) went
  into admins' SMS and WhatsApp unfiltered; it is now one line, link-free, capped.

**A hand-marked delivery now decides the cash (late review fix).** A review noted
that admin `override-deliver` wrote no `cod_collected` entry and that the rider's
own `deliver` wrote its ledger row in a second statement after the status flip.
`override-deliver` takes `{ reason, cashCollected? }`: on a cash job with a rider
the answer is required (a 400 naming the amount), `true` writes the entry in the
same transaction as the flip, `false` writes none, and the delivery page asks
"The rider collected ₹X in cash" / "No cash was collected" with nothing preselected.
The rider's `deliver` now flips and writes in one transaction. `payouts/generate`
runs in a transaction allowed 120 s (`IdempotencyService.run` takes an optional
`{ timeout, maxWait }`, forwarded only when given). The fleet screen's cancel
sentence and the payout confirmation stopped saying things that were no longer
true, and `server/.env.example` now describes the throttles as per verified user
id and lists `THROTTLE_RIDER_DELETION_LIMIT`.

**Env, settings, verification.** New env: `THROTTLE_SOS_LIMIT` (5 a minute),
`THROTTLE_RIDER_EXPORT_LIMIT` (3 an hour), `THROTTLE_RIDER_DELETION_LIMIT` (6 an
hour, shared by request and cancel), optional `WHATSAPP_SOS_TEMPLATE`. New
`PlatformSetting` keys on `/admin/settings`: `rider.supportPhone` (blank hides the
app's call button), `rider.emergencyPhone` (blank means 112), `rider.companyUpiId`
(blank hides the pay button). The last full runs were made on a checkout of exactly what this commit contains
(the working tree carries other, uncommitted work, and its numbers are higher): server
unit 117 suites, 1114 tests; server e2e 61 suites, 926 tests; client 108 suites, 1683
tests, lint, `tsc` and `npm run build` clean; rider 32 suites, 433 tests; the rider
contract harness 83 tests and the admin one 120, each on its own scratch Postgres; the
Prisma drift check clean. Two things only that checkout could show: an e2e test and the
admin contract story wrote `Order.abandonedAt`, a return-to-cart column this commit does
not carry (both stay in the working tree for the commit that does), and the admin
contract, run just after midnight IST, found the "already marked as reported" sentence
printing the UTC date — a day early for the first 5½ hours of every Indian day. It now
prints the Indian day, the one the registry file prints.

**Not done, and worth a decision:**

- **Owner decisions.** SOS pages admins holding `riders`, not `support` as the
  brief said (a support-only admin gets nothing and cannot open the queue). A
  suspended rider mid-delivery keeps the buyer's address and phone until an admin
  cancels or overrides the job. Whether a rejected payout should free its exact
  period. Whether the Aadhaar card image should be collected at all.
- **Retention and erasure.** Proof photos go through the **public** upload
  pipeline (served by nginx, so anybody holding a URL can open the file; only
  the admin delivery detail returns one, no buyer or kitchen response does) and
  nothing purges them: the
  plan's 180 days is unenforced and the privacy text names no period. No erasure
  tooling exists — `deactivate` deletes and anonymises nothing, and what statutory
  retention requires needs a lawyer. Aadhaar photos are not masked server-side.
  The two rider documents are drafts pending legal review; their version
  constants have not been bumped since the wording last changed, because nothing
  has been released — once a released text changes, both files move together.
- **Not built.** Vehicle, bank and zone changes after approval (a support ticket
  is the only route). A second rider for a parcel whose job failed, was cancelled
  or was returned: the unique key stops it and the 409 names the job, and the
  fleet screen's cancel sentence now says so. A riders-only sub-admin sees no
  queue badges (the dashboard is `analytics`).
- **Known defects, unfixed.** A replayed `Idempotency-Key` on deposit verify,
  payout pay or a cash adjustment still writes a second audit row and re-notifies
  (pinned by a test). `generate` runs every rider in one transaction, now allowed
  120 s (a review estimated Prisma's default 5 s failed somewhere past a few
  hundred riders; neither figure was measured) and holding each rider's row lock
  for the whole run. A 429 on SOS reads on
  the phone as "not sent". The export leaves the phone as one string through the
  share sheet, which a review expects to be too large on Android for a
  long-serving rider (not measured on a device).
- **Unverified.** The gig-registry column set has not been checked against the
  government portal's template. The new screens were driven in a browser only
  against a stub API and only before the last rounds of changes; `e2e/sweep.mjs`
  has not been run on them and nothing ran on a device. The Hindi and Punjabi
  wording of the Aadhaar instruction and the data-copy text is a working
  translation that needs a native reader.
- **Config, not code.** Riders cannot sign in on production: no SMS provider is
  wired to the OTP. The Play developer account, Firebase/FCM, call masking and a
  live UPI deposit are R6.

**Carried from the earlier R5 entry.** The app's own review fixes, each measured:
refreshing a token while offline deleted the session (only a 401/403 may);
uploads never retried an expired token; going online told the server before
starting location, so Android refusing the service left a rider "online" with no
pings; the app's types read consents and zones in shapes the server does not
send; offers carried no pay until pickup (`DeliveryJobsService` now quotes it at
job creation); an empty 200 made React Query treat "no offer" as an error.

**The H3 plan (§3a, D16–D18 — planned, unbuilt).** H3 can replace the circular
zones as the *tile* a named zone is painted from: `DeliveryZoneCell` at
resolution 7 (5.16 km²), one active zone per cell (which deletes the overlap
tie-break), resolution 9 as the demand bucket, `gridDisk` making "one cell
outside the zone" a ranked state instead of a cliff. `h3-js` stays server-side,
a cell id is a 15-character string and never a number, and hexagons order supply
without ever gating a buyer. Milestone R7 carries the brief and a migration that
derives cells from today's circles behind `RIDER_ZONES_H3` and changes nothing on
day one.

## 2026-09-23 — The landing page, rebuilt: "On the table"

A complete redesign of `/`, approved by the owner. **Client only — no
migration, no env, nothing to run first.** Plan and history:
`docs/LANDING-REDESIGN.md` (v2; the first direction, "The Maker's
Notebook", was rejected at its specimen as "too symmetrical and repetitive"
and deleted).

- **New:** `client/components/landing/` — thirteen sections, no two
  neighbours sharing a composition, each with its own interaction: a hero
  with the ISB banner taped down and four real listings as prints you can
  drag; the gifts/food doors that open toward the pointer (focus counts,
  reduced motion does not move them); the reels, moved up to third; a
  bestsellers/trending register whose heading word is the switch; the old
  ticker as a sentence whose underlined phrases each open the rule behind
  them; occasions with a picture that follows the pointer; a pinned "How
  this works" story; and the rest. Pure helpers in `client/lib/landing/`
  (`register.ts` with a spec, `faq.ts` shared by the accordion and the
  FAQPage JSON-LD). Eczar is loaded for this page only.
- **Owner's copy decisions applied (§12 of the plan):** "reviewed for
  hygiene" → "checked by a person"; no "clean home kitchen" or "our
  guarantee"; no fake QR code and "order status updates" instead of "live
  tracking"; "cooked after you order" instead of "cooked this morning"; the
  reels link says "See real orders"; the hero's second line is "Every
  listing here carries its maker's name."
- **Header on `/`:** transparent over paper with ink controls (it was
  styled for a dark banner), and the logo handover is back — hidden until
  the hero's own wordmark (`#hk-hero-brand`) scrolls under the bar.
- **Removed:** `app/page.module.css` and eleven `components/home/*`
  components (`IsbCrochetBanner`, `SplitPanels`, `Ticker`, `HowItWorks`,
  `SellCta`, `SeasonalBand`, `QuickEntryRow`, `FaqSection`,
  `BestsellersTabsSection`, and the orphaned `CraftCard`/`MakerCard`).
  The reels components and `AppInstallPanel` (`/app-promo`) stay.
- **Fixed on the way, site-wide:** `html, body { overflow-x: hidden }` made
  `body` a scroll container that never scrolls, so every `position: sticky`
  and every CSS scroll-driven animation was dead — now `overflow-x: clip`.
  Sticky elements elsewhere (checkout summary, portal save bar, shells) now
  actually stick. The skip link, dropped by commit `c9a014b`, is restored.
- **Tests:** the split-hero e2e test now reads the doors' `--seam` rather
  than box widths (clipped layers never change size). Landing a11y
  (contrast + structure), one-h1, skip link, logo handover, doors and the
  landing focus traps pass on desktop and phone against the dev server.
- **Known, not fixed here:** dialog scroll locks (`body.style.overflow =
  "hidden"`) do not lock — measured under both the old and new rules;
  logged as item 11 in the plan's defects list.

## 2026-09-21 — The client's policy documents go live; the footer is their four columns

The client sent sixteen reviewed documents plus a sitemap and a footer
structure. **Client only — no migration, no env, nothing to run first.**

- **Content** is data under `client/lib/policies/` (`consumer.ts`,
  `sellers.ts`, `compliance.ts`), verbatim, rendered by
  `components/legal/PolicyDocument` inside the existing `LegalPage`.
  `/terms` (now "Terms of Use"), `/privacy` and `/refunds` (now "Refund
  Policy") keep their URLs and their new text; new pages are
  `/cancellation-returns`, `/shipping-delivery`, `/security`,
  `/payment-policy`, `/cookies`, `/entrepreneur-terms`, `/content-ip-policy`,
  `/grievance-redressal`, `/food-safety`, `/epr-compliance`,
  `/website-disclaimer`, `/promotional-offers`, `/customer-reviews` and the
  human-readable `/sitemap`. All are in `/sitemap.xml`.
- **Footer** is the client's four columns — Consumer Policy · Homekrafted ·
  Sellers · Compliance — built from the same list. The old Services / Help /
  Account columns and the Terms/Privacy/Refunds/Contact row are gone; the
  catalogue's doors are the header, the drawer and `/sitemap`. The GeoNames
  attribution (a licence condition) stays.
- **`lib/legal.ts`:** legal name is now Tics Foodworks Pvt. Ltd. and the
  contact address `info@homekrafted.in`, both from the client's text;
  `POLICY_LAST_UPDATED` is 20 September 2026; a `grievanceOfficer` field
  replaces `/contact` printing the company name as the officer. The
  incomplete-details banner now names what is missing and shows only on
  `/contact` and the grievance page.
- **Caught before shipping:** the first paths for the two seller documents
  began `/seller`, which the app treats as the portal — no header, no footer,
  and robots-disallowed. Renamed; `policies.spec.ts` now refuses the prefix.

**Not done, and worth a decision:**

- **Still `TO BE FILLED`:** the grievance officer's name, the registered
  office address and the phone number. The pages say "not published yet"
  rather than print the client's `[INSERT …]`; the Consumer Protection
  (E-Commerce) Rules expect a *named* officer, so this is a launch blocker.
  Also confirm `grievance@homekrafted.in` is a real mailbox (it predates
  this work) and that `info@` is monitored alongside `support@`, which
  About and the support screen still show.
- **Not in the footer or sitemap because no content was supplied:** Seller
  Guidelines, Seller Support, Offers, Events, a "Consumer Policy" page.
  "FAQs" points at `/support`.
- **The text and the product disagree in places** and the text was not
  touched: returns are a seven-day window in the server, the text says
  "preferably 48 hours" for non-perishables and gives no window; cancellation
  is open until `packed`, the text says "before accepted"; Seller Terms §10
  says commissions may be deducted, and since 2026-09-16 a marketplace line is
  paid in full (the buyer pays the fee).
- Legal wording lives in `lib/policies/`; the banner, tokens and paths are
  the frame. See `CLAUDE.md`, "Policy pages are the client's wording".

## 2026-09-20 — Checkout offers Deliver to ISB only; the other two say Coming soon

Owner: "only enable deliver to ISB, disable the rest, and add a coming soon
label." **Client only — no migration, no env, nothing to run before it
ships.** In the gift checkout's "Who is it for?" control, *Deliver to me* and
*Send as a gift* now render disabled with a gold **Coming soon** pill, and
*Deliver to ISB* is what a buyer arrives on. The switch is
`DESTINATION_OPEN` in `client/lib/checkout/destinations.ts`; flip a value and
that choice is back, and with all three open the screen is what it was.

Making ISB the only door exposed three screens that had only ever been
reached by choosing it, and they are fixed with it: step 5 said "Delivering to
Home · Chandigarh" (a saved address) over a campus order, and with no saved
address told the buyer to add one in step 2 where there is nothing to add; the
order summary asked "Which area are we delivering to?" of an order that already
has a destination; and **"Deliver to me" lit up beside "Deliver to ISB"**
because its selected state read `!isGift`. `resolveDestination` reads the
stored pick through the layout and the flags, so a stale `me`/`gift` (the
initial state, the product page's gift intent) lands on ISB — and the food
layout, which has no campus control, reads `isb` as `me`, so a food basket is
never placed as a free campus order the screen never offered.

**Not done, and worth a decision:**

- **This is the web's gate only.** `POST /orders` still takes a standard order
  and the native app has no ISB option at all, so closing it server-side would
  leave the app unable to check out. Do that when both offer ISB.
- **Gift wrap and the message card do nothing on an ISB order.** Step 3 has
  shown them for every destination since the 2026-09-15 checkout rewrite
  (`99771e8`), but `handlePlaceOrder` only sends them with "Send as a gift"
  (`164f929`, 2026-09-12). That was already true for "Deliver to me"; it is now
  true of the only path. The server already accepts a message card on an order
  the buyer keeps (M50), so either the payload or step 3 has to change.
- The food layout is unchanged: no ISB control, food orders still gated by
  `foodOrdersOpen`.

## 2026-09-19 — Unpaid orders can be paid or taken back into the basket, the pay/cancel races are closed, and a late payment goes to the wallet

**Built, NOT yet deployed.** It is on the working tree, uncommitted, and it
**carries a production migration** — `20260919180000_order_abandoned_at`, one
nullable `Order.abandonedAt` — which needs the owner's go-ahead and a fresh
backup in the turn it ships (`docs/DEPLOY.md`, "Return-to-cart migration").
The migration must run before the API restarts, because the new code selects the
column. No env vars. Every claim below was checked against the code; the docs
that said otherwise are corrected in the same change (`CLAUDE.md`, `docs/API.md`,
`DATA-MODEL.md`, `DEPLOY.md`, `TESTING.md`, `TESTS.md`, `APP.md`,
`NOTIFICATIONS.md`).

Every order is written at `pending-payment` and **empties the basket in the same
transaction**, so a buyer who closed the Razorpay sheet had an order and no
basket. The order page could finish paying it (since 2026-09-04), but checkout
kept its form up over lines that no longer existed anywhere but the tab's
memory, the orders list had no action on the row, and there was **no way to get
the items back** — a wallet order the balance could not cover was a dead end.
Two explicit exits now exist and **neither is automatic** (a dismiss also fires
after a decline and on a stray click, so nothing is cancelled by closing the
sheet).

### Return to cart — server

- **`POST /orders/:id/return-to-cart`** (owner, no body, optional
  `Idempotency-Key`, HTTP 200). One transaction, the order row locked and
  re-checked inside the lock: restocks (`restockOrderLines`, the loop
  `cancelOrder` now shares), marks the open Razorpay orders `failed` (a status
  nothing wrote before), sets `cancelled` + `cancelledAt` + **`abandonedAt`**,
  and rebuilds the cart from the order's own lines **faithfully** — gift wrap,
  hamper lines (the same `Hamper`), and a line's address only for a non-gift,
  non-campus order and only while that address is still active. Returns `{
  orderId, orderNumber, restored, skipped }`; a line that cannot come back
  (paused, food closed, another maker in the basket, stock gone) is **reported,
  never thrown**. The kitchen is sent the usual stop-work message; the buyer is
  sent nothing. The client must mint a fresh `Idempotency-Key` for its next
  `POST /orders` — the old key replays the cancelled order.
- **Refusals:** `404`; `409 ORDER_NOT_PENDING`; `400 RETURN_TO_CART_UNSUPPORTED`
  (cash on delivery sits at `pending-payment` by design); `409 PAYMENT_IN_FLIGHT`
  when Razorpay reports an `authorized`/`captured` payment on the order **or the
  lookup fails** — it fails closed. The guard is
  `payments/payment-in-flight.service.ts` behind a new `RazorpayModule`
  (`OrdersModule` cannot import `PaymentsModule`); `isRazorpayMockMode` is now
  the single definition of "placeholder keys", read by both.
- **`Order.abandonedAt` means "never paid, never happened".** Every order and
  cancellation count excludes it through one predicate in
  `common/orders/order-money.ts` (`notAbandonedWhere`, `notAbandonedSql`,
  `revenueOrderSql`/`countedOrderSql`; `countedOrderWhere` and
  `revenueOrderWhere` carry it), or a changed mind would lower a kitchen's
  **public** `cancellationRate`. It is out of the buyer's `GET /orders` and
  history, the kitchen's `GET /seller/orders`, the admin list, count and CSV
  export (a `q` search still finds it, labelled `abandoned: true`), both
  dashboards, a listing's units-ordered, analytics and the seller detail. The
  by-id reads still resolve it as `cancelled`. Admin refund and the admin status
  override refuse it. `order-money.spec.ts` now pins the abandoned predicate.
  `POST /orders/:id/cancel` does not set it — a cancel stays a cancellation.
- **`POST /orders/:id/pay` and a *new* `POST /payments/razorpay/order`** refuse
  an order whose lines are no longer sellable (`409 ORDER_ITEMS_UNAVAILABLE`, or
  `FOOD_COMING_SOON`) — an unpaid order held stock but never held the listing's
  availability. Not when a Razorpay order is already open: that buyer is
  mid-payment.

### The pay/cancel races, closed

- **`payWithWallet` and `markPaidByRazorpayTx` read the order unlocked and wrote
  `placed` unconditionally**, so a cancel (or a return) committing between the
  two was overwritten: a paid `placed` order whose stock had already been put
  back and whose items were already in somebody's basket again. Both now lock
  the row, re-check the status inside the lock and flip with a compare-and-set
  (a lost compare-and-set rolls the wallet debit back). `POST
  /payments/razorpay/order` re-checks inside its lock as well, so a cancelled
  order can no longer get a payable Razorpay order.

### A payment that lands late goes to the wallet

- **A capture on an order that was already cancelled and never paid** used to
  return silently: the webhook acknowledged, the Razorpay order read
  `captured`, and the money sat with Razorpay against an order that no longer
  existed while `verify` said it had worked. It is now credited to the buyer's
  wallet (`category: refund`, at what Razorpay captured, `refundStatus:
  refunded`), logged, and the buyer is messaged **after** the commit
  (`notifyLateCaptureCredited`). `settleCapture` is shared by webhook and
  verify, so a pair credits once. Never thrown — a webhook must answer 200.
- **`POST /payments/razorpay/verify` now answers `orderApplied: boolean`**;
  `false` means the payment landed after the order was cancelled and went to the
  wallet, and the web says so instead of "order placed".

### Web

- `CompletePaymentDialog` on the `/account/orders` row (banner "1 order is
  waiting for payment", "Finish paying", a popup with the order, its first three
  items, the total, the method and "Nothing has been charged yet."),
  `CompletePaymentPanel` on the detail page, `UnpaidOrderRecovery` on checkout
  — all through `useCompletePayment` (the only opener of the Razorpay SDK,
  which `payments-guard.spec.ts` now pins) and `useReturnToCart` (an inline
  two-step, then a cart refresh, then `/checkout`, or a report of what could not
  come back first).
- **Checkout's idempotency key is rotated only when the order it created is
  finished with** (a committed return, or an order found already settled) —
  which also fixes a wallet failure retried as Card/UPI replaying the wallet
  order under the same key and being 400'd for ever.
- **Money copy stopped lying:** `needsPayment` excludes cash on delivery,
  `nothingChargedYet` reads the status and never `walletApplied` (an
  intent, equal to the total from creation on a wallet order), the order's
  Payment line reads "Wallet — not paid yet" until money moves, a pending
  confirmation reads "Almost there — payment pending" instead of "Order
  placed!", and while a payment awaits the bank nothing offers to pay again or
  return the items.
- **Mock mode** keeps one unpaid wallet order, HK2042 (₹678), out of
  `seedOrders`; mock pay/cancel/return refuse like the server.
  `getOrderHistoryEntry` falls back to `GET /orders/:id`, so a kept link to an
  abandoned order (or one past the newest 100) still opens as `cancelled`.
- **Tests:** `pending-payment.spec.ts`, `complete-payment.spec.ts`,
  `orders-mock.spec.ts`; `payments-guard.spec.ts` and `silent-failure.spec.ts`
  updated; four new dialog cases in `e2e/tests/focus-traps.spec.ts`, **listed by
  Playwright but not yet run**.

### App parity (`mobile/` — untracked, so local-only until mobile is committed)

- `src/orders/CompletePayment.tsx` on the order detail screen and as checkout's
  recovery panel: pay that order, or return its items to the cart (two-step,
  skipped lines read out first). The Orders list's "Pay now" still only opens
  the detail — the payment method is fixed at creation — and needs no filter for
  abandoned orders, which the server drops.
- Checkout's `Idempotency-Key` is no longer stable for the life of the screen:
  it is replaced when the order it created is called off. A dismissed or declined
  sheet re-reads the cart and shows "Payment not finished"; nothing is
  auto-cancelled. The app still waits on the webhook (`confirmPayment`) and does
  not call `verify`. `useReturnToCart` invalidates `['orders']` on every outcome
  and the caller runs `cart.refresh()`.
- Reuses `client/lib/orders/pending-payment.ts` and
  `client/lib/payments/complete-payment.ts` unchanged. New:
  `mobile/test/return-to-cart-api.spec.ts`.
- **A stale claim left in place:** `mobile/src/payments/confirm-payment.ts:4` and
  `razorpay.ts:25-28` still say "There is no client verify endpoint". That is
  false (`POST /payments/razorpay/verify` exists); `docs/APP.md` is corrected and
  `checkout.tsx`'s header is, but those two comments were not touched.

### Tests added

Server unit: `return-to-cart`, `order-lines`, `late-capture`,
`payment-in-flight`, `payments-create-order-race`, `admin-orders-abandoned`;
`order-money` and `razorpay-checkout-verify` extended. Server e2e:
`return-to-cart.e2e-spec.ts` (a payment and a return at the same moment, a
payment landing after the return by webhook, by verify and by both together, and
what an abandoned order is left out of). The docs pass that wrote this entry did
not run any of these suites.

### Docs corrected in passing

`docs/API.md` said an abandoned `pending-payment` order "has no cancel path" (the
buyer cancel has existed since M15; only a TTL sweep is still missing) and that
`campusDrop` is required for campus delivery (it has been optional since
2026-09-17). `docs/NOTIFICATIONS.md` named two methods that do not exist
(`notifySellerOfNewOrder`, `notifySellerOfCancellation`).

## 2026-09-19 — Featured listings an admin ranks, categories as one-shelf scopes, order cashback removed, and a session that survives a failed refresh

Five owner-driven changes, one milestone: admin-only badges and a ranked
featured list, the buyer surfaces that honour it, categories as a one-shelf
scope, order cashback removed, and a session that survives a failed refresh.
**Deployed 2026-09-19 (`9cfc50c`)**, with the production migration applied
after a fresh backup (the migration bullet under it). Every claim here was
checked against the code; the docs
that stated the old behaviour are corrected in the same change (`CLAUDE.md`,
`docs/API.md`, `DATA-MODEL.md`, `TESTING.md`, `TESTS.md`, `DEPLOY.md`,
`ERROR-HANDLING.md`, `ARCHITECTURE.md`, `PRD.md`, `DESIGN-SYSTEM.md`,
`GIFTING-REWORK.md`, `UI-REFINEMENT.md`, `APP.md`, `LAUNCH-READINESS.md`).

### Merchandising is an admin's call — badges, and a ranked featured list

- **Badges (`Product.tags`: Bestseller/New/Festive/Curated) are admin-only.**
  A badge is the platform vouching for a listing, and a maker ticking one on
  their own work made it say nothing. The write is decided by
  `server/src/seller/listing-tags.ts`: a HomeKrafter's `tags` is **ignored,
  not refused** (the DTO keeps the field — `forbidNonWhitelisted` would 400
  every web bundle and native build already shipped — a create stores `[]`, an
  update leaves an admin's badge alone so a price edit cannot wipe it). The
  HomeKrafter's long form loses its Tags row; the admin create and edit screens
  gain an admin-only **Merchandising** section (`MerchandisingSection`, four
  badge chips, beside the shared `ListingForm` rather than behind a prop on it).
  Pinned by `test/unit/product-tags-admin-only.spec.ts` and
  `featured-merchandising.e2e-spec.ts`, which also asserts nothing under
  `src/seller/` names `featured` or `featuredRank`.
- **`Product.featuredRank`** (nullable; lower is earlier; NULL = featured but
  unranked, after every ranked one) and an admin screen to set it:
  **`/admin/catalog/featured`** (a new **Featured** tab under Catalog —
  search live listings to add, up/down buttons to order, no drag, focus
  follows the moved row, a live region says where it went, capped at 100),
  backed by `GET`/`PUT /admin/catalog/featured`. `PUT` is a **full
  replacement in one transaction** (array index + 1 is the rank, anything
  unlisted is unfeatured with its rank cleared, an unknown id is a 400 naming up
  to ten and writing nothing, audited `catalog.featured_set`) and is
  merchandising, not moderation — it never touches `moderationNote`. `unfeature`
  now clears the rank; `feature` leaves it. The list includes featured
  listings that are not live, so they can be taken out. Every product payload
  carries `featuredRank`.
- **The default browse order leads with it**: `featured DESC, featuredRank ASC
  NULLS LAST, rating DESC, reviewCount DESC, id ASC`, written once in
  `server/src/catalog/browse-order.ts` and shared by the SQL fast path, the
  phase-one candidate read and the in-memory comparator (a page boundary can no
  longer shift depending on which served it). Price and nearest-with-coordinates
  sorts are unchanged. **It has to change together with the new index
  `Product_default_browse_featured_idx`** — an index scanned by rating cannot
  serve an order that leads with `featured`, and losing it puts the default
  browse back on the sequential scan k6 measured at p95 2.06 s.
- **Migration `20260919120000_product_featured_rank`** — additive: one nullable
  `featuredRank` column and `Product_default_browse_featured_idx` (kept beside
  the M23 index; explicit `map:` because Prisma's generated name would be 84
  characters, past Postgres's 63). Nothing backfilled, no env vars. **Applied to
  production 2026-09-19** after a backup and an `information_schema` lineage
  check; the six already-featured listings now lead the default browse, unranked.

### Every buyer surface leads with featured, under the default sort

- `/gifts` pins the featured half **before** `spreadByMaker` (which is never
  handed it — a round-robin would scatter the admin's running order), `/shop`
  dishes use `compareFeatured` as their first key, `/shop` kitchens sort a
  kitchen with a featured dish among the filtered dishes first by its best
  featured rank and pin featured dishes first in the card's four-dish preview,
  and the home page's uncurated Bestsellers/Trending rails and the "By
  HomeKrafted" shelf lead with featured listings (a featured listing is in the
  pool even with zero reviews — a scoped exception to "ordered again and
  again"). The card badge chain moved to `lib/product/merchandising-badge.ts`
  and gained one honest last fallback, **"Featured"**, read from the real
  column, lowest priority, never on a sold-out card. Explicit price and nearest
  sorts ignore featured. New pure modules `lib/featured-order.ts`,
  `lib/home-rails.ts`, `lib/portal/reorder.ts`. **Mobile dish sorts and the
  mobile home rail are not converted yet.**

### Categories are a single-select scope on `/shop` and `/gifts`

Owner: "pressing on a category should change the category, not add them."

- The category rail is a **single-select `radiogroup`** with an **All** tile
  first; selected is a solid pine face with a `Check` badge (the state is not
  carried by colour alone). `QuickFilterChips` no longer dims or disables
  zero-count tiles — an empty shelf is not rendered, and a selected empty one
  stays so a shared link still shows where you are. `DepartmentTiles` (`/gifts`)
  is the same contract over the tree: pressing a department selects it and
  reveals its subcategory row, **derived from the selection** (the
  `openDepartment` state is gone, so `/gifts?category=earrings` reopens the
  right row); a child replaces the department; "All {Dept}" is the parent
  selection and "All gifts" leaves the shelf. Arrow keys move focus and select,
  the group is one tab stop (`components/browse/radio-group-keys.ts`).
- **A category is a scope, not a filter.** It is not an `ActiveFilterBar` chip
  and not in the All-filters sheet, which lost its Category group; the "All
  filters" badge and "Clear all" count refinements only and `clearFilters`
  leaves the shelf (`clearCategory`/`showAll` are the ways out). Empty states
  name the shelf (`lib/browse-empty.ts`) and offer **Clear filters** and **Show
  all** separately. **`/shop` parent shelves now match their children**, as
  `/gifts` already did. `/shop`'s shortcut row is **Quick filters** (hairline,
  label hidden under 640px) with a tinted-pill-and-check selected state,
  deliberately unlike the rail's solid pine.
- **URL:** the codec keeps `categories: string[]` because `mobile/` still writes
  `?category=a,b`; the web reads the first slug that resolves and writes at
  most one. A legacy `a,b` link opens on `a` and is rewritten; an unknown slug
  is All. `/shop` and `/gifts` fetch **500** listings (`CLAUDE.md` still said
  100).
- **Incidental fixes:** `/gifts` "Clear all" now also resets Dispatch and
  Personalisable, which it left on; `.taskChip:hover` used `--hk-surface-hover`,
  a token no stylesheet defines; the gold-bright focus ring on the child chips
  was removed (it drew on the white page behind the chip at ~1.6:1, under 3:1).
- **Tests:** the e2e category cases in `audit-regressions.spec.ts` now drive
  `getByRole('radio')` in the radiogroup named "Category". Their `/^Filters/`
  locator — and the one in `focus-traps.spec.ts` — matched no button (the opener
  is "All filters"), so **`focus-traps` had been silently skipping its
  filter-sheet test**; it now runs.
- `mobile/` still has a multi-select category rail and now differs from the web
  on purpose until a follow-up moves it.

### Order cashback removed

Owner: "remove cashback from wallet."

- **`CASHBACK_RATE` is `0`** in `server/src/common/pricing/pricing.util.ts` —
  kept rather than deleted because `Order.cashbackEarned` is a checkout
  snapshot and both the credit (`payWithWallet`, `markPaidByRazorpayTx`) and
  the reversal (`cancelOrder`, `refundOrder`) read it. An order quoted a
  cashback before the removal is credited if paid and reversed if cancelled,
  symmetrically; every new order snapshots 0 and writes no `cashback` ledger
  row. API fields `cashbackEstimate`, `cashbackEarned`, `pendingCashback`,
  `lifetimeSaved`, `walletCashback` still return (0 or legacy) for installed
  native builds; the enum value `WalletTransactionCategory.cashback` stays
  (legacy rows, and the 3% top-up bonus is filed under it).
- **UI removed on web and mobile:** the product-page, cart, checkout and order
  cashback lines, `StickySummary`'s `cashbackLabel`, `WalletBalanceCard`'s
  pending/lifetime row, `WalletContext.earnCashback`, the wallet and app-promo
  copy. The client and mobile shared pricing no longer export
  `CASHBACK_RATE`/`computeCashback` (a spec fails if one returns). **Loyalty
  perks reworded** — they promised "+0.5% extra cashback" and so on, a rate no
  server code ever honoured; `lifetimeSaved` is a frozen total that never
  drove a tier (no server code writes `LoyaltyAccount` from it), and the
  sentence in `CLAUDE.md` claiming otherwise is gone. `Product.cashbackPct` is
  inert, kept so values round-trip.
- **Tests added:** `server/test/unit/pricing-cashback-off.spec.ts`,
  `server/test/e2e/order-cashback-removed.e2e-spec.ts` (a new order writes no
  cashback row on either payment path; a legacy order is still credited on
  both), and specs for the client pricing exports and loyalty copy.
- **Optional, not required for correctness:** `UPDATE "Order" SET
  "cashbackEarned"=0 WHERE status='pending-payment'` — needs the owner's
  go-ahead and a backup; see `docs/DEPLOY.md`.

### A session survives a failed refresh, and one stale tab no longer signs out every device

The "admin keeps getting logged out" report had two roots, both fixed.

- **Client (`http.ts`).** The refresh returned a boolean, so a 429 from the
  throttler, a 502 while pm2 restarts the API, or a dropped connection was read
  as "the session is over" and deleted the credential. It now resolves `ok |
  rejected | unavailable`: only a 401/403 with **no newer token in storage**
  ends the session; everything else keeps it and throws the status-0 `ApiError`
  an unreachable API produces. The refresh token is re-read from
  `localStorage` under a Web Lock (`navigator.locks`, `hk-auth-refresh`) before
  it is posted, and a tab adopts a sibling's rotation instead of replaying a
  spent token; `session.ts`'s memory is now a cache that follows the `storage`
  event. A sign-out in one tab signs the others out; a different account
  signing in makes them re-restore. `AuthContext` restore and the upload XHR go
  through `refreshSessionNow()`; an upload refreshes up front when the access
  token is about to expire (codes `SESSION_UNVERIFIED`, status 0, and
  `UNAUTHORIZED`, 401, no redirect) — it used to fail with the server's bare
  "Invalid or expired access token" after fifteen minutes on a listing form.
- **The admin sidebar's badge poll** kept its last-fetched time in `useState`
  read from a handler registered once, so it saw `0` for the life of the page
  and every window focus fetched `/admin/dashboard` — the documented 60-second
  throttle did not exist, and the poll tripped over an expired token on every
  alt-tab. It is a ref now, with `lib/portal/queue-poll.ts#shouldRefetchQueues`.
- **Server.** Rotation now records `RefreshToken.replacedByTokenId` (a column
  that already existed and was never written) in the same transaction. A
  revoked token replayed within 10 s is rejected alone; beyond that only **its
  own descendant chain** is revoked (bounded to 1,000 hops) — it used to revoke
  every active session the user had (commit `3f1fc45`). Rows rotated before the
  deploy have no link, so replaying one revokes nothing beyond itself.
- **The two `http.ts` forks share more:** `refreshOnce`, `doRefresh`
  (`RefreshOutcome`) and `unreachableError` are identical, both import
  `syncFromStorage`, `withRefreshLock` and `isAccessTokenStale` from their
  session module (app: a passthrough over memory), and `http-parity.spec.ts`
  pins them. Its `extractBlock` compares `request` only up to the `= {}` default
  parameter, so that body is not really compared (they differ only by `&&
  isBrowser()`, checked by hand).
- **Tests:** `client/lib/auth/refresh-outcome.spec.ts` (31, over a fake browser
  with a serialising `navigator.locks` and a rotating fake API, two isolated
  module copies as two tabs), `cross-tab.spec.ts`, `portal/queue-poll.spec.ts`,
  `server/test/unit/refresh-token-reuse.spec.ts` (rewritten, 19),
  `server/test/e2e/refresh-chain.e2e-spec.ts`.
- **Still open:** a refresh the server accepted whose response never arrived —
  the client keeps a spent token and its next attempt is a real 401.
- **Diagnosing on the box:** `pm2 logs homekrafted-api | grep -E "reuse
  detected|same-tab race"`; the line changed from `revoked N active
  session(s)` to `revoked N descendant token(s) in its chain; the user's other
  sessions were left alone`. See `docs/DEPLOY.md`.

### Also

- The About page's team titles are the ones each person gave us (owner): Manav
  Ahuja is "Co-founder" (was "Marketing Head") and Abhinav Sharma "Brand
  Manager" (was "Marketing Analyst"); no doc stated the old ones.
- Stale claims corrected in `CLAUDE.md` while here: the browse fetch is 500 not
  100, `QuickFilterChips` no longer uses `lib/category-emoji.ts` (deleted), the
  `AdminShell` "60 s" refresh is now real, and the loyalty-tier/`lifetimeSaved`
  sentence is gone.

## 2026-09-17 (later) — the ISB pickup spot is ours to send, not theirs to type

Owner, revising the option shipped hours earlier: stop asking the buyer
where on campus to hand over, say we will message them the spot once the
order is packed, and make sure that message is emailed.

- Checkout's campus panel loses the "Where on campus?" box and states the
  promise instead. The spot depends on who is carrying the parcel and
  what is open, neither knowable while somebody is paying.
- `Order.pickupSpot` + `PATCH /admin/orders/marketplace/:id/pickup-spot`
  (scope `orders`, audited, campus orders only, 3–300 chars) — an
  operator types the spot on the live order and **the buyer is emailed
  it** through the ordinary `order` category, where email is on by
  default. Verbatim, the way a moderation reason is: those words are the
  only thing telling somebody where to walk. Re-sending replaces and
  notifies again.
- The packed message is campus-aware: it names the spot if one is set,
  otherwise repeats the promise — and never the courier line "it goes out
  for delivery next", because nobody is coming with a van for these.
- Both order screens show the spot, or say plainly that nobody has named
  one yet. Nothing invents a spot.
- `campusDrop` stays accepted on `POST /orders` so a client already in
  somebody's hands is not refused.

## 2026-09-17 (later) — Deliver to ISB

Owner: a third delivery option at checkout — hand-delivery onto the ISB
campus, no delivery cost, carried by us as soon as the maker has packed
it; everything else stays a courier job (and the Shadowfax production
keys are still not live, so this is the one delivery path that works end
to end today). `Order.deliveryMode` (`standard` | `isb-campus`, default
`standard`, additive migration, nothing backfilled) +
`server/src/common/delivery/isb-campus.ts`, which owns every rule: the
server writes the destination so the offer cannot be claimed for an
address in another state, the fee is forced to zero whatever
`deliveryFee` is set to, and `ShippingService` books no courier and
records nothing for these orders. One `ISB campus` address row per buyer,
updated per order and filtered out of every address picker. Both order
screens name it. See CLAUDE.md's own section.

## 2026-09-17 (later) — QA sweep of the order lifecycle, three fixes

Owner asked for an end-to-end test of the whole workflow across all
three roles, fixing what turned up. Flows verified against a real API
and a real Postgres (not mock mode): buyer browse → cart → checkout →
wallet payment, HomeKrafter confirm → packed, admin moderation approval
and admin status override (`deliveredAt` stamped). Three defects found
and fixed, plus one feature that did not exist.

- **A dashboard figure is not a row count.** Seller "Today's revenue"/
  "Today's orders", platform GMV, its daily series and the seller
  analytics revenue series all counted orders still at
  `pending_payment` — an abandoned payment sheet — and cancelled orders
  as money. One paid ₹640 order plus one abandoned checkout read as
  ₹1,280 on the kitchen's dashboard; dev-DB GMV overstated by ₹4,084
  (35%). `server/src/common/orders/order-money.ts` now owns both
  definitions (counted vs revenue-bearing) for Prisma and raw SQL.
  See CLAUDE.md's own section.
- **Checkout's "Save address" refused silently.** The handler opened with
  a bare `return` when a required box was empty: no message, no mark on
  the field, the button not even disabled, on the screen where somebody
  is trying to pay. It also checked only four of the six fields
  `CreateAddressDto` requires, so a blank phone or state cost a round
  trip and a 400. `client/lib/checkout/address-required.ts` (pure,
  presence only — format stays the server's call) now names the empty
  boxes and `focusFirstError` puts the cursor in the first, the same
  treatment the listing form got in M45. The gift recipient's address
  gets the same sentence instead of "fill in the recipient's full
  address".
- **A listing can hold more than one photo, and a buyer can look at
  them.** `Product.images` has been `ProductImage[]` since M2 and
  `ProductGallery` always drew a thumbnail row, but every write path
  stored exactly one row and the thumbnails were not controls — no
  state, no swap, no viewer. Measured: 34 of 34 products on a dev
  database had exactly one image, so the row had never rendered for
  anybody. Now: `imagePaths?: string[]` (max 6, index 0 primary, the
  single `imagePath` still accepted for the native app) through
  `server/src/seller/listing-photos.ts`; both listing forms and the
  admin one use the existing `PhotoUpload` grid; and the gallery has
  selectable thumbnails (real buttons, ←/→ move selection and focus)
  plus a full-screen viewer honouring the whole M16 dialog contract —
  focus in, shared `trapTab`, Escape, focus back to the opener, scroll
  lock. Adding or removing a photo, or changing the primary, re-queues a
  live listing (M22); reordering below the primary does not.


## 2026-09-17 — UI/UX refinement, all seven phases (`docs/UI-REFINEMENT.md`)

Owner brief: go through the whole site's UI across all three roles,
consistent spacing and design, restore the hover-zoom split screen,
generalise the listing forms, remove extra stuff, keep icons/logos
consistent, add a little colour. Full audit and seven-phase plan, and the
complete per-phase writeup this entry summarises, in
`docs/UI-REFINEMENT.md`. Seven phases, all shipped: **R1** (foundation
tokens/labels/icons), **R2** (landing page hero), **R3** (browse pages —
mostly a review that found the two pages' differences were intentional,
not drift), **R4** (consumer detail/account/auth), **R5** (the seller
portal + the generalised listing form, D3), **R6** (the admin panel),
**R7** (motion review + the verification pass).

**R1 — tokens, one label style, one icon system.**
- Shipped `DESIGN.md` phase 1's colour half: `--hk-bg`/`--hk-border` now
  the warm paper canvas (`#F7F1E6`/`#E5DCC9`), `--hk-surface-soft` added.
  Contrast measured by hand against every text token that sits on the
  canvas directly — all hold AA; `--hk-terracotta` (4.04:1 on the bare
  canvas) stays a card-surface/large-text colour, which is the pattern it
  already followed.
- Promoted `--hk-saffron` from two unstated uses to a named role ("this
  needs you"), named the previously-hardcoded `#f6e7e0` as
  `--hk-terracotta-tint` and repointed 16 files at it, and added the
  spacing scale's missing half-steps (`--hk-s0`/`-s1h`/`-s2h`/`-s3h`) and
  a `--hk-section-y` pair for landing-page rhythm.
- **Fixed the invisible category labels.** `CategoryTile`'s `.label` was
  white-with-a-photo-shadow, styled for a photograph the 2026-09-16
  "a category draws its mark, never a photograph" decision had already
  removed — on the flat tint it actually renders over, that measured
  ~1.1:1. Every shelf name on the home rail and the `/gifts` departments
  was effectively unreadable. Fixed, and given a deterministic tint
  rotation (`lib/category-tint.ts`, four AA-checked ground/ink pairs
  hashed from the category id — same value on the server and the client,
  never `Math.random()`) so shelves read apart from each other instead of
  fourteen identical sage tiles.
- **Gave every mock category a real icon.** None had `.icon` set, so
  every shelf — 8 on the home rail, 5 on `/gifts` departments, 9 on
  `/shop` chips — fell back to the same wrapped-gift mark. All 14 now
  carry an id from the existing `lib/icons/registry.ts` vocabulary.
- **One form-label style.** 13 files drew a form label in
  mono-uppercase-11px — the exact drift `components/portal/Field` was
  built to retire — across `/login`, `/admin/login`, checkout's address
  form, and eight portal detail/edit screens. All now match `Field`'s
  sentence-case style; left untouched where the mono was a legitimate
  eyebrow or receipt-style meta line (the large majority of the pattern's
  170 occurrences).
- **One icon system.** Replaced every `★`/`☆`/`✓`/`✕` glyph and `🎁 🍰
  🍱 ✨` emoji standing in for an icon across ~20 files (ratings on
  product/kitchen/review cards, cart/chip/snack remove-and-add controls,
  admin review rows, gift-checkout labels, cart-suggestion badges and
  tabs) with real `lucide-react` icons — the glyphs rendered a different
  shape on every OS, which `CLAUDE.md`'s craft floor bans outright. New
  shared `components/ui/RatingText`. Also fixed, while touching it: the
  product page's rating row drew five *filled* stars regardless of the
  actual rating (3.2 and 4.9 looked identical); it now fills to the
  rounded rating, like `ReviewCard`'s `StarRow` already did.
- **Fixed a pre-existing duplicate-React-key source**, surfaced once
  the collection-duplication bug below stopped masking it:
  `CardPhotos`' photo-dot row keyed on `photo.src ?? i`, which collides
  whenever two of a product's seed images share a src (several do, where
  a placeholder gallery points multiple slots at one file). Now keyed on
  position, which is what the dots represent.

**R2 — the landing page hero.**
- **Removed the scroll-driven hero transition.** `ScrollExpandMedia` and
  the `Hero.tsx` wrapper around it (dead code since the 2026-09-16 ISB
  banner swap) are deleted, not parked.
- **Restored the hover-zoom split screen** (`SplitPanels`) as the band
  directly under the ISB Mohali campaign banner rather than as the page's
  own hero — level at rest, the half you lean toward or focus opens to
  ~74% with the photograph zooming in under it, diagonal seam, dead
  middle third, all inside `(hover: hover) and
  (prefers-reduced-motion: no-preference)`; stacks level on touch. The
  gifts panel's copy reverted from the crochet-specific campaign pitch
  back to a general "Handcrafted gifts" door — the campaign now gets one
  dedicated spot (the banner) instead of two.
- **Fixed the duplicated Bestsellers/Trending rails.** The four fixed-slug
  collections `app/page.tsx#resolveCollection` reads
  (`bestsellers-food`/`-craft`, `trending-food`/`-craft`) didn't exist in
  mock data, so both rails fell through to the identical "top-rated of
  this kind" fallback and rendered the same six products in the same
  order — the visible duplication and roughly half of the 24 console
  duplicate-key errors on `/`. Added as real mock `Collection` rows with
  four disjoint product sets, matching the shape a real admin curation
  on `/admin/collections/curations` would take.
- **Removed emoji task chips and the mislabelled filter** on `/shop`:
  `⚡ 🌱 🌾 🎁` replaced with `lucide-react` icons, and "🎁 Gift-Ready"
  (which filtered the `Curated` tag — a chip labelled as a property the
  data didn't hold) renamed to "Curated picks".
- **Admin toast copy**: dropped the decorative `✓` prefix from four
  `CurationsClient` success messages (the admin panel "stays plain" rule).

**R3 — browse pages, reviewed rather than rewritten.** `/shop`'s flat
`QuickFilterChips` and `/gifts`'s two-level `DepartmentTiles` stay two
components on purpose (progressive disclosure on a real category tree
vs. a flat list, per `DepartmentTiles`' own doc comment and
`docs/GIFTING-REWORK.md` D2/D3) — not the duplication the original audit
assumed. Same finding for `/gifts`'s photo-less hero (a documented
decision) and the "Personalisable 0" chip (the correct dimmed-not-hidden
zero-count pattern). Nothing to fix beyond what R1/R2 already shipped.

**R4 — consumer detail, account, auth.** `MakerPortrait` above the fold
and a group-derived breadcrumb on `/product/[slug]`. The narrow-container
CSS-specificity bug (B13) fixed properly in two consumer routes
(`LegalPage.tsx`, `LoginClient.tsx`) by moving `.page` onto its own inner
element rather than escalating selector specificity against
`body:has([data-surface="consumer"]) .container`.

**R5 — the seller portal and one listing form (owner decision D3).**
Both `ListingForm` and `GuidedListingForm` now derive `kind`/
`shippingScope` from the chosen category instead of asking a separate
"what are you listing" question; `lib/sell/listing-families.ts`'s
category→family map, which had drifted from the real catalogue (seven
live shelves resolved through no family at all), is caught up. Fixed the
real bug behind "`/seller` never settles" (A5): `AuthContext.tsx`'s
`sellerSessionActive` required a field that is unconditionally `undefined`
in mock mode, so every gated seller screen spun its skeleton forever —
one line. Two `window.confirm` calls converted to the portal's inline
two-step; one `role="tablist"` misuse replaced with `SegmentedFilter`;
eleven invented CSS token names (one on a consumer-facing screen,
`ProductPurchasePanel`) rebuilt on real tokens.

**R6 — the admin panel.** The dashboard banner, stat cards, SLA row and
sidebar queue badges disagreed (A9) because the mock API branch never
built the `attention` object the banner reads — same shape as A5, a
mock-data gap rather than a rendering bug. Split the stat-card grid so a
specialty breakdown no longer orphans a ninth card on the platform-totals
grid (B21), and labelled the legacy laundry row in "Orders by module"
(B20). A full sweep of the other ~20 admin screens against the
portal-kit rules found and fixed: four more invented CSS tokens, three
static inline styles, six hand-rolled form controls swapped for
`Field`/`Select`/`TextArea`/`SearchField`, and — the largest class —
sixteen screens with no error handling at all on their initial data load
(an unhandled rejection left each stuck on its loading skeleton forever)
plus one (`SellerDetailClient`) that read a genuine network failure as
"this HomeKrafter doesn't exist." All sixteen now follow
`AdminDashboardClient`'s own `loadError` → `Notice` + Retry shape.

**R7 — motion review and verification.** No new motion needed — nothing
in R1–R6 added a transition outside the existing reduced-motion floor,
and the landing split's hover-expansion remains the one authored moment
per surface. Full verification pass (below) surfaced and fixed one
pre-existing, unrelated static-analysis false positive in
`lib/silent-failure.spec.ts` (`SellersClient.handleApprove`'s refusal
was actually caught, one function away, through a local `run()` helper
the scanner's per-function split couldn't see through — fixed by making
`run()` generic and returning the result, removing the nested `await`).

Verification: `npm run build`, `npm run lint` (0 errors), `npx tsc
--noEmit` all clean in `client/`; `npm test` — **58 suites / 700 tests**
in `client/`, **88 suites / 698 tests** in `server/` (read-only; nothing
under `server/` changed), all passing. Hand-computed WCAG contrast for
every new/changed token pairing in R1/R2; confirmed in-browser across
every phase (0 console errors) including `/`, `/gifts`, `/shop`,
`/admin`, `/admin/login`, `/admin/collections/curations`,
`/admin/sellers` (both tabs), `/seller`, `/seller/meal-plans`,
`/seller/listings`. The Playwright e2e layer
(`e2e/tests/a11y.spec.ts`, `focus-traps.spec.ts`, `header-capacity.spec.ts`,
`presentation.spec.ts`, `e2e/sweep.mjs`, `e2e/smoke-a5.mjs`) was attempted
against an isolated throwaway QA stack (`scripts/qa-up.sh`) and stood
down: Next's dev server refuses a second instance against the same
project directory even on a different port, and freeing it would have
meant killing the shared `:3000` dev server this environment already had
running. Judged disproportionate to what was being checked — every new
interactive element this pass added is an adoption of an
already-established kit primitive (`Field`/`Input`/`Select`/`TextArea`,
`SearchField`, the `Notice`+Retry pattern, the inline two-step confirm),
not a new interaction shape. The throwaway DB and QA env file were
cleaned up; the shared dev server was confirmed unaffected. A future
session with a spare git worktree should still run that list.

## 2026-09-16 (later) — Finishing the markup commission model, and a double-deduction it left behind

A prior session that day had started reversing M37's commission model —
buyer pays a markup, not the seller a deduction — and left it half-wired:
`resolveCartLine`/`resolveCartLines` renamed with a new required
signature and two callers (`CartService`, `OrdersService`) still calling
the old one, which **does not compile**. This session finished it, found
and fixed a real money bug the half-finished state would have shipped,
and audited every other reader of the columns it touches.

**The double-deduction.** Completing the wiring alone would have made
`SellerPayoutsService` deduct commission from a marketplace payout *and*
have the buyer already pay it — `OrderItem.price` is now the buyer-charged
figure (base + fee + GST), and the payout's `computeDeliveredEarningsTx`
was still summing `price * quantity` as "gross" and running it through
`computePayoutSplit`'s deduction. Fixed: a marketplace line is paid its
recorded `sellerAmount` in full, always — the fee was already collected
from the buyer, so it is never taken from a payout a second time.
Laundry (withdrawn) and WhatsApp snack earnings were never migrated to
markup pricing and still go through the old deduction, unchanged.
`allocateClaimedGross` (`payout-split.ts`) is the new piece: no pre-2026
`Payout` row recorded a marketplace/legacy split, so it attributes as
much of a seller's already-claimed gross to marketplace as could possibly
be true — capped at their lifetime marketplace gross — which is what
keeps a marketplace payout from ever being paid twice across the model
change.

**Seller-facing "earnings" figures were quietly measuring the platform's
own fee.** `SellerAnalyticsService`, the seller dashboard's "Today's
revenue", and both the admin seller-leaderboard and product-leaderboard
summed `OrderItem.price` — now the buyer-charged figure — as if it were
the maker's take-home. All four now read `sellerAmount` (falling back to
`price` on pre-migration rows, where it never carried a fee). The admin
dashboard's `modelledCommission` "what-if" figure divides the window's
GMV back down to its base before modelling a rate on it, so a real
embedded fee is never modelled a second time on top of itself.

**The admin catalogue's "Preview card" was showing admins a price no
buyer would ever see.** `AdminCatalogService.listProducts` had switched
to `mapProductForMaker` (base prices) for the whole list, including the
row that renders `<ProductCard>` under the label "As a buyer sees it".
Split: the list stays on `mapProduct` (buyer-facing, matching the client's
existing `Product` type); `getById`/`create`/`update` — which feed the
edit form — keep `mapProductForMaker`, where showing the maker's own
figure is the point.

**The listing-form "customer pays" preview was wrong twice.** It ignored
GST on the fee entirely, and it defaulted to an assumed 20% commission
even when the real rate hadn't loaded or was off — so a HomeKrafter could
be told "it'll be ₹120 for the customer" while the server would actually
charge ₹123.60, or shown a markup box at all while `commissionEnabled`
was false. `client/lib/commission.ts` now mirrors the server's
`markUp` arithmetic exactly (GST included), and absent/unloaded reads as
"no fee", never a guessed rate.

**`prisma/migrate-to-markup-prices.ts` didn't exist**, despite the
migration's own comment naming it as the deliberate, operator-run cutover
step. Written: dry-run by default, refuses to run twice without
`--force`, divides every stored price by the live markup factor so a
buyer sees the identical number immediately after it runs. Production has
had `commissionEnabled` on (20%, 18% GST) since 2026-09-05 under the old
model — this has to run at the moment this ships, or every price on the
site jumps ~23.6% with no line of this diff touching a row.

**Two test infrastructure bugs, found because the new tests exposed
them.** `AdminSettingsService`'s 5-second settings cache (added the same
day, for the hot catalogue-pricing read path) is invisible to the e2e
harness's `resetDatabase`, which truncates `PlatformSetting` with raw SQL
— so a settings assertion could read up to 5s of a *previous* test's
values, a flake with no apparent relationship to the test that failed.
`resetDatabase` now takes the whole `Harness` and calls a new
`AdminSettingsService.invalidateCache()`; `computePayoutSplit` gained the
matching fix (a zero-gross-but-enabled split was reporting the configured
rate instead of 0, the one case that class of bug hadn't been exercised
before this session's mostly-marketplace-only payout scenarios). Also
found and fixed while running the full suite: `meal-subscriptions`'s skip
test asserted on the *first* scheduled delivery, which fails every run
after 8pm IST once `menu-lock.ts`'s lock window has passed for a
next-day delivery — moved to the last delivery in the cycle. And
`section-flags`'s `shippingScope` tests were asserting the pre-2026-09-15
default ("a gift is always national" forces every craft listing to
`national` regardless of what's requested) — rewritten to test food's
real default and craft's real override.

Full server unit (562), server e2e (677, run `--runInBand` — the suite
has a documented fire-and-forget notification race under heavy parallel
load, pre-existing and unrelated to this work), and client (700) suites
green. New coverage: `test/unit/commission.spec.ts`,
`client/lib/commission.spec.ts` (rewritten for the GST-aware signature),
and `allocateClaimedGross`/zero-gross cases added to
`test/unit/payout-split.spec.ts`.

**Closed the same session:** the admin listing editor
(`AdminListingEditorClient`, editing on a maker's behalf) didn't pass a
`commission` prop to the shared `ListingForm`, so an admin never saw the
"customer pays ₹X" preview a HomeKrafter sees on their own edit screen —
it degraded safely (showed nothing extra, never a wrong number), but now
fetches `GET /admin/settings` alongside the listing and gets full parity
with the seller's own screen.

## 2026-09-16 — One checkout, marks instead of photos, and a gift that stopped calling itself a kitchen

Owner session over the G3 surfaces. Five of these are defects found in the
running product, not in review.

**"Mr Bean Teddy comes as kitchen."** A crocheted soft toy told buyers
"Tricity delivery in 2–4 hours", "Fresh batch prepared daily" and, on a
pincode outside the tricity, "Kitchen delivers within 15 km". Every one of
those read `shippingScope` without looking at `kind`, and `local` is the
value **every craft listed before the 2026-09-15 "a gift is always
national" rule still carries** — so this was most of the gifts catalogue,
not one row. `lib/product/delivery-copy.ts` branches on `kind` first: a
craft posts, full stop, and only food gets a kitchen's language. It also
stops reading a gift's `prepTimeMins` as minutes, which had been rendering
"(10080 mins notice)" for something made over a week.

**An approved listing that never appeared.** FuzzBall Factory's crochet
porcupine was `active`, `craft`, in stock and absent from `/gifts`. It is
**paused** — `isAvailable=false`, the maker's own "am I making this today"
switch — which is working as designed and is a data fix, not a code one.
What the hunt turned up is that `GET /vendors/:slug/products` filtered on
`PUBLICLY_LISTED` **only**, so a paused listing vanished from browse and
stayed on its own maker's storefront, openable and addable to a basket.
CLAUDE.md's rule is that a buyer needs both switches to pass; that query
was applying one.

**Cart and checkout are one page.** `/cart` listed the same lines as
checkout and its only unique job was a button to the other one. The basket
is now step 1 of `/checkout`, editable in place, and `/cart` redirects —
a redirect and not a deletion, because that path is in shared links and
the basket icon, and a 404 there reads as a lost basket. The old read-only
"Review items" step became "Delivery date", which is the part that was
genuinely per-shipment.

**Browse spreads the makers.** The ask was "i dont want that all first 10
products should be of same krafter". `spreadByMaker` is a round-robin over
the ranked list, not a shuffle: a shuffle would disagree between the server
and the browser (React #418), repeat a listing across pages, and show a
shared link something else. Ranking still picks *which* of a maker's gifts
leads; it just cannot own the first screenful. Default sort only — an
explicit price sort has to actually ascend.

**Categories draw marks, never photographs** (reversing G3 §5.1.3). A
listing's photo standing in for a whole shelf goes stale the moment that
listing sells, and shelves with no usable picture left the row half-built.
This immediately exposed the failure the registry exists to prevent, from
the other end: `mapCategory` **never returned `Category.icon`**, so every
chip fell back to the wrapped gift however carefully an admin had chosen
one — a column with no reader, the same bug that mapper's own `group`
comment already describes. `prisma/seed-category-icons.ts` fills a
starting mark for 70-odd known shelves, additive and idempotent, never
overwriting a choice (the `seed-avatars.ts` contract).

**"Pick your area" takes a pincode, not a list of sectors.** It was a
native `<select>` of twenty-one hand-written tricity areas, which opened
over the dialog it belonged to and had to be scrolled — and as *data* it
could only ever answer for the launch city, so somebody in Faridabad had
no way to say where they were. That is M36's waitlist bug on the buyer
side. `GET /pincodes/:pincode` now returns the centroid, which is the one
thing those coordinates are good for: M36 forbids writing them onto
`Vendor.lat`/`lng` because a 12 km error hides a real storefront from its
own neighbourhood, while a buyer's position only orders the grid and is
never a gate.

**Product cards carry arrows** when a maker uploaded more than one photo.
They sit above the card's stretched link and stop the event, or an arrow
navigates instead of advancing; they are real buttons, so a keyboard
reaches them; and they are not rendered at all for a single photo.

Tests: 703 client (58 suites).

## 2026-09-16 — G3: the gifts page, and an icon vocabulary

`docs/GIFTING-REWORK.md` §5–§6, built on G1's taxonomy. The page now opens
on the departments a buyer can actually shop, and every mark on it is a
choice an admin made rather than a slug somebody mapped in code.

**Icons are a committed catalogue, not a runtime fetch.**
`scripts/build-icons.mjs` pulls 45 bodies out of `@iconify-json/{lucide,
lucide-lab,hugeicons}` at build time, normalises them to one 1.5px stroke,
and writes `lib/icons/icon-bodies.generated.ts` — 4.9 KB gzipped, nothing
fetched at build or request time, no attribution owed (ISC/MIT).
`@iconify/react` was the three-line version and is the wrong shape here: it
asks `api.iconify.design` for icon data at runtime, which is a third-party
host on the request path (`images.remotePatterns` is empty on purpose), and
it is a client component that renders an empty span until it mounts.
`components/ui/Icon.tsx` has no hooks and no browser APIs, so from a Server
Component it costs the browser nothing.

**Two vocabularies, one per level.** Department tiles keep the hand-drawn
two-tone pine-and-gold marks (M33) — **six new ones**, because the gift
taxonomy has ten departments and that file was drawn for four craft
categories, so six tiles would have fallen back to the wrapped gift. The
first pass at three of them was wrong in a way only rendering shows: the
yarn ball with two ears read as a cat, or to a second look a cartoon bomb.
It is a bear's head now. Subcategory chips, filter rows and attribute
options take monoline icons.

**`Category.icon` is picked, never derived.** A slug→icon map in code only
covers the shelves that existed the day it was written — which is how
seventeen tiles ended up on one basket emoji — so the id is a stored value
an admin chooses from `lib/icons/registry.ts` on
`/admin/catalog/categories`, and a shelf minted next week gets a mark with
no deploy. That editor asked an operator to **type** the id until this
milestone; it is a grouped picker with a live preview now, because the
failure mode of the text box was silent (an unrecognised id falls back and
looks like a shelf nobody got round to). `icon-registry.spec.ts` fails the
build when the registry and the generated file disagree in either
direction, when a `craft:` id has no art, and on any body carrying
`<script`, an `href`, an `xlink:`, an inline handler or a hardcoded hex —
`Icon` writes these through `dangerouslySetInnerHTML`, which is safe only
because the input is a committed build-time constant.

**Emoji have left the browse pages.** `lib/category-emoji.ts` is deleted;
`/shop`'s chips draw the same `<Icon>`. An emoji renders differently on
every OS, and the fallback basket was the page's one AI-slop tell.

**The `/gifts` page is the departments now.** The photo wash is gone — a
decorative gradient sized at a third of the viewport, so on a page whose
entire job is to show handmade objects, the objects started below the fold.
The photograph moved into the department tiles, where each face is **a real
listing's own photograph** chosen server-side, with the department's mark as
a corner badge. Only departments with something live are drawn (D2): the
tiles this replaces had 18 of 26 dimmed and disabled, so most of the control
was dead controls. Choosing one discloses its subcategory chips rather than
navigating — the buyer's side of the listing form's own rule.

**A sentence, not a wall of pills.** "A gift for **anyone** for **any
occasion** under **any budget**" — and those three selects *are* the
recipient, occasion and price controls, with deliberately no second pill for
any of them, because two controls for one filter is how a page ends up
disagreeing with itself. Native `<select>`, for the same reason `SortSelect`
is: the platform's own picker beats anything we would write for eight
options. Recipient is the one control that reloads, because it is a G1
attribute answer and `mapProduct` does not carry attribute values onto a
card — there is nothing client-side to match it against.

**The card states a fact or says nothing.** `lib/gift/fact-line.ts` reads
`fulfilment`, `prepTimeMins` and `isPersonalisable` and returns `null` far
more often than a sentence — a missing `fulfilment` is never read as "ready
to ship", which would be the platform promising a dispatch date on a maker's
behalf. It is the slot that used to carry "Authentic" and a size label
reading "One". A prep time under a day prints no number: "Made to order · 3
hours" on a handmade object reads as a mistake.

Also: the grid is **4 across at 1440** (it was 6, which on 1352px of
container is a ~210px card — too small to judge the one thing the grid
exists to let somebody judge); a sticky translucent toolbar with a solid
fallback under `prefers-reduced-transparency`; Dispatch and Personalisable
facets, both reading G1 columns now carried by `mapProduct`; a "Coming up"
strip whose countdown is computed server-side and shipped as text (the M12
React #418 rule); and the "Picks" facet is gone, its one real value kept as
"On sale".

Found by rendering rather than review: `auto-fit` collapsed the empty tracks
and stretched a two-department catalogue into two wide bars (`auto-fill`
holds the tile size), and the Coming-up strip linked at `/occasions/:slug`,
which 404s — occasions live at `/collections/:slug`.

**`/gifts` now makes six API calls per render** (products, categories,
departments, facets, occasions, vendors) against a 120-request-per-minute
throttle. One visitor is fine; a crawler or a sweep is not, and §5.4's move
of filtering to the server is where that gets resolved.

**A refinement pass over the built page** (apple-design + impeccable) found
four things worth recording. **Every corner on the new surfaces was
square**: the CSS referenced `--hk-r1/r2/r3` and `--hk-shadow-1`, none of
which exist — the real names are `--hk-r-sm/md/lg/xl/pill` and
`--hk-shadow-card`, and an undefined custom property fails to nothing
rather than loudly. The toolbar and the tiles declared **elevation twice**
(a 1px border under a soft shadow is the ghost card), so each now states
itself once — the toolbar with its border and blur, the tile with its
border and a surface change on hover. The finder sentence wrapped as
"A gift for [anyone] for" / "[any occasion] under [any budget]" at 390px,
stranding a preposition at the end of a line pointing at nothing; a clause
is now a word and the blank it governs, unbreakable, so it wraps to the
three lines §5.1.2 asks for. And a department tile's name and its count
were the two ends of a three-column row, so a wrapped name pushed its own
count to the far edge — they are one stacked group now, since proximity is
what says they belong together.

`.hk-wonk` is applied to the `/gifts` `<h1>`, which is the decision
DESIGN.md deferred to this milestone, with `letter-spacing: -0.02em`
because Fraunces reads loose at 40px. The caret is themed site-wide: it
shipped as a stock blue bar in a pine-and-gold form, which is a browser
surface belonging to no design system.

Tests: 677 client tests (57 suites), 143 of them the new icon registry scan.

## 2026-09-16 — G1: the gift taxonomy, and what a shelf asks

`docs/GIFTING-REWORK.md` §3–§4, the server half. All additive: every new
column is nullable or defaulted and every new table starts empty, so a live
catalogue is unchanged until the seeds run and an admin fills them.

**What a shelf asks is data now, not code.** Four tables —
`AttributeDefinition` → `AttributeOption` → `CategoryAttribute` →
`ProductAttributeValue` — replace `client/lib/sell/listing-families.ts`,
a hardcoded slug map that had already drifted from the database: five live
craft shelves appeared in no family, so thirty bangle listings were asked
the generic question set, and the server knew nothing of families at all
and so could not refuse a wrong answer. Rows rather than a JSONB column,
because a facet count is a `GROUP BY optionId`, an option's label can be
renamed without rewriting every listing that chose it, and "did this edit
change something material" is a set comparison. Counts are computed from
rows, never incremented (M15).

**The server validates, and a refusal is a sentence.**
`catalog/attribute-values.ts` is pure and the client mirrors it more
loosely, the identifier-parser direction. A missing required answer or an
unknown option is a 400 with `problems: [{ field, message }]`; an answer to
a question the shelf does *not* ask is dropped rather than refused, so
moving a listing between departments does not meet a wall of errors and a
client built before an admin edited the question set keeps working. Two
flags carry rules: `trustSensitive` (allergens, nickel-free, vegan, age
suitability, 925 silver) is **never filled in by a machine**, and `material`
is M22's material change per attribute — editing the metal a bangle is made
of re-queues a live listing; changing a colour swatch does not.

**Absence is still not an answer.** No row for "metal" matches no metal
filter and is never read as "none of them". A facet is offered only once
half the listings in view have answered it, and `GET /catalog/facets`
returns `unanswered` so the sheet can say "12 listings haven't said" — a
buyer cannot otherwise tell "none match" from "nobody was asked".

**Three endpoints.** `GET /catalog/departments` returns only departments
with something live on them (D2 — 18 of 26 live tiles were dimmed and
disabled, so the dead controls were most of the control), each faced with a
real listing's photograph, never stock or generated imagery.
`GET /catalog/facets` takes the **same query** `GET /products` takes and
builds its `where` from the same function, because a facet count computed
from a different filter than the grid is a number that disagrees with the
page under it. `GET /seller/listings/schema/:categoryId` hands the form the
same question set the server validates against. `GET /products` gained
`attr[key]=`, `recipient=`, `fulfilment=` and `personalisable=` — **OR
within a facet, AND across facets**, which is the intersection today's page
gets wrong (ticking "Earrings" and "For Her" returns every earring *plus*
every for-her item).

**A shelf is archived or merged, never deleted.** `archivedAt` retires one
while every link and order pointing at it keeps resolving — which is how
M58's recipient shelves stop being categories once recipient is a facet —
and `mergedIntoId` folds the live "Home Décor"/"Home Decor" pair into one,
moving the listings across and 301ing the old slug. A merge does not
re-queue what it moves: an admin tidying our own duplicate must not take a
live catalogue off sale.

**D10 shipped with it: a courier and an edible gift.** Chocolates stay on
the gifts side rather than moving to `food`, which would have taken fourteen
live listings off sale while `foodOrdersOpen` is off — so `kind === 'craft'`
is no longer the whole courier predicate. A listing under Chocolates &
Edible Gifts travels only when its maker has marked `heatSafePacked`;
absent, it is local delivery. The default fails toward not putting it in a
van, because the cost of the other direction is melted chocolate arriving
as somebody's gift and a refund a home maker pays.

**`Product` also gained** `fulfilment` (NULL matches neither Dispatch
filter — how long it takes stays `prepTimeMins`, so the Pre-order badge
keeps one source of truth), the four personalisation columns (D11; the
buyer-facing half is G4), `packedWeightGrams`, and D13's compliance fields
(`netQuantity`, `genericName`, `countryOfOrigin`). Nothing here publishes a
pickup address — that question went to counsel and M36b stands.

**Seeds and the data pass.** `seed-gift-taxonomy.ts` (ten departments, 40
subcategories) and `seed-gift-attributes.ts` (42 questions, 144 options) are
additive and idempotent, verified by running each twice. The taxonomy seed
**adopts** the live shelf a department replaces rather than minting a twin
beside it; the rename is left to the admin-approved data pass, because a
seed that renamed a live shelf would be deciding something a person is
supposed to approve, to a name that is in shared URLs. Nothing is re-filed
automatically: `prisma/propose-recategorisation.ts` is read-only and
prints a CSV with the matched word on every row, including the listings it
could not place.

**Three admin screens, so the taxonomy is editable by the people who own
it.** `/admin/catalog/categories` grew a per-shelf editor (description,
synonyms, icon) and the two decisions a taxonomy needs: retire and merge.
Both are inline two-steps with the sentence saying what will happen *before*
the button — the portal's no-`window.confirm` rule — because a prompt cannot
explain that a merge moves listings and leaves the old address working, and
that is the whole thing worth knowing before pressing it. Merge targets are
filtered to the same side of the catalogue.

`/admin/catalog/attributes` is the question set itself: what each question
asks, its answers, and which shelves ask it. The three switches
(`trustSensitive`, `material`, required-vs-optional) are explained **once**
in a legend above the list rather than repeated on every card — the first
version put the same three paragraphs on each of forty-two cards, so one
question filled the screen; three now fit above the fold.

`/admin/catalog/recategorise` proposes where each live gift belongs and
moves nothing until somebody agrees with it, one row at a time. There is
deliberately no "move them all" button (M36: a guess written onto a real
storefront looks authoritative). Every row shows **the words it matched**,
and the listings the rule could not place have their own filter rather than
being dropped — those are the ones that most need a person. The matcher is
one pure module shared with the CLI script, so the CSV reviewed offline is
the same set of proposals the screen approves.

Exercised in a browser against a scratch database, which found two things
review had not: the "already there" check read only the `ProductCategory`
join, and pre-M58 rows carry a primary with no join row — so the screen
offered a move onto the shelf a listing was already filed under (suggested
moves 7 → 5, "Already right" 0 → 2). Fixed in both callers.

Tests: 531 server unit tests (25 new — attribute validation, the courier
rule, and the admin-only structural scan).

## 2026-09-16 — Hanken Grotesk, and Fraunces as a variable face

DESIGN.md's typography phase, shipped ahead of the `/gifts` redesign
(`docs/GIFTING-REWORK.md` D12, owner: redesigning a page on a font that is
about to change means doing the spacing twice). No layout was touched.

**The body face is Hanken Grotesk.** It replaces IBM Plex Sans, whose
corporate-UI voice reads as institutional SaaS on a page about somebody's
kitchen. Same three weights (400/500/600), so the type ramp did not move
and nothing was respaced: measured after the swap, `/shop` and `/gifts`
keep a 509px header search field at 1280 and 1440 (the M34 floor is
210px), and no route at 1440/1280/390 scrolls sideways.

**The swap is one line, in `tokens.extend.css` rather than the
`globals.css` next/font bridge** — the third documented override of
`tokens.css`, which stays untouched and stays law. That file is also the
native apps' theme source (`mobile/ npm run theme` reads `tokens.css` +
`tokens.extend.css` and never sees `globals.css`), so declaring it in the
bridge would have left the web on Hanken Grotesk and both apps on Plex
Sans, from a file claiming the site has one body face. The value names the
family twice on purpose: the browser resolves `var(--font-hanken)` to
next/font's hashed family, and the generator reads the quoted
`'Hanken Grotesk'` to build the `@expo-google-fonts/hanken-grotesk`
export names. `mobile/` swapped its dependency and regenerated.

**Fraunces now loads as the variable file** (`axes: ['SOFT', 'WONK']`),
not four static instances. `font-variation-settings` does nothing to a
static instance, so the "hand-lettered jam-label" display treatment
DESIGN.md asks for was unreachable before this. `.hk-wonk` in
`globals.css` carries `SOFT 75, WONK 1`; it is **applied to nothing yet** —
which headings take it is a design decision that belongs with the browse
redesign, and it is measured at ~1px of width so applying it later
reflows nothing.

**Kalam is loaded for the maker's-hand annotations** with a
`.hk-annotation` class, also unused so far (phase 2 puts it on featured
tiles). The ration is in the class comment and in CLAUDE.md: max two per
screen, always `aria-hidden`, never the only place a fact is stated. It is
kept out of `tokens.extend.css` on purpose — no app screen draws an
annotation, and a token there would owe a font in the binary.

**Contrast re-measured, and one failure is older than this change.**
`e2e/tests/a11y.spec.ts` and the full `node e2e/sweep.mjs` (174 visits)
report exactly one: `MakerPortrait`'s initials disc on `/shop`, terracotta
on the canvas at 4.23:1. The same run against live production fails
identically, so it predates the font and is left for its own fix.

## 2026-09-16 — G0: Handcrafted Gifts clean-up

The first milestone of `docs/GIFTING-REWORK.md` (plan and research written
2026-09-15; owner answered its decisions on 2026-09-16). Small fixes to the
live `/gifts` page that do not wait on the new taxonomy. Measured on
production beforehand: 86 gifts, 9 makers, 31 craft categories.

**Parent shelves are selectable (D3).** 30 jewellery and 11 candle listings,
48% of live gifts, were filed directly on a parent shelf, and a parent
rendered as a heading with no chip and no checkbox, so no category filter
reached them. CLAUDE.md M58 already said "a parent is browsable"; the page
never did it. `lib/category-sections.ts` gains `shelfFamily` and
`expandShelfSelection`; the chip row puts each parent before its children,
the sheet gives each group an "All …" row, and a parent's count is its
listings plus its children's, each listing once.

**Empty shelves are hidden on `/gifts` (D2).** 18 of 26 tiles were disabled.
This reverses M56's "dimmed, never hidden" on `/gifts` only; `/shop` is
unchanged, and makers and admins still see every shelf in their pickers.

**Sold out sorts last, and the default is "Recommended" (D9).** No gift has a
review, so "Most loved" sorted on nothing, and the first row at 1440px was
six sold-out Rakhi hampers. `lib/gift-sort.ts#sortGifts` splits sold-out off
in every sort; the default leads with gifts for a dated occasion within six
weeks, then rating, then newest (the API's tiebreak is creation order,
which put the oldest listings first; checked against live data on a local
production build). Which occasions count as soon is decided by the Server
Component and passed as ids, so the browser never reads the clock (M12). The
URL key stays `most-loved`; `SortSelect` takes a `defaultLabel`.

**No location popup on `/gifts` (D8).** Every gift ships nationwide and the
modal's copy was about kitchens cooking nearby.

**The card's grey line says only what a column records.** "Authentic" (every
unreviewed listing older than a month) and a size of "One" (the guided form's
default, 65 of 86 gifts) are gone site-wide; a card with neither a review nor
a real size prints no line. `.priceRow` now anchors to the bottom, since
`space-between` floated the name to the middle once the line could be absent.

**`getCraftProducts` asks for 500, not 100.** `/gifts` filters client-side,
so the 101st live gift would have silently vanished, the failure `/shop` hit
at 113 food listings.

**Taxonomy names compare with accents folded.** Production has "Home Décor"
(top level) and "Home Decor" (under Candles & Home). Every duplicate check
used Prisma's `mode: 'insensitive'`, which folds case only, and
`seed-craft-subcategories.ts` checked only under the same parent.
`server/src/common/fold-name.ts` folds case, Latin accents and whitespace
(not Devanagari vowel signs, which are marks too, and not "&"/"and" or
plurals); it is used by admin category create/rename, occasion create, both
taxonomy-suggestion paths and all three category seeds, which now treat a
same-named shelf anywhere on their side as already there. The existing
duplicate rows are not merged yet; that is the G0 data pass.

Tests: `lib/gift-sort.spec.ts` (new), `lib/category-sections.spec.ts`
(parent expansion), `test/unit/fold-name.spec.ts` (new),
`test/unit/occasion-create.spec.ts` (accent duplicate). Client jest 523
passed; server unit 502 passed; server typecheck clean; seeds typecheck.

## 2026-09-15 — R3: cash and payouts (server)

Milestone three of `docs/RIDER-APP.md`: the cash a rider collects on a
COD delivery (R2's `cod_collected` ledger row) now has somewhere to go.
A rider can deposit it back by UPI and self-report the UTR; an admin
verifies or rejects; a weekly payout is generated per rider, taking the
current cash debt out of what they're owed, and is paid or rejected the
same "records a settlement, does not perform one" way the seller payout
queue has worked since M15. No schema change — R1 landed the whole §3
shape (`RiderCashEntry`, `RiderDeposit`, `RiderPayout`, including the
`@@unique([riderId, periodStart, periodEnd])` a generate call needs to be
idempotent) in one migration, confirmed again by `prisma migrate diff`
against a scratch database (only the known pre-existing
`Product.allergens` default-value line, unrelated to this milestone).

**`src/rider/cash-ledger.ts` — one pure module, and every reader now goes
through it.** `balanceOf` (sum a rider's ledger rows), `isCodBlocked`
(strict `>`, matching R2's own dispatch contract — a rider sitting
*exactly* at their limit is still fine for one more COD offer, not
refused for having no room left), and `deductionFor({ mode, entries,
earnings, now })` — §2.4's payout arithmetic. `deduct_from_payout` (the
default) takes the whole current balance, capped at what the payout is
worth; `deposit` mode only counts entries older than a week
(`DEPOSIT_GRACE_DAYS`), the grace §2.4 promises a rider who has said
they'll pay it back themselves. Neither ever goes negative or above
`earnings`. `dispatch.ts`'s per-job cash-limit filter now calls
`isCodBlocked` instead of repeating the comparison inline.

**Deposits: pending, then verified in the same transaction as the ledger
entry.** `POST /rider/cash/deposits` refuses an amount over the current
balance and writes nothing to the ledger yet — only a `RiderDeposit` row,
`pending`. `POST /admin/rider-deposits/:id/verify` (scope `finance`,
`Idempotency-Key`-guarded) flips the status to `verified` **and** writes
the `deposit` ledger entry (negative — the sign convention) inside one
transaction, guarded by `updateMany({ where: { status: 'pending' } })` so
a double-click can't deduct twice. The UTR's own DB-level uniqueness
(already on the R1 schema) turns a duplicate submission into a 409
naming it, rather than an admin discovering the same payment claimed
twice by hand.

**Payouts: `generate` is idempotent per rider+period two ways at once.**
For each approved rider, a `findUnique` on the row's own unique key skips
anyone already generated for this exact window before writing anything —
calling `generate` twice with the same period produces one payout, not
two. The unique constraint itself is the backstop against two concurrent
`generate` calls racing past that check: a P2002 on one rider's insert is
caught and treated as "somebody else just won this one," not a failure
of the whole batch. Riders who earned nothing this period are skipped —
a zero-row payout tells nobody anything. `pay` (`{ reference }`) records
that a transfer happened out of band; it performs none, same M15 rule the
seller payout queue has always followed. `reject` reverses the deduction
with an `adjustment` ledger entry rather than deleting the
`payout_deduction` row — the ledger keeps both the original deduction and
its reversal on record. Both `generate` and `pay` are
`Idempotency-Key`-guarded per the brief; `reject`'s own guarded
`updateMany` already makes a retry a 409 rather than a double reversal.

**`PUT /admin/riders/:id/cash-adjustment` — the escape hatch for a
mistake.** Signed (`amount` can be negative), a `note` is required (same
reason every refusal in this codebase carries a sentence: this write
isn't self-explanatory from its own type), audited, and
`Idempotency-Key`-guarded. It sits on `AdminRidersController`
(`riders`-scoped) but declares a **handler-level** `@RequireAdminScope
('finance')` override — `RequireAdminScope`'s own doc comment names
exactly this shape as the intended use of that escape hatch, and this is
a direct write to the cash ledger, the same section every other
money-moving rider route sits under.

**`GET /rider/cash`** — balance, limit, `codBlocked` (`isCodBlocked` on
the current balance), settlement mode, pending deposits, a paged ledger,
and `companyUpiId` (`rider.companyUpiId`, a new `PlatformSetting` — `null`
until an admin types one into `/admin/settings`, which is what tells the
app to hide the pay button and say "Ask support how to deposit" instead
of rendering a placeholder VPA nobody should pay). **`GET
/rider/earnings?from&to`** — per-job pay rows (`mapEarningsJobForRider`,
new in `rider-jobs.mapper.ts`, same "areas only" rule as the job-history
mapper — `pickupArea`/`dropArea`, never a street line), totals, and this
rider's payout history.

**Review fix — the same cash was charged twice in two ways.** A deposit
still awaiting verification was ignored both by payout generation (a rider
who sent ₹500 on Monday had ₹500 deducted again on Sunday) and by the
deposit form (two pending deposits could together exceed what was owed).
And deposit mode summed only ledger entries older than 7 days, so a
deposit made yesterday against cash collected ten days ago left the ₹500
looking overdue. `deductionFor` now subtracts pending deposits and treats
grace as "collected in the last 7 days"; `depositableAmount` caps a new
deposit; the app's deposit sheet uses the same figure. Pinned by new unit
cases and an e2e case that generates a payout while a deposit is pending.

**Docs:** `docs/API.md` gains the R3 route table with verbatim response
shapes; `docs/RIDER-APP.md`'s status line moves to "R3 built"; this
entry.

## 2026-09-15 — R2: deliveries move (server)

Milestone two of `docs/RIDER-APP.md`: the fleet actually carries a
parcel. A `DeliveryJob` can be dispatched by hand from `/admin/deliveries`,
offered to the nearest eligible online rider on a 5s tick, accepted or
declined, walked through arrival/pickup/drop with photo proofs and a
geofence, delivered against a constant-time OTP compare, and the order it
belongs to moves with it. Cash is recorded on delivery (a ledger row);
spending it is R3. No `client/`, `mobile/` or `rider/` changes beyond the
one `UploadPurpose` type union entry both packages already share.

**`DispatchService`, off by default (`RIDER_DISPATCH_ENABLED`).** Same
`setInterval` + env-gate + single-flight-guard shape as
`ShippingService`'s reconciliation poll: every 5s it expires offers past
their `expiresAt` (job back to `unassigned`), then offers each
`unassigned` job to the top of `rankCandidates` — approved, online, a
location fix inside 120s, holding no other active job or live offer
anywhere, in the job's zone (or home-zoned to it), and, only on a COD job,
not already over their own cash limit with this job's amount added.
Nearest by straight-line distance to pickup, ties broken by fewest
deliveries today. A job with no candidate for `rider.unassignedAlertMin`
raises a `riders`-scoped admin an `account`-category alert once (in-memory,
cleared the moment a candidate is found — a restart re-arms it, which
costs one duplicate message). `DispatchService.tick(now)` is exposed
directly so the e2e suite drives it deterministically rather than waiting
on the real timer, per the brief.

**One new column, everything else was already there.** R1 landed the
whole §3 shape in one migration so R2 wouldn't need a schema change —
true for everything except the delivery-OTP wrong-guess counter.
`DeliveryJob.otpAttempts` (`20260914150000_r2_delivery_jobs`) is the one
addition; 5 wrong guesses (`otp-lock.ts#isOtpLocked`) locks the job to
support and every further guess is refused without even comparing it.
`prisma migrate diff` against a scratch database confirms the tree is
otherwise in step with `schema.prisma`.

**Rider settings are `PlatformSetting` rows under a `rider.` prefix**
(`RiderSettingsService`), read the same way `AdminSettingsService` reads
everything else — missing rows fall back to the brief's own defaults
(`basePay` 2500, `perKm` 600, `freeKm` 2, `waitPerMin` 100, `freeWaitMin`
10, `arriveRadiusM` 300, `offerTimeoutSec` 45, `unassignedAlertMin` 10, all
paise/metres/seconds as named). Deliberately **not** folded into the
general `/admin/settings` screen's typed interface — these are dispatch
internals nobody has asked to tune from that screen yet, and the
underlying mechanism is identical so a `rider.*`-scoped admin surface can
read/write the same rows later without a schema change.

**`rider-pay.ts#payFor` computes in integer paise, always** — the R1–R4
brief's cross-cutting money rule. Distance is billed in whole 0.1km,
rounded half-up, beyond `freeKm`; wait in whole minutes beyond
`freeWaitMin`. `RiderJobsService` writes the rupee figure (`/100`) onto
`DeliveryJob`'s `Decimal(12,2)` columns twice: an estimate at job
creation (distance is known, wait is not), the real figure at
`picked-up` (actual wait time between `arrivedPickupAt` and now).

**COD is split proportionally, never dumped on one kitchen or one
address** (`cod-split.ts#allocateCodAmount`, pure). A multi-vendor COD
order's collectible cash is split by each vendor's own line subtotal
first, then a vendor with lines to more than one address splits its own
share the same way — every group but the last rounds normally, the last
absorbs whatever rounding left over, so the parts always sum to the
order's real total.

**Addresses: a third, narrower surface for `VendorProfile.pickup*`
(M36b names two).** A rider sees the pickup address only while holding a
job `accepted`/`at_pickup`, and the buyer's address/phone only
`picked_up`/`at_drop` — all of it in one function,
`rider-jobs.mapper.ts#mapActiveJobForRider`, split from every other
mapper in that file by a marker comment.
`test/unit/rider-address-privacy.spec.ts` fails the build if a pickup or
buyer-address field is read anywhere else in the file, and separately
proves the gated function still actually reads them (a canary against the
region silently emptying out). The delivery OTP itself never reaches a
rider-facing mapper at all — only `mapDeliveryForBuyer` returns it, and
only before the job is delivered.

**A fleet job moves its order forward exactly like a Shadowfax parcel
does, read from a different carrier** — `DeliveryOrderReconcileService`,
`ShippingService.reconcileOrderStatus`'s shape, shared by
`RiderJobsService` (`picked-up`/`deliver`) and `AdminDeliveriesService`
(`override-deliver`) rather than kept as two copies. The weakest job
decides (`shipped` once every job is at least `picked_up`, `delivered`
once every job is `delivered`), never backwards, and an order line no
`DeliveryJob` covers blocks the change entirely — the M57 mixed-basket
lesson, applied to the fleet.

**Every `/rider/jobs/*` transition is one guarded `updateMany({ where: {
status: from } })`.** `POST .../deliver` compares the buyer's OTP in
constant time and requires a `drop` proof first; `POST .../picked-up`
requires a `pickup_rider` proof; `POST .../fail` requires a
`failed_attempt` proof — the last needing its own upload route,
`POST /rider/jobs/:id/failed-photo`, which isn't in the brief's literal
§4 list but is required by the same section's own proof-gate rule (no
other route exists to satisfy it). All three proof routes, plus the
seller's `POST /seller/deliveries/:jobId/handover-photo`, use the
**public** upload pipeline under a new purpose, `delivery` — added to
both `UploadPurpose` unions (server and `client/lib/api/uploads.ts`,
unused by any `client/` screen but kept in step per that file's own
rule). `POST /rider/duty` going online needs an approved rider and a
location fix — **not** a clear cash balance (that only filters which
*offers* reach a rider, D9); going offline is refused while a job is
still theirs.

**Buyer and seller each get a narrow, phone-free view.**
`GET /orders/:id` gains `delivery: { status, riderFirstName, otp }` (otp
present only before delivered; on a multi-kitchen order the *least
advanced* job is surfaced, so a buyer sees the parcel that still needs
attention, not a sibling kitchen's already-delivered one).
`GET /seller/orders/:id/delivery` gives a HomeKrafter the same shape
minus `otp`, plus `vehicleType` — deliberately no rider phone (D14: that
line is the rider's to the buyer, not the kitchen's).

**`POST /admin/deliveries`, alone among this file's routes, is scoped
`orders` rather than `riders`** — dispatching a parcel for an existing
order is an orders-desk action, and an operator working that queue
should not also need the rider-fleet review section. Every other
`/admin/deliveries/*` route (`list`, `detail`, `reassign`, `cancel`,
`override-deliver`) stays `riders`-scoped, the section the rest of the
fleet's admin surface already lives in.

**Two concurrent accepts on the same live offer: exactly one wins**, and
the e2e proves it as a genuine race (`Promise.all`, not a
sequential retry) — the offer and the job transition in one Prisma
interactive transaction, so a job-side guard failure rolls the offer's
own status write back with it rather than leaving the two disagreeing.

Docs: `docs/API.md` (the full R2 route table), `docs/DATA-MODEL.md`
(`otpAttempts`, the reconcile/dispatch/pay/cod-split modules),
`docs/DEPLOY.md` (`RIDER_DISPATCH_ENABLED`, zone seeding before turning
it on), `.env.example`, `docs/RIDER-APP.md`'s status line, this file's
own M36b paragraph (now three surfaces) and Rider fleet section.

## 2026-09-14 — R1: riders exist (server)

Own-fleet delivery, milestone one of `docs/RIDER-APP.md`: server-side
onboarding only. A shopper can become a rider, fill in the application,
upload KYC documents and be reviewed and approved by an admin. Nothing
here dispatches a job, moves cash or pays anyone — that is R2/R3/R4. No
`client/`, `mobile/` or `rider/` changes.

**`UserRole.rider`** joins `consumer|seller|admin`, minted only through
`POST /rider-enrolment` — a signed-in shopper flips role and gets a fresh
token pair (role rides in the JWT, so the old token still says
`consumer`). A seller or admin account is refused with a `409` naming the
reason; enrolling twice as the same rider is idempotent. The route
deliberately carries **no `@Roles(...)`** — the brief's shape was
`@Roles('consumer', 'rider')`, but `RolesGuard` throws its own 403 for
anyone outside that list before the handler runs, which would make the
seller/admin refusal unreachable. `rbac-structure.spec.ts` now scans
`src/rider/*.controller.ts` for `@Roles('rider')` too, with this one file
allowlisted and a structural assertion that it really carries no role
decorator (so the allowlist can't quietly go stale).

**The schema lands in one pass** (`Rider`, `RiderDocument`,
`DeliveryZone` plus, so the model settles once, R2/R3/R4's `DeliveryJob`,
`DeliveryOffer`, `DeliveryProof`, `RiderLocationPing`, `RiderCashEntry`,
`RiderDeposit`, `RiderPayout`, `RiderSosEvent` — see `docs/DATA-MODEL.md`).
Two migration files, not one: Postgres refuses to *use* an enum value
added by `ALTER TYPE … ADD VALUE` in the same transaction that added it
(the M22 lesson, same split), and this change adds `AdminScope.riders`
**and** backfills it onto every existing admin in the same family of
files. `AdminScope.riders` follows the M47 rule to the letter — every
*existing* admin gets it, including an intentionally-scoped sub-admin,
because that is the same call M47's own migration made.

**KYC documents never touch the public upload store.** `RIDER_KYC_DIR`
(new env var, gitignored `.private/` locally) is a directory nginx never
serves; `RiderDocumentsService` reuses the same re-encode pipeline
(`sniffImage` + `processImage` — EXIF strip, capped WebP) but writes
straight to disk there. No API response, anywhere, ever returns a
`storageKey` or a file path — the only read is
`GET /admin/riders/:id/documents/:kind/file`, which streams the bytes to
an authenticated, `riders`-scoped, audited admin request.

**The brief's `{ message, missing: string[] }` 400 shape doesn't survive
this API's actual envelope.** `AllExceptionsFilter` normalises every
thrown error to `{ error: { code, message } }` and drops any other field
— so a structured `missing` array would be silently stripped before a
client ever saw it. `POST /rider/me/submit` and
`POST /admin/riders/:id/approve` instead throw `BadRequestException` with
an **array of strings**, which is the filter's own already-supported
multi-item shape (the same one class-validator's field errors use): Nest
joins it into one sentence and marks the response `VALIDATION_ERROR`.
`describeMissing` (`src/rider/missing-item-labels.ts`) turns each raw key
into a short clause first. Found writing the e2e spec, not in review — an
assertion on `body.missing` that would have silently passed against
`undefined` had the test not also asserted the array's *contents*.

**Required documents follow the vehicle, and `ev_bike` is a bicycle.** A
sub-250W electric cycle needs no DL or RC in India — `ev_bike` is treated
exactly like `bicycle` in `requiredDocumentKinds` (`src/rider/
required-documents.ts`), with its own comment saying so, so an e-cycle
rider is never asked for paperwork nobody issues them.

**Two migrations were briefly out of order** after the repo moved under
this session: `20260914130000_product_allergens` (a separate, already
merged and already-deployed change) sorted between the two draft names
this milestone first used. Renamed to `20260914140000`/`20260914140100`
so they apply after it; verified clean on a fresh scratch database both
ways — `migrate deploy` in file order, then `migrate diff --exit-code`
against `schema.prisma` with zero rider-attributable drift. (One
pre-existing, unrelated line of drift remains from the allergens
migration itself — a DB-level default the Prisma model never declared,
the same class of gap M47/M50 already documented and is not this
milestone's to fix.)

Also: the D5 zone circles ship seeded nowhere yet (that's the admin
screen's `POST /admin/riders/zones`, exercised by the e2e spec's own
fixture) — `prisma/seed-rider-zones.ts` from the original brief is
deferred, since R1 has no dispatcher to hand a seeded zone to yet and an
unused seed script is a stale one within a milestone.

## 2026-09-14 — The landing page, judged and repaired

A design review of `/` run against `DESIGN.md`, the craft floor and the
mechanical detector. Four defects in the hero reached well past the hero;
the rest is motion and surface craft. No endpoint, model or copy claim
changed.

**The scroll-expansion hero was leaking into the whole app.** Its `keydown`
listener sat on `window` and called `preventDefault` on Space, ArrowDown and
ArrowUp whenever the page was scrolled to the top — for any target on the
page. The header search field is at the top of the home page, so it could
not take a space: "mango" typed and "mango pickle" did not. It now ignores
keys aimed at a field, a control, anything focusable or editable, and
anything held with a modifier.

**The home page was serving no `<h1>`.** The split screen — brand lockup,
heading, both doors — was mounted only once `progress >= 1`, so the entire
proposition existed only after somebody scrolled, and `#hk-hero-brand` (the
element `HeaderClient` observes to decide when the landing bar turns solid)
was absent at first paint. It is in the document from the start now and
occluded by the stage, which is opaque and covered it anyway. And the `<h1>`
itself read **"FROM HMETO THE WORLD"**: the house icon draws the O of HOME
and carried no accessible text, and the two spans butted together. That is
the string Google indexes for the site root.

**`history.scrollRestoration = "manual"` was set and never put back.** It
belongs to the history object, not to a page, so every later route in the
session lost scroll restoration — Back from a product page stopped returning
a shopper to their place in `/shop`. Restored on unmount.

**Reduced motion was being ignored where it mattered.** The stylesheet's
`prefers-reduced-motion` block could only reach transitions; the 5x zoom is
an inline transform and the capture is an event listener, so somebody who
asked for less motion got the same hijack with the easing stripped out.
Reduced motion now settles expanded and attaches no listeners at all.

**Every landing card lifted on hover and answered a press with nothing.**
Only four files in the tree had an `:active` state and none was a card, so a
tap on a phone produced no feedback at all. Each lift is now behind
`(hover: hover) and (pointer: fine)` — a touch screen fires `:hover` on tap
with nothing to fire it off again, so the lift stuck on the last card tapped
and read as a selection nobody made. `ProductCard`'s press is keyed on
`:has(.nameLink:active)`, never on the card, so pressing the round "+" or the
wishlist heart does not shrink the card around them. The durations drifted
(0.28 / 0.32 / 0.35 / 0.6s) for one gesture; they are one value now.

**Three sections wore the same costume.** The in-house shelf, the category
rail and the occasion grid were the same object three times — white-0.9,
radius 22, a 1px border and an identical invisible 3%-alpha shadow, two of
them under the same gradient. "By HomeKrafted" keeps its box because there
it carries information: that shelf is the platform's own in a page otherwise
made of other people's kitchens. The other two sit on the page canvas like
every other rail. `SeasonalBand` loses its 5px gold side-tab, and the hero
hint and its chevron stop animating `infinite`.

Also: `.landingPage` had `overflow: hidden`, which makes the page a scroll
container and silently kills `position: sticky` for every descendant;
`overflow-x: clip` contains the same overflow without one. The four ambient
radial gradients are gone. The canvas hex stays but is **named and flagged** —
`tokens.css` ships `--hk-bg: #F4F3F0`, `DESIGN.md` approved `#F7F1E6` and its
Phase 1 never landed, and this page invented `#faf7f2` between them. Three
values for one surface, now visible in one place.

## 2026-09-06 — A5 (part 8): the second design pass, screen by screen

Every screen re-read on a simulator against what a 2026 phone app is
expected to be, with two questions: does it *show* what it is talking
about, and is each control the right one for its question. Fourteen
screens changed. The palette, the faces and the tokens are untouched.

**A screen that lists products now shows them.** Cart rows, the snacks
menu, the checkout basket and the occasion hub each named a product and
drew nothing — on a marketplace whose whole pitch is that a real person
made this. The occasion hub is the clearest case: nine identical white
cards each holding one word, on a page whose own subtitle promises
"something to give" and then showed nothing to give. Each row now
previews the listings **actually filed under that occasion**, grouped
from the catalogue the screen has already fetched, with a count — never
a stock photograph and never a coloured emoji disc, which is the generic
delivery-app tile row `DESIGN.md` exists to avoid.

**The cart row was three columns and could not say what was in it.**
Photo, name and price beside a stepper left the name about 130pt on a
393pt screen, so "Festive Assorted Hamper" rendered as "Festive Assorted
H…". The controls dropped to a second line, which gives the name the
full width and bought the room for the **Remove** control the row never
had — until now the only way to take something out was to press "−" down
to zero, which is a rule you have to already know. The Checkout button
is docked with the total on it rather than being the last thing in the
list: four items pushed it past the fold, which is the whole reason
`--hk-dock-h` exists on the web.

**The order timeline was a radio group.** `● Order received` above four
`○` stages, drawn as characters inside a `Text` — a filled disc above
four hollow ones is the exact vocabulary of a single-choice control, on
a screen where nothing is choosable. `components/StatusTrail` draws a
connected rail: three states rather than two (reached · current · still
to come), and a segment lit only between two **reached** dots, so the
track stops exactly where the order does. Still no bar, no percentage
and no ETA — the stages are discrete facts a kitchen recorded, and there
is no rider GPS from any party to interpolate between them. The screen
also finally says **when it arrives**: `shipments[].deliveryDate` was on
the payload from the day the order screen shipped and on no screen in
the app. Same on the orders list, where the row that needs the buyer now
carries a **Pay now** rather than only a badge naming the state — and
where an unpaid order deliberately shows **no** arrival date, because
the kitchen has not been told to make anything and printing one beside
"Needs payment" promises a delivery on the strength of a payment that
has not happened.

**Twenty-eight switches became seven rows of chips.** Notification
preferences are seven categories times four channels; as `Toggle`s that
is a column of identical switches in which nothing tells you at a glance
which categories you are reachable on. A `ChipGroup` per category makes
the answer the shape of the row, and the sentence under it names the
"no channels" state, which is real and choosable and reads as a bug
without one. A switch is still right for one setting with a sentence
beside it; it was never right for a grid.

**The snacks row opened at `− 0 +`.** Nobody presses "−" first, so it
was a control that could only be pressed by mistake. It is `Add` until
there is a quantity to step — plus the photograph, the diet mark and the
description the row never showed.

**Checkout opened on three unticked gift checkboxes**, above both the
address and the money, so the first question a buyer met was one most of
them do not have. It opens on the basket now — thumbnails, lines and the
total — and the gift block sits after the address. The delivery-day
chips **wrap** rather than scrolling: four rolling days come to about
410pt inside a card on a 393pt screen, and the fourth rendered clipped
mid-word with nothing to say it could be scrolled to.

**Search offered a field and a sentence over 1,400pt of empty canvas.**
It takes focus on open and offers the live category table as chips;
pressing one runs the search rather than navigating away.

**Sign-in had no brand on it.** The mark reached the app icon and the
splash and no screen inside the app. The committed lockup — the same
file the transactional emails use — sits above the heading, and the
three stacked full-width buttons became one primary, a rule, one
secondary and a text link, because they were never three equal choices.

**Two docking defects, both found in a screenshot.** `CartBar` sat
`aboveTabBar` on every route including pushed screens that have no tab
bar, so it hovered 112pt off the bottom with page content visible
underneath *and* below it; and twenty-seven scrolling screens padded a
flat `space.s8`, so every one of them hid its last row the moment
somebody had a cart. `dock.ts` now owns both — `isTabRoute()` for where
a bar sits, `useDockPadding()` for what a scroll container owes — and
`CART_BAR_HIDDEN_ON` is one list read by the bar and by the padding that
makes room for it.

`mobile/test/status-trail.spec.tsx` and `mobile/test/dock.spec.ts` pin
the two new pieces. 624 tests, 40 suites; the simulator sweep is 24
routes with 0 stuck, 0 unlabelled and 0 undersized targets.

## 2026-09-06 — A5 (part 7): the design pass, and the control vocabulary

A screen-by-screen review on the simulator against what a 2026 phone app
is expected to be. Research went to Zomato's own redesign work and the
current bottom-navigation literature, and to `/ui-ux-pro-max` for the
floor rules (44pt targets, 8pt between them, 150–300ms transitions,
transform/opacity only, reduced motion, "animate one or two things per
view"). **The palette, the faces and the tokens are untouched** — the
generic recommendation that came back was a red/gold delivery-app scheme
with a handwriting display face, and `handoff/tokens.css` is law.

**The tab bar floats.** `components/FloatingTabBar` — a detached, inset,
fully-rounded bar with one animated pill sliding between equal-width
slots. Content scrolls *under* it, which gives a phone screen back its
last 80pt; every label stays (hiding the inactive ones looks excellent in
a portfolio and costs a first-time visitor the map of the app); the whole
slot is the target and the pill is drawn behind it; and under reduced
motion the pill arrives rather than travels, because it is information.
`components/dock.ts` is now the one place that knows how tall the docked
furniture is — `CartBar` was `bottom: 16` under a comment claiming it
cleared a bar whose top edge is at 794 on an 874pt window, and nobody had
seen it because the bar only appears with something in the basket.

**Switches became the control the question actually is.** `Toggle`'s own
header draws the line — a switch takes effect immediately, a checkbox
states a value a later Save commits — and then every gift option and both
payment tiles used the switch. So: `Checkbox` for the four gift options
(ticking "gift wrap" wraps nothing; Place order does), `ChoiceGroup` +
`ChoiceRow` for payment (two switches can express both-on and both-off,
neither of which is a way to pay, and a screen reader heard two unrelated
settings), `SegmentedControl` for the food tab's view (the old button was
labelled with the view you were *not* in, so the screen never said which
one you were looking at). `Toggle` now has exactly one caller left, the
notification preferences, which do save on the spot.

**Pages got one shape.** `PageHeader` — eyebrow, title, lead, meta —
replaces the same three hand-rolled elements on twelve screens and adds
the `accessibilityRole="header"` none of them had. `LinkList`/`LinkRow`
replaces fourteen `secondary` buttons on the account screen: a secondary
button on a white card is a white box, so what a person saw was fourteen
centred green words down the middle of the screen with nothing saying
they were rows or where they led.

**The storefront's trust block was the worst screen in the app.** It
printed `✓` and `·` glued to the front of each sentence at the same size
and nearly the same colour — and a screen reader read the characters out.
Now `TrustList`: a real mark, earned first, and the unearned ones as
wrapped outline pills so five of them take two lines instead of five
(**every signal still shows** — that rule is not negotiable, and a new
kitchen is the normal case). `StatStrip` gives the three figures a
bordered strip and mono numerals. And a **shared** rule now guards what
those figures may say: `client/lib/vendor/trust-display.ts` hides a
cancellation rate under ten delivered orders, because the demo kitchen
with one delivered order rendered **"50% Cancelled"** in the same weight
as its rating, under a real person's name and face. It also fixes "1
Orders delivered". The web should adopt the same module.

**Photographs where there were none.** The home screen's two doors are
`EntryTile`s over `split-food.jpg` and `split-gifts.jpg` — the web's own
landing photographs, through the same optimiser, under a two-band scrim
(a gradient would need `expo-linear-gradient`, a native module and a
dev-client rebuild for everybody). `EmptyState` gained a line mark in a
tinted disc and a second action, so the empty cart offers both halves.

**Motion, and the regression it caused.** Every `Button` now presses —
`usePressScale`, spring, transform only, native driver, and reduced
motion keeps the opacity and drops the scale. The first version passed a
**function** style to `Animated.createAnimatedComponent(Pressable)`,
which silently drops it: every button in the app lost its background, and
the product page's primary "Add to cart" rendered as pale `--hk-on-pine`
text on the canvas at about 2:1. It looked disabled. Caught in a
screenshot, not in a test — the pressed state is held in React now and
the array is static.

**And the boot flash.** `app.json` had configured a branded splash since
the icons were generated and nothing in JS ever held it, so the app
opened on the mark, flashed a bare canvas while the fonts and the
keychain resolved, then drew the first screen. `preventAutoHideAsync` at
module scope, hidden in an effect after the first paint.

Two smaller ones from the sweep: the notification screen's "Mark read"
was a 20pt line of text (now a `Pressable` with `hitSlop`, declared), and
the sweep itself was flagging every text field in the app because a
control laid out at exactly 44pt reports 41.666… on a 3× screen. 613
tests green; 24 routes swept with no hung screen, no unlabelled control
and no undeclared target under the floor.

## 2026-09-06 — A5 (part 6): the app on a simulator, and the five defects it found

A driven pass over the iOS build — every route opened, every control on
the four tab screens pressed one at a time, and the whole buy path walked
by pressing what is on the screen rather than by deep-linking past a
step. `mobile/scripts/sim-drive.mjs` is the harness (it drives `idb` by
**accessibility tree**, so everything it can reach is something a
VoiceOver user can reach), `sim-sweep.mjs` walks the routes, and
`sim-press-all.mjs` presses each control and records whether anything
changed. Five defects, in descending order of cost.

**Every screen drew its first line under the Dynamic Island.** Both
layouts run `headerShown: false` and nothing applied a safe-area inset;
`react-native-safe-area-context` was installed and referenced nowhere.
Measured on an iPhone 17 Pro: the Home `h1` read "Homek⬛", and the
account screen did the same to somebody's name. Fixed in the root layout
rather than in 28 files — `SafeAreaProvider` plus one
`SafeAreaView edges={["top"]}` around the stack. `edges` is deliberately
top-only: the tab bar already owns the bottom inset and adding it here
would push the docked `CartBar` up on every screen. The heading moved
from y=16 to y=78.

**Twenty-three of the twenty-four pushed screens had no way back.** Same
root cause, and invisible in a screenshot: a sighted iOS user still has
the interactive pop gesture, so nothing looked wrong. A VoiceOver user has
no gesture and no control, and `/forgot-password` — which happens to end
in a "Back to sign in" button — was the only screen in the app offering
one. `components/BackBar.tsx` is the fix, mounted once beside the inset:
it renders nothing on the five tab roots and nothing on `/set-password`
(the forced-change gate would redirect straight back, and a control that
visibly does nothing is worse than none). A deep link has no history, so
the press falls back to Home rather than being disabled — an order link
from an email is exactly the case where a way out matters.

**Checkout rendered "Address" over "Address" and would have posted a
dangling id.** `CartItem.addressId` is a stored column and the address
book is a different screen, so the ordinary sequence — fill a basket,
tidy the address book, come back — leaves a line pointing at a deleted
row. The assign effect read *any* non-empty id as "already handled" and
the grouping keyed straight off it, so the screen headed the group with
its own fallback placeholder and Place order would have sent the id
anyway. An id nobody recognises is now treated exactly as an absent one.
Found by deleting an address between two simulator runs.

**An unpaid order had no way to be paid, and checkout promised one in as
many words.** Every order is written at `pending-payment` and the cart is
emptied in the same transaction; only the webhook (or
`POST /orders/:id/pay`) moves it on. So a buyer who dismissed the payment
sheet held an order nothing could pay — and checkout's own refusal copy
says *"Order #1234 is saved and waiting — you can pay for it from your
orders"*. Following that sentence reached an order detail offering
**Cancel this order** and **Order this again** and nothing else. The web
grew `CompletePaymentPanel` on 2026-09-04; `mobile/src/orders/
CompletePayment.tsx` is its port, above the timeline, and it needs
nothing new server-side — the Razorpay order is reused for a
`pending-payment` order rather than minting a second payable page, and
`POST /orders/:id/pay` is idempotent.

**Two screens were dead ends.** `account/wishlist` empty rendered **zero
controls** — the copy points at a heart that is on some other screen —
and `account/reviews` with both sections empty rendered zero as well.
Every other empty state on those screens offers the next step ("Browse
kitchens", "See meal plans"). Wishlist now offers Browse food and Browse
gifts; reviews offers Your orders, which is the fact its own sentence
names (a review needs a delivered order).

**Verified working end to end**, against the local API: browse → product →
add to cart (the button says "Add to cart" until the server agrees, then
"Added ✓") → cart → checkout → address form → delivery dates → **a
wallet-paid order** (HK2122: ₹269 debited, ₹11 cashback credited at
`placed`, cart cleared) → confirmation → orders list → order detail. The
card path opens Razorpay Standard Checkout with the real test key and the
right amount; completing it needs a real card and stays owner-checkable,
as does push and camera capture.

**Four harness lessons, each of which had made a working app look
broken.** A tap outside the window is a silent no-op, so `tap()` now
refuses one and says to scroll first — this is what reported a working
Place order as a dead button. A rail scrolls sideways, so `scrollTo`
tries the horizontal axis first. A virtualised list does not contain a
row until it is mounted, so a miss scrolls on and looks again rather than
throwing. And a swipe must keep both ends inside the window, or scrolling
*up* is silently clamped and a target that was scrolled past can never be
recovered. Separately, a `hitSlop` is invisible to the accessibility
tree: `KitchenCard`'s maker link pays for its 44pt that way, so it now
declares it with a `testID` and the sweep counts those under their own
heading — a claim somebody made, listed rather than dropped, because a
check that cries wolf gets ignored.

## 2026-09-06 — A5 (part 5): a browser smoke test, and the four defects it found

`e2e/smoke-a5.mjs` signs in against a production build, walks every
account surface, then **blocks the API at the browser** and asks three
questions of each screen: does it settle, does it name the right party,
and does it avoid the empty state over data it could not read. It found
four things, in descending order of cost.

**A momentary network failure destroyed a valid session.** `AuthContext`'s
session restore wrapped `getMe()` in a bare `catch` that called
`clearSession()`. A `status: 0` — our own code for no response at all —
is not the server saying the session is over, but it was treated as one:
measured in a browser, `hk_session_v1` (874 bytes of live tokens) was
**gone after a single page load with the API unreachable**, every account
screen said "You're signed out" to somebody who was not, and the network
returning did not heal it, because the credential that would have healed
it had been deleted. For a HomeKrafter, the door back needs SMS that is
not wired.

`lib/auth/session-answer.ts` now owns the one question that decides
whether a credential may be deleted: **401 and 403 are answers; status 0,
any 5xx, a timeout and anything that is not an `ApiError` are not.** It is
pure and shared, so the app's auth fork cannot answer it differently, and
it fails toward keeping somebody signed in — that costs one retry, the
other direction costs them their account. `AuthContext` keeps
`sessionUnverified` apart from `isSignedIn` and offers `retrySession`.
This is M39's lesson one layer below where M39 fixed it, and destructive
rather than merely confusing.

**`getServerCart()` had no rejection handler** — the sixth instance of one
defect. Because the providers sit in the root layout it threw an
unhandled rejection on **every page**; `ready` stuck `false`, so `/cart`
and `/checkout` waited for ever; and the failure path rendered a filled
basket as empty. It settles either way now, keeps `loadFailed` apart from
empty, and `/cart` says "We couldn't open your cart — nothing has been
removed" with a Try again. `CartBar` deliberately stays gated on `count`:
a docked bar is not where a failed read gets reported.

**`SubscriptionsListClient` traded one hang for another.** Part 4 stopped
it falling through to "You don't have a meal plan yet" by leaving
`subscriptions` at `null` — but the loading line is gated on `null`, so
the failure branch never rendered and the screen waited for ever. The
failure is checked before the null gate now. Caught by the smoke test,
not by a unit test, and the mobile twin never had it because TanStack
Query gives `isError` its own state.

**The wallet quoted a balance it never read.** Covered in part 4; the
browser run is what confirmed the header chip, the account tile and
checkout all print "—" rather than ₹0 when the read failed, and that the
screens recover when the network returns.

**And the scanners were half blind.** Every structural spec in all three
packages stripped comments with the same one-line regex. This repo writes
route patterns in prose constantly — "/seller" plus a star — and each
contains the two characters that open a block comment, so the regex read
one as an opener and deleted everything to the next closer. Measured:
**27 files under `client/` and 10 under `server/src` carry unmatched
openers**. `lib/auth/AuthContext.tsx` was 58% visible (which is why
`requestOtp` had never been scanned), `lib/api/auth.ts` 41%,
`components/layout/ConsumerChrome.tsx` 21%, and
`src/seller/seller.controller.ts` **54% visible to `rbac-structure.spec.ts`
— the spec that fails the build on an ungated portal controller.**

`CLAUDE.md` already records the inverse of this, and its rule holds in
both directions: **a structural scan that fails open is worse than no
scan, because it reports success.** `client/lib/testing/strip-comments.ts`
is a state machine — inside a block comment nothing opens a second one —
and the ten local copies now import it (`server/` keeps a pinned twin,
same as `geo.ts`, with a parity spec). With the scans finally seeing whole
files, the only new finding was `requestOtp`, which is a legitimate
pass-the-refusal-up adapter and is now a registry entry with its reason.

Smoke: **34/34, no console errors.** `client` 45 suites / 398 tests,
`server` 37 / 376, `mobile` 38 / 574 (10 of them new render specs over the
A5 screens). Typecheck, lint and both builds clean; `npm run build`
generates 78/78 pages now that the API is up — the `/collections`
prerender failure reported in earlier entries was that, and nothing else.

## 2026-09-06 — A5 (part 4): the rest of the account section, on both surfaces

Eight native screens — profile, wishlist, following, reviews,
notifications, referrals, meal plans and support — plus the nine web
defects the port turned up on the way there. A5 is now code-complete.

**A `lib/api` function that returns `lib/data` unconditionally is a
device crash, and there were five.** `getLoyaltyTiers`,
`getReferralHowItWorks`, `getReferralRewardAmount`, `getSupportPhone` and
`getSupportChatGreeting` return static display copy with **no
`isMockMode()` branch** — correctly, because a tier ladder and a phone
number are the same on both sides. The app resolves `lib/data/**` to a
throwing stub, and the stub's entire safety argument is that every
fixture read sits behind `isMockMode()`; these five sat in front of it.
They compiled, typechecked, passed all 43 web suites and threw on a
phone. The fix is that the values are **content, not fixtures**:
`lib/referrals/loyalty-copy.ts` and `lib/support/contact.ts` are pure
shared modules, `lib/data` re-exports them so no existing importer
changed, and `docs/APP.md` §5d and the failure catalogue record the
shape. The app imports them directly rather than wrapping a constant in
`useQuery`.

**The wallet store never settled a failed read, and zero is a real
balance.** `WalletContext` did `Promise.all([...]).then(...)` with no
`catch` and `setReady(true)` only on success — the fifth instance of the
defect `WishlistContext` carried until part 3, and this one is on money.
It now settles either way, keeps `loadFailed` apart from the zero-value
state, and exposes `retryLoad`. Three screens read it: `/wallet` renders
a Notice with Try again instead of the balance card; the header chip and
the account tile print "…" rather than a ₹0 they never read; and
**checkout stops quoting it** — "Balance ₹0 — insufficient for this
order" and "Your wallet balance is ₹0 and this order comes to ₹1,499"
were a stated figure that is not the person's balance, on the one screen
where a wrong number costs them an order. Unknown still counts as
insufficient (the server is the authority and would refuse anyway); what
changed is what the screen says.

**Three more uncaught `Promise.all` reads, all on account screens.**
`AccountOverviewClient`, `NotificationsClient` and `ReferralsClient` each
did `.then()` with no rejection handler; `all` also throws away the half
that answered. All three are `allSettled` now with per-half state.
Consequences worth naming: the overview's tiles say "Open your orders"
rather than "0 placed"; the wishlist tile honours `loadFailed` instead of
printing "0 saved" over saved listings; notifications renders a Notice
rather than a preference grid with no switches in it (which reads as "we
send you nothing"); and referrals stops building a share link out of an
unread code — `homekrafted.in/join?ref=` and "use my code  and we both
get ₹250" is an invite somebody would actually send, so Copy and Share
are disabled and say why.

**`SubscriptionsListClient` fell through to the empty state on a failed
read** — "You don't have a meal plan yet" over a prepaid run of meals —
and offered "Reload the page", which is the last of the DS-5 strings.
Fixed, with a Try again. `getMySubscription`'s bare
`catch { return undefined }` is narrowed to a 404 (the `getMySeller`
shape, M39), so expanding a plan can now report that it could not load
the meals instead of drawing an empty panel over them.

**`UpdateMeInput` was missing `avatarSrc`.** `UpdateUserInput` carries
it, `updateUser` passes the same object straight through, so the field
has always reached the server — TypeScript just said it could not, and a
native screen written against that interface would have dropped the one
control `/account/profile` was rebuilt around.

**Native.** `AvatarPicker` puts the upload above the sixteen chef
characters and never hides it, because a photo wins and the picker is the
second-best answer; nothing is ever assigned, so no picture is the
initial-letter disc. Notification switches **wait for the server** rather
than flipping optimistically — on a screen whose job is "what may we send
you", a switch the server never accepted is the UI stating the opposite
of the truth, and a phone loses its connection often enough for that to
be regular. `CHANNEL_LABEL` is a `Record<NotificationChannel, string>` on
both surfaces, so adding `push` (A7) fails the build instead of silently
shipping a screen with no switch for a live preference (E9). Cancelling a
meal plan is an inline two-step in our own type, never `Alert.alert`, and
says that cancelling moves no money before the button. `useMyReviews` and
`usePendingReviews` are two queries rather than one `Promise.all`, which
is the web's fix with less code.

**Two native modules landed**, so **every installed dev client is stale**
and `expo prebuild` must be re-run: `expo-image-picker` (moved forward
from A6 — A5's profile screen is the first surface that takes a photo,
and its config plugin writes the two iOS usage strings, without which the
app is killed outright when the picker opens) and `expo-clipboard`, which
rode the same rebuild for free.

`mobile`: 37 suites / 564 tests, typecheck, lint, both bundles exported,
bundle-content assertion green. `client`: 43 suites / 384 tests,
typecheck clean, lint 0 errors.

## 2026-09-06 — A5 (part 2): five web defects the port surfaced, fixed at the source

A multi-agent read of the account surfaces, with an adversarial verify
pass over each brief. Four of the five verifiers died on a session limit,
so **only the orders-list findings below are independently confirmed** —
each one was then checked against the file before it was fixed. The
remaining briefs are unverified and are being treated as leads, not
facts.

**Two screens hung for ever on a failed read.** `OrdersListClient` and
`OrderDetailClient` both did `getOrderHistory().then(...)` with no
rejection handler, and both put `setReady(true)` inside the success
callback only. So a 5xx or an offline fetch left "Loading your orders…"
and "Checking today's dabbas…" on screen permanently, with an unhandled
rejection and no Try again. (A 401 and a 403 PASSWORD_CHANGE_REQUIRED
navigate on their own in `http.ts`; the indefinite hang was everything
else.) Both now settle either way, keep `loadFailed` apart from "no
orders yet", and offer a retry that names the right party.

**Reorder reported failure over a success, and a retry doubled the
cart.** `await refresh()` sat inside the same `try` as `await reorder()`,
and the server has committed the cart writes by then — so a failed cart
re-pull said "Couldn't rebuild that order. Try again in a moment.", and
pressing again **merges** quantities into the existing lines
(`orders.service.ts:345`). The claim-a-state-the-server-has-not-confirmed
rule, inverted: claiming failure over a confirmed success is the more
expensive direction. The refresh is now outside the try, the bare `catch`
uses `apiErrorMessage` (the sibling panel in the same card stack already
did), and a `{ added: [], skipped: [] }` result — which is what mock mode
returns **unconditionally**, so the button did nothing observable on
every local dev build — now says so.

**The timeline contradicted the panel on the same screen.**
`onUpdated` merged `{ ...current, order: updated }`, and `steps`,
`statusLabel` and `cancelled` are all derived from `order.status`. After
a successful wallet payment the pay panel vanished while the timeline
above it still showed the lone "Payment pending" dot; after a
cancellation the panel said "Cancelled" over a timeline still reading
"Order received → Being made now". `toOrderEntry` is exported and the
entry is rebuilt.

**"Payment received" was said on the evidence of nothing.** `getOrder`
ends in a bare `catch { return undefined }`, so a 500, a 403 and a
dropped connection all reached `settle()` indistinguishable from "no such
order" — and every one of them was answered with "Payment received —
we're confirming it with the bank." That is a fact only the webhook owns,
and the panel's own header says the SDK firing is not proof. It now says
either that, when the order genuinely read back unpaid, or "we couldn't
confirm that payment just now… check again before paying twice". The old
copy also promised "This page will show it shortly" — nothing polls, so
it described an update that never came.

**A failed courier read rendered as "no parcel".**
`ParcelTracking` caught into `setParcels([])`, which renders `null` — so
a courier-carried gift order whose parcel read 500'd looked exactly like
a food order the kitchen delivers itself. It also cancelled a deliberate
decision one layer down: `lib/api/shipping.ts` narrows the **404 only**
and rethrows a 5xx "so a broken deployment renders as broken rather than
as 'this order has no parcels'". The one consumer of that throw was
swallowing it.

**And one divergence in the app, caught by the verifier.** The orders
list was using the warm `ORDER_STAGE_LABEL` set. There are two sets on
purpose: the kitchen-diary words belong to the **timeline**, and
`ORDER_STATUS_LABEL` keeps the plain operational words "for anywhere
precision beats warmth" — which a scan-down list of orders is. The list
now takes the plain set, keeping the one deliberate exception ("Needs
payment", because "Payment pending" reads as somebody else's problem).

Client: **43 suites / 384 tests**. Mobile: **37 suites / 531 tests**.

## 2026-09-06 — A5 (part 1): orders, the resolution windows, and a fourth swallowed refusal

**`WishlistContext.toggle`/`remove` were `void promise.then(...)` with no
`catch` — the fourth instance of one defect**, after `addItem`
(2026-09-03) and the three other cart mutations (2026-09-06). The heart
never *lied*, because it flips off the response; a refused press simply
did nothing and said nothing, which reads as a broken control rather than
as a refusal. Worse, the **read** set `ready` only inside its `then`, so a
rejected `GET /wishlist` left `/account/wishlist` on "Loading your
wishlist…" for ever. Both mutations now reject, `loadFailed` is kept apart
from "nothing saved" (fixing the hang without it would have traded it for
"0 saved items" over a wishlist with things in it), and the three call
sites map the rejection through a new shared `wishlistErrorMessage`.
`silent-failure.spec.ts` caught the provider on its next run and it now
carries a registry entry with its reason — the same one `CartContext`
earned: a catch there would swallow the refusal before the screen that
renders it ever sees it.

**Two money windows lifted out of a component and into shared policy.**
`OrderResolutionPanel` held `CANCELLABLE` as a local array and computed
the return window with a `Date.now()` subtraction inside an effect. That
was fine while one screen asked; the native order screen asks the same
question, and two copies of a rule about refunds is the `geo.ts` hazard
with money attached. `lib/orders/resolution.ts` now owns both, takes
`now`, and is pinned by ten cases computed on paper: cancellation closes
at `packed` (after that the cost lands on a home cook), a return closes
seven days after `deliveredAt`, and `resolutionState` checks
already-resolved **first** so an order with a refund in flight can never
also grow a cancel button.

**The app's order screens are an honest timeline and nothing more.** No
map, no ETA, no rider — there is no rider GPS from any party, and food is
driven over by the kitchen itself. A courier carries **gifts only**, so an
empty parcel list is the common case and the screen says nothing at all
rather than "no tracking available", which would read as something
missing. A failed parcel read leaves the order's own stages standing.
Reorder reports what could **not** be added, because partial success is
the normal outcome — a kitchen pauses items and retires weights between
one order and the next.

**One guard the spec found, not review.** `submit()` refused an empty
return reason only through the button's `disabled` prop — a rendering
decision, not a lock. Same shape as the checkout `cannotPay` guard one
entry up, and it now refuses inside the handler.

Also: the app's wishlist fork (memory-backed like the cart, outside
`PERSISTED_ROOTS`), the orders list reading `getPlacedOrders` rather than
the laundry-merging `getOrderHistory` (laundry is withdrawn), and the
`Account` tab wired to wallet and addresses — every row goes somewhere
real, because a row for an A5 screen that does not exist is the "Make it
a gift" defect again.

Mobile: **37 suites / 531 tests**, bundle 1,595 modules (Android) / 1,472
(iOS). Client: **43 suites / 384 tests**.

## 2026-09-06 — A4 (part 3): the wallet, the address book, and a sentence the web should not say

**"Added ₹500 to your wallet" is a claim the client cannot make.**
`WalletContext.topUp` resolves the moment Razorpay's SDK reports success,
and `WalletClient` says that — but the credit is applied by the
`payment.captured` **webhook**, which may not have landed. Same class as
the checkout defect one entry up, on the other side of the same SDK. The
app reads the balance back (`confirmTopup`: immediate first read, then no
faster than the 30-second carrier-NAT floor) and says one of two true
things — *"Your balance is now ₹1,500"*, or *"we are still confirming"*.
Never "failed": the charge may well have gone through, and that sentence
invites a second one.

**The bonus is stated before paying and never after.** `topupBonus` is
the server's own rule mirrored for the sentence under the picker; what a
wallet holds comes from `GET /wallet`. Adding the two client-side is how
a screen reports money nobody credited. It is **strictly above** ₹2,000,
and the copy says "above" — a ₹2,000 tile earns nothing, and "₹2,000 or
more" beside that tile would be a lie about the button next to it.

**Two more pure halves split out of places the app cannot reach.**
`TOPUP_OPTIONS` sat in `lib/data/wallet.ts`, which Metro stubs outright —
they are platform config, not a fixture — and the two bonus constants sat
in `WalletContext.tsx`, which imports React. Both now live in
`lib/wallet/topup.ts` with `topupBonus` and a total `parseTopupAmount`
(rejects a fractional rupee: Razorpay charges in paise, so ₹10.005 is an
amount nobody can be charged). Old import sites keep resolving.

**The address book re-reads where the web guesses.** Deleting the default
makes the server promote another row; the web promotes *its own first
row*, which is the client's ordering. Which row is default decides where
every unassigned cart line ships, so it is worth a round trip. Delete is
an inline two-step in our own type — never `Alert.alert`, which on a
phone also blocks the JS thread — with the sentence before the button.
`label` is required here and not at checkout: a list of rows with no
names is a list nobody can choose from, and a name field between somebody
and the button they came to press is not.

**The Account tab is real, and every row goes somewhere.** Wallet and
address book only. Orders, following, wishlist and reviews arrive in A5;
a row for a screen that does not exist is the shape of the "Make it a
gift" defect. A balance that has not been read renders "—", not ₹0 — a
zero nobody checked is a number.

Also: `VirtualizedList` schedules its cell pass on a 50ms timer, so the
two list specs flush it inside `act`. A green suite that prints act()
warnings is how everybody learns to ignore warnings.

Mobile: **35 suites / 506 tests**, bundle 1,587 modules (Android) / 1,464
(iOS). Client: **41 suites / 369 tests**.

## 2026-09-06 — A4 (part 2): checkout, payments, and a picker offering last week

**The delivery-date picker on the live site can offer a date in the
past, and it has been able to since M3.** `deliveryDateOptions` was a
module-scope `const` in `lib/data/orders.ts`, computed once when the
module loaded and read by `app/checkout/page.tsx` — a **Server
Component**. So the list is fixed for the life of the Next process, and
the process runs until the next deploy: a box up for three days hands
every buyer four dates whose first is two days gone. It is exactly the
failure `lib/schedule.ts`'s own header exists to describe ("how the
laundry picker ended up offering dates in the past"), one module over,
and it is invisible locally because a dev server restarts constantly.

Fixed at the source, where a two-package contract's bugs have to be
fixed. `deliveryDateOptions(now, count)` moves into `lib/schedule.ts` as
a pure generator that **takes `now`**, `lib/data/orders.ts` keeps a type
re-export, and the web computes the list **after mount** — which is the
M12 rule (anything keyed on the current time is client-only) and also the
right answer for a second reason: production runs `Etc/UTC`, five and a
half hours behind the people using it, so a server-computed "tomorrow"
rolls over at half past five in the morning IST. Six cases pin it,
including the month and year crossing.

**`gift/gift-intent` is split, and the refusal stands.** The pure half —
the type, `EMPTY_GIFT_INTENT`, `hasGiftIntent`, the storage key and a
total `parseGiftIntent` — is now `lib/gift/gift-intent-shape.ts`, free of
DOM globals and imported by both packages. What is left in
`gift-intent.ts` is the `sessionStorage` store, which stays REFUSED in
Metro: it catches its own `TypeError`, and on Hermes that turns total
failure into silence. A refusal is only honest if the shareable half is
reachable; now it is. The app's store is memory, per launch —
deliberately not AsyncStorage, because a gift message is somebody's words
to somebody else and AsyncStorage on Android is a plaintext file.

**The app's checkout ports every money rule and adds nothing.** Server
prices the order; `computeCashback` is used for one line of copy and
never to decide what is charged. One `Idempotency-Key` per attempt,
minted once per mount — never per press, which does nothing for the retry
a timeout provokes. `submitting` is a **ref**: `setPlacing(true)` does not
disable a button until React re-renders, and three presses inside one task
once produced three orders and three wallet debits.

**Razorpay lands as a TurboModule, and its success is not proof.**
`keyId` comes from the API response with no `EXPO_PUBLIC_` fallback, so a
live-key switch is a server env change and a restart with **no app
release** — which matters far more here than on the web, where the fix is
a deploy and here it is a store review. A `mock: true` order is refused
rather than opened against. There is no client verify endpoint, so after
the sheet returns the app re-reads `GET /orders/:id` immediately and then
no faster than the 30-second carrier-NAT floor; **running out of attempts
reports "we could not confirm", never "payment failed"**, which would
invite a second payment for the same basket. A dismissed sheet is an
outcome, not an exception — the sheet closes the same way for a
dismissal, a declined card and a timeout, so the copy says the order is
saved and payable rather than telling somebody they cancelled what their
bank refused.

**Two guards the specs found, not review.** `cannotPay` was enforced only
by the Place order button's `disabled` prop — a rendering decision, not a
lock — and now refuses inside `place()`, because creating an order there
is no way to collect strands it at `pending-payment`. And the
`PaymentsUnavailableError` path said "your order was not placed" from a
`catch` where the order **existed**; it now names the order number, since
an order somebody does not know they have is an order nobody pays for.

**"Make it a gift" is a real control on the phone from day one.** On the
web it was three `<span>`s for months — they looked like controls, the
copy promised wrap "at checkout", and `giftWrap` was a real column on
`CartItem` and `OrderItem` that nothing anywhere ever set. Here the
switches write on a **successful** add, so a refused add carries nothing
and playing with them and leaving does not pre-tick checkout later.

Also: `Toggle` (a labelled switch — the whole row is the target, and a
switch rather than a checkbox because there is no Save between the tick
and Place order), an `AddressForm` whose real work is keyboards and
autofill, `LSApplicationQueriesSchemes` in `app.json` (iOS refuses
`canOpenURL` for an unlisted scheme, so Razorpay's UPI intent flow
silently offers no apps without it), and `expo-crypto` for the
idempotency key — Hermes has no `crypto` global. Both native modules land
in one dev-client rebuild.

Mobile: **32 suites / 477 tests**, bundle 1,583 modules (Android) / 1,460
(iOS). Client: **40 suites / 362 tests**.

## 2026-09-06 — A3 (part 5): Snacks, Home, and a flag read the wrong way

**Snacks is the module whose whole shape is a channel decision.**
Browsable on every surface, and no cart on any of them: the WhatsApp
message **is** the order, and the kitchen confirms the price and the slot
back in chat. The failure mode is not a crash — it is a screen that grows
a cart because a menu usually has one — so the spec scans for
`addItem`/`useCart`/`/cart`/`/checkout` and finds none.

**`SnacksClient` reached into `CHANNEL_RULES` directly, and the rule is
to read flags through the accessors.** It gated its pre-order picker on
`CHANNEL_RULES.snacks.hasPreOrderOnWeb` while `/app-promo` read the same
flag through `getChannelRule`. That is not hygiene: `enabled` is the odd
flag out — every other one describes how a **live** module behaves, and a
withdrawn module keeps its rule so the types and the order history
referencing it still resolve, so reaching into the object answers the
wrong question truthfully. Fixed in `client/`, and
`lib/channel.spec.ts` now scans `app/`, `components/` and `lib/`
(comments stripped) so nothing outside `lib/channel.ts` names the object
again.

**Pre-order without checkout is the point.** `hasPreOrderOnWeb` is true
while `hasCartOnWeb` and `hasCheckoutOnWeb` are false, because scheduling
is information rather than a transaction. The chosen slot rides **in the
message**, never into an order record — which is what keeps pre-order
from quietly reopening the cart question. Nothing is pre-selected: a
default slot would put a time in the kitchen's chat that nobody asked
for, on a module where the message is the order.

Two smaller decisions worth the line. `Linking.openURL` runs with **no
`canOpenURL` gate** — on Android that needs a manifest query entry to
answer truthfully and answers `false` without one, so gating on it would
refuse a working handoff; `https://wa.me/…` opens the app when it is
installed and the web client when it is not. And the `...OnWeb` names are
the web's: nothing on the server supports a snacks cart for either
client, so reading them here is the app **agreeing** with the web rather
than claiming the flags were written for it. `channel.ts` is reconciled
in A9, where `full-meals`' "app-only" tracking goes too.

**The app does not repeat the web's snacks aside.** "Full meals & live
rider tracking are on the Homekrafted app" is true of neither: there is
no same-day module on the server, and no rider GPS exists on either half
of the platform — a courier carries gifts and never food. Asserted, so it
cannot be copied in later.

**Home is not a port of the landing page.** The split screen's entire job
is asking food-or-gifts, and the tab bar below asks it better, in less
space, permanently — so a Home that repeated it would be a screen with no
job. This one leads with what is happening now: the seasonal occasion,
then what people actually order, then the ways in.

**"Ordered again and again" filters on `reviewCount > 0` before it
sorts.** An unreviewed listing carries `rating: 0`, so sorting the raw
catalogue by rating ranks new listings last and ties every zero at the
front — a rail called "most loved" would open on the least-known things
in the catalogue. **Six weeks** is the seasonal window: long enough that
tricity festival gifting is being planned rather than remembered, short
enough that the band is not permanently occupied, because a banner that
is always there is furniture. It prefers a guide over the occasion hub
when one exists — a merchandised list is a better first screen than an
unordered grid, and it is where the web's seasonal band already points.
And **every number on the screen comes from the catalogue it fetched**:
there is no "200+ home chefs" strip on the web and there is none here,
asserted by a scan.

**Two things are absent rather than faked.** Reorder is the first thing
this screen should carry and it needs order history, which is A5 — a
reorder rail with nothing behind it is worse than no rail. The reels rail
is four clips at roughly 8 MB each, which is a budgeting decision on a
metered plan; it belongs with the release work in A8, not smuggled in
behind a scroll.

395 tests, 27 suites, `npm run verify` green. Client: 348 tests, 39
suites. Bundle 1,550 modules (Android) / 1,427 (iOS).

**A3's screens are done.** What remains in the milestone is the capacity
check the eng review moved here from A7 — one vCPU running Next, the API
and Postgres together, measured p95 2.06s at 2,017 listings, and the app
adds a second client class plus the image optimizer as a thumbnail CDN.
That needs the box under load, not code.

## 2026-09-06 — A3 (part 4): Gifts, Hampers, Search and the occasion hubs

**A facet a screen does not apply must not be decoded either.**
`GiftsClient` hard-codes `dietary: new Set()` into its predicate while
`useBrowseFilters` still decodes `?diet=` into state and re-serialises it
on every write — so `/gifts?diet=vegan` keeps the parameter in the
address bar permanently, filters nothing, and shows no removable chip,
because `activeChips` has no diet entry. Invisible, unremovable state on
a shared link. The hook now takes the facets a screen owns; a grid that
does not apply dietary neither decodes it nor counts it, and the filter
sheet reads that ownership off the hook rather than being told a second
time — told twice, the sheet can offer a facet the grid ignores, which is
the shape being fixed. Asserted from both ends: with the facet owned, one
ticked tag empties a craft catalogue, which is *why* it is off.

**One shipping order in the tree.** `GiftsClient` builds its pills from a
literal `['national','local']` while `SHIPPING_SCOPE_VALUES` is
`['local','national']` — the same two values with two orderings in one
product. Everything here reads the constant, so which order is friendlier
to a gift shopper is an argument about one line rather than a drift.

`ProductGridScreen` is the shared grid behind Gifts and Hampers. `/shop`
is deliberately **not** built on it: browsing food is browsing cooks, and
"unifying" the two browse models is the trade that throws away the only
thing making the food half honest. A hamper stays an ordinary listing
carrying `isHamper` — the flag is only ever a filter, so a hamper still
appears in Food, in Gifts, in search and in its category.

**`/search?q=a&q=b` was a 500, and it is fixed on both sides.** A
repeated parameter is legal in a URL and Next hands it through as
`string[]`; `app/search/page.tsx` declared `{ q?: string }`, narrowed
nothing, and passed it to `search()`, which calls `query.trim()` — a
TypeError on the one public route whose entire input is a raw URL anybody
can construct, share or crawl. Both the web route and the app screen now
parse defensively, and a spec scans the route's source (comments
stripped) so the destructure cannot come back.

**A snack-flagged listing came back twice and counted twice.** Since M20
a `Product` with `isSnack: true` is on the snacks menu *and* in the
products catalogue, and neither list endpoint excludes the other's rows:
`ProductsService.list`'s `where` never mentions `isSnack`, and
`SnacksService.listFlaggedProducts` maps the product straight through —
`id: product.id`. So a matching query renders it in two sections of one
page and the heading's total counts it in both. De-duplicated by id
(exact, not a name heuristic), dropped from the snacks arm rather than
the products one — the product card is the richer rendering and its route
is the one a shopper wants, and the listing is still on the Snacks
screen, where it is the only rendering there is.

**The occasion hubs are delivery-filtered, and the web's are not.**
`/collections/[occasion]` and `/guides/[slug]` are the only two product
grids in the product that call `getProducts()` with no `near`, so a guide
can point at a listing from a kitchen that does not deliver to the person
reading it. Location is still never a gate — no coordinates means the
server returns everything — but a shopping surface pointing at something
unbuyable is worse than a shorter curated list, and the empty state names
the reason and offers the picker. `getProducts` is the right reader here
and the wrong one on `/shop`: an occasion deliberately spans food and
craft, which is the point of one.

**The hub's three sections are disjoint here and are not on the web.**
"Gift guides" renders every `Collection`, including ones attached to an
occasion already shown under "Coming up" — so a Diwali guide appears
twice on one screen, and the second appearance is also where the home
page's seasonal band already sends people. A guide whose occasion is on
the screen is reached through that occasion; one whose occasion has
passed is still listed, because the guide is then the only route to it.

`lib/occasions.ts` still never reads the clock. There is no server render
to disagree with here, and the rule is kept anyway: `now` is read once
per render and threaded down, so a countdown and its own heading cannot
disagree about what day it is mid-render. `celebratedOn` absent is
**evergreen**, not missing.

`Card` grew an optional `onPress`, and a card that navigates is a
**link** — `accessibilityRole="link"`, not a button. On the web that
distinction was load-bearing for a different reason (React's `onClick` on
a div does not fire for Enter or Space, so every product grid was
focusable and un-openable until M22); here it is what a screen reader
announces and what its rotor lists. A card with no destination stays a
plain `View`.

Two things the contract flagged that only a server change can close, both
written down where the first person to hit them will look: `GET /vendors`
is `take: 60`, name-ascending, unpaginated, and `pageSize` is capped at
100 by the DTO (`@Max(100)` — a request for 200 is a 400), so a
collection whose picks reach past the first hundred cannot be completed
from any client.

377 tests, 25 suites, `npm run verify` green. Client: 347 tests, 39
suites. Bundle 1,544 modules (Android) / 1,421 (iOS).

**Still owed in A3:** Home and Snacks — and the capacity check moved here
from A7.

## 2026-09-06 — A3 (part 3): product detail, the storefront, and a size the two screens disagreed about

**The card and the detail page did not agree about whether a listing
could be bought — on the web, today.** `ProductGridCard` adds
`purchasableSku(product)` (the default size when it has stock, otherwise
the first size that does); `ProductPurchasePanel` opened on
`useState(product.defaultWeightSku)`. So a listing whose default size is
at `stock: 0` while a second size has stock shows a working "+" on the
grid and, when opened, a detail page pre-selected to the dead size:
"Sold out", a disabled Add, a disabled stepper. Sixteen live listings sit
at `stock: 0`, so this is a state the catalogue is actually in. Fixed in
`client/` as well as ported correctly — one line and the helper the card
already uses — and pinned as a property of the two call sites rather than
by rendering the panel, because what matters is that neither ever picks
the other's answer.

**`Product.isAvailable` is read on the app's panel and is read nowhere in
the web's product area.** CLAUDE.md's rule is that there are two
different is-this-visible switches and a buyer needs both: the admin's
`moderationStatus` is applied server-side by the fetch, and the kitchen's
own "am I making this today" is on the payload. A grep across
`components/product`, `components/ui/ProductCard.tsx` and
`app/product/[slug]/page.tsx` returns exactly one hit, inside
`generateMetadata`. So an unavailable listing renders a live Add to cart
and the refusal arrives only from the server — a whole state with no
client branch, on the screen where somebody decides to buy. The app
**states** it rather than merely disabling the control: "this kitchen
isn't making this today" and "sold out" are different sentences and only
one of them comes back tomorrow. The web owes the same branch; it is a
copy decision as much as a code one, so it is written down rather than
guessed at here.

**The breadcrumb reads `Product.kind`.** The web's is
`Home / Homemade Food{category}` for every listing in the catalogue, so a
candle reached from /gifts is headed "Homemade Food / Candles" on its own
page. `kind` has split the catalogue in two since M20; the breadcrumb
never noticed.

Two more carried whole: `showStruck`'s **`weight &&` guard is
load-bearing** (a listing with no sizes reads `undefined?.mrp` and the
comparison quietly becomes `undefined > 0`), and the **panel derives a
discount percentage the card refuses to** — the card renders the pill
only when the server set `discountPct`, because a comparison surface must
not invent a sale, while here both numbers are on screen together and the
percentage is arithmetic the reader can check. That difference is
deliberate and is now asserted from both ends.

**`onAdd` is optional and its absence renders no button.** The cart is
A4. A control with nothing behind it is the defect the "Make it a gift"
block shipped for months — three `<span>`s that looked like controls and
did nothing — and it is the easiest one to re-create while "wiring it up
later".

**The storefront does not inherit the `Promise.all`.** Four readers, and
they do not fail alike: only `getVendorProfile` swallows,
`getVendorAvailability` never rejects at all (it falls back to a working
empty schedule, because a network blip must not stop a kitchen taking
orders), and `getProductsByVendor` and `getVendorReviews` throw. Awaited
together, one slow reviews call takes the kitchen's whole page. Here each
is its own query and each renders or fails on its own — which is also
what "an empty profile renders as a shorter page, not an empty one"
already asked for. `getVendorAvailability` also puts a **slug in a field
typed as an id** in both fallbacks, so nothing keys a cache on
`availability.vendorId`; the query key uses the slug we asked with.

Three storefront facts the web withholds, and two are corrections:

* **The stats block has three rows, not two.** "On Homekrafted" renders
  `monthsActive` unconditionally inside the `ordersDelivered > 0` gate. A
  `null` cancellation rate is an *unknown* rate rather than a perfect one,
  so it is omitted rather than printed as 0%.
* **Custom orders are stated even with no policy text.** The web renders
  `acceptsCustomOrders && customOrderPolicy && …`, so a kitchen that
  ticked the box and wrote nothing says nothing about custom orders
  anywhere on its page — the boolean alone is not a rendered fact, unlike
  every other policy row, which needs only its own string.
* **A kitchen's reply to a review is shown to the buyer reading it.**
  `sellerReply` is written and displayed read-only in `/seller/reviews`
  and rendered on **no** buyer-facing surface, so a HomeKrafter can answer
  a review that nobody who reads the review will ever see. The web owes
  this one too.

The trust score is still never a bare number (the tier plus every signal,
met and unmet), `reviewCount: 0` is still "New kitchen", and the pickup
address is still absent — asserted on this screen specifically, since it
is the one most likely to grow one, with comments stripped before the
scan. That last detail earned itself: the screen's own doc comment says
"`fssaiNumber` is absent from the public payload", and the first version
of the scan failed on the sentence promising the thing it was checking
for.

**The a11y floor caught its own author again.** `minWidth: 24` on the
quantity readout tripped the tap-target scan. Widened to `MIN_TAP`
instead of allowlisted — a 44pt-wide digit readout between two 44pt
buttons is right anyway, and an allowlist entry is a claim somebody has
to keep true.

340 tests, 22 suites, `npm run verify` green. Client: 344 tests, 38
suites. Bundle 1,535 modules (Android) / 1,412 (iOS).

**Still owed in A3:** Home, Gifts, Hampers, Snacks, Collections,
Occasions, Guides, Search — and the capacity check moved here from A7.

## 2026-09-06 — A3 (part 2): browse state, the filter sheet, and the Food tab

**The codec ports; the transport does not.** `useBrowseFilters` on the
web is three quarters URL machinery — `router.replace` over `push` (a
checkbox is not a history entry), `router.replace` over
`history.replaceState` (the App Router restores its own `renderedSearch`
and the query is gone before `popstate` fires), a 250 ms debounce because
`replace` refetches the RSC payload, a popstate adopter, a first-write
guard, and a merge that preserves a shared link's `utm_source`. None of
it has an equivalent on a phone: a screen is not re-fetched when its
state changes, Back pops a stack that kept it mounted, and there is no
address bar. So `mobile/src/browse/useBrowseFilters.ts` imports
`lib/browse-params.ts` unchanged and **decodes only** — a
`homekrafted.in/shop?category=pickles&diet=non-vegetarian` link opens the
same narrowed screen here that it opens in a browser (A8), with the
slug↔id mapping, the unknown-slug rule and the price clamp arriving with
it. The one thing the URL bought that a phone still wants is *sharing* a
narrowed view, and that is a share sheet writing a link from this state —
A8's job, not a reason to run a writer nobody reads.

**`priceBounds` is guarded here and is not on the web.** `ShopClient`
computes `Math.min(...prices)` with no empty-list check, so an empty food
response hands `Infinity`/`-Infinity` to its slider and to its URL clamp;
`GiftsClient` — the same derivation, one directory over — has the guard.
Two screens, one rule, two behaviours, so the shared version takes it.

**Price is bands, not a slider.** RN has no built-in range control and
`@react-native-community/slider` is a native module, which is a
dev-client rebuild for something fiddly under a thumb. `price-bands.ts`
cuts the **terciles of the observed range** — derived, never a hardcoded
"Under ₹500 / ₹500–1000 / ₹1000+" ladder, which renders two empty bands
over a ₹80–₹400 pickle catalogue and one over a hamper one. Terciles of
the *range* rather than of the count, so the labels stay put while the
catalogue's shape does; quantiles would move "Under ₹340" to "Under ₹355"
overnight on a control somebody is trying to learn. A band writes the same
`[min, max]` the codec carries, so a `?minPrice=` deep link round-trips
and a share back out is still a URL `/shop` understands. A flat catalogue
gets no bands at all — three identical ones is a control that cannot
change anything.

**The closed filter sheet is unmounted, and that is a port of a subtle
rule.** `MobileFilterSheet` keeps its children mounted behind
`visibility: hidden` + `aria-hidden`; the `visibility` half is what takes
them out of the tab order, and `aria-hidden` over focusable elements is
itself a violation. RN's `Modal` has neither, so the honest port is not
rendering them.

Three more sheet rules carried whole: a **zero-count row is dimmed and
disabled and partitioned after the usable ones**, never hidden (hiding
changes the list's length under the reader's thumb every time they tick
something); an **M58 parent is a heading, not a checkbox** — nothing files
directly under one, so as a row it is a permanent zero; and **Occasion is
the one group that starts closed**, opening itself when the screen was
deep-linked with occasions selected, or every link from an occasion hub
lands on a sheet with its own filter folded away.

**The Food tab opens on kitchens.** Ordering cooked food is a decision
about who made it — five identical jars from five kitchens are five
hygiene standards and five delivery radii — and a tab labelled Food that
opened a dish wall would quietly reverse the one rule making the food
half honest. It is an easy reversal to make, because a dish grid is what
every delivery app ships, so it is asserted. The dish view survives as a
toggle: "who has ragi cookies" is a real question.

`getFoodProducts`, never `getProducts` — the unfiltered reader is what
put candles, jewellery and art prints on a screen headed "Homemade Food"
(8 crafts among 16 listings) with craft categories offered as filters.
**Coordinates are part of the query key**, which is what replaces the
`hk_loc` cookie and its `router.refresh()`: a screen cannot show the
previous area's listings under a header naming the new one, because the
new area is a different query.

**Two empty copies, and the second is the one a port drops.** `/shop`
reaches zero results with **no filter active** on the real catalogue:
`GET /vendors` returns sixty, name-ascending, with no pagination
parameter, and `buildKitchens` drops a listing whose vendor is missing
rather than heading a card "undefined" — so a kitchen after roughly 'M'
vanishes from its own grid. A screen carrying only the chip-join sentence
shows a blank paragraph in the commonest cold-start case there is, and a
"Clear filters" button that does nothing. Pinned. The `GET /vendors`
ceiling itself is a server change and is written down where the first
person to hit it will look, rather than hunted for in the app.

Paging is a growing window with a "Show more", not numbered pages —
"page 3 of 7" is a control you have to scroll back up to find. The web's
24 and 9 are kept as the step, because both still divide cleanly at this
grid's column counts and it keeps the two products' counts comparable.

**`jest` and Metro disagreed about a file the app ships.** jest-expo's
transform key is `\.[jt]sx?$`, which does not match `.mjs` — and
`lucide-react-native/icons/<name>`, the per-icon subpath that keeps 1,800
barrel modules out of the bundle, resolves to `dist/esm/icons/*.mjs`
under the `react-native` export condition. Metro transforms it; jest did
not, and the disagreement surfaced as "Cannot use import statement
outside a module" the first time a spec rendered a screen with an icon on
it. `jest.config.js` now transforms `.mjs` with the project's own babel
config.

313 tests, 20 suites, `npm run verify` green. Bundle 1,529 modules
(Android) / 1,406 (iOS).

**Still owed in A3:** Home, Gifts, Hampers, Snacks, Collections,
Occasions, Guides, Product detail, Storefront, Search — and the capacity
check the eng review moved here from A7.

## 2026-09-06 — A3 (part 1): the location layer, and four defects the contract found

Before writing a browse screen I extracted the web's browse rules with a
fan-out of readers and then had each extraction adversarially refuted
against the tree. 225 rules, 344 confirmations — and **21 refutations
plus 41 things no reader had mentioned**, four of which are live defects
rather than porting notes. Fixing them at the source was the point of
sharing `client/lib` at all: a rule that is wrong there is now wrong in
two products.

**`productMatchesFacets` never saw a secondary shelf (M58, live).** It
tested `product.categoryId` alone, so a listing filed on an extra shelf
matched nothing and counted nothing on both listing pages — against the
M58 contract in `CLAUDE.md`, which says `ProductCategory` "carries the
complete set". The seller form has written `categoryIds` since M58 and
browse has never read it, so such a shelf rendered as a chip showing `0`,
dimmed **and disabled**: an unpressable tile over a shelf with listings on
it. Now `browse-facets.ts#productShelves` is the one answer and both
count memos read it. `buildKitchens` deliberately does **not** — a jar
filed primary "Pickles" and secondary "For Her" *makes pickles*, and a
kitchen card listing a recipient shelf under "makes" is the same defect
inverted. Membership and identity are different questions.

**`?diet=non-vegetarian` was written and then dropped (live).**
`browse-params.ts` carried a private five-entry `DIETARY_TAGS` list that
nobody updated when `non-vegetarian` and `contains-egg` joined the union
on 2026-09-05. Demonstrated by running the real functions:
`browseParamsToQuery` wrote `diet=non-vegetarian,contains-egg,vegan` and
`parseBrowseParams` read back `["vegan"]`. The veg/non-veg pair is the
filter this market reaches for first, and it survived in memory and
evaporated on refresh, on Back, and in every shared link. There is now
one list, `DIETARY_TAG_VALUES`, written as a `Record<DietaryTag, true>`
so that a **missing** member is a type error — an array only catches an
invalid one, and missing was the failure.

**The `ProductCard` owed a fourth thing.** The card renders `salePrice`,
the struck `price`, **and** a "N% off" pill read from
`Product.discountPct`; the RN card had the two prices and no pill. Read,
never derived: the purchase panel falls back to `(mrp - price) / mrp`
when the field is absent, and a card copying that fallback would print a
percentage beside a storefront sale the kitchen never declared.

**`gift/gift-intent` is refused in the app, not aliased.** It reads
`window.sessionStorage` and catches its own TypeError. Hermes defines
`window` and not `sessionStorage`, so on a device every read answers
`EMPTY_GIFT_INTENT` and every write is discarded — in silence, from a
module whose comments promise the hand-off works. It resolves, compiles
and typechecks, and is wrong only on the phone. `metro.config.js` now
throws at bundle time; jest routes both alias spellings to
`src/platform/gift-intent-refused.ts`, which throws at import with the
reason (a bare resolver throw is rewritten by jest into "Could not locate
module", which reads as a typo). A4 owns the real fix: split the pure
half — the type, `EMPTY_GIFT_INTENT`, `hasGiftIntent`, the validating
parse — from the storage half.

**The fourth ban finally has a scan.** `CLAUDE.md` has said since the
contract existed that a file under `client/lib` "may not touch a DOM
global", and nothing checked it — which is how `gift-intent` passed.
`shared-boundary.spec.ts` now scans for `window`/`document`/`navigator`/
`localStorage`/`sessionStorage` as property reads (a word-boundary scan
reported 28 files, almost none of them real: `vendor.location`,
`orderHistory`) against a registry with a stated reason per entry, sorted
into three kinds — ALIASED, web-only by construction, and one entry that
is a record of a defect rather than an exemption. `schedule.ts`'s local
`const window = DELIVERY_WINDOWS.find(...)` was renamed to `slot` rather
than special-cased: a shadowing heuristic would fail open, and this rule
already spent a year failing open.

**The location layer** (`mobile/src/location/`) is A3's foundation, and
two things in it read backwards from the web source.

`dismiss()` **keeps** what is stored. The web spreads the stored record
and forces `asked: true` alone; only the two GPS failure branches and
`clear()` write `source: "none"`. A port written from the doc comment
gets `{ source: "none", asked: true }` and wipes a buyer's chosen area
every time they close the sheet — silently, and only for people who had
already answered once. Pinned, and negative-tested: that exact
simplification fails one test and only one.

`clear()` sets `asked: false`, which is the whole point of it — it is the
"change area" affordance, so the next thing the buyer sees is the
question rather than nothing.

The `hk_loc` cookie and its `router.refresh()` are deliberately **not**
ported. They exist because six server components read the cookie during
their server render and a React state change cannot reach one. There is
no server render here: `coords` goes in the TanStack Query key, so a move
refetches by itself and cannot leave a grid showing the previous area's
listings under a header naming the new one — which is the failure
`router.refresh()` was added to fix.

`LocationBar` is mounted by **every** screen that sends coordinates.
`/shop`, `/snacks`, `/gifts`, `/hamper`, `/search` and `/meal-plans` all
pass `near`; only the first two render a bar saying so, so four web
screens are quietly narrowed with nothing on them naming why and no route
back to the picker. It says something in all three states, because
"showing everything" is a fact a shopper needs as much as the other one.

The picker sits **under** the GPS button rather than behind a refusal:
the web reaches it only after the browser prompt fails, so somebody who
already knows they live in Sector 35 has to refuse a system dialog to say
so. On a phone that dialog is a permission grant, and a list of 21
sectors is cheap. Location still gates nothing — no coordinates means the
API returns the full catalogue, and `TRICITY_CENTRE` is never a fallback
(the web tried it once and planted an out-of-area vendor at Chandigarh's
exact centre, ~0 km from every buyer).

Android takes `ACCESS_COARSE_LOCATION`/`ACCESS_FINE_LOCATION` and
deliberately **not** `ACCESS_BACKGROUND_LOCATION`, which is a Play review
question nothing here has an answer to.

287 tests, 18 suites, `npm run verify` green. Bundle 1,506 modules
(Android) / 1,383 (iOS), up 15 — the hash moved, which is the A0 lesson
that a kit nothing renders is a kit Metro never sees.

**Still owed in A3:** the browse hook, the filter sheet, and the screens
themselves — Home, Food, Gifts, Hampers, Snacks, Collections, Occasions,
Guides, Product detail, Storefront, Search — plus the capacity check the
eng review moved here from A7.

## 2026-09-06 — A2: sign-in, and the door that has to stay open

`/login`, `/set-password`, `/forgot-password`, a consumer `AuthContext`,
and the `Select` sheet that finished A1b. 204 tests.

**One box, two doors.** The single field takes an email or a phone and
decides by shape. `guessIdentifierKind` is imported, not reimplemented,
and it stays **looser** than the server's `libphonenumber-js` parser on
purpose: a false positive costs one request and a clear 400, a false
negative strands somebody at a dead button with a valid number typed in
and nothing to fix.

**The 409 branch is the load-bearing one.** `POST /auth/continue` answers
409 — not 401 — when the account exists with `passwordHash: null`, which
is exactly an approved HomeKrafter on their first visit. The screen
switches to the code route by itself. `test/auth.spec.tsx` pins all four
outcomes and pins that they are told apart by **status, never by message
text**; the `NAME_REQUIRED:` case matches on the prefix because the error
envelope derives `code` from the HTTP status alone, so every 400 arrives
as `BAD_REQUEST`. "Use a code instead" is visible from the start, not
after a failure — no provider key is set, so the code is the only working
door for a real kitchen, and hiding it makes the recovery path
conditional on already having failed.

**`/set-password` is the most fragile screen in the app and now has two
ways out.** It asks for "the password you were given"; a HomeKrafter who
signed in with a one-time code has none, and on the web that was an
unfillable form with no link off it. It links to `/forgot-password` — and
because that goes into an email flow no provider is wired to send, it
also names a person to reach. `LEGAL_ENTITY.supportPhone` is still
`"TO BE FILLED"`, so `isPlaceholder` decides whether the phone line is
printed at all; the support email is real and always shown. Printing
"TO BE FILLED" at a stranded home cook would be worse than printing
nothing.

**Two session rules, both asserted.** A sign-in is not complete until the
keychain has it — `setSession` updates memory synchronously so the next
request is authed, but the `SecureStore` write is async, and navigating
before it settles means a cold start an hour later asks a home cook to
sign in again. And **signing out always signs out locally**: a failed
`POST /auth/logout` is reported, never allowed to block the local clear,
or the Sign out button does nothing.

`PasswordGate` reads `mustChangePassword` off the stored session so the
app does not make a doomed request first and show its refusal on the way.
`platform/http.ts` remains the authority — the server decides, every
time. `/forgot-password` is deliberately reachable while the flag is set,
because gating it would rebuild the closed loop the set-password screen
exists to open.

`Select` opens a `Sheet` rather than a custom listbox. The web's standing
rule is "don't swap in a custom listbox" for `SortSelect`, and that is
about not replacing a *working native control* — there is no native
`<select>` here to keep, so the right answer is the platform's own modal
surface, not a hand-rolled listbox with reimplemented focus and
dismissal.

**Not in A2, and not by omission:** social sign-in waits for the Google
client IDs and Apple service ID to exist (Decision 7 — the server side is
built and tested since M27), and the seller half of `AuthContext`
(`sellerResolving`, `sellerLoadFailed`, `retrySellerRecord`, `sellerMode`
— six pieces of state no screen before A6 reads) lands with A6. The rule
those exist for is already enforced on the API side by
`lib/api/seller-me-contract`.

**A2's DoD is half met.** Agent-checkable — typecheck, lint, 204 tests,
`expo export`, `check:bundle` — is green. The other half is "an approved
HomeKrafter with a temporary password can get in and set their own, on
both platforms", and that needs a device, a paid developer account, and
**live SMS**, since the code door is the one a real kitchen uses. Those
are the owner's config week (gate UC1).

## 2026-09-06 — A1b: the cards, and the guard that fixed an API

`ProductCard`, `KitchenCard`, `DietDot`, `Field`, `Sheet`. 177 tests.

**The stretched-link problem does not exist in React Native, and the rule
it protected does.** On the web the product card was a `<div
role="button" tabIndex={0} onClick>` — focusable and *not activatable*,
because React's `onClick` on a div does not fire for Enter or Space, so
every card on every grid was keyboard-dead until M22. RN has neither half
of that: `onPress` is the only activation, and the accessibility tree is
not HTML, so a pressable containing pressables is not axe's
`nested-interactive`. The card is therefore one `Pressable` with ordinary
button children — and what survives is the reason: a card with no
destination is not pressable, and the buttons do not also open the
listing.

**Eight claims a product card must not make, now asserted by rendering
it** (`test/product-card.spec.tsx`): `reviewCount: 0` renders "New", never
"★ 0.0 (0)"; a storefront sale shows `salePrice` struck against `price`
and drops `mrp`, because two crossed-out numbers beside one real one
reads as a trick; the pre-order badge reads the listing's own
`prepTimeMins` and never the kitchen's 90-minute default; `soldOut` is a
statement rather than a "+" that 400s and then says "✓". `KitchenCard`
gets the same treatment for "Pure veg" (only when *every* listing is),
"New kitchen", and a distance that is omitted rather than invented.

**`avatar-reads.spec.ts` caught a bad API, and the fix was the API.**
`KitchenCard` passed `vendor.avatarSrc` through to `MakerPortrait`, which
made it a second reader of the column the spec exists to confine to one.
The tempting fix is an allowlist entry; the right one is that
`MakerPortrait` takes the **whole vendor**, so no caller ever names the
field. An `avatarSrc` prop reads as harmless and turns every card into a
reader, one allowlist line at a time, until the rule means nothing.

**The smoke screen renders a real card now, and that is not decoration.**
Metro bundles the reachable graph, so the kit typechecked and passed its
specs while never once going through Metro — the bundle hash did not move
when five components were added, and `check:bundle` could not see them.
Rendering one card put them in (1276 → 1290 modules) and proves the parts
a spec cannot: fonts registered, the optimizer URL resolves at a snapped
width, and the shared helpers run on the device's engine.

Two lint rules changed the code rather than being silenced: the React
Compiler refuses `useRef(...).current` during render (the pulse uses a
lazy `useState` instead) and refuses a synchronous `setState` in an
effect body (clearing a previous failure moved onto the retry press,
which is where it belonged).

`Field` deliberately does **not** carry the web's 16px minimum: that
exists because iOS Safari zooms a focused control under 16px and does not
zoom back, and React Native does not zoom. `Sheet` carries the dialog
rules instead — `accessibilityViewIsModal` is the iOS focus trap, and
`onRequestClose` is Android's Escape; without it Back is a no-op inside
the sheet and somebody force-quits the app to leave it.

## 2026-09-06 — A1a: the theme is generated, and the kit's first primitives

`npm run theme` reads `client/styles/tokens.css` **then**
`tokens.extend.css` and writes `mobile/src/theme/tokens.generated.ts` —
66 tokens, 38 colours, 6 type roles. 147 tests green.

**Porting `client/lib/tokens.ts` would have shipped three bugs.** It is
the obvious source and it mirrors `tokens.css` alone, by hand: it says
`muted: "#8A8070"` (the value measuring 3.50:1 on the canvas that the
extend layer exists to correct, on the token 306 call sites use for a
maker line), `duration: "0.28s"` (reverting the 2026-08 brand review's
slower tempo), and `h1.size: "34-58px"` — a range **string**, which no
layout can consume. It also carries none of `--hk-on-pine`,
`--hk-gold-text-sm`, `--hk-whatsapp-text`, `--hk-terracotta-text`, the
`--hk-footer-*` ramp or `--hk-page-title`. A hand-kept mirror does not
stay a mirror.

`test/theme-parity.spec.ts` regenerates to a temp path and diffs, so a
stale theme is a test failure; it separately asserts every `--hk-*` is
reachable from an exported bucket, which is UC5's actual deliverable. A
later swap to `DESIGN.md` is a regeneration, not a re-port.

**Four things CSS does declaratively that React Native cannot**, each
resolved once rather than at fifty call sites: `clamp()` needs a window
(`useTypeScale()` against `useWindowDimensions()`, so it survives a
rotation); `line-height` is a ratio in CSS and pixels here, so it is
multiplied against the *resolved* size and not the floor;
`letter-spacing` is `em` in CSS and pixels here; and a CSS font stack is
one family name in RN with no synthetic weights — on Android a custom
family plus `fontWeight: "600"` silently renders the regular face, so
every weight is its own registered family and the generator builds those
names from the CSS `font` shorthand.

**Gold never carries text, and the props enforce it rather than the
reader remembering.** `<Text color=…>` takes a `TextColor`;
`gold`/`goldBright`/`whatsapp`/`whatsappDeep` are absent from that union,
so asking for gold gets `--hk-gold-text-sm`. `gold-never-text.spec.ts`
catches the ways past it — an explicit `style={{ color }}`, a raw hex —
and additionally fails on any colour that is not a token. It caught the
A0 smoke screen typing `#1F3D2B`, a near-miss on `--hk-pine-deep`; a
near-miss is worse than an obvious wrong colour because it looks
deliberate.

**Images go through the web optimizer, and `w` is snapped or it 400s.**
Measured against homekrafted.in: the raw asset is 295,956 bytes and
`/_next/image?w=256&q=75` is 5,874 — fifty times smaller, no server
change. But `next.config.ts` overrides neither `deviceSizes` nor
`imageSizes`, so Next validates against its own defaults: `w=173` 400s,
**`w=400` also 400s** (round, plausible, and exactly what "match `w` to
the slot" produces), `q=80` 400s. `src/images.ts` snaps **up** — down is
a blurry photo of somebody's food — and `image-widths.spec.ts` fails the
build if that config ever starts setting those keys. `ImageSlot` falls
back to the raw `/uploads/` URL when the optimizer is the thing that is
down: Next and the API are separate processes, and a heavier photo beats
a hatch that says there is no photo.

**Primitives:** `Text`, `Eyebrow`, `Button`/`IconButton` (44×44 floor,
`accessibilityRole` always, an icon button that cannot be built without a
label), `Card`, `Chip`/`ChipGroup`/`Badge` (a chip row is a group, never
a tablist — axe calls that critical), `Notice` (with the retry the web
consumer flow never had; four of its error strings say "reload the page",
which is not a thing an app has), `EmptyState` (mandatory both sides —
adopted in 25 web files of which exactly one is a consumer route),
`Skeleton`, `ImageSlot`, `MakerPortrait`.

Two treatments settled where the web shipped two: **one opacity pulse,
never a shimmer sweep** (`RouteSkeleton` already names the shimmer "the
single most common AI-generated loading state tell", and on Android a
200%-width gradient sweep is a per-frame recomposite on the
most-rendered component in the product), and **loading copy in two
tiers** — atmosphere where the wait is the product's character, "Loading
your ___" for the signed-in person's own records, because applying one
rule to both hands somebody waiting on their order history "Warming up
the tawa".

The 4-second slow line is a `setTimeout` here and must stay CSS on the
web: there the timer version never fired, its JS chunk queued behind
everything on the 8 kb/s connection it existed for. In an app the bundle
is already on the device.

**Two structural specs the app owed and the web could not cover:**
`avatar-reads.spec.ts` (only `MakerPortrait` reads `Vendor.avatarSrc`;
`platform/session.ts` is allowlisted because `User.avatarSrc` is a
different column — the same distinction the web draws for
`ProfileClient`) and `vendor-privacy.spec.ts` — nothing had stopped an RN
screen putting a home cook's pickup address on a buyer-facing card, since
the server legitimately hands those columns to a kitchen reading its own
profile.

`react-native-reanimated` is installed but unused so far; the pulse is
`Animated` with `useNativeDriver`, which needs no worklet.

## 2026-09-06 — A0: the `mobile/` scaffold

Expo SDK 57, React Native 0.86, New Architecture, Hermes, `expo-router`,
Continuous Native Generation. The plan said "SDK 54+"; the New
Architecture is mandatory from SDK 55, so anything lower bought an
immediate migration. `npm run verify` runs the whole gate:
`typecheck → lint → test → expo export → check:bundle`, and all five are
green.

The point of A0 is not the screens — there is one, a smoke screen that
gets deleted in A3. It is the **mechanism**: `client/lib` compiles into a
second package without being copied, and the three files that cannot cross
are redirected rather than merely unmentioned.

- **Metro `resolveRequest` aliases `client/lib/api/http`,
  `client/lib/auth/session` and `client/lib/api/unreachable` to
  `mobile/src/platform/*`.** Adding `"@/lib/*": ["../client/lib/*"]` to
  tsconfig makes those imports *resolve*, which is worse than failing —
  30 shared `lib/api` modules import `./http`, and Metro would happily
  bundle a session layer that reads `window.localStorage` and probes a
  same-origin favicon. `scripts/check-bundle.mjs` proves the alias fires
  by reading the export's source maps: the three web modules must be
  absent and `src/platform/http.ts` must be present, because an alias
  failing *open* is the outcome with no symptom.
- **`client/lib/data/**` is stubbed, because a hardcoded `isMockMode()`
  was only half the fix.** A literal `false` makes the mock *branch* dead
  code and does nothing about the `import { products } from
  "@/lib/data/products"` at the top of all 22 shared `lib/api` modules —
  **Metro does not tree-shake**. The directory now resolves to a Proxy
  that throws on any read, which is safe because every one of those 22
  importers is behind `isMockMode()`; the 23rd, `AuthContext.tsx`, imports
  React and is a port rather than a shared file. 204 KB.
- **jest mirrors Metro with a `resolver`, not a `moduleNameMapper`** —
  and that is the shape of the problem, not a jest detail. A mapper
  matches the request *string*, and `client/lib/auth/must-change-password.ts:1`
  reaches the session layer as `./session`. No pattern over strings can
  tell that apart from the shim's own `./session`; only the origin module
  can, which is exactly what `resolveRequest` is handed.
- **`resolver.blockList` on `client/node_modules/**`, not
  `disableHierarchicalLookup`.** The review specified the latter and it is
  too blunt: it also stops Metro finding a package's own nested
  dependencies, and the very first export died on `expo-router`'s nested
  `@expo/metro-runtime`. Blocking the one hazardous directory keeps the
  guarantee — a shared file cannot reach Next's React — without the
  collateral.
- **The shims are five files and each divergence is named.**
  `session.ts` keeps tokens in Keychain/Keystore under three keys rather
  than one blob (SecureStore warns above 2048 bytes on Android) and
  hydrates once at boot, because `getAccessToken()` is synchronous by
  contract and `SecureStore` is not; a failed write is reported, never
  swallowed. `reachability.ts` probes `/health/db` on an absolute origin —
  `/health` is liveness only and answers 200 through a Postgres outage,
  which would have the app tell the user *they* are offline, and it sits
  outside the `api/v1` prefix so `${API_BASE_URL}/health` is a 404.
  `http.ts` is a fork with exactly three `#region platform-divergence`
  blocks, and `test/http-parity.spec.ts` compares the other eight blocks
  against the web file with comments stripped.
- **The CI job has five steps, not three.** `tsc`, `eslint` and `jest` are
  blind to every failure in this list; only Metro sees them. `expo export`
  is this package's `npm run build` — the same lesson as the 2026-09-04
  deploy break, where a deleted CSS module passed all three and failed in
  `next build`.

Two corrections to the plan, both measured rather than argued:

- **`react-native-razorpay` is not an old-architecture liability.** The
  review called it unmaintained and reached through the disappearing
  interop layer. Version 3.0.0 was published 2026-07-21, declares a
  `codegenConfig`, ships an `android/src/newarch` source set and carries a
  `NewArchSample` app — it is a TurboModule. The `expo-web-browser`
  fallback stays named in `docs/APP.md` because a payments milestone
  without a plan B is the wrong shape either way, and neither is installed
  in A0: a native module invalidates every dev client, for a milestone
  four away.
- **`tsc` reads the web `http.ts` and that is expected.** tsconfig `paths`
  cannot rewrite a relative import, so the typechecker follows
  `lib/api/products.ts`'s `./http` into `client/`. It is why `npm ci` in
  `client/` really is required, and why the shim's shape is guarded by the
  parity spec rather than by the typechecker.

Crash reporting is a seam, not a provider: `src/platform/reporter.ts` has
a console stub and every failure path already routes through it, following
the rule the server applies to Resend and Twilio — an unset credential is
a logged stub, not a throw. `SENTRY_DSN` is the owner's config week.

**What A0 does not claim.** Nothing has been installed on a phone. The
agent-checkable half of the DoD is the five green steps above; the device
half needs the paid Apple and Google accounts in `docs/APP.md` §1, and
stays open.

## 2026-09-06 — clearing the ground for the native app (pre-A0)

The native app plan (`mobile/`) went through a four-phase review. Four of
its findings are repairs to **this** repo, worth landing whether or not
the app is ever built — the app is what made them visible, not what makes
them matter.

- **The cart had four more silent failures, three years after the pattern
  was first fixed.** `addItem` was corrected on 2026-09-03 to reject and
  make "Added ✓" wait for the server. `updateQty`, `removeItem`,
  `assignAddress` and `clear` were left as `void promise.then(...)` with
  no `catch` — so a refused quantity change still moved the number on
  screen, and a checkout address that failed to attach surfaced at Place
  order instead of where it happened. All four now await and reject;
  `CartPageClient` and `CheckoutClient` map the rejection through the new
  `cartUpdateErrorMessage`, which is separate copy from the add path
  because "sign in to add things to your cart" is the wrong sentence when
  somebody is removing one. `clear()` after a placed order keeps a
  narrowed catch with the reason written down: the order exists and is
  paid, and `GET /cart` is the source of truth, so a cart that did not
  clear corrects itself on the next load.
- **`silent-failure.spec.ts` caught the fix**, which is the guard working.
  `CartContext` is now an adapter that hands the refusal *up* — catching
  inside the provider would swallow the message before the screen that
  renders it — so it joins the registry beside `lib/taxonomy-actions.ts`,
  with the reason stated.
- **`client/lib` is a two-package contract now, and it is pinned.**
  `lib/taxonomy-actions.ts` imported `ComboboxOption` from
  `@/components/ui/Combobox`; Babel elides an `import type` and `tsc` does
  not, so it followed the chain into a CSS module whose ambient
  declaration lives in the **gitignored** `next-env.d.ts` — a fresh clone
  of the app would have failed its typecheck on a CSS module, from a
  package that has neither CSS modules nor React DOM. The type moved to
  `lib/types` and `Combobox` re-exports it, so no call site changed.
  `client/lib/shared-boundary.spec.ts` now fails the build on any `react`,
  `next`, `@/components/*` or non-`@/lib` import under `lib/`, with the
  nine web-only files (the React providers, `seo.ts`, `location/server.ts`)
  in a registry that states why each is exempt and asserts it still
  exists. The rule is in `CLAUDE.md` under Non-negotiable rules, because
  it binds the people writing `client/`, who will never open `docs/APP.md`.
- **The native package is `mobile/`, not `app/`.** `client/app/` is the
  Next App Router and the native package's own routes would have been
  `app/app/`; `CLAUDE.md`'s directory map already had to warn that a bare
  `app/` means `client/app/`. Renamed while it cost one README. That
  README promised app-only full meals and live rider tracking, neither of
  which is buildable as described — there is no same-day module, and no
  rider GPS exists on either half — so it was rewritten rather than moved.
- **`docs/APP.md`** is written before the package exists rather than after,
  and it is the contract A0 builds to: prerequisites, a verbatim bootstrap,
  which API URL a device should point at, the shared-code contract and the
  two aliases that make it resolve, the native-module ledger, and a
  catalogue of the build failures this architecture produces.

## 2026-09-06 — a courier carries gifts and never food, and the backend pass that came with it

The owner's brief: "Shadowfax is only for the long deliveries for the
gifts only, for food leave it as is." Plus a review of the server and a
database hardening pass. The courier change is small; what it exposed is
most of this entry.

- **`courier-eligibility.ts` is the one place that decides who gets a
  rider**, and the predicate is `Product.kind === 'craft'` — the same one
  `/gifts` browses on, so the catalogue a buyer sees under "Handcrafted
  Gifts" is exactly the set a rider collects, with no third definition of
  "gift" for anybody to discover later. Deliberately not `shippingScope`,
  which answers how far a listing may travel and would have pulled in a
  jar of pickle marked `national`; nor `Vendor.type`/`specialties`, which
  are discovery tags that must never decide anything (M12). Food keeps
  the pre-M57 pipeline untouched: no `Consignment` row, the kitchen marks
  packed/shipped/delivered itself. Narrowing this to long deliveries only
  is one `&&` in that file.
- **The mixed basket is the case the change turns on, and it is one rule
  read from both ends.** A candle and a curry from one kitchen books a
  parcel for the candle alone, and a rider delivering it says nothing
  whatever about the curry. So `reconcileOrderStatus` refuses to drive
  `Order.status` while any line is uncarried — otherwise the callback
  stamps `deliveredAt`, starts the buyer's seven-day return window and
  sets every kitchen's payout basis (M15/M37) on food still in an oven —
  and `hasParcelInFlight` therefore answers `false` on such an order, so
  the HomeKrafter can still close it by hand. Fix one without the other
  and a real order is stuck until an admin overrides it.
- **`ensureConsignments` raced itself, and losing the race lost the whole
  order's despatch.** `bookForOrder` is fired as `void` when a kitchen
  marks an order packed, and an admin can press Retry at the same moment:
  two runs both found no row, both inserted, and the loser's `P2002`
  propagated to the `try` wrapping the *whole* loop — so a two-kitchen
  order lost both parcels because one of them was asked for twice. The
  duplicate is now what idempotent means and is swallowed at the row.
- **`server/scripts/verify-shadowfax.mjs`** — host, token, authentication
  and tricity `seller_pickup` coverage, with `--book` for a real
  create/track/cancel round trip. Measured against staging today: the
  account authenticates and **none of 160022 / 160034 / 140301 / 134109
  is covered for pickup**, which is the known staging gap and the thing
  to re-run against production before anything ships.

### Deleting an address raised a 500

`DELETE /users/me/addresses/:id` called `prisma.address.delete`. Eight
tables reference `Address` — five `RESTRICT`, three `SET NULL`, read off
`pg_constraint` rather than assumed — so an address that had ever been in
a cart or on an order raised a foreign-key violation, and the global
filter renders that as a bare `500 Something went wrong` with a reference
number. The one address a buyer actually wants to tidy away is the one
they have ordered to, so this was the endpoint failing at its only job.

- **`Address.archivedAt`.** Deleting archives: the row survives so a
  six-month-old order can still say which street it went to, and the
  address leaves every list and every picker. Every read that *offers* an
  address to choose now filters `archivedAt: null` — the address book,
  checkout's default-address fallback, cart line assignment, hamper
  recipients, meal subscriptions — and an archived one 404s on edit,
  re-default and a second delete, exactly as a stranger's would.
- **The default is handed to the oldest survivor**, and the archived row
  drops the flag. Leaving an account with no default is worse than
  choosing for them: checkout falls back to it, so "no default" becomes
  "we could not work out where to send this" at the till. A default flag
  left on an archived row would hand checkout an address the buyer cannot
  see.
- Had the delete *succeeded*, the three `SET NULL` relations would have
  silently forgotten which address a gift order was posted to.

### Database and test-harness hardening

- **Sixteen missing foreign-key indexes.** Postgres indexes a primary key,
  never the columns that reference one, so each meant a DELETE of the
  parent sequentially scanning the child table. Four of them are on
  `Address`, which buyers really do delete. The rest finish the pass M37
  ran over `OrderItem`. Additive; no data moves.
- **The e2e suite was red on `main` and had been since the GST commit.**
  `payout-commission.e2e-spec.ts` still asserted pre-GST figures (₹675 on
  a ₹750 gross where the platform now pays ₹661.50 — 10% fee plus 18% GST
  on the fee) and used `toEqual` against response objects that had grown
  `gstPct`/`gstOnPending`. Five assertions corrected, and the GST figures
  are now asserted explicitly rather than by omission.
- **`test/jest-e2e.json` resolved `.json` ahead of `.ts`.**
  `src/common/pincodes.ts` sits beside `src/common/pincodes.json`, so
  every `import { lookupPincode } from '../common/pincodes'` in the e2e
  suite silently bound to the raw 19k-row data file. There is no error for
  that: the import succeeds, the function is `undefined`, and the first
  call throws inside whatever catches its own exceptions — which the
  courier booking path does by design. `ts` first now.
- **The courier module runs in the e2e suite**, in stub mode, instead of
  being switched off — which is what had left every despatch path
  asserted against a module that returned at its first line. Safe to turn
  on globally precisely *because* a courier now carries gifts only: the
  suite's fixtures are food, and food mints nothing.
- **`shipping-gifts-only.e2e-spec.ts`** — six cases over the rules above,
  including the mixed basket from both ends. There was no shipping e2e
  spec at all before.

### Also

- **A stray `0x08` byte inside a regex meant a guard had never fired.**
  `env.validation.ts` refuses to boot with `EMAIL_FROM` still on the
  placeholder domain — except the pattern was
  `/@homekrafted\.example\x08/i`, so it required a literal backspace
  after "example" and matched nothing, ever. It was also the one error in
  `npm run lint:check`, which means the lint gate has been red on `main`
  and read as noise rather than as the finding it was.
- **`/shop`: the area control moves under the counts line** (owner). Side
  by side, at 1440 it sat in the middle of the hero band with the
  photograph behind it and nothing to its right, reading as a widget
  dropped in rather than a control belonging to the line above. "3
  kitchens · 14 dishes" is only true of a place, so the count and the area
  it is counted over are now one block on one left edge.


## 2026-09-05 — the site stops looking empty: two-row header, a wide container, denser browse, and the two facts a food card was missing

The owner's brief, with two reference sites (hotcrums.com, parvaa.com):
too much white space down the sides, an outdated-feeling header and
footer, chef images too small, too few cards per row — plus a veg/non-veg
filter and a "Pre-order" tag. The diagnosis was already written down and
unbuilt: `DESIGN.md`'s own reading of the site is "white-first minimalism
designed for a catalogue we don't have yet; uniform card grids with no
editorial scale". This is the density half of that, plus the two data
facts the food cards could not state.

- **`container-wide` (1440px) beside `.container` (1180px), split by what
  a block holds.** Grids, card rails and editorial bands widen; running
  copy does not, because the 65–75ch rule is real — the home page's
  explainer band and every policy page keep the narrow measure. Composed
  (`clsx("container", "container-wide", …)`) so a widened block keeps
  every padding rule, and not a new breakpoint: nothing changes under
  1268px. On a 1920px monitor this reclaims 260px of dead canvas.
- **The header is two rows, which is what makes six nav items
  affordable.** The ask — Homemade Food · Handcrafted Gifts · Occasions ·
  Subscription Plans · Bulk & Party Orders · About Us — is the exact set
  M34 measured as unaffordable, and `e2e/tests/header-capacity.spec.ts`
  exists because that set once rendered a **0px-wide search box** for
  every role from 1190px to 1920px. Cutting the nav again was the wrong
  answer twice; the row was split instead. Top row: lockup, search,
  wallet, wishlist, account, cart. Second row: the tabs, full width, with
  the M56 dropdown panels intact. The field is now a **sibling** of the
  actions run rather than the last thing in its queue — measured 509px at
  a 1280px viewport, against a 210px floor. `/` is exempt: its bar floats
  over the hero and keeps the single centred row (M52). Below 1190px the
  whole strip goes and the drawer is the navigation, as before — and the
  drawer now drops the entries `primaryNav` has taken back, compared on
  `href`, so nothing is listed twice.
- **More cards per row, and page sizes that are whole rows.** `/shop`'s
  kitchen view — the view `/shop` opens on — was **two** cards a row at
  any screen width; the floor drops 460px → 420px, which buys the third
  column and no fourth. Dish and gift grids go 5 → 6. Page sizes follow:
  24 for dishes and gifts (divides by 6, 4, 3 and 2 — every column count
  the grid produces — and inside Baymard's 24–48 band), 9 for kitchens
  (three clean rows, where 8 left an orphan). Free, because the page
  already fetches 100 and filters client-side (M49).
- **The people got bigger.** "Who is cooking" portraits 68px → 96px and
  their top-rated thumbnail 72px → 104px. The section's whole claim is
  that a real person cooked this, and the person was the smallest thing
  on the card. Landing section rhythm comes down from 84px to 60px —
  ~900px of scroll across eleven bands that was being spent on nothing.
- **A rail that under-fills now centres.** Widening the home page left
  the four reel clips with 280px of dead space; `justify-content: safe
  center` centres while they fit and falls back to flex-start the moment
  they overflow. Never a plain `center` — an overflowing centred flex row
  clips its first item unreachably.
- **`DietaryTag` gained `non_vegetarian` and `contains_egg`, because
  absence of `vegetarian` never meant non-veg.** A candle carries no
  dietary tags; so does a curry whose cook left the question blank. Every
  surface wanting a non-veg filter had to guess, and the guesses are not
  symmetric — a wrong green mark means somebody eats something they would
  not have. `lib/diet.ts#dietOf` is now the only thing that decides a
  mark: veg when the maker said veg or vegan, non-veg when they said
  non-veg, **nothing at all otherwise**, and non-veg when the data
  contradicts itself. Egg is not a third mark (FSSAI's scheme has two,
  and whether egg counts as vegetarian is answered differently by
  different people) — it is a filterable fact. Nothing is backfilled: a
  pre-today row reads as "we never asked" and appears under neither
  filter. `<DietDot>`, which has existed unused since the M20 food types,
  finally renders on the product card. Both listing forms ask the
  question as its own exclusive pair.
- **`Product.prepTimeMins`, and the "Pre-order · 2 days" badge.** The
  rule asked for was ">30 minutes"; `VendorProfile.prepTimeMins` is the
  *kitchen's* default and falls back to the platform's 90 minutes when
  unstated, so reading the badge through it would have stamped it on
  essentially every food listing — a badge every card carries is
  decoration. A kitchen answering "90 minutes" is describing a thali; its
  celebration cake needs two days. The badge reads the listing's own
  figure and never falls back, so a listing nobody asked carries nothing.
  Blank is `undefined`, **never 0** — the `parseStock` lesson, where a
  blank becoming 0 took sixteen live listings off sale. Editing it does
  not re-queue the listing (M22: a schedule is not a material change).
- **The price slider's fill was misaligned with its own handles, and now
  is not.** A native range thumb travels `100% - THUMB`, not `100%` — at
  `min` its centre sits half a thumb in from the left edge — but the fill
  was positioned as a plain percentage of the full width, so at both
  extremes it ran ~8px past the handles and every position in between was
  wrong by a shrinking amount. Dragging a handle showed the bar sliding
  out from under it. The fill maps onto the reduced span now. The handles
  also went from solid pine to white with a pine ring: at full range —
  which is the state every time somebody opens the filter — a pine handle
  on a pine fill was one dark bar with two dark blobs, and nothing said
  they moved. The two prices join into one reading ("₹140 – ₹1,499")
  instead of sitting at opposite ends of the control as two unrelated
  figures.
- **The browse hero was half a screen of chrome; it is half that now
  (owner: "this takes up a lot of space, does not look nice").** `/shop`
  ran ~420px before the filters — breadcrumb, a 52px title, a tagline, a
  row of stat pills, the location bar, the cross-link rail, then the
  featured strip, each on its own line. Nothing was dropped: the title
  and tagline share a baseline, the counts / area / sibling links share
  one wrapping row, the featured strip's label moved beside its pills,
  and the title's clamp tops out at 40px instead of 52px. **246px.**
  `/gifts` got the same treatment, because the two verticals have to keep
  one composition.
- **`/design-review` pass over the consumer pages (same day, after the
  above shipped) — 11 findings fixed, one commit each.** The one that
  mattered most was a consequence of the morning's work: the header and
  footer had moved to 1440px and the inner pages had not, so on every
  route but `/`, `/shop` and `/gifts` the lockup sat at x=44 and the
  content at x=94. `ConsumerChrome` now renders a server-side
  `[data-surface="consumer"]` marker and `.container` is 1440 inside it
  (`body:has()`), portals untouched, `container-prose` for running copy.
  The rest: the landing split-panel CTA 15px/38px → **18px/48px** and
  its blurb 15 → 17px (owner ask); **one page-title size**
  (`--hk-page-title`) replacing nine hand-rolled clamps at 26–56px;
  **nine dead `--hk-radius-*` references** (a token family that never
  existed) rendering square corners on the pre-order picker, location
  prompt and checkout since they shipped; a **height contract for
  buttons** (md 48, sm 40 — the same `md` measured 49/51/52/54 by
  inherited line-height) with the 35px snack "+ Add" joining it; chips
  32px/12.5px → **36px/13.5px** and the shop stat pills (30) and location
  bar (37) both to 36; emoji in the product gift chips → lucide; the
  price slider's inputs from a **4px** hit area to 28px; the corporate
  page's form and pitch **side by side** from 900px (the right 40% of
  the canvas was empty); inner-page top padding to one value; rail
  arrows 36 → 40. Deferred to `TODOS.md`: the 14-value body type ramp,
  the on-dark ink hexes that bypass `tokens.extend.css`, and the pill
  radius monoculture. Codex was over its usage cap, so the outside
  voice was the Claude subagent alone.
- **Browse hero cut to the bone (owner, same day: "this area looks
  messy… reduce the number of elements… keep the background image").**
  The M59c featured rows (`FeaturedKitchens`, `FeaturedPicks`,
  `useFeaturedRotation`) are deleted — each sat directly above the grid
  it was a sample of. The two stat pills became one mono line of counts;
  the sibling-surface rail left `/shop` (Meal plans is a tab, Snacks is
  in the footer). What remains: breadcrumb, title + tagline on one
  baseline, counts, the location control. The copy column caps at 780px
  and the banner wash thins to 10% on the right with the bottom fade
  starting at 78% instead of 62%, so the photograph — which the shorter
  band had all but hidden — is visible again. The split-panel eyebrows
  ("Order in" / "Send one") go 11px → **13px on a 36px pill**.
- **The hero photographs came back, re-cut for the shorter band (owner,
  same day: "add the images back … find new ones that fit the newer
  frame and extend it down a little fading it to the background").**
  `maker-kitchen.jpg` (1000² square) and `split-gifts.jpg` (the portrait
  split-panel frame) never fit a ~5:1 band — the crop showed a blurred
  centre of each. Two new Pexels photographs (`hero-food.jpg`, a thali;
  `hero-gifts.jpg`, kraft-wrapped parcels — `docs/IMAGE-LICENSES.md`)
  are cut as 2400×800 strips by a new `process-stock-images.mjs
  --banner --focus=` mode that crops around the subject rather than the
  middle. The band gains a deeper bottom padding, loses its hairline, and
  the wash is clear of tint from 70% across with the fade to the canvas
  running over the lower 45%, so the photograph is fully seen on the
  right and dissolves into the page below the copy. Then (owner: "add
  some space right above the filter tab … make the image come behind and
  fade behind the filter tab, covers at least 30% of the page") the band
  became **`min-height: max(320px, 34vh)`** on desktop and the control
  card is pulled **110px** up over it, so the photograph dissolves
  behind the filters and there is ~70px of open band between the copy
  and the card. Both numbers are a pair — `Shop.module.css`/
  `Gifts.module.css` hold the height, `ShopClient`/`GiftsClient` the
  overlap. Nothing changes under 781px.
- **Footer rebalanced** onto the wide container: the brand column
  *narrows* (1.4fr → 1.15fr), because past a point it stopped using what
  it was given and the surplus became a hole beside "Services".
- Nine new unit tests (`lib/diet.spec.ts`) pinning the two rules above,
  including the contradictory-tags case and blank-is-not-zero. Docs
  updated: `CLAUDE.md` (the two container widths, the new nav rule, a
  section for the two facts), `docs/API.md`, `docs/DATA-MODEL.md`,
  `docs/TESTING.md`, and `header-capacity.spec.ts`'s own account of the
  budget it guards.

## 2026-09-04 — the two portals, made usable: one form kit, section nav, save bars, and every queue on the same toolbar

The HomeKrafter portal and the admin panel had grown screen by screen
across forty milestones, and it showed: thirteen private copies of the
same input recipe (11px mono uppercase labels on every one), a 4,800px
single-column profile with no way to jump inside it, chip rows claiming
`role="tablist"` (an axe *critical*), forty-one places that said
"Loading…", and nothing anywhere that told you whether what you typed
had been saved. The owner's brief — long, boring, disorganised forms on
both sides — was right, and the fix is one kit rather than forty tweaks.

- **`components/portal/` is the kit, and every portal screen is on it.**
  `Field` (plain 14px label, optional tag, hint, `role="alert"` error,
  wiring `id`/`aria-describedby`/`aria-invalid` to the control by
  context) with `Input` (`affixStart`/`affixEnd` for ₹ and %), `Select`,
  `TextArea` (`autoGrow`), `CheckRow`, `Switch` (`role="switch"`),
  `FieldGrid`, `Fieldset`; `FormSection` (a card with an id, a status
  chip and a footer); `FormPage` (the main column plus a sticky
  `SectionNav` — IntersectionObserver-tracked, moves focus into the
  section it scrolls to, honours reduced motion); `SaveBar` (sticky,
  Save enabled only when `isDirty(initial, current)`, Discard, saving /
  saved / error states); `SegmentedFilter` (`role="group"` of
  `aria-pressed` buttons with counts); `Toolbar`, `Pager`, `Notice`,
  `LoadingRows`, `ChoiceCards`, and `PortalPageHeader` with a back link
  and an eyebrow — `SellerPageHeader`/`AdminPageHeader` are now thin
  wrappers over it. `lib/portal/dirty.ts` is the one dirty check.
- **HomeKrafter side, screen by screen.** *About your kitchen* (was
  Profile) is eight sections with a jump nav whose dots say "3 to fill"
  from the completion meter, so a gap is a link and not a sentence; the
  pickup address and the kitchen pin share a section. The long product
  form is five sections (photo · kind · basics · sizes & prices · details)
  with inline validation on blur, a price grid instead of a stack of
  labelled boxes, and a save bar; the guided flow is untouched and still
  writes the same values. Meal plan and snack forms got the same shape
  (a `ChoiceCards` mealtime, a `Switch` for "taking subscribers"). *Shop
  page* (was Storefront) separates the look, the words and the sale.
  *Products* (was Listings) opens on a toolbar of Live · Waiting for
  approval · Needs changes · Sold out with counts — the filter label is
  `moderationPill`'s own word, pinned by `moderation-copy.spec.ts`.
  *Orders* opens on **Needs a hand** (placed, confirmed, packed) with
  counts and a pager. Snack orders and pickups got the same filter bar.
  Every "Loading…" is a `LoadingRows` skeleton, the seller ones labelled
  from `kitchenLoading`.
- **Admin side.** The sidebar is six groups (Overview · People · Orders &
  money · Catalogue · Inbox · System) and the queues carry **badges** —
  applications, listings (pending + flagged), support, payouts,
  corporate — read once from the dashboard snapshot and refreshed on
  window focus after a minute. Every queue (HomeKrafters, catalog,
  orders, users, payouts, support, reviews, corporate, suggestions,
  despatch, audit, wallet) is the same `Toolbar` + `SegmentedFilter` +
  `Pager`, opening on the filter with work in it (Waiting / Pending /
  Not booked); the sixteen-chip specialty wall is a select. Settings is
  three annotated sections with a `Switch` for the commission gate and a
  save bar. Detail screens (HomeKrafter, account, order, wallet,
  enquiry) have a back link, an eyebrow, sections, and — where they had
  none — a nav. **No `window.prompt` or `window.confirm` is left in
  either portal:** despatch call-off, category rename, quote-link
  withdrawal and the order refund are inline two-step forms in our own
  type, and each says what it does before the button. Account detail's
  admin access is a `Switch` plus a fieldset of sections with a
  sentence each, saved from a dirty-aware bar; its "suspension is a mock
  flag" footnote — untrue since M21 — is gone.
- **A failed read is an error with a Try again, never an empty screen.**
  Every HomeKrafter list and form loaded with `if (!isForbidden(error))
  throw error` — a rethrow that reached no boundary, because an effect's
  rejection is not a render error — so a rate-limited fetch rendered
  "Nothing listed yet" over three live products during this very QA.
  The eleven screens that shared the pattern now keep a `loadError` and
  render a `Notice` with a retry (the M37 dashboard rule, applied to
  everything). Deleting a product or a snack is an inline two-press
  confirmation with its own `catch`, where it was a `window.confirm`
  around a bare `await`.
- **Two accessibility fixes found on the way.** `CollectionsTabs` was a
  `role="tablist"` of anchors (the `CatalogTabs` fix from M27 had not
  reached it); the dashboard's needs-attention rows rendered a `<Button>`
  inside a `<Link>`. Both are links now.

## 2026-09-04 — email is real: Resend, a branded shell, and the events that had no message

- **The logo is transparent, centred, and has a dark-mode twin** (owner,
  same day). On a white plate it *was* a white plate: Gmail's dark mode
  darkens a message's backgrounds and never touches an image's pixels, so
  the mark sat in a bright rectangle in the middle of a dark card.
  Transparency fixes that half and creates the other half — the
  wordmark's lower line is dark green, which would then sit on
  near-black — so there are two files, the mark as drawn and one with
  that green swapped for the cream the design system already uses on dark
  ground, chosen by a `prefers-color-scheme` media query. The gold half
  is untouched: it reads on both. A client that drops the one `<style>`
  block gets the light variant, which is the right default for most
  inboxes.
- **The real logo is in every email** (owner, 2026-09-04). A **PNG** —
  no mail client renders SVG, Gmail included — rendered from
  `logo.svg` at 2× (`client/public/email/logo.png`, 15 KB), served
  absolute from `SITE_URL`, with `alt="Homekrafted"` so a client with
  remote images off shows the name rather than a broken-image icon, and
  explicit `width`/`height` so Outlook does not size it off the file.
  The header band went white with it: the mark is green and gold, and
  on the pine bar it had been on, the green half of the wordmark would
  have disappeared.
- **`docs/NOTIFICATIONS.md`** — every message the platform sends, its
  recipient, its channel and the line of code it comes from. The corporate
  quote email moved onto the shared shell with it.

- **Resend is the email transport.** `EmailProviderService` speaks both
  Resend and SendGrid (`EMAIL_PROVIDER`, defaulting to Resend the moment
  a `RESEND_API_KEY` exists), and no key still means a logged stub —
  which is a supported state the admin approve screen reads, not a
  failure. `EMAIL_FROM` may carry a display name; `EMAIL_REPLY_TO` is
  new. `validateEnv` now refuses to boot when a real key is paired with
  an empty or placeholder `EMAIL_FROM`, because that combination fails
  **silently**, days later, as "the invite never arrived".
  `server/scripts/send-test-email.mjs` sends one real message and prints
  the provider's own answer, so domain verification can be proved without
  approving a real kitchen to find out.
- **Every email is branded, and every email has a text part.**
  `notifications/email-template.ts` is the one shell — table layout,
  inline styles, literal hex (a CSS custom property resolves to nothing
  in an inbox), no images at all (a blocked remote logo on the message
  carrying somebody's sign-in link is worse than type). It escapes
  everything it renders and refuses a non-`http(s)` button URL; the
  button's target is always repeated as a bare URL underneath, because a
  button is not a link you can copy. Pinned by `email-template.spec.ts`.
- **Notification emails now carry a way back in.** Every `deliver()`
  email used to be a title and one line of plain text with no link;
  they now render through the shell with a destination derived from
  `refType`/`category` — the order, the meal plan, the wallet, the
  review — plus a line saying why they got it and where to change it.
- **The messages that had no email at all:**
  - **Welcome**, on every account that is created with an address —
    fired from `createUserWithAccounts` so no signup route can forget it,
    after the transaction commits (a mail provider must never hold a
    database transaction open) and never awaited.
  - **Despatch details.** A parcel's waybill existed on `Consignment`
    from the moment of booking and reached the buyer on no channel: the
    one identifier a courier's support line asks for was ours and not
    theirs. `notifyBuyerOfDespatch` sends carrier, waybill and the
    carrier's own tracking URL when the booking succeeds — distinct from
    the status message, which answers *when* rather than *how to find
    it*.
  - **A new review**, to the HomeKrafter it is about. It moves the rating
    on every card they own and it arrived nowhere — they learned about a
    one-star by finding it.
- **The HomeKrafter invite and the password reset are branded**, and the
  invite still sends a single-use link rather than a password: a mailed
  password sits readable in an inbox forever, cannot be rotated, and on
  this platform is the credential that can change payout details.

## 2026-09-04 — the cart tells the truth, unpaid orders can be paid, kitchens rename themselves, everybody gets a face

- **A shopper can put a picture on their account.** `User.avatarSrc` —
  the same column shape as `Vendor.avatarSrc`, so an uploaded photo
  (`POST /uploads?purpose=profile`, its own purpose because
  `buildScope` files by `sellerId ?? userId` and a shop's artwork is not
  a person's face) and one of the sixteen chef characters are both just
  a path. `/account/profile` offers both, upload first. **Nothing is
  ever assigned**: an account with neither keeps the initial-letter disc
  (the M38b rule — a portrait nobody chose is an invention).
  `CharacterPicker` moved to `components/ui/` and took `legend`/`lead`/
  `name` props, since a shopper is not choosing a shop photo.
- **Picking a character updates the photo slot.** It set the stored
  value and the shop-photo control went on showing the empty hatch, so
  the one control the choice was about gave no sign anything had
  happened. `ImageUpload` gained `previewSrc` — a preview that is not a
  value, so "Remove" stays hidden and the zone still asks for a real
  photo.
- **Uploads work on a dev box again.** `UPLOAD_DIR` defaults to
  `/var/lib/homekrafted/uploads`, which is the box's path and not
  writable by a dev user — every upload failed with `EACCES: mkdir`. And
  even once written, nothing served them: `next.config.ts` has always
  said uploads are "served by the API in dev" and no route ever did, so
  a stored photo rendered 404. `main.ts` now serves the local upload
  directory when `STORAGE_DRIVER=local`; in production nginx answers
  `/uploads/` first, so it is inert there.
- **The HomeKrafter nav is grouped and relabelled.** Ten flat rows in
  build order became four groups — Overview, What you sell, Your shop,
  Money — and the labels say what the screens hold: Dashboard → Today,
  Analytics → Sales & trends, Listings → **Products**, Menu → **Snacks
  menu** (it is the WhatsApp menu, and beside "Listings" the bare word
  read as a synonym), Storefront → **Shop page**, Profile → **About your
  kitchen** (most people read "profile" as their own account), Payouts →
  Earnings & payouts. Routes are untouched — they are bookmarked.


- **An order created and never paid can now be paid.** Every order is
  written at `pending_payment` and the cart is emptied in the same
  transaction; only the Razorpay webhook (or `POST /orders/:id/pay` for a
  wallet order) moves it to `placed`. So closing the Razorpay modal left
  an order nothing in the product could pay and a cart that no longer
  held the items — checkout said "your order is saved and awaiting
  payment" and no screen could act on that sentence. The client had **no
  call site for `payOrder` outside checkout at all**.
  `components/account/CompletePaymentPanel` is the missing button: it
  renders only for `pending-payment`, reopens the **same** Razorpay order
  (the server already refuses to mint a second payable page for one
  order, which is the double-charge guard), and re-reads the order after
  the SDK reports success rather than assuming — a refetch still saying
  `pending-payment` is reported as "we're confirming", never as done. The
  orders list says **"Finish paying"** on that row instead of "Payment
  pending": it is the one row that needs the buyer to do something.

- **A HomeKrafter can change their shop name** (owner request).
  `PATCH /seller/storefront` takes `name`; `/seller/storefront` has a
  "Shop name" field above Location. It writes `Vendor.name` and
  `Seller.displayName` in one transaction — the same fact, read by the
  storefront and by the portal/admin queues — and **leaves `slug`
  alone**, so every storefront link already shared or indexed keeps
  working (the M58 category-rename rule). The screen says so before
  anybody types.
  - **Duplicate names are allowed on purpose.** Two real kitchens can be
    called "Home Bakes"; the accounts are told apart by phone number and
    email, which are unique. Nothing here may grow a uniqueness check.
  - **The shape is still checked**, through the same `checkBusinessName`
    `/sell` uses — production already holds a storefront named after
    somebody's email address (M32), and a rename is the same autofill
    waiting to happen. A refusal is a 400 carrying the sentence.
  - **No branches, and none coming.** One HomeKrafter is one storefront
    with one pickup address (`VendorProfile.pickup*`, M36b). A second
    location would be a second `Vendor`, which splits one kitchen's
    reviews, followers and payouts in two — the M33 rule from the other
    direction.
  - Pinned by `server/test/unit/seller-storefront-name.spec.ts`.
- **The home page's maker cards are one size** regardless of how long a
  kitchen's name or bio runs. The name reserves two lines, the location
  is one line, the bio floors at three lines as well as clamping there,
  and the top-rated dish sits at the foot of the card (`margin-top:
  auto`). Four cards in a row now line their portraits, bios and dish
  rows up instead of each starting wherever the copy above them ended.
  The dish photograph goes 56px → **72px**: it is the most persuasive
  thing on the card and it was rendering smaller than the text beside it.

## 2026-09-03 — add-to-cart tells the truth, and the cart follows you

- **Ops: seeded users and kitchens purged from production** (owner
  instruction). 41 seeded/test users (demo shopper, 3 demo sellers, 32
  seeded reviewers, the 5 seeded-identity sellers, Simran's test
  account), 15 kitchens (vd1–vd7, vd9, vd10, The Slow Studio, Maati &
  Thread, Terracotta & Thread, Kaveri's Kitchen, Sugar & Slate Bakes,
  Simran Home Kitchen), their 30 demo products, all 30 reviews (every
  review on the site was seeded), 13 demo orders, 9 seeded payouts, 6
  seeded snacks, 4 seeded meal plans, 5 seeded/test applications and
  both corporate enquiries (Northwind seed, one synthetic form test).
  The admin account and the platform storefront `vd8` stay; `vd8` lost
  its one seeded product and its seeded aggregates (4.9★ / 57 / 890
  followers) were recomputed to real zeros, as were every remaining
  product's. `OTP_TEST_PHONES` on the box emptied (the fixed code now
  matches nothing). Backup first:
  `/var/backups/homekrafted/pre-seed-purge-20260903-082943.dump`.
  Counts: 98→56 users, 66→51 kitchens, 81→51 products, 50 public.

- **Add-to-cart refusals reach the screen.** `CartContext.addItem` was
  `void addCartItem(...).then(...)` with no `catch`, so every server
  refusal (401 signed-out, 404 delisted or unknown size, 400 over stock)
  vanished and the button still flipped to "Added ✓". Measured on
  production: **sixteen live listings** had `stock: 0` on their only size
  (rakhi hampers, brownies, cookie tin, biscoff) and could not be added by
  anybody, silently. `addItem` now returns a promise that rejects, and
  every caller — product page, grid card, wishlist "Move to cart" —
  awaits it, flips to "Added" only on success and shows the refusal
  otherwise (`lib/cart/add-error.ts` maps the server's SKU-naming
  sentence to buyer copy; unit-tested). Wishlist removes the item only
  once the cart has it. `/cart` mutations read the cart from the mutation
  response instead of a second `GET`.
- **Sold out is said up front.** A size at 0 stock greys the product
  page's button ("Sold out"), labels its chip, caps the stepper at the
  size's stock, and a card whose every size is at 0 shows "Sold out"
  instead of a "+" that would 400. The "+" adds the default size when it
  has stock and the first size that does otherwise
  (`lib/cart/purchasable-sku.ts`).
- **The upstream cause: a blank stock field saved as 0.** `ListingForm`
  (the edit default and the admin's on-behalf form) did
  `Number(row.stock) || 0`; the guided flow had always defaulted a blank
  to 10. Both now share `DEFAULT_STOCK = 10` via `parseStock` — a typed 0
  is still 0. **The sixteen live rows are data and were not touched**: an
  admin sets a real stock on each from `/admin/catalog`, or leaves the
  rakhi ones sold out now that the festival has passed.
- **`CartBar`** (`components/cart/`, rendered by `ConsumerChrome` on
  every shopper page except `/cart` and `/checkout`): while the cart
  holds anything, a pine "N items · ₹subtotal · View cart" strip is
  docked to the bottom on a phone and floats as a pill in the corner
  above 640px — the Swiggy/Zomato shape. Renders nothing until the cart
  has loaded (no hydration disagreement), reserves its own height in
  flow on a phone so the footer stays reachable, and sits *above* a
  product page's sticky Add bar via `--hk-dock-h`, which that bar now
  publishes on the root while showing. Gold focus ring on the pine fill
  (M34); states its own hover colour because it is an `<a>` (M53).

## 2026-09-02 — GST on the platform's fee, photo category tiles, name-wrap fix

- **GST on commission (platform-side, owner: "GST is for the Homekrafted
  platform").** New `commissionGstPct` platform setting (default 18,
  audited, validated 0–100 in DTO and service); `computePayoutSplit`
  extends to `gstAmount`/`gstPct` — the tax rides on the commission fee,
  never on a HomeKrafter's earnings, so a disabled commission or a 0%
  fee means 0 GST with an applied rate of 0. Stored on every payout row
  (`Payout.gstAmount`/`gstPct`, NULL before the field existed), shown on
  the seller payout breakdown, payout history rows, the admin queue and
  `/admin/settings`, and carried on `GET /seller/me`'s `commission`
  block. gross = amount + commission + gst, to the paisa — pinned in
  `payout-split.spec.ts`. Charging order-level GST and invoices remain
  open (need the CA's Section 9(5) answer; see the GST plan in the
  session notes + `docs/LAUNCH-READINESS.md` §4).
- **Category rail is photo tiles** (owner: "images for categories, text
  below") — `QuickFilterChips` renders each shelf's `Category.imageSrc`
  as a tile with the name under it, count as a corner seal, emoji-on-tint
  fallback for shelves without a photo; selection is a pine ring. All
  M56/M59 rules kept: zero-count dimmed after populated, same `toggle()`
  state as the sheet.
- **Kitchen name overlap fixed** — a storefront named as one long token
  (`CHOCLATES_HOME_MADE`, production) painted across the "New kitchen"
  badge on phones; `.name` now takes `overflow-wrap: anywhere`.

## M59c — browse heroes get a photo banner and a rotating featured row

The section pages' hero bands (M59b) were type-only and read as flat.
All four (`/shop`, `/gifts`, `/snacks`, `/hamper`) now carry, in the
band itself, above the floating control card whose overlap arithmetic
is untouched:

- **A long photo banner behind the copy** (`components/browse/
  HeroBanner`) — one committed photograph covering the band under a
  wash that stays **solid tint over the text column** (identical
  contrast ground to the pre-photo band; the M34 audit is not
  reopened) and lets the photo through on the right, where no text
  sits. Under 780 the wash holds the whole band and the photo becomes
  texture. Started as a side collage; the owner asked for the banner
  (2026-09-02) and the collage was deleted with it.
- **The featured strips rotate** (`useFeaturedRotation`): a window of
  four sliding one item at a time through a pool of up to twelve.
  Rotation starts only after hydration (server and first paint agree —
  the M12 rule), pauses under pointer or focus, never runs under
  `prefers-reduced-motion` (via `lib/motion.ts` — a script interval is
  what the CSS floor cannot stop), and doesn't run at all when
  everything fits.
- **`/shop`: "Featured kitchens"** (`FeaturedKitchens`) — best-rated
  kitchens as pill cards (MakerPortrait, rating, dish count) linking to
  storefronts. Derived from the same `buildKitchens` set the page
  already holds; only a reviewed rating ranks (unreviewed carries
  `rating: 0` and would sort worst — the M53 "most loved" rule), and an
  unreviewed kitchen's card says "New kitchen", never 0.0.
- **`/gifts`: "Featured picks"** (`FeaturedPicks`) — the admin's
  `featured` flag first, then best-rated reviewed, then catalogue order,
  at most one listing per maker while that is possible (four picks from
  one storefront reads as an advert). The strip prints price + maker
  and no rating, so featuring an unreviewed listing claims nothing.
- Both strips scroll sideways in their own box under 640 instead of
  stacking the filters a screen down.
- **`/snacks` and `/hamper`** get the banner with no featured row —
  snacks is a WhatsApp menu with its own aside, and the hamper
  catalogue is one listing deep.

Verified: tsc, lint, 299 client tests, `sweep.mjs` clean on all four
routes at both viewports.

## M59 — the two browse pages, rebuilt

The listing pages worked and looked like a settings screen: a
forty-checkbox wall down the left (the M58 tree flattened into it, so
"Shop by cuisine" sat mid-alphabet as a permanently-zero checkbox
between its own cuisines), a bare toolbar, and a mobile flow where the
single most common narrowing — pick one category — cost
open-sheet → find group → tick → close.

What changed, all composed from the same `components/browse/` pieces so
`/shop` and `/gifts` stay one set of controls:

- **Quick category chips** over the grid — one tap, same `toggle()` as
  the sidebar's checkboxes, so the rail and the checklist are one state.
  Only populated facets get a pill; the sidebar keeps every facet
  including the dimmed zero-count tail (the M56 rule — the rail is a
  shortcut, not the filter list).
- **Collapsible filter groups** with an active-count badge, and the M58
  parent trees rendered as labelled sections instead of flattened rows.
  Usable options partition ahead of the zero-count tail; nothing is
  hidden, and a checked row never sorts away from where the eye left it.
- **A sidebar with a head** — "Filters" plus Clear all where it can be
  seen, not only inside the empty state; sticky with its own scroll so
  the price slider is reachable without losing the grid.
- **A sticky toolbar** — view switch (active half now solid pine), a
  pill sort control, and on narrow screens a Filters button with a count
  badge; active-filter chips get their own row under it.
- **Custom-drawn checkboxes** and count pills; product cards gained a
  small hover lift and a slow image settle (stripped by the global
  reduced-motion floor).
- **Bug found while rebuilding:** `?sort=nearest` was in the URL codec
  and the kitchens sorter but neither dish grid — on the dishes view it
  silently sorted by rating. Fixed in both clients; absent distance
  still sorts last.

Axe (WCAG A/AA) clean on both pages at both viewports; all 299 client
specs pass, `splitCategorySections` pinned by its own.

**M59b — the same pages again, but new** (owner: "should look new and
fresh, not the same as old ones"). The sidebar is gone entirely: a
full-bleed hero band (pine tint for food, gold for gifts; display title
with an italic terracotta accent word; counts as stat pills), a
floating control card lifted over the hero's edge — emoji category
chips (every shelf, zero-count dimmed per the facet rule) over an
Airbnb-shaped `FilterPillBar` (Dietary/Occasion · Price · Delivery as
dropdown-pill popovers + "All filters" opening the sheet, which now
serves every width) — and the catalogue full-width beneath: kitchens
two-up, gifts five across. One set of option arrays feeds popovers and
sheet so they cannot drift. The store badges got their original marks —
the real Apple silhouette and Google Play's four-colour prism (inline
SVG, the brand-mark rule). Chip-bar styling ported (never pasted) from
a 21st.dev pattern per the M56 precedent.

## M58 — subcategories, and a listing that can sit on more than one shelf

Categories were a flat list, and a listing could be on exactly one of
them. Both were limits nobody chose: a jar of pickle that is also a
breakfast thing had to pick, and a gifts page had no way to offer "shop by
recipient" at all.

`Category.parentId` adds one level of nesting — one, enforced from both
ends, because arbitrary depth produces a tree nobody can browse and a
breadcrumb nobody can render. A parent is browsable and matches its
children, so "Shop by meal" is never an empty shelf. Seeded trees: **Shop
by recipient** for gifts, **Shop by cuisine** and **Shop by meal** for
food, through an additive idempotent script that never overwrites what an
admin has since curated.

`ProductCategory` lets a listing sit on several shelves. It carries the
**complete** set, the primary included, so "everything in this category"
stays one query rather than an `OR` across two places — and the migration
backfills a row per existing product, without which the whole catalogue
would vanish from browse the moment the query switched over.
`Product.categoryId` is unchanged and still primary: the breadcrumb, the
canonical URL, and what every pre-M58 reader already uses.

**The admin panel gets the "+" it needed.** Until now there was no route
that created a category at all — the only way one came into existence was
approving a seller's suggestion. `/admin/catalog/categories` adds one
button per section and one per parent, because "add a top-level shelf" and
"add a child to the group I am looking at" are two different decisions.
Admin remains the only writer, pinned by a new structural spec that
deliberately does not match the seller-side join.

A HomeKrafter still *asks* rather than creates, and the ask now carries a
parent — inferred from the shelf they already picked, a sibling of the
child they chose or the group itself. A childless top-level shelf yields
nothing rather than being promoted to a parent on a guess: that is a
structural decision, and it belongs on the approve form.

One rule worth stating because it was nearly missed: **adding a shelf
re-queues the listing for review.** Re-queueing nothing makes approval a
formality you pass by listing something innocuous and then quietly adding
"For Kids" (the M22 reasoning). Compared as sets, so a re-order or a
re-save of the same shelves is not an edit and does not take a live
listing off sale.


## M57 — Razorpay on real keys, and a courier that updates itself

**Razorpay moved off placeholders onto real test keys** (owner-supplied, 2026-09-01),
locally and on production. `cardPaymentsEnabled` is now `true`, so checkout
and wallet top-up open a real widget. Verified end to end rather than
assumed: real order creation (`mock: false`), wallet capture crediting the
ledger, checkout capture transitioning `pending-payment → placed` with
cashback, per-order de-duplication returning the same Razorpay order, replay
idempotency, and a forged signature rejected `400`.

**The live-key switch was audited and is config only.** Nothing in the tree
branches on `rzp_test_` versus `rzp_live_`, and the browser takes its key
from the API response rather than the build-time env — so no client rebuild
is needed. Written down in `docs/DEPLOY.md` because the opposite assumption
is the natural one.

**Shadowfax courier despatch, built from scratch.** There was no logistics
integration at all; `docs/PRODUCTION-AUDIT.md` recorded it as deferred. Now
`Consignment` + `ConsignmentEvent` (both tables additive — the migration
touches nothing existing), the carrier's *marketplace seller-pickup* model:
a rider collects from the HomeKrafter's own kitchen when they mark an order
packed, and the order's status updates itself from the carrier.

Two channels feed one ingest path, so they cannot disagree: the PUSH
callback, and a `bulk_track` reconciliation poll that replays each parcel's
whole history. The poll exists because the callback only fires once its URL
is registered in Shadowfax's client portal — a setting no code here can
make — so until somebody does that, the poll *is* the auto-update.

Rules that took measurement rather than reading to get right:

- **A callback may only move a parcel forward.** Shadowfax does not sign
  callback bodies; the whole authentication is a shared header value.
  Cancellations, returns and losses are recorded and left for an admin,
  because each moves money.
- **Serviceability is advisory.** The obvious pre-flight check was built,
  then measured: staging calls `999999` deliverable and omits Chandigarh
  `160022` from seller-pickup. Read through the documented contract, that
  refuses every real booking. The booking call is the authority — and it
  refuses with **HTTP 200** plus `{"message":"Failure","errors":"…"}`, so
  the presence of an AWB is the check.
- **Carrier timestamps are IST.** Zoneless on the callback, ISO-`Z` on the
  tracking API. Parsed in the server's own zone they were 5h30m out between
  this dev box and the UTC VPS — on `deliveredAt`, which starts the buyer's
  return window.
- **A terminal parcel is frozen.** An event stamped after a delivery is
  legitimately "newest" and rewrote the row to `status=delivered,
  courierStatus=ofd` until `ingest` refused it.
- **Booking never blocks the order.** A missing pickup address, an
  unserviceable pincode or a carrier outage records a `failed` consignment
  with the reason; the kitchen's "packed" still succeeds and the parcel
  lands in the despatch queue.

Surfaces: the buyer gets a progress rail and the rider's number; the
HomeKrafter gets the waybill and is blocked from hand-advancing a parcel a
rider is carrying; `/admin/shipping` is the despatch queue, defaulting to
parcels that could not be booked, each showing the carrier's own words.

35 new unit tests across the status map, the payload builder and callback
parsing/authentication.


All notable changes to the Homekrafted build are logged here, one entry
per milestone. Format loosely follows [Keep a Changelog](https://keepachangelog.com/).

## [M56] — the catalogue gets real, the browse pages grow up — 2026-08-31

Owner-directed batch: the landing logo hands over to the nav bar, the
demo storefronts get faces and a real photographed catalogue, and both
listing pages get proper filters.

- **Landing logo handoff.** The header wordmark now renders on `/` too,
  invisible until the hero lockup scrolls past — the same
  `data-revealed` that turns the bar solid fades it in, so the mark
  reads as moving into the bar. Always in the flex row (no reflow),
  `visibility: hidden` while unseen (tab order), scroll-only by design.
  Pinned in `presentation.spec.ts`.
- **Chef characters on the demo storefronts.** Each seeded kitchen and
  craft maker carries a distinct M38b character (`vendors.ts`, both dev
  seeders, and the new additive `server/prisma/seed-avatars.ts` for
  production — slug-allowlisted, only touches NULL or pre-M28
  stock-path rows, which it finally clears). vd8/vd9 stay faceless; the
  owner's no-assigned-faces rule for real kitchens stands.
- **Catalogue refresh with licensed stock photography.** 18 Pexels
  photographs (provenance in the new `docs/IMAGE-LICENSES.md`, processed
  by `client/scripts/process-stock-images.mjs` — 1000×1000 JPEG q80,
  EXIF stripped). The 8 image-less craft listings get photos, craft
  categories get tiles, a new "Sweets & Ladoos" category, 10 new food
  listings across the existing kitchens (4 from photos already
  committed but unused) and 4 new craft listings — all via the additive
  `server/prisma/seed-catalogue.ts`, mirrored into the client fixtures
  (mock `/gifts` renders a catalogue for the first time).
- **Fresh vs shippable.** Shelf-stable demo food (pickles, cookies,
  dry snacks, chai, chocolate) flips `shippingScope` to `national` —
  the owner's framing that some food is a craft in shipping terms — and
  both listing pages grow a "Delivery" facet (Ships pan-India / Fresh,
  delivered nearby) plus `?ship=` in the URL codec.
- **Shared browse machinery** (`components/browse/`): FilterGroup,
  ActiveFilterBar (chips + Clear all), SortSelect, windowed
  BrowsePagination, MobileFilterSheet (a real dialog — shared focus
  trap, Esc, scroll lock, live "Show N results") and the
  `useBrowseFilters` URL hook, extracted from the 622-line ShopClient.
  `/gifts` composes the lot (category/delivery/occasion/tags/on-sale/
  price/sort, URL round-trip, pagination); `/shop` gains
  tags/on-sale/delivery facets and the sheet; new `tag=`/`sale=`/`ship=`
  params are backward compatible (pinned in `browse-params.spec.ts`);
  facet predicates pure in `lib/browse-facets.ts` with a spec. The
  latent `pageItems` slice-by-constant bug went with the refactor.
- **Nav tab dropdowns.** The three catalogue tabs reveal shortcut panels
  on hover/focus-within, built server-side from the live
  category/occasion tables — absolutely positioned (the 1092px capacity
  arithmetic is untouched), keyboard reachable, hover gated behind
  `(hover: hover)`.
- **Favicon** — the wordmark's yarn-ball "o" cropped into
  `app/icon.png` + `apple-icon.png` (the tab finally shows the brand).
- **Store badges at size.** The "Get the app" / promo badges are the
  standard two-line layout ("Coming soon on / App Store") with 26px
  glyphs.
- **Footer social row.** Instagram (@_homekrafted, the confirmed
  handle), Facebook and X icon links in the brand column — inline SVG
  brand marks, 40px targets. FB/X URLs are brand-name guesses pending
  the owner's confirmation.

## [M55] — the landing page ships less — 2026-08-30

Measured on the production box before touching anything: the hero's two
photographs were **~290 KB of AVIF each** (a `75vw` `sizes` on a 2×
desktop picked the full 1125px source for a 700px box), a `/` visit
pulled **the entire `lib/api` layer and the whole seed catalogue** into
its JavaScript through two barrels, and every optimised image expired
in the browser after four hours.

- **Hero:** `sizes` says what the box measures (`50vw` at rest, a
  browser never swaps up on hover) and the two grainy kitchen shots take
  `quality={50}` (`images.qualities: [50, 75]`; `ImageSlot` grew a
  `quality` prop). Roughly a third of the bytes.
- **Root-layout clients import modules, not barrels.** `CartContext`,
  `WalletContext` and `WishlistContext` imported from `@/lib/api`, which
  re-exports admin, seller, meals and Razorpay — all of it shipped on
  the landing page. `AuthContext` did the same with `@/lib/data` for
  five fixtures and got 131 KB of seed products with them. One level
  down, `AuthContext → lib/api/seller.ts` reached every fixture again
  (`seller.ts` imports the catalogue, orders, reviews and `./laundry`
  for its offline mode), so `getMySeller`/`getSellerVendor` moved to
  `lib/api/seller-me.ts` — re-exported from `seller.ts`, so call sites
  and the M39 contract spec are untouched — and `wallet`, `orders`,
  `products`, `site` and `laundry` in `lib/api` import their data
  modules directly.
- **Uploads go through the optimiser.** The dev-only `/uploads/` rewrite
  now applies in production, pointed at the public origin, so the
  optimiser's loopback fetch is answered by nginx and `ImageSlot` drops
  `unoptimized` for `/uploads/` (absolute URLs stay unoptimised — the
  M27 structural reason holds). A 260px card on `/shop` stops
  downloading the 1600px file.
- **`images.minimumCacheTTL` is a week** (was four hours), same ceiling
  and same not-`immutable` reasoning as `/videos/`.

## [M54] — a kitchen chooses its own face, and the reels play — 2026-08-29

### HomeKrafters pick a character; the assigned caricature is retired

`/seller/storefront` now offers **sixteen characters** under the photo
upload (`components/seller/CharacterPicker`,
`lib/avatars/chef-characters.ts`). M38b's ten line-art faces were
*assigned* by hashing the slug, so a kitchen that had never opened the
portal still had a portrait nobody chose; with a real choice available
that is an invention on a page whose claim is that a real person made
this, and it hid the gap from the only people who can close it. A
kitchen with neither a photo nor a character shows the labelled hatch
placeholder.

- **Open Peeps by Pablo Stanley, CC0 1.0** — public domain, no
  attribution owed. Composed through DiceBear (code MIT) by
  `client/scripts/build-chef-avatars.mjs` with every parameter named, and
  **committed**: nothing talks to dicebear.com at build or request time,
  and `images.remotePatterns` stays empty.
- **Stored in `avatarSrc` like an upload**, as `.webp` — so no column, no
  mapper change, and the storefront's OpenGraph card and `LocalBusiness`
  JSON-LD keep working (both point at that string, and neither can take
  an SVG; `next/image` refuses SVG without `dangerouslyAllowSVG`).
- **The head coverings and the grey hair are not at the bottom of the
  grid.** Labels describe the drawing — "Turban and beard" — and name no
  community on anybody's behalf. Skin tones and ages are spread across
  the cast rather than left to a seed, which is what the first contact
  sheet came back as: sixteen variations of one person in sunglasses.
- Radio-group semantics, so arrow keys move between characters and a
  screen reader announces "3 of 16". `/gallery#forms` renders the picker
  and `#portraits` the whole cast plus the placeholder.
- `vendor-avatar.spec.ts` gains a fourth allowlist entry (the gallery
  constructs fixture vendors); `maker-portrait.spec.ts` now pins the
  guard and the cast instead of the retired hash.

### The reel rail autoplays

Previews play **in view on every device** — a 0.75 observer, with hover
and focus as a second immediate trigger where a pointer exists and no
leave handler (the observer owns stopping; pausing on pointer-leave
blanked the rail as the mouse moved). This reverses M52's "two triggers,
never both", and what that rule protected is now stated as a budget:
`previewBudget()` allows **four** on a pointer device 900px and up, one
on a phone. A card outside the budget is never handed a `src` — the real
M50 defect was unbudgeted fetching, not the observer — and eviction is by
live distance from the viewport centre, since the whole rail crosses the
threshold in one frame. `prefers-reduced-motion` and Save-Data still keep
the poster.

### Hero and page polish

- **The lockup glow moved onto the `<hgroup>`.** A 520px plate spanning
  the stage read as fog over both photographs; sized to the heading box
  it tracks what it lights at every breakpoint, with an eight-stop
  falloff (three stops put the whole fade into a few dozen pixels, which
  is what made it a disc) and a mask that ends before the paint so the
  backdrop blur never draws its own rim. The mark and slogan carry a
  short white `drop-shadow` halo — light behind the mark, not a change to
  it. The mark grew to `clamp(64px, 9.4vw, 140px)`.
- **The comp's eyebrow and heart are gone** — a mono line naming the
  three cities, set over the seam so it had to be read against either
  photograph. The cities are in the food half's copy and in the footer.
- **The landing header is `--hk-surface` once revealed, not a wash.** At
  0.86 a 36px display heading scrolling under the bar read straight
  across the nav; 0.96 only made the ghost fainter.
- **"How this works" sits on its own full-bleed band.** Eight rails on
  one canvas read as a single long list; the section that stops and
  explains now stops the page with it.

## [M53] — the landing page, rebuilt around the split — 2026-08-29

The home page was researched against the market (marketplace and food-brand
landing patterns, 2026 editorial-type trends, and the Indian home-food
incumbents) and rebuilt. The split hero stays — it is the one thing on the
page nobody else does — and everything under it became an argument in
order instead of a stack of rails.

### The hero: two halves, a diagonal seam, and the lockup between them

The two panels are inset from the viewport edge and split by a diagonal
gutter, so they read as two cards on the canvas. Both photographs are
licensed portrait stock (Pexels 8148149 and 7817374 — free for commercial
use, no attribution), downscaled and re-saved through a fresh buffer,
which is what drops the camera metadata. They are placeholders for owner
photography of a real kitchen and a real hamper.

- **The brand lockup is centred over the seam, high in the frame**, on a
  cream plate that keeps the mark in its own green and gold, and it steps
  aside the moment you lean toward a half. It is `position: absolute` over the
  split with `pointer-events: none`, so hovering through it opens the
  panel underneath rather than parking you in a dead zone, and it fades
  on `.stage:has([data-active="…"])` — the split's own attribute, so "a
  half is open" has one source of truth and no second piece of state.
- **The expansion is `clip-path` against a registered `--seam`, not
  `flex-grow`.** A growing flex item re-lays-out its own contents every
  frame, which is why the copy crept as the M51/M52 split moved. Clipping
  changes what you see of a frame that never resizes: the photographs
  cannot stretch, and a slow counter-scale on the open half's picture
  reads as the panel coming toward you.
- **The seam is a diagonal.** A vertical rule between two photographs is
  the template version of this layout.
- **Nothing opens while the pointer is in the middle third.** Hover is
  read on the container against a `LEAN` threshold, not per panel: the
  earlier version opened a half the moment the pointer crossed the centre
  line on its way to the header, taking the lockup with it.
- **Each photograph is bounded to its own slice.** The panels are
  full-width elements that clip themselves, so a photo at `inset: 0` laid
  out across the whole screen and the panel showed a vertical strip of it
  — a picture of a whole table rendering as one blurred pot at 3× zoom.
  `.photo` also has to beat `ImageSlot`'s inline `aspect-ratio` and its
  `width: 100%`, or the insets cannot size the box.
- **The copy column is `calc(var(--seam) - var(--skew))`** — computed
  from the same number the clip uses, so text can never cross the
  diagonal and the column widens with the half. A shut half keeps its
  title, its CTA disc and a rotated edge rail, and drops its blurb.
- **The panel states its own colour on hover**: the global link-hover
  recolour was turning the opening half's title and CTA to brand gold
  over a photograph (3.2:1).
- Copy is unchanged from the owner's comp — eyebrow and heart, the
  decorated "From home to the world", the four-point promise strip.

### The landing header keeps its nav

The tabs are visible from the first paint on `/` instead of fading in
once the hero's brand block scrolls past — the one page a first-time
visitor lands on had no navigation at all above the fold. The
`IntersectionObserver` still runs; what it changes is the wash behind the
bar. The bar floats over the canvas rather than over a photograph, since
the hero insets its panels, so no control in it needs on-dark ink.

### Under the hero

Ticker → quick entries → who is cooking → what arrives → most loved →
categories → occasions → how this works → promo bands → sell with us →
app.

- **The makers moved up to third.** The platform's thesis is trusting a
  stranger's kitchen and the cook was rendering below four rails of jars;
  the reels follow them, so "here are the people" leads into "here is
  what turns up".
- **New: a ticker of what the platform actually is** (every phrase a rule
  the product enforces), a **most-loved rail** filtered on
  `reviewCount > 0` — an unreviewed listing carries `rating: 0`, so
  sorting the raw catalogue ranks new listings last and a tie of zeros
  first — a **three-step "how this works"** written from the delivery
  filter, the cook-after-you-order rule and the two buyer windows, and a
  **supply-side band**, which until now existed only in the footer.
- Section titles went from a flat 27px to `clamp(25px, 2.9vw, 40px)` with
  an eyebrow above each, and section rhythm from 34px to
  `clamp(34px, 6vw, 84px)`.
- Nothing on the page claims a number it cannot derive from the catalogue
  it already fetched, and `SellCta` promises neither zero commission
  (`commissionEnabled` is off) nor an approval time.

### Checks

`npm run lint`, `npx tsc --noEmit` and `npm run build` clean; axe
(wcag2a/2aa/21a/21aa) reports **0 violations** on `/` at 1440×900 and
390×844 — the one it found was the decorative step numeral at
`--hk-gold-border` (1.54:1 on white), now `--hk-gold-text-sm`.

## [M52] — real reels, and the landing page measured — 2026-08-27

Four owner-supplied clips replace the reels rail's sample data, the brand
lockup becomes the landing page's `<h1>`, and a research-and-audit pass
over the landing page (four evidence lenses, two audits — NN/g, Baymard,
web.dev, and eleven incumbent sites; measurements at four viewports)
turned into the set of changes below.

### Reels are real footage

`public/videos/reels/` holds the four clips — an office skit, a sofa
testimonial, "PG ka khana kha-kha ke bore?", and @eatwith_aditi's biryani
clip, which was the same reel the M50 Instagram embed pointed at. The
embed entry is gone; `lib/instagram.ts` stays as the route for a reel we
cannot host.

- **Two renditions and a still per clip.** `videoSrc` (H.264, ≤720px,
  faststart) for the viewer; `previewSrc` (8 s, 360px, silent, ~300 KB)
  for the rail card; a real frame as `posterSrc`. Every byte of camera
  metadata stripped — a phone clip carries the GPS of the kitchen it was
  shot in. Sources already in H.264 were **remuxed**, not re-encoded:
  CRF on a 0.9 Mbps phone clip inflated it from 7.7 to 12.9 MB. Recipe in
  `docs/DEPLOY.md` § Reel footage; ~33 MB in the clone.
- **The card is the poster; the video is a courtesy.** The still is
  `next/image` at 16 KB; the `<video>` is `preload="none"` with **no
  `src` until the first play** (Safari has probed media with
  `Range: bytes=0-1` whatever `preload` says). It plays under the pointer
  and on focus where a pointer exists, and by a 75%-in-view observer on
  touch — one card at a time, never both triggers, never under
  `prefers-reduced-motion` or Save-Data (`lib/network.ts`). Page-load
  cost of the rail: zero video bytes. M50's card set `preload="metadata"`
  on the full clip for every card on every device.
- **The viewer got a progress line, tap-to-pause and a "Tap for sound"
  pill** — a 64-second reel with no sense of where it is reads as broken,
  and these clips are people talking, so a crossed speaker at 16px was
  not enough of a hint.
- **`/videos/` gets a week of `Cache-Control`** (`next.config.ts`) and
  answers Range requests (`206`) through Next. Not `immutable`: the names
  are not content-hashed.
- **The five M2-era seed reels are deleted.** Poster-only, "clip coming
  soon", with invented like/view counts — beside a real clip printing no
  count, the invented numbers were the louder ones.

### The opening screen is one viewport (owner, second pass)

- **The landing header is a different object.** On `/`: no logo, no
  search, no wallet — only the profile icons, floating over the hero in a
  fixed, transparent bar. Scroll past the brand block (an
  `IntersectionObserver` on `#hk-hero-brand`) and it turns into a bar —
  white wash, blur, hairline — with the three tabs fading in, **centred**.
  Every other route keeps the ordinary static row, so
  `header-capacity.spec.ts` now measures `/shop`. `scroll-padding-top`
  keeps a focused control out from under it.
- **The hero is a `100dvh` grid** — brand block, panels, promise strip —
  and the lockup is ~2× (up to 200px tall) with the slogan stepped down
  to a subtitle. Verified one-screen at 1366×720, 1478×767, 1280×800,
  1440×900, 1920×1080.
- **Hovering a panel folds the brand block away** and the panel takes the
  screen: `:has([data-active])` drives an animated `grid-template-rows`
  (length → `0px`), pointer devices and `no-preference` only.
- Entrance: eyebrow, lockup, slogan, strip rise in over ~0.9s, inside
  `no-preference` (the reduced-motion floor keeps delays, so a `backwards`
  fill would hold the hero invisible).

### The landing page, measured

- **The lockup is the `<h1>` and the header shows no logo on `/`.**
  `<hgroup>` around the mark and the slogan (a `<p>`); alt "Homekrafted";
  axe clean. Every other route keeps the compact mark as the way home.
- **The reels rail moved from seventh section to second screenful**,
  reframed as proof — "From real orders · See what arrives" — with the
  internal "MARKETPLACE" chip removed and cards at 256px so four fill the
  1092px row. Measured before: 2.2 screens down on desktop, 3.7 on a
  phone; no incumbent food or gifting site carries landing-page video.
- **On a phone the split stays level.** M51's scroll-driven expansion
  opened the food half at load (gifts panel top at y=790 of 844) and was
  the page's entire CLS (0.067). Removed; the stacked height dropped to
  `clamp(420px, 60vh, 560px)`; the brand block shrinks below 560px. Both
  panels' titles and CTAs now sit inside an 844px first screen.
- Smaller honesty fixes from the audit: "Their bestseller" → "Their
  top-rated" (nothing counts sales); the platform's own vendor no longer
  takes one of the four "hands behind it all" slots; "Shop by category" →
  "Homemade food by category" (every photographed category is food); the
  promise strip no longer wraps a label to three lines and under a
  1280×800 fold; the Organization JSON-LD no longer advertises "home
  services" (withdrawn M19); the food panel's crop anchors to the thali
  rather than the kraft box; `KitchenCard`'s name is an `h2` under
  `/shop`'s `h1` (axe `heading-order`, pre-existing from M51).

### Left on the table (backlog, from the same audit)

The two promo bands re-pitch two quick-entry tiles (hampers ×4, meal
plans ×3 on one page) and cost 706px on a phone; the eyebrow omits
Zirakpur while the promise strip says "anywhere in India" in the same
screen; nothing on the page says how ordering works; the page ends on a
placeholder QR; the landing header on `/` has ~320px of dead space where
a "Deliver to ‹area›" control could live; and `/videos/` would be cheaper
served by nginx than proxied through Node (snippet in `docs/DEPLOY.md`).

### Tests

`client`: 278 unit tests pass; `tsc` and `eslint` clean; production
build passes. e2e `a11y`, `header-capacity`, `focus-traps` and
`presentation` against that build on :3100: **125 passed, 0 failed**.
Against the dev server the same suites show seven dev-only failures —
Next's Dev Tools button and its "Console ApiError" overlay steal `:focus`
and match `[role="dialog"]` — so run them against a build. The local e2e "shopper" account had been promoted to a sub-admin
during M47 testing — run with `E2E_CONSUMER_EMAIL` pointed at another
seeded consumer (memory note).

## [M51] — the food page lists cooks, and the landing page asks one question — 2026-08-26

Two client asks, and the first is a change of browse model rather than a
screen: **ordering food is a decision about who cooks it.**

### `/shop` opens on kitchens

`Homemade Food` was a grid of jars. It is now a grid of **home kitchens**,
each card carrying the cook and four of the things they have live:
portrait, area and distance, rating (or "New kitchen", never 0.0 out of
five), a two-line story, what they mostly make, a **Pure veg** badge that
appears only when *every* listing is vegetarian, "N dishes · from ₹X", four
dish thumbnails that are real links to real listings, and their storefront.

- **Derived, not fetched.** `lib/kitchens.ts` groups the listings the page
  already loads. There is no `GET /kitchens` and no schema change: the
  products handed to the page are the ones whose kitchens deliver to this
  buyer, so grouping them gives exactly the kitchens that can feed them.
  A kitchen with nothing live does not appear.
- **The dish grid did not go away.** A `Kitchens / Dishes` toggle above
  the grid switches between them, it lives in the URL (`?view=dishes`),
  and the filters, the sort and the page number cross with you. Filter by
  a category and each kitchen card previews *that category's* dishes —
  a preview that ignored the filter would send people into storefronts
  that do not sell what they ticked.
- **A new sort, `nearest`**, offered only when the listings actually carry
  a distance — i.e. when the buyer shared a location — and it sorts every
  unknown distance **last**. "We were not told where you are" is not
  "next door".
- **Gifts stay a product grid, deliberately.** Buying a candle is not a
  decision about whose kitchen it came out of, and merging the two browse
  models would throw away the only thing that makes the food half honest.

### The landing page is the choice, at the size of the choice

The home hero's two gold CTA cards and its hamper photograph are replaced
by `<SplitPanels>`: half a screen each, photographed, and whichever half
you lean toward opens to about 72%.

- **The expansion is `flex-grow` and one data attribute.** Nothing
  measures the viewport or writes a style.
- **Pointer, focus, and — on a touch screen — the scroll.** A keyboard
  visitor tabbing to a half opens it; an `IntersectionObserver` (attached
  only where `hover: none`) opens whichever stacked half is showing more
  of itself, with a dead band so the panels do not swap under a thumb
  mid-scroll.
- **Skipped entirely under `prefers-reduced-motion`.** The global floor
  strips the *transition*, which would have left a panel jumping from 50%
  to 72% instantly — worse than a split that never moves. Both halves
  stay level, and nothing is unreachable because of it.
- Each panel sets `--hk-focus-ring: var(--hk-gold-bright)` — the global
  ring is `--hk-pine`, which is 1.23:1 on the scrim (the M34 rule).
- The promise strip moved **below** the split, so the two halves land
  inside the first screenful at 900px. The headline, the eyebrow, the
  heart, the script line and the plane are untouched.

### The opening screenful is the brand and the choice (2026-08-27)

Owner-directed follow-up, shipped as three design commits: the **brand
lockup moved from the header into the hero**, centred above "From home to
the world"; the **header went compact** (40px mark, tagline dropped,
~130px of chrome down to ~61px); and the hero's three-line lede was cut —
its sentence already lives on the two panels' blurbs, and it was what
pushed the choice below the fold. First screenful at 1440×800 is now:
compact nav · eyebrow · lockup · slogan · both panels with their CTAs.
axe: still zero violations; header-capacity, browse and M51 e2e all pass.

### Tests

`lib/kitchens.spec.ts` (14 cases — pure-veg only when every dish is,
distance never invented, a listing whose vendor row is missing dropped
rather than rendered nameless, sorts that do not mutate their input) and
five new `browse-params` cases for `view` and `nearest`. axe: zero
violations on `/`, `/shop` and `/shop?view=dishes`.

## [M50] — the buttons that were pictures of buttons — 2026-08-24

Seven items off a client list. Four of them turn out to be the same
defect wearing different clothes: **a control that looks like a control
and isn't**, or **an empty state that names an action nobody can take.**

### "Make it a gift" did nothing, and gift wrap existed nowhere

The block under Add to cart was three `<span>`s under copy promising "a
handwritten message card and gift wrap at checkout". Pressing one did
nothing, and checkout offered neither by that name.

Gift wrap is the worse half: `CartItem.giftWrap` and `OrderItem.giftWrap`
are real columns, both order-detail screens have always printed
"· gift wrapped", the checkout payload has always carried the field —
and **nothing in the product ever set it**. A column, a payload field and
two rendered strings, wired end to end except for the beginning.

- The three chips are toggles. "Message card" opens a box asking what it
  should say, on the page where somebody is looking at the thing they are
  gifting.
- What they pick rides to checkout in `lib/gift/gift-intent.ts` —
  sessionStorage, per-tab, cleared the moment checkout reads it, so a
  gift bought on Tuesday does not pre-tick Thursday's order for oneself.
- Checkout gained a real **Gift wrap this order** checkbox, and the
  message box moved **out** of the ship-to-someone-else branch.
- `OrdersService` now separates `shipsToRecipient` from `isGift`. They
  were one bit, so a message card could only be attached to a parcel
  posted to somebody else — not to the commonest gift there is, the one
  you collect and hand over. `OrderGiftInputDto`'s recipient fields are
  optional accordingly.
- **The maker can now read the message.** It was stored from the day
  gifting shipped and displayed on no screen at all, so the person who
  has to write the card by hand had no way to see it. It is on their
  order detail, in a box that says "write this out".

### The shelf picker said "ask us to add it". There was nobody to ask.

Same shape, twice: the listing form's category `<select>` had no way to
say *"none of these is what I make"*, and the occasion picker's empty
state read "Ask an admin to add it" with no route to one.

The obvious fix — let them add one — is what
`occasion-admin-only.spec.ts` exists to prevent, and for a good reason:
`Category` and `Occasion` are a shared vocabulary the whole catalogue
browses by, and one anybody can append to stops being one. "Pickles",
"Pickle" and "Achaar" as three half-empty shelves, unmergeable.

So the ask and the write are separate. `TaxonomySuggestion` records what
somebody wants; an admin on `/admin/catalog/suggestions` mints the real
row. The approve code lives in `src/admin/` so the existing directory
scan still covers it, and the spec gained a case pinning the new seller
controller as create-free.

- **An admin renames on the way in** — "achaar" becomes "Pickles &
  Preserves" rather than a refusal aimed at somebody who used their own
  words. That is the whole value of the human step.
- A duplicate is a **409 naming the existing row**, checked again at
  approval against the final name. Never a silent de-duplication (M43).
- A decline needs a reason and it reaches them **verbatim** (M22),
  category `account`.
- The category picker is a `<Combobox>` now, in both the guided flow and
  the long form.

**A defect the browser found and review would not have.** `<Combobox>`
renders its listbox absolutely positioned over everything below the
input, and its message below the field — so a refusal drew the
explanation *behind* the open list. Pressing the row looked like it did
nothing, which is exactly the failure a verbatim sentence exists to
prevent. It closes the list on refusal now.

### An admin was approving listings from a 48px thumbnail

`/admin/catalog` rows carry a thumbnail, a name and a price. That is
enough to *find* a listing and not to *judge* one, and the question being
answered is "would this look right in the grid". **Preview card** draws
the real `<ProductCard>` at the width the shop grid gives it — the
component itself, not a mock-up that would drift and start approving
listings against a rendering buyers never see. It is `inert`, because the
card draws a wishlist heart and an add button that nothing here should
honour. The first listing it was tried on had no photograph, which the
thumbnail had not made obvious.

### Reels come from Instagram

There is no anonymous Instagram read API left — oEmbed needs a Facebook
app token and App Review, and the old `/media/?size=l` thumbnail redirect
answers **500** (checked 2026-08-24). What is still public is the embed
iframe, so a reel is referenced by URL and played by Instagram.
`Reel.instagramUrl` + `lib/instagram.ts`; adding another is one line in
`lib/data/reels.ts`.

Three things this deliberately does not do. It **does not mirror the
poster frame** — those CDN URLs are signed and expire within days, so a
stored one is a broken image on a delay, and re-hosting somebody's still
is a separate permission from embedding their post. It **does not print a
zero count** beside a real creator's clip; `viewCount: 0` means "not
published to us", and Instagram's live numbers are inside the frame. And
it **credits the creator** — `Reel.authorLabel`, because falling through
to "Homekrafted" would put our name on somebody else's work.

### Ten caricatures, and every one of them wears an apron

`MakerPortrait` drew one of six line-art faces. Two problems: the six
were a bun, a braid, long hair, a crop, a turban and a beard, which lands
as "mostly women who cook" across a rail — and none of them was doing
anything. They were generic avatar circles that happened to sit above a
kitchen's name.

The apron is in the shared base now, so every drawing says *this person
makes things* at 40 pixels, which is the one claim the card exists to
make. Four faces added: glasses, a headscarf, a chef's toque, a
moustache. `/gallery#portraits` renders all ten — which is how the turban
was caught rendering as a **blindfold**, a wash-coloured fold struck
across the brow that nine kitchens out of ten would never have shown.

Maker cards also show the **bestseller's photograph** now. A kitchen's
single best listing is the most persuasive thing it owns and it was
rendering as a 15px line of text.

### Also

- `MakerCard`'s bestseller block is a `<div>`, not a `<p>`: `ImageSlot`
  renders a block element, and a block inside a paragraph makes the
  browser close the `<p>` early — server and client trees disagree and
  React throws a hydration error. Caught on the first render.
- `silent-failure.spec.ts` gained a **registry with a stated reason** for
  adapters whose job is to hand a refusal up rather than handle it, and a
  case that fails the build if one is renamed away.
- `docs/DATA-MODEL.md`'s "Full model list (44 models)" has been wrong
  since M8.0 — the schema has 67. The heading now says so rather than
  quietly miscounting; re-enumerating it properly is its own job.
- **`role="tablist"` over links and toggle chips is a critical axe
  failure** (`aria-required-children`: a tablist may contain only
  `role="tab"`), and it also promised arrow-key navigation none of these
  ever had. Fixed on the two surfaces this milestone touched —
  `CatalogTabs` is a `<nav>` now, `CatalogClient`'s status filters a
  `role="group"`. **Eight more carry the same one-word defect** and were
  left alone rather than quietly widening this change:
  `MakerOrdersClient`, `SnackOrdersClient`, `PartnerPickupsClient`,
  `OrdersClient`, `CollectionsTabs`, `CatalogReviewsClient` and
  `SellersClient` (×3). Each is the same swap with no visual change.

## [M47a] — the seeded admin had no sections — 2026-08-22

`User.adminScopes` is **empty-means-nothing** on purpose: an admin whose
scopes somebody forgot to set reaches nothing rather than everything. The
M47 migration backfilled every admin that already existed, so the rule was
safe for production — and every path that *mints a new full admin* still
had to say so, and two of them did not.

`prisma/seed.ts` promoted its demo operator with `role: 'admin'` and
stopped there, so a freshly seeded database produced an admin who signs
in, renders an empty panel and 403s on every screen — which reads as a
broken deploy rather than a missing column. `test/e2e/harness.ts` did the
same, which turned **237 e2e tests into 403s at once** and is how this was
found.

`ALL_ADMIN_SCOPES` (`src/common/admin-scopes.ts`) is now the one
definition of "a full admin", derived from the Prisma enum rather than
typed out so a new section is covered the day it is added.
`test/unit/admin-scopes.spec.ts` pins that, and pins that both the seed
and the harness read it.

## [M49] — A wait that says so, once it has been a wait — 2026-08-22

The ask was "skeleton loading with pulse if internet issues". Most of it
already existed and was verified rather than rebuilt: `RouteSkeleton`
already draws shape-matched blocks with a pulse that honours
`prefers-reduced-motion`; checkout already has a `placing` state with a
ref-based double-submit guard; and `/shop`'s filters are a client-side
`useMemo` over an already-loaded list, so they are instant and adding a
spinner to them would be theatre. The user's own framing — "intentional
delays **only where needed**" — is what ruled that last one out.

What was missing is the case where a load genuinely stalls and the
skeleton says nothing about it.

### Added

- **"Still going — this one is taking longer than usual."** on every
  route skeleton, after four seconds. Four, not one: a skeleton that
  immediately apologises for itself makes every ordinary load feel broken.

### It is CSS, and that is the finding

The first version was a `"use client"` component with a `setTimeout`.
Throttled to 8 kb/s — the exact case the line exists for — **it never
appeared**: its own JavaScript chunk was queued behind everything else on
the same slow connection, so the timer never started. A slow-connection
notice that needs JavaScript to arrive cannot fire when the connection is
what is slow.

It is now a delayed CSS animation on a `<p>` inside the server-rendered
fallback. Nothing to hydrate, nothing to download. Verified in the built
output: the markup ships with `aria-hidden="true"` inside the skeleton,
and the emitted rule is `visibility:hidden;opacity:0;animation:… 4s
forwards`.

- **`aria-hidden`** because the skeleton already carries one polite live
  region announcing the wait; a second announcement of the same fact is
  noise for somebody who is already being told.
- **It does not blame the visitor's connection.** We cannot tell from
  here whether the delay is their network, our box or a slow query, and
  `docs/ERROR-HANDLING.md` exists because a message that names the wrong
  party sends people to fix something that is not broken. The line says
  what is true and stops.
- **It reserves its space whether showing or not**, so nothing moves when
  it arrives. A "we are still working" message that shoves the page down
  as it lands is worse than no message.
- **Reduced motion still gets the line** — the global rule collapses the
  duration, not the delay, so it arrives without the fade.

## [M48] — The API was sending everything uncompressed — 2026-08-22

Measured against production before changing anything, because "the site
lags" is a claim and not a diagnosis. Most of the front end came back
healthy: nginx already gzips the HTML and the JS chunks, static chunks
carry `max-age=31536000, immutable`, and TTFB on `/shop` was 0.26s.

Then the API: `GET /api/v1/products` returned **17,323 bytes with no
`Content-Encoding` at all**. Gzipped it is 4,237 — 4.1×. `/api/v1/vendors`
was 25,835 against 5,868, 4.4×. nginx compresses the *web* app and not the
proxied API, and JSON is the most compressible thing either of them
serves. Every catalogue read, every dashboard load and every order list
was going over the wire whole — which on mobile data is exactly what "the
site lags" feels like.

### Fixed

- **The API gzips now.** `compression({ threshold: 1024 })` in
  `main.ts`, so small responses skip it and pay no header overhead.
  Verified locally: `/products` 8,694 → 2,215 bytes,
  `/admin/catalog/products` 10,052 → 2,512, `/seller/listings` 3,268 →
  1,121, and the two sub-kilobyte dashboards untouched.
  It lives in the code rather than the nginx vhost on purpose: this box's
  config is edited by hand, has been wrong before, and a setting that
  ships with the repo cannot be lost to the next `certbot --nginx`
  rewrite. If nginx is later taught `gzip_proxied` the two do not fight.
- **`GET /users/me` and `GET /seller/me` now run in parallel.** They were
  sequential — hydrate awaited the first, set the role, and only then did
  an effect fire the second — and nothing in the second depends on the
  first; both need a valid access token and nothing else. So a
  HomeKrafter paid a full extra round trip of blank shell on every page
  load. Verified by request timestamps: both now start at +0ms on a
  reload. The saving is one network round trip, which is invisible on
  localhost (~2ms) and is the whole point on the real box.

### Measured and deliberately not changed

Honest notes, so the next person does not redo the work:

- **The home page ships 977 KiB of raw JS across 34 chunks**, of which
  227 KiB is the framework. Lazy-loading `ReelViewer` behind
  `next/dynamic` — a full-screen player most visitors never open — was
  tried and **measured 4 KiB worse** (981 KiB, two extra chunks), so it
  was reverted rather than shipped as a plausible-sounding no-op.
- **CSS is already code-split** across 83 chunks; the 120 KiB one is the
  shared layout bundle, ~20 KiB over the wire.
- **Fonts**: four families, 24 woff2 files, 488 KiB, five preloaded.
  Dropping Fraunces' explicit weight array (it is a variable font) and
  un-preloading Kaushan both emitted a byte-identical build on this Next
  version, so neither shipped.
- **No listener or timer leaks.** Every `addEventListener` in the tree has
  a matching `removeEventListener` in its cleanup; there are no
  `setInterval`s.

## [M47] — Sub-admins: an operator sees the part of the panel they work — 2026-08-22

Every admin held the whole panel. There was one role, and it reached the
user list, the money, the settings and the commission switch equally — so
the only way to give somebody the review queue was to give them everything
next to it.

### Added

- **`AdminScope`** — `catalog · sellers · orders · support · finance ·
  users · settings · analytics`. One value per *section* of the panel,
  because a section is what an operator is actually handed ("you handle
  the review queue", "you settle payouts"). A permission per endpoint
  reads as more rigorous and is unusable: nobody holds thirty checkboxes
  in their head, so in practice everybody gets all thirty ticked and the
  system means nothing.
- **`AdminScopeGuard`**, global, after `RolesGuard` — by the time it runs
  the caller is already known to be an admin and all that is left is
  *which* admin.
- **`PATCH /admin/users/:id/admin-access`** and a **Admin access** card on
  `/admin/users/[id]`.
- **A trimmed sidebar, and a card instead of a broken page.** A sub-admin
  sees only their sections; following a bookmark into one they do not hold
  gets the section named and who to ask, rather than a screen whose every
  request 403s. And because `/admin/login` sends everybody to `/admin`, an
  operator without `analytics` is redirected to the first section they do
  hold rather than landing on a dashboard they cannot read.

### The decisions

- **Scopes are read from the database, not the token.** Putting them in
  the JWT saves a query and makes revocation take up to an access token's
  lifetime to bite — so somebody whose `finance` scope was pulled five
  minutes ago could still issue a refund. The admin surface carries almost
  no traffic; one lookup by primary key is the right price for "revoked
  means revoked".
- **Empty means nothing, not everything** — and the migration backfills
  every existing admin with the full set so that could be the safe
  direction. "Empty is everything" hands the whole panel to any sub-admin
  whose scopes somebody forgot to tick, and that failure does not announce
  itself.
- **Fail-closed on the path, exactly like `RolesGuard`.** An `/admin`
  route with no `@RequireAdminScope` is refused rather than allowed, and
  `rbac-structure.spec.ts` now fails the build on one — the runtime guard
  is the protection, the spec makes it a one-line fix instead of a 403
  somebody hits in production.
- **The three admin-privileged routes that hang off consumer controllers
  are covered too** — `POST /orders/:id/refund`, `POST /wallet/adjust`,
  `GET /users/:id`. No path rule sees them and two of them move money, so
  the guard also triggers on a handler-level `@Roles('admin')`.
- **Hiding a nav link is a courtesy, never the gate.** If the client's map
  ever disagrees with the server, the cost is a visible link that 403s
  with a sentence — not access.

### Four guardrails on granting

An admin cannot change **their own** access (no self-elevation, no
self-lockout). The **last admin holding `users`** cannot lose it, because
that is the scope that grants scopes and losing the last one leaves a
platform nobody can administer without a database console. An admin with
**no sections** is refused with a sentence, rather than stored as an
account that looks powerful and reaches nothing. And removing access
**clears the scopes**, so no demoted row still lists sections. Eight unit
tests, and all four verified against a live server.

## [M46] — A HomeKrafter can run their own sale — 2026-08-22

The owner asked for HomeKrafter-set discounts. What existed was a
**"Cashback %" box on the listing form that nothing honoured**: whatever a
kitchen typed there was quoted on the product page as "earn ₹N wallet
cashback", while the checkout has always credited a flat platform rate on
the whole subtotal. A listing set to 20% advertised **four times** what
the buyer actually received, on the screen where they decide to buy.

### Added

- **`PUT /seller/discount`** and a **Run a sale** card on
  `/seller/storefront`. A whole percentage off *everything that kitchen
  makes*, optionally through a last day, off in one click.
- **`Vendor.discountPct` / `Vendor.discountEndsAt`**, both nullable with no
  default — every existing storefront reads as "no sale" without a
  backfill.
- **`catalog/vendor-discount.ts`** — `activeDiscountPct(vendor, now)` and
  `applyDiscount(amount, pct)`, pure and clock-free (the M12 React #418
  rule), with twelve unit tests.

### The rules

- **It is the kitchen's money, and the screen says so before the input.**
  The percentage comes off what a buyer pays, and the commission split is
  computed on what was actually charged — so the HomeKrafter funds the
  whole sale. A worked example in rupees sits above the field, because a
  percentage sign does not land the way "the buyer pays ₹225 and you are
  paid on that" does.
- **Nothing expires a row.** There is no scheduler: every read asks
  `activeDiscountPct(vendor, now)`, so a lapsed sale stops the moment the
  date passes rather than whenever a job next runs.
- **50% is the ceiling**, and a value above it is a 400 rather than a
  silent clamp. This reaches every one of a kitchen's listings at once, it
  is their own income, and a mistyped digit is the failure that actually
  happens.
- **An end date in the past is refused.** Stored, it reads on every screen
  as "10% off until last Tuesday" — set and inert at the same time.
- **`discountEndsAt` is exclusive; the field says "last day".** The client
  converts, both ways, so nobody has to reason about the boundary. (The
  first version showed 1 September on a sale it also described as running
  "through 31 August".)
- **Three prices exist and only two are ever shown.** `salePrice` is what
  a buyer pays, `price` is what it is struck through against, and `mrp` —
  the per-product offer — is dropped while a storefront sale runs. Two
  crossed-out numbers beside one real one reads as a trick.
- **The arithmetic is server-side, once.** `resolveCartLine` is still the
  only price authority in the cart, and `mapProduct` does the same sum for
  the card — no client computes a discounted price, so a card and a
  checkout cannot disagree. `OrderItem.price` already snapshots the
  charged amount, so order history stays honest with no schema change.

### Fixed

- **The cashback quoted on a product page is now the one the buyer gets.**
  It reads the platform rate, the same constant the checkout uses. The
  "Cashback %" input is gone from the listing form (the column and the
  payload field stay, so nothing breaks and no native client changes) —
  a HomeKrafter who wants to give buyers something now has a lever that
  works.

### Verified against a live server

Set 10% through 1 September → the product payload gains
`discountPct: 10` and each tier a `salePrice` (₹249 → ₹224). A past end
date → 400 with its sentence. 80% → 400 on the ceiling. Two jars in a real
buyer's cart → line `unitPrice` 224, `listUnitPrice` 249, subtotal ₹448
rather than ₹498 — the cart charges the sale price, not just displays it.

## [M45] — Listing a product in four questions — 2026-08-22

The listing form asked about twenty things on one page, in our words
rather than a cook's: "weight tiers", "MRP", a column headed "Def.",
"Ready-to-ship packaged food (vs. made-to-order)". It refused to save
without a description *and* a label on every tier, and said so only after
you pressed the button. None of that is wrong for somebody running twenty
listings; all of it is a wall for somebody adding their first — which is
the person this platform needs most.

### Added

- **A guided flow at `/seller/listings/new`**, four questions, one screen
  each: *Show us what you made* (photo) → *What is it?* → *What does it
  cost?* → *A few words about it*, ending on a live preview of the card a
  shopper will see. Bigger targets, 17px inputs, a spoken question instead
  of a mono uppercase field label, and a plain sentence when something is
  missing rather than a class-validator string.
- **Photo first, deliberately.** The research into how Swiggy and Zomato
  onboard restaurants is blunt: they do not make partners type menus at
  all — the restaurant sends photographs and somebody transcribes them.
  We cannot staff that (M44's admin listing screen is the backstop where
  we do), but the ordering transfers. A photograph is the one thing
  somebody holding a phone in their kitchen can produce immediately, and
  it is what actually sells the product.

### The rules inside it

- **Nothing is a silent zero.** `mrp` equals the price unless the cook
  ticks "it is on offer" — leaving it at 0 renders a strikethrough
  against nothing, and inflating it invents a discount nobody offered.
  Stock is asked in plain words ("How many can you make right now?"), and
  the size label falls back to "One" rather than blocking on a question a
  lot of people cannot answer about a cake.
- **The photo step does not block.** A photograph matters more than
  anything else here and the step says so — but refusing to continue
  without one strands somebody whose picture is on a camera in the other
  room, and the honest cost of that is a listing never written at all.
- **The long form is one link away from every step**, both directions,
  and both write the same `ListingFormValues` — switching loses nothing.
  A guided flow that hides capability is a worse product for the person
  on their fortieth listing. Guided is the default for a *new* listing;
  the long form is the default for an *edit*, where somebody has a
  specific field in mind.

### Also

- **`/sell` lost half its visible length.** Instagram, website, years
  making and daily capacity are folded behind one optional trigger.
  Optional or not, five open boxes doubled the form, and length is what
  makes somebody close the tab. The FSSAI question stays visible for food
  makers, because it is a licence rather than a portfolio link.
- **"What do you make?" spans both columns.** Fourteen chips in three
  groups sat in one half of a two-column grid beside a one-line
  disclosure, pulling a column of empty space down the page.
- `Combobox` gained `labelTone` — the portal's mono micro-label, or a
  spoken question for a screen that asks one thing at a time.

### Verified

Walked end to end in a real browser as a HomeKrafter: four steps, a
blocked step showing plain English, and a listing that actually reached
the catalogue ("Amla Murabba", ₹320, correctly `Waiting for approval` —
the seller-side M22 gate is untouched).

## [M44] — The platform could not sell anything, and admin edits were thrown away — 2026-08-22

Two gaps that look unrelated and are the same gap: nothing on the
platform could write a product except a HomeKrafter's own portal.

### Added

- **`POST /admin/catalog/products`** and a `/admin/catalog/new` screen.
  The vendor defaults to **Homekrafted** — a real `Vendor` row (`vd8`),
  not a null `vendorId`, because every product card, order line, review
  aggregate and payout query assumes a product has a maker, and the first
  one that missed the null case would render "undefined" under somebody's
  photograph.
- **Listing on a HomeKrafter's behalf.** The vendor picker is a searchable
  combobox over every HomeKrafter; choosing one puts the listing on
  *their* storefront — their reviews, their followers, their payout. This
  is the point of the milestone, not a bonus: the research into how Swiggy
  actually onboards restaurants found they do **not** make partners type
  menus. The restaurant sends photographs and somebody at Swiggy
  transcribes them. A home cook who cannot face a listing form is the
  normal case here, so an operator has to be able to do the typing.

### Fixed

- **Every admin edit to a listing since M11b was silently discarded.**
  `/admin/catalog/[id]` shipped a full edit form; `updateProductAdmin`
  mutated an in-memory mock array **in both modes** and returned the
  product, so the page navigated back to the catalogue as though it had
  saved. There was no error, because there was no request. It now calls
  `PATCH /admin/catalog/products/:id`.

### One owner of product writes

`AdminCatalogService` does not carry its own copy of the create/update
logic; it calls `SellerListingsService` through a new `ListingWriteOptions`
parameter. The two rules that differ are stated there rather than
duplicated:

- **An admin-created listing goes live immediately**
  (`initialAdminSubmission`), with that admin written into
  `moderatedById`/`moderatedAt`. The M22 queue exists so somebody other
  than the author reviews a listing; when the author *is* an admin,
  queueing it queues a listing for its own author.
- **An admin edit does not re-queue.** An operator fixing a typo on a live
  listing must not take a kitchen's product off sale to do it — the exact
  failure `requeueOnEdit` avoids on the seller side.

`SellerModule` now exports `SellerListingsService` and `AdminModule`
imports it. One-way: `SellerModule` takes `AdminAuditLogService` directly
rather than importing `AdminModule`, so there is no cycle.

### Verified against a live server

Seller token on the create route → **403**. Admin create → `vendorId: vd8`,
`slug: "homekrafted-festive-sampler"`, `moderationStatus: "active"` with
`moderatedAt` stamped. Admin edit of name *and* description → still
`active` (no re-queue). The same material edit through
`PATCH /seller/listings/:id` → **`pending`**, so the seller-side gate is
untouched. Both admin writes audited as `product.create` / `product.update`.

## [M43] — A picker you can type into, and who gets to add to it — 2026-08-22

Occasions were a wall of `Chip` toggles on the listing form and a native
`<select>` in the admin CMS. Both read fine at eleven occasions and stop
being usable at thirty — there is nothing to type into, no way to find
"Karwa Chauth" except with your eyes, and on a phone the select is an
opaque wheel. The wall is also what stopped anyone adding more: **no
route in the product created an `Occasion` at all.** The seed was the
only writer.

### Added

- **`components/ui/Combobox`** — a WAI-ARIA editable combobox with list
  autocomplete, single or multi select, dependency-free. Focus never
  leaves the input; the active row is carried by `aria-activedescendant`,
  which is what makes the keyboard model work and what a
  `role="button"` list would get wrong. Down/Up move and open, Alt+Down
  opens without moving, Home/End jump, Enter commits the active row,
  Escape closes and then clears, Tab leaves without committing, and
  Backspace on an empty query removes the last chip. Result counts are
  announced through a polite live region.
- **`POST /admin/collections/occasions`** — the first and only route that
  creates one. `slug` and `initial` are derived; a same-name occasion is
  **409 with the existing name in the sentence**, not silently
  de-duplicated; an absent date stores evergreen. Audited
  (`occasion.create`).
- **An add form on `/admin/collections/occasions`** — name, next date,
  tagline and a drag-and-drop cover image. Collapsed by default: this
  screen's daily job is rolling dates forward, and a form sitting open
  above that list would make adding look like the thing you came for.

### Changed

- **The listing form's occasion chips are a searchable multi-select.**
  Same selection, findable by name, selected values as removable chips.
- **The collection editor's occasion `<select>` is a creatable
  combobox** — an admin curating a Diwali guide before anyone has added
  Diwali can add it inline, and the field then says what it inherited:
  no date, so it shows under "any time of year" until one is set.

### Creation is admin-only, and the route is what makes it so

The create row is a **prop**, passed on admin screens and withheld on the
HomeKrafter's listing form. A withheld prop hides a row in a menu and
stops there, so it is not the gate. The gate is that the write route
lives under `/api/v1/admin`, where `RolesGuard` is fail-closed, and that
**no `/seller/*` route may write the table** —
`server/test/unit/occasion-admin-only.spec.ts` fails the build if one
ever does, while asserting the seller module still *reads* it so the
guard cannot go vacuous.

The reason is not permissions hygiene. Occasions are a shared vocabulary
the whole catalogue browses by; one anybody can add to stops being one.
"Diwali", "diwali " and "Deepavali" become three hub pages splitting a
festival's traffic, and nothing in the product can merge them back.

### Verified against a live server

Seller token → **403**. Admin → creates with `slug: "onam"`,
`initial: "O"`. Same name in a different case → **409** naming the
existing occasion. A one-character name → **400**. Ten service unit tests
cover the derivations and the refusals; the structural guard was
mutation-tested by adding a write to `SellerListingsService` and watching
it fail.

## [M42] — The last field that asked where a file lives — 2026-08-22

Every image in the product has gone through `ImageUpload` since M14,
except one. It survived four milestones of image work because nothing
failed when it was wrong: a mistyped path renders the hatch placeholder,
which looks like a missing asset rather than a mistake.

### Fixed

- **"Cover image path" is gone.** `CollectionEditorClient` had a text
  input, placeholder `/images/products/…`, asking an operator to know the
  server's folder layout and type it without a typo. It is an
  `<ImageUpload>` now, under a new `collection` upload purpose added in
  **both** files the closed set lives in.
- **Its save could hang forever.** The `await upsertCollection(...)` was
  bare, so a server refusal skipped `setSaving(false)` *and* the
  navigation: the button sat on "Saving…" with nothing said. Same shape
  the M36 audit found in six other call sites. Now try/catch/finally with
  the server's own message.
- **A blank `file.type` is no longer a rejection.** Both upload
  components refused any file whose browser-reported type was not in the
  allowlist — but several pickers and drag sources leave that string
  empty on perfectly good images, and the server's byte sniffer is the
  authority anyway. A blank type now falls through and lets the server
  answer.
- **HEIC says what to do about it.** "Use a JPEG, PNG, WebP or AVIF
  image" tells a home cook holding a photo of their own food nothing they
  can act on. It now names the format and gives the two ways out.

### About HEIC, honestly

The audit claimed iPhone photos are rejected outright. That is **not**
quite right, and the difference matters: iOS transcodes HEIC to JPEG when
the picker's `accept` list excludes it, which ours does — so camera-roll
uploads already work. What fails is an explicit `.heic` from Files,
AirDrop, or a Mac.

Accepting HEIC properly was in this milestone's scope and is **not**
done, because it cannot be done here: the pipeline re-encodes everything
through sharp, and the installed sharp 0.33.5 / libvips 8.15.3 ships
libheif with **AV1 only**. Probed directly — `heifsave` accepts `av1` and
refuses `hevc`, which is what iPhones actually write. Accepting the
upload would move the failure later and deeper, with a worse message. It
needs a libvips built with libde265 on the box, which is a deploy
decision, not a code one.

### Tests

`client/lib/image-input.spec.ts` — scans every `.tsx` under `app/` and
`components/` for a text input bound to an image field. Mutation-tested:
restoring the old input fails two of its three cases. Comments are
stripped before scanning, for the reason `rbac-structure.spec.ts` learned
the hard way.

## [M41] — Three reads that grew with the business — 2026-08-22

Performance work, except two of the three were correctness bugs that
happened to also be slow. Verified against a throwaway Postgres 15
cluster, not reasoned about.

### Fixed

- **Checkout generated its order number with `COUNT(*)` on the whole
  `Order` table** — no predicate, up to five times, inside the
  order-create transaction, after the stock-decrement loop had already
  taken row locks on `WeightOption`. Every checkout paid a scan that
  grows with every order ever placed, while holding locks that serialise
  concurrent checkouts of the same product behind it.

  It was also **racy**, which matters more than the scan. Two concurrent
  transactions both read count `N` and both build `HK{2100+N}`; the
  `findUnique` collision check runs inside the transaction and cannot see
  the other's uncommitted row, so one of them violates the unique
  constraint. Demonstrated on a scratch cluster: two open transactions
  both computed `HK2104`. That is a 500 at checkout, on the one path
  where failing costs money.

  Now one `nextval` on a sequence: O(1), concurrency-safe, and
  deliberately not transactional — a rolled-back order leaves a gap
  rather than handing its number to the next buyer. Verified: two
  uncommitted transactions got 2150 and 2151; a rollback skipped a number
  rather than reusing it.

  The seeding migration excludes the old `HK${Date.now()}` fallback rows
  by regexp bound. Including one would have jumped the sequence to a
  13-digit timestamp and every order number after it would have been 13
  digits forever. Verified against a table seeded with one.

- **`/shop` read 500 candidate rows with no `orderBy`.** SQL does not
  promise an order it was not asked for, so *which* 500 of a matching
  2,000 came back was the planner's choice and two identical requests
  could return different products. Every located buyer takes this path —
  `buyerCoords` disqualifies the SQL fast path — so this was the browse
  page for anyone who shared their location. Now ordered on the same keys
  as the fast path, `id` included, which the M23 composite index already
  serves.

- **`GET /admin/analytics` read three growing tables whole.**
  `computeSellerLeaderboard` ran `order.findMany` with no `where`, no
  `take` and no `select` — every order ever placed, with every item —
  plus an uncapped `laundryBooking.findMany` and a bare
  `snackOrder.findMany()`, all into Node heap on a box with a 600 MB
  process ceiling. Three `GROUP BY`s now return one row per earner, a set
  bounded by how many HomeKrafters exist rather than by how much they
  have sold. The leaderboard is also capped on the way out; it previously
  returned every earner and the client mapped the array straight to rows,
  so the screen grew a row per HomeKrafter forever.

  Semantics preserved exactly, including the two cases most likely to
  break: two items from one vendor in a single order count as **one**
  order (`COUNT(DISTINCT "orderId")`, matching the old per-order map),
  and an order spanning two vendors counts for both. Checked against the
  old algorithm's output on seeded data.

### Deliberately not done

`relationJoins` and `pg_trgm` were in this milestone's scope and are
deferred. Both change query plans, neither can be honestly evaluated
without production-shaped data, and this milestone's whole point was to
stop guessing. They need a measured pass with `pg_stat_statements`.

## [M40] — The door an approved HomeKrafter could not open — 2026-08-22

A HomeKrafter signs in, clicks "Go to my dashboard", and lands back on
"Sign in as a HomeKrafter". Sometimes. Reported as intermittent, and it
was — but not randomly: it depended on which account, and which door.

### Fixed

- **A 403 was being read as "you are not a HomeKrafter".** `/seller/me`
  is not in the server's `PASSWORD_CHANGE_EXEMPT` set, so for the whole
  life of an admin-issued temporary password (M32) it answers **403
  PASSWORD_CHANGE_REQUIRED** — deliberately, and asserted since M32 in
  `test/e2e/temp-password.e2e-spec.ts`. `getMySeller` ended
  `catch { return undefined }`, so that refusal arrived at `AuthContext`
  as a record that simply did not exist, `SellerShell` gated on the
  falsy `seller`, and the person who had just typed the correct password
  was shown a rejection. **404 alone returns `undefined` now**;
  everything else throws.
- **The loop's return edge.** `redirectForRole` has checked
  `sessionMustChangePassword()` since M32. `LoginClient`'s "Already
  signed in" card did not — and that card is what a HomeKrafter reaches
  by reload, by bookmark, by Back, and by pressing the sign-in wall's own
  button. So the guarded door worked and the unguarded one beside it
  cycled forever. It now routes to `/set-password`, under a button that
  says so and a heading that no longer claims "You're all set".
- **Nothing in the client had ever heard of `PASSWORD_CHANGE_REQUIRED`.**
  A repo-wide grep returned zero hits, for a code the server invents
  precisely so a client can act on it. `http.ts` now sends that 403 to
  `/set-password` from wherever it lands, and keeps the session, which is
  valid and needed to authenticate the change.
- **`/set-password` was a dead end for the people most likely to reach
  it.** It asks for "the password you were given"; a HomeKrafter who
  signed in with a **one-time code** — the door that exists because the
  invite reaches nobody — has none, and the form had no link off it.
  Worse than the loop, which at least cycled. `resetPassword` already
  sets a password without the old one and clears the flag, so the screen
  now offers it.
- **A failure is no longer a permanent skeleton either.** `AuthContext`
  keeps `failed` apart from `answered`; `SellerShell` has four states,
  and a failed `/seller/me` gets a retry button rather than a rejection
  or an endless spinner.

### Why it looked intermittent

Three independent reasons, which is why no single reproduction found it.
**By account:** only `awaiting` HomeKrafters loop; anyone who has chosen
their own password sails through. **By door:** signing in through the
form hits the guarded redirect and lands correctly on `/set-password`;
arriving with a live session hits the unguarded card. **At random:** the
same swallow turned any transient failure — a 500, a timeout — into the
same rejection screen, for anybody.

### Tests

`client/lib/api/seller-me-contract.spec.ts` — seven cases pinning that a
404 answers and nothing else does. Mutation-tested: restoring the old
`catch { return undefined }` fails three of them.

## [M39] — Two guards that were open, and the seed that opened them — 2026-08-15

A gap audit against a Shopify-class storefront, plus the admin role model
the platform does not have. The audit's own findings are ranked in
`docs/SHOPIFY-PARITY.md`; what shipped here is the P0 tier — six
defects, each in code that already existed and looked correct.

None of these were found by a failing test. Each was found by asking what
the *default* does when somebody forgets.

### Fixed

- **`RolesGuard` admitted any authenticated role on an undecorated
  `/admin` route.** A handler with no `@Roles(...)` is allowed through —
  right for the consumer surface, where most controllers carry no
  decorator because any signed-in person may read their own cart, and
  wrong for the admin surface, where it means a new controller that
  forgets one is reachable by **every signed-in customer**. Nothing about
  such a file looks wrong: the route works, the screen renders, review
  passes. Now fail-closed under `/api/v1/admin` and unchanged everywhere
  else. It **refuses** rather than inferring `@Roles('admin')` from the
  path — a guard that guesses intent hides the missing decorator instead
  of surfacing it — and does not override `@Public()`.
- **`POST /orders/:id/refund` and `POST /wallet/adjust` wrote no audit
  row.** Both are `@Roles('admin')`, both move money, and both sit
  *outside* `server/src/admin/**`. `AdminModule` imports `WalletModule`
  and `OrdersModule`, so neither could import the audit writer back
  without a cycle — the accountability of a privileged action therefore
  depended on which URL was used, since the in-module twins
  (`/admin/orders/:type/:id/refund`, `/admin/wallet/:userId/adjust`) have
  always been audited. `AdminAuditModule` provides
  `AdminAuditLogService` alone, imports nothing but Prisma, and so can be
  imported from anywhere. Both log **after the transaction commits** and
  only on the pass that actually moves money, so an idempotent retry
  cannot record a second refund.
- **`prisma/seed.ts` minted a full admin holding the shared demo
  password.** `docs/DEPLOY.md` runs the seed on a first production
  deploy, which is how `admin@homekrafted.example` came to exist on the
  live box — and until M17 that email *and* `Passw0rd!123` were compiled
  into the public JavaScript bundle, because `AuthContext` is a client
  module. The seed now **refuses to run** outside development unless
  `SEED_ADMIN_PASSWORD` is set to something other than the demo password.
  It fails loudly rather than substituting a random one, which would
  leave an admin nobody can sign into. The password is resolved *before*
  `clearTables()`, so a refusal cannot leave an emptied database.
  Development is untouched — no `NODE_ENV` means the old behaviour
  exactly, so the e2e fixtures and README walkthrough need no new setup.
- **`scripts/rotate-admin.sh` hashed with `argon2.hash` bare** — the
  library defaults (`m=65536, t=3, **p=4**`), four lanes on the box's one
  core, rather than `src/auth/hashing.ts`'s parameters. It never
  surfaced because `argon2.verify` reads m/t/p out of the stored digest,
  so the result was a slow sign-in, not a broken one. Now reads the real
  constants via `ts-node -T`, so it does not depend on `dist/` existing,
  and aborts if hashing produces nothing rather than writing an empty
  hash.
- **`POST /orders/:id/refund` told the buyer nothing.** It credited the
  wallet and set `refundStatus: 'refunded'` in silence, while the
  admin-issued wallet refund did notify — so whether a refunded customer
  heard about it depended only on which screen the admin happened to use,
  and the one wired to the order was the one that skipped the message.
  `notifyBuyerOfRefund` names the amount and says the money is a **wallet
  credit, not a reversal to the card** — a buyer told only that a refund
  was "processed" waits for a statement change that never arrives. It is
  `void`-called like every other notify on a money path (M18): a message
  that fails must not roll back a refund already posted to the ledger.
- **Notification defaults depended on which code path ran first.**
  `getPreferences` backfilled missing rows from the schema's column
  defaults (in-app only); `NotificationsDeliveryService` created them
  from `defaultChannelsFor` (WhatsApp + email on for transactional
  categories). So opening `/account/notifications` before ever receiving
  a notification silently opted somebody out of order emails they never
  chose to decline, while receiving one first opted them in — same
  account, same categories, opposite settings, decided by ordering
  alone. Both paths now read the one helper. The column defaults are
  deliberately left as they are: changing a default does not touch rows
  already written under it, so it would fix nothing and hide the seam.

### Added

- `docs/SHOPIFY-PARITY.md` — the ranked queue. Five commerce primitives
  are absent outright (variants beyond weight tiers, discounts, tax/GST,
  shipping rates, gift cards), the admin role model is all-or-nothing,
  and a set of deliberate non-gaps is recorded so a later session does
  not "fix" the channel matrix, the location rule, or returns moving no
  money.
- `server/test/unit/roles-guard.spec.ts` — 15 cases asserting both halves
  of the guard against each other. Losing either is a silent regression:
  drop the fail-open half and every consumer route 403s, drop the
  fail-closed half and the hole reopens with nothing failing.

### Still open

- **The live `admin@homekrafted.example` is unchanged.** The mechanism
  that creates it is closed; the compromised credential is a row in the
  production database and no commit can reach it. `LAUNCH-READINESS.md`
  §0.1 stays ⛔ until `scripts/rotate-admin.sh` is run on the box.
- Admin staff roles (P1) are designed in `SHOPIFY-PARITY.md` §3 and not
  built — they need a schema migration.

## [M38] — The kitchen pins itself — 2026-08-18

**`PATCH /seller/profile/coords`** — a HomeKrafter sets their own exact
coordinates from a GPS fix ("Use my current location" on
`/seller/profile`), reversing M36's "no seller-facing coords write" on
the owner's decision. The person standing in the kitchen beats a pincode
centroid that is trustworthy for 44% of pincodes; what the old stance
protected — a storefront quietly moving its pin to a busier
neighbourhood — stays closed by three guardrails:

- **Plausibility.** The pin must land inside the kitchen's own pincode
  (centroid + measured `spreadKm` + 10 km margin; pre-M36 kitchens:
  25 km of their curated area, anchored to the *stated* place so
  repeated moves cannot walk a storefront anywhere). Outside that is a
  400 naming the distance.
- **The badge resets.** An accepted pin clears `addressVerified` in the
  same transaction (the M36c rule) — an admin verified a place, not a
  claim, and re-verifies.
- **Audited** (`vendor.set_coords_self`), same trail as the admin
  endpoint, which remains the unconstrained correction path.

Buyer exposure is unchanged: `mapVendor` still rounds every public
payload to ~1.1 km whoever set the pin. New `Vendor.pinConfirmedAt`
(migration `20260818120000`) records that a person — the kitchen's fix
or an admin correction — vouched for the coordinates; while it is NULL
the profile completion meter names "Pin your kitchen's exact spot" as a
gap, which is the first-login nudge for a newly approved kitchen.
Deliberately **not** on the `/sell` form: an unauthenticated applicant's
GPS is a claim nobody vetted, they are often not in the kitchen when
applying, and a permission prompt on a public form costs conversions.
Pinned by `server/test/unit/seller-own-coords.spec.ts` and the extended
completion cases in `trust.spec.ts`.

## [M37] — The reconciliation milestone — 2026-08-15

A full product/security/architecture pass against the current product
definition, shipped as seven independently green commits (M37a–M37g).
Three owner decisions shaped it: temp passwords became show-once,
commission became a real engine that ships switched off, and the one
big build chosen was dated menus with a lock.

### Security & correctness (M37a)

- **Show-once temp passwords.** `User.tempPassword` (plaintext, readable
  in every `GET /admin/sellers` payload) is dropped; the credential now
  exists only in the issue/approve HTTP response, re-issued (rotate +
  revoke sessions) if lost, never re-read.
- **Seller order scope.** `GET /seller/orders*` returns a seller-scoped
  projection — own items, own money, `multiVendor` flag — never the
  buyer's identity or other kitchens' lines. Shipping/delivering a
  shared order is admin-only (graded guard: any participant may still
  confirm/pack).
- Meal-capacity subscribe race closed with a `FOR UPDATE` lock; nine
  in-app-only admin notifications moved to multi-channel `deliver()`;
  review-submission and `/client-errors` throttles; RBAC structural
  spec; `userId` removed from public review payloads; small-bug batch.

### Dated menus (M37b)

- **`MealPlanDayMenu`** — a date's actual menu over the `weeklyMenu`
  rotation, editable per-plan by the kitchen, locked at
  `PlatformSettings.menuLockTime` IST the evening before (pure
  `menu-lock.ts`, computed on read, no scheduler). Past the lock only
  the audited admin override writes, and changes (never first sets)
  notify the subscribers scheduled for that date on the new `meals`
  category. Skips respect the lock; a pause leaves locked rows
  scheduled; a blackout added after subscribe now cascades — deliveries
  marked `unavailable`, the meal owed at the end of the cycle, the
  subscriber told.

### Commission engine, off by default (M37c)

- `commissionEnabled` (audited toggle, strict parse, ships **off**)
  decides whether payout requests deduct `commissionPct`. The split is
  computed once and stored per payout row; pending balances use
  `COALESCE(grossAmount, amount)` so mixed eras never double-count. The
  rate rides on `GET /seller/me`; the listing form shows "customer pays →
  commission → you receive" live, the payout screen gets a breakdown
  card, and every figure says "estimate" while the flag is off.

### Laundry withdrawal finished (M37d)

- The four public browse routes and both server-side create paths are
  deleted (410 stubs stay). Booking payloads carry their own service
  names and slot labels, so every remaining screen dropped its calls to
  the withdrawn catalogue. Booking-flow components, the demo laundry
  sign-in, and the "laundry pickup" support greeting are gone; the bot
  now answers laundry questions with the withdrawal, honestly.

### Performance (M37e)

- 29 missing indexes (28 unindexed FK columns + the admin application
  queue's composite). Unbounded reads bounded: seller orders and admin
  reviews paged, notifications inbox capped at 50, order history at 100
  per stream, distance-pass candidate caps on `/shop` and `/meal-plans`.

### UX (M37f)

- Admin dashboard needs-attention queue (+ error/Retry instead of an
  eternal spinner); seller dashboard work strip (meals today, orders
  awaiting) + capacity line; availability panel distinguishes failure
  from empty; `/shop` zero-results names the filters and offers Clear
  filters; empty occasion collections get a real empty state; mobile PDP
  sticky add-to-cart; 44px hamburger.

### Docs & truth (M37g)

- README/PRD/ARCHITECTURE/API/TESTING brought to current truth — most
  notably: **social sign-in has been verified since M27** (the standing
  "account takeover" blocker was stale; the remaining gap is OAuth
  client IDs), and the take-rate blocker is now "engine exists, flip is
  a business decision".

## [M36c] — The address is theirs to change — 2026-08-14

M36b shipped the pickup address read-only, reasoning that a courier might
already be routing to it. That protected an edge case by leaving every
kitchen that moves with a wrong address and a support ticket. The answer
is a warning, not a locked field.

### Changed

- **`/seller/profile` → "Where we collect from" is editable**, alongside
  the story, hours and policies a HomeKrafter already controls, and the
  tags they already replace through `PATCH /seller/specialties` (M33).
- **Changing any address line clears `addressVerified`** — the identical
  rule `fssaiNumber` has followed since M16, and for the identical
  reason: a badge that survives an edit to the thing it verifies is a
  badge the seller set themselves. It clears **only** that flag;
  `verifiedAt` and `verificationNote` are shared with the identity and
  licence checks, and wiping them would erase the record of a check that
  is still valid. The hint says the badge will be spent, because a
  verification vanishing silently is worse than one you chose to spend.
- Six cases in `server/test/unit/seller-profile-address.spec.ts`,
  including the two that are easy to get backwards: resubmitting the same
  address unchanged must **not** cost the badge, and clearing an optional
  line must reach the column as NULL rather than `""`.

## [M36b] — A pickup address, and a promise kept in code — 2026-08-14

The application asked where a HomeKrafter is, but never where a rider
should actually go. `Vendor.location` is a coarse area label by design,
so nothing on file could dispatch a courier to a door.

### Added

- **`/sell` asks for the pickup address** — house/street, area, landmark
  and an optional second phone. Only line 1 is required, and it is
  checked in the service so the message names the box; a landmark is
  genuinely optional, because demanding one makes a real village address
  unfillable.
- **The reassurance sits under the fields, not in a privacy policy.**
  "Buyers never see this" is the sentence somebody needs at the moment
  they hesitate over typing their home address, and this is a home cook's
  home address.

### Enforced

- **That promise is kept in code, not in copy.** `VendorProfile.pickup*`
  is readable on exactly two surfaces — the admin verification panel,
  which owns `addressVerified` and until now could not show the address
  it was verifying, and the HomeKrafter's own `/seller/profile`, because
  an address they cannot see is one they cannot notice is wrong. The
  buyer payload has no address field at all.
- **`server/test/unit/vendor-privacy.spec.ts` fails the build on a
  leak.** It scans `src/catalog` — the public browse surface — and
  asserts `mapVendor`'s output shape carries nothing address-shaped even
  when handed the columns directly. `vendor-profile.service.ts` is
  scanned **by region**, since it holds both `publicProfile` and the
  seller-only `ownProfile`; both halves were mutation-tested by
  introducing a real leak and confirming the failure.
- This is the same exposure M25's EXIF strip exists to prevent — a phone
  photo of a home kitchen carried GPS, and publishing it published a home
  cook's address. This is that address, typed in directly, so it is the
  more dangerous copy.

### Notes

- Every column is nullable and **nothing is backfilled**. The 13 existing
  HomeKrafters applied before the form asked; NULL reads as "we never
  asked them", and both screens say so rather than rendering an empty
  address. Nothing is inferred from `Vendor.location`, which is not an
  address anybody could drive to.

## [M36] — Approve works, and the supply side is national — 2026-08-14

Started as "clicking Approve does nothing on the admin queue". The visible
symptom was one bug; underneath it were three, and the third was the
reason a real HomeKrafter in Faridabad could never be approved by anybody.

### Fixed

- **`approveSellerApplication` swallowed its own refusals, and so did
  fifteen other mutations.** `lib/api/admin.ts` ended
  `try { … } catch { return undefined }`, which turns a rejected promise
  into a resolved one. The server refuses an approval on purpose in three
  cases and each 409 carries the sentence saying what to do next; the
  admin screen's error banner, `aria-live` region and correct `catch`
  **never fired once**. Approve looked like a dead button. All sixteen
  wrappers now let the refusal through — every caller already had a
  `catch`, so nothing else had to change. Two of the sixteen were
  `issueRefund` and `adjustWallet`; `adjustWallet` keeps its documented
  "insufficient balance is not an exception" contract by testing for a
  402 and rethrowing the rest, instead of absorbing everything.
  `client/lib/silent-failure.spec.ts` now covers `lib/api` itself, which
  the previous two rules explicitly exempted.
- **The `'other'` waitlist had no exit in the browser.**
  `PATCH /admin/sellers/applications/:id/area` shipped in M19 and nothing
  in the client ever called it. The out-of-area warning named a fix that
  could not be carried out from any screen. The row now carries the area
  picker next to the warning, and Approve is disabled on any row whose
  placement the server will refuse — matching its guard exactly rather
  than re-deriving it from `areaLabel`.
- **The queue's outcome banner rendered off-screen.** It sits above a
  queue longer than one screen, so an admin deciding the ninth
  application never saw it. It is scrolled into view now, for errors, the
  temporary password, and the invite warning alike.
- **Every M32 application field was discarded in production.** The `/sell`
  form collected and validated Instagram, website, FSSAI, years making
  and capacity, `CreateSellerApplicationInput` declared them and the DTO
  accepted them — and the real-mode POST body did not include them. They
  had been dropped on the floor since M32, which is why no queue row ever
  showed the evidence links `ApplicationRow` has always been able to
  render. These are the fields an admin vets a stranger's kitchen on.

### Changed

- **`/sell` asks for a pincode, and works anywhere in India.** One field
  replaces a dropdown of 21 curated tricity areas whose "Somewhere else"
  option revealed two more inputs and filed an application nobody could
  approve. `SellerApplication.pincode` is validated against a bundled
  19,238-row India Post table; `city` is derived from India Post's
  district. The typed pincode echoes back "Panchkula, Haryana" as
  confirmation — the only one available on a form with no address lookup.
  `area` stays accepted and nullable so pre-M36 rows and native clients
  keep working, and **no pincode application is ever waitlisted**.
- **A pincode is an identity, not a coordinate.** Measured over the whole
  GeoNames dump: only **44%** of Indian pincodes have a trustworthy
  centroid, the median pincode's post offices are **12.4 km** apart
  (p90 66 km), 134109 lands ~11 km from Panchkula Sector 8, and 160055
  spans Mohali *and* Rupnagar. So the centroid **seeds** `Vendor.lat`/
  `lng` and never sets it unchecked: approval returns `placement` when
  the point is wide enough to matter, the admin screen says so and links
  to the record, and `PATCH /admin/sellers/:id/coords` corrects it
  (audited; there is deliberately no seller-facing equivalent). The 21
  curated `TRICITY_AREAS` coordinates are **kept** — they beat the dump
  by 1–5 km in the launch city — and still win when an application has
  one.
- **`servicedPincodePrefixes` is the launch gate, and it gates buyers
  only.** Seeded to the tricity. It must never gate an application, an
  approval or a HomeKrafter's portal, or the waitlist is back under a new
  name; and it **fails open**, because an empty catalogue cannot be told
  apart from a broken site by the visitor or by us.

### Added

- `server/src/common/pincodes.ts` + generated `pincodes.json`, with
  `scripts/build-pincodes.mjs` committed so the table is reproducible.
  `spreadKm` is emitted per pincode so callers can ask how much to trust
  a centroid instead of assuming.
- `GET /pincodes/:pincode` (public) — district, state, `serviced`, and
  how approximate the centroid is. `serviced` selects **copy, not
  visibility**.
- `PATCH /admin/sellers/:id/coords` — admin only, with no seller-facing
  counterpart. A HomeKrafter moving their own pin changes who can buy
  from them, which is the same class of self-granted advantage as setting
  their own verification badge, and unlike the badge it would be
  invisible on every screen.
- Tests: `server/test/unit/pincodes.spec.ts` (9 cases, including a
  coordinates-are-actually-in-India guard against a column shift) and
  five `servicedPincodePrefixes` cases in `settings.spec.ts` covering the
  fail-open direction.

### Legal

- **GeoNames is CC-BY 4.0**, so the footer now credits it with a link to
  geonames.org. That is a licence condition: if the pincode table is ever
  removed, remove the credit with it; while it is in use, the credit is
  not optional.

## [M35] — One name per destination, one pitch per page — 2026-08-13

A second `/design-review` pass the same day, this time with the owner's
lens — repetition, naming, navigation clarity, landing layout — and a
competitor study (shef.com, fnp.com, swaaad.com rendered; Swiggy/Zomato
bot-blocked, benchmarked from known patterns). Verdict: the visual layer
was done; the debt was editorial and structural. Codex ran as the
outside voice on the source and agreed on every P1. Audit + refinement
plan: `~/.gstack/projects/Saksham-20-HomeKrafted/designs/design-audit-20260813/`.

### Removed

- **"Homemade, Your Way" is gone from the home page.** Its four cards
  each re-pitched a destination the page already offers: bulk and
  WhatsApp had quick-entry tiles, food had the hero CTA, and the app
  card rendered directly above the app-install panel — the same CTA
  twice, adjacent. With the promo bands, six destinations were pitched
  2–3× per pageview (~10 full-width CTA cards on a phone).
  `waysToOrder`/`WayToOrder`/`WayCard` deleted outright; the app panel
  closes the page alone. Home is 8 sections, down from 10.
- **The home occasion grid no longer shows a "Corporate" tile.** It
  competed with the quick-entry "Corporate & bulk" tile and sent the
  same buyer somewhere different (occasion listing vs inquiry form).
  /corporate is THE entry, and it now offers "Browse the corporate
  gifting picks →" beside the quote form. The occasion itself still
  exists in /collections.

### Changed

- **The third nav slot is Occasions, not Gift Hampers.** /hamper held a
  top-3 nav position while listing exactly one product. Hampers moved to
  the quick-entry strip (new tile: "Gift hampers — packed and priced by
  one kitchen"); they return to the nav when the catalogue is ~6+ deep.
  Footer gains an Occasions link. The header-capacity contract only
  gains — "Occasions" is narrower.
- **One name per destination.** /shop was "Homemade Food" (nav), "Shop"
  (breadcrumbs), "Homemade Foods" (H1) and "Shop homemade foods"
  (title) at once — now "Homemade Food" everywhere. /collections was
  "Occasions" / "Shop by occasion" / "Gifts by occasion" — the label is
  "Occasions" everywhere. The hero's one-off brand-K ("handkrafted")
  reverted to "handcrafted"; used once, a brand spelling reads as a
  typo. Consumer copy stops drifting between maker/home chef/
  HomeKrafter — the person is a **HomeKrafter**, the place is a **home
  kitchen**.
- **Home headings say what each section is.** "Explore Homemade
  Favourites" → "Shop by category", "Homemade on Your Feed" → "Watch it
  being made", and "Meet the Hands Behind the Flavours" → "The hands
  behind it all" ("flavours" was food-biased over a maker set that
  includes craft — the M28 parity rule). "View all →" ×2 →
  "All occasions →" / "All categories →"; reels' "Shop what you see →"
  promised a deep link it never was and is now "Browse the shop →".
- **The makers section is a snap rail on phones.** Four stacked cards
  were ~4 full screens of a 390px viewport; now an 82%-width rail with
  next-card peek, same pattern as the category rail.
- **Footer Help column: one label per URL.** "Shipping & returns" /
  "FAQ" / "Support" were three links to /support; now one "Help & FAQ".
  The duplicate "Cancellation & refunds" (also in the legal row) is
  gone. Services column gains Occasions.

### Fixed

- **Home occasion + category tiles are real links.** Both rails
  navigated via `<button>` + `router.push` — no middle-click, no
  open-in-new-tab, nothing for a crawler, on the twelve most prominent
  targets under the hero (the M22 stretched-link rule; ProductCard had
  it right all along). The primitives take `href` and render `<Link>`;
  the two client wrapper components are deleted.
- **The three food surfaces name each other.** Meal plans and Snacks
  were quick-entry tiles that render only on the home page, so /shop had
  no route to them but the footer. Each food page now carries one
  "Also from home kitchens" line (`KitchenCrossLinks`) — the 1092px
  header stays untouched.

### Checked, no change needed

- **Signed-out add-to-cart already keeps the visitor's place.** The 401
  path redirects to `/login?next=<page>` (`withReturnTo` in
  `lib/api/http.ts`) and `LoginClient` honours it — verified live. The
  remaining gap is a guest cart (auth at checkout, the
  shef/Zomato-standard flow); that is a `/spec`-scale backlog item, not
  a polish fix.

### Deferred to ops (no code)

The four trust blemishes visible on production need the admin panel or
data, not a deploy: the laundry vendor listed as the dinner kitchen on
/meal-plans, two /gifts storefronts named after a personal email, the
4.9·204-vs-Reviews(2) aggregate mismatch, and photo coverage for
meal-plan cards and guide covers.

## [M34] — A hero that carries the brand, and a nav that stops competing with it — 2026-08-13

The owner-supplied hero comp, then a full `/design-review` of the live
site with two outside voices (Codex on the source, a Claude subagent on
consistency patterns). Design score **A−**, AI slop score **A** — no
blacklist pattern anywhere, which is worth recording because it is rare.
Five findings fixed in code, three deferred to ops/data, three noted as
polish.

### Added

- **The hero, rebuilt to the comp.** "From home to the world" keeps the
  M31 copy and takes the comp's treatment: the "o" of *home* is a pine
  roundel holding a house mark, "to the world" is a Kaushan Script brush
  line in the darkened gold, and the heart, sparkle and paper-plane
  doodles are inline SVG. Two gold-outlined CTA cards (icon · two-line
  label · arrow chip) and a four-point promise strip — made at home ·
  freshly made everyday · packed with care · delivered anywhere in India
  — replace the old buttons and the slowness note. The hamper photo is
  full-bleed on desktop, pinned to the hero's top, right and bottom, with
  only its **left** edge mask-faded into a cream stage (owner
  instruction: merge from the left, no vignette). The stage is a
  hero-scoped exception to the white-first rule; every text token on it
  clears AA on the deepest stop (`--hk-gold-text-sm` 4.63:1). Kaushan
  Script is hero-only — not part of the handoff type ramp.
- **`QuickEntryRow`** — the home page's quick-entry strip, four tiles
  under the hero for the ways in that are not a catalogue.
- **`lib/motion.ts`** — `prefersReducedMotion()` / `scrollBehavior()`,
  the JS half of honouring the media query.

### Changed

- **The desktop nav is three items, not six.** Six links plus search plus
  a wallet chip plus three icons is nine targets in a 1092px row, and the
  loser was the search field: on production it rendered as a ~32px stub
  reading "Sear…", typable only after clicking it open. Occasions, Meal
  plans and Corporate & bulk moved to `secondaryNav` → the quick-entry
  strip and the drawer's second group, joined by Snacks on WhatsApp,
  which had never been in the nav at all. The freed ~287px goes to the
  search slot, so the field is typable at rest and **M21's focus
  expansion is deleted** rather than kept as decoration. The drawer still
  carries all six.
- **`/collections` stops promising a countdown it has none of.** Every
  section there was conditional; the title and lede were not, so with no
  dated occasion close enough to list — production's actual state — the
  page announced "What's coming up" and then showed none. Both now follow
  the page's contents.

### Fixed

- **The focus ring was invisible on every dark surface, sitewide.** The
  global floor was `--hk-pine` on `--hk-pine-deep`: **1.23:1**, against
  WCAG 2.2 SC 1.4.11's 3:1. The footer is on every consumer page, so a
  keyboard user lost the ring for the last fifteen links of every page on
  the site; same on both portal topbars, the dark PromoBand, the wallet
  card, the reel viewer and the gallery strip. Seven containers now set
  `--hk-focus-ring: var(--hk-gold-bright)` (8.27:1) beside their own
  background, and the 42 components that hardcoded the pine outline read
  the variable so they stay correct if they ever land on dark. Verified
  by keyboard on the live footer.
- **`prefers-reduced-motion` is honoured site-wide.** Six modules opted
  in; ~70 did not, including the drawer slide, the reel viewer fade and
  every hover transform. Also the two scripted `scrollTo`/`scrollBy` call
  sites, which the media query never covered at all.
- **Hero hygiene, in the file this milestone had just written** — both
  outside voices landed on it. Five raw spacing values → `--hk-s*`; a
  `16.5px` lede that was unique in the tree → 16px; the promise strip off
  `10.5px`, a size otherwise used only for admin-tooling timestamps →
  12px; the heart off a hardcoded `margin-left: 108px` (the measured
  offset into the eyebrow, which any copy edit would have silently
  broken) and onto a shrink-wrap group, so it survives reflow and no
  longer hides on phones; the CTA breakpoint 480 → the 420 rail; and the
  photo's width off `min(50%, 780px)`, which diverged from the
  container-based copy column as the screen grew (~240px of cream at
  1180, ~485px at 1920). `.imageWrap > div` → `ImageSlot`'s `className`
  prop, so wrapping the slot can no longer drop the mask silently.
- A duplicate, silently-overridden `:focus-visible` block in
  `globals.css`.

### Deferred (not code)

- **Two live storefronts display a raw email address as the maker name**
  on `/gifts`. M32 validation blocks new ones; these predate it. Rename
  via the admin panel — it is the brand on every card, and it publishes a
  personal address.
- **Product trust numbers disagree**: "4.9 · 204 reviews" against a
  "Reviews (2)" tab. Seeded aggregate vs real rows; re-run the aggregates
  on production.
- **Add-to-cart while signed out bounces to `/login`** and drops the
  visitor's context (401). Structural — guest cart or a return-to
  redirect — and the biggest single drain in the goodwill walk
  (60/100 finishing).

## [M33] — Tiles that show something, and one account that can grow — 2026-08-13

Owner brief (Homekrafted website changes, 2026-08-13). Four of the six
items; the two that depend on artwork are unstarted, see below.

### Removed

- **The announcement bar.** The pine strip above the header ("Cooked this
  morning in a home kitchen near you · Chandigarh · Mohali · Panchkula ·
  Zirakpur · Freshly prepared · No preservatives") is gone, along with
  `AnnouncementBar`, `announcementItems`, `AnnouncementItem` and
  `getAnnouncementItems()`. It cost 38px of every page on a phone and 102px
  when it wrapped (M26-013), repeated what the hero already says, and its
  lead line was a claim about food sitting above a page that also sells
  candles. `ConsumerChrome` now takes two slots, not three.
- A stale `getTrustStats()` row in `docs/API.md`, for a function M28
  deleted.

### Changed

- **Occasion tiles draw an occasion, not a letter.** The home row rendered
  `Occasion.initial` in a gold ring: eight circles reading "A B B C D H T
  W", two of them colliding on B. Ten hand-authored two-tone marks now
  live in `components/ui/icons/CraftIcon.tsx` — rings, a pram, a cake, a
  briefcase, a diya, a house, an envelope, hearts, a rakhi, a crescent —
  and `/collections` uses the same set so the two surfaces agree about
  what Diwali looks like. **Unknown slugs still render the letter ring**:
  occasions are admin-editable, and a new one must never come up blank.
- **Category tiles with no photograph draw a mark instead of the hatch.**
  The four craft categories seeded in M22 (`candles-home`,
  `handmade-jewellery`, `art-prints`, `personalised-gifts`) have no
  `imageSrc`, so `ImageSlot`'s diagonal-hatch placeholder was rendering
  four near-invisible circles under eight real photographs — the entire
  non-food half of the marketplace looking like a failed page load. A
  photo still wins whenever one exists; `ImageSlot`'s own placeholder is
  untouched, because the hatch is right in an upload slot and wrong in a
  shopfront. No imagery was generated (`CLAUDE.md`).
- **The home category row is one line, and shows only photographed
  categories** (both owner instructions, after seeing the marks —
  artwork for the four is being produced). It was a wrapping grid, which
  put a five-tile orphan on a second row. Now a horizontal rail
  (`.categoryRail`) with the `background-attachment: local` edge fade, so
  the row visibly continues instead of clipping flush — the failure
  `globals.css` records for the portal nav strip. The filter is on
  `imageSrc`, not a list of slugs, so **a tile returns on its own** when
  art lands. Every category stays reachable via "View all", `?category=`
  and search. The drawn mark stays in `CategoryTile`: it is what any
  surface renders when a photograph is genuinely absent, and it is why
  that case degrades to something deliberate.

### Fixed

- **The profile completion meter asked a candle maker for a food
  licence.** M22 established that FSSAI is only ever *asked of* somebody
  who makes food; the verification card and the profile editor honoured
  that and `VendorProfileService.completion` did not, so a craft-only
  HomeKrafter was told in plain words that their profile was incomplete
  until they produced a licence they cannot get. Invisible until now,
  because nothing could make an existing account craft-only. The section
  is dropped for a non-food kitchen, and `percent` became a fraction of
  the sections that **apply** rather than a sum against a hardcoded 100 —
  otherwise the obvious fix caps a candle maker at 95% forever, which is
  the same insult with a different number. Both pinned in `trust.spec.ts`.
- Gold accents inside the new category marks use the darkened ramp on the
  tinted circle: `--hk-gold` is 2.85:1 there, under the 3.0 non-text
  floor. `--hk-craft-accent` makes it a per-surface override rather than
  one value that has to be wrong somewhere.

### Added

- **`PATCH /seller/specialties`** — a HomeKrafter registered for food can
  take on gifting and the other categories **under the same account**,
  from a new "What you make" card at the top of `/seller/profile`. Access
  was never the obstacle (one supply role, every module, since M12); the
  tags were simply written once at approval with no route to change them,
  which is why `/sell` had been telling applicants "you can change this
  later" since M22 without it being true.
  - Full replacement, not an append — dropping a category has to work too.
  - Not a second application, deliberately: that produces a duplicate for
    an admin to reconcile and, on approval, a **second `Vendor`** that
    splits one kitchen's reviews, followers and payouts.
  - Grants nothing and re-queues nothing. Every listing still enters the
    M22 review queue individually.
  - `Vendor.type` is re-derived in the same transaction. Withdrawn tags
    (`laundry`/`cleaning`) may be kept but never newly added.
  - `refreshSeller()` on `AuthContext`, so `/seller/orders` and the FSSAI
    question stop describing the previous business without a reload.
- `/sell` tells an already-approved HomeKrafter to use Profile instead.
  Told, not blocked — the form still submits, in case they are applying
  for a genuinely different business.
- `ALL_SPECIALTIES` + `isWithdrawnSpecialty()` in `specialty-taxonomy.ts`;
  `CreateSellerApplicationDto` now validates against the shared list
  rather than a second hand-maintained copy of the same enum.

### Not done — needs artwork or a decision

- **The hero.** The brief replaces it with one of two banner images (dark
  neon, or cream with a four-badge trust strip). Both bake their text into
  a raster image, which loses the headline to screen readers and crawlers
  and goes soft on a phone, and neither can be produced here — generating
  imagery is ruled out by `CLAUDE.md`. Rebuilding either in CSS is ~half a
  day once the direction is picked; the dark variant also needs a
  deliberate exception to "white-first, warmth accent-only". Left
  untouched rather than removed, because removing it with nothing in its
  place is strictly worse.
- **The "Welcome Chef" poster** on the maker rail — same problem, deferred
  by the owner.

## [M32] — A door somebody can actually open — 2026-08-12

An approved HomeKrafter could not sign in. Approval minted an account
with no credential and emailed a set-password link — and with SendGrid
and Twilio unset, that link goes to a line in the server log. The rule
that produced this ("an admin must never set a HomeKrafter's password")
was protecting a real principle by leaving every real kitchen locked out.

M32 reverses it, and keeps the substance.

### What an admin sees

- **Approval now issues a username and a short temporary password**
  (`Aa2b-Cd3e-…`, sixteen characters in four groups, drawn from an
  alphabet with no `O`/`0` or `I`/`l`/`1`) — because the thing it has to
  survive is being read down a phone to a home cook.
- **They stay on the HomeKrafter's row, under "Sign-in details", until
  they are used.** Not a one-time reveal: the onboarding call rarely
  happens the minute approval does.
- **They disappear the moment that kitchen signs in and picks their own
  password**, which is also what flips the row to "Signed in". That state
  is trustworthy precisely because it is not a flag somebody remembered
  to set — it is the absence of a credential. **The control goes with
  them**: an onboarded row offers no way to mint a password at all, so
  the one path that would hand an admin a working credential for an
  account already in use does not exist on the screen. A locked-out
  kitchen is helped with "Resend invite", which sends a link to *them*.
- **A three-way onboarding filter**, above the type filters, because
  "who have we approved but never actually got online" is the list with
  work attached and was previously unanswerable. Three states, not two:
  **No sign-in yet** (no password exists at all — nothing to read out),
  **Details issued** (a password is waiting on the row, unused), **Signed
  in**. The two-state version shipped first and was wrong in production:
  `mustChangePassword` is `false` both for somebody who arrived and chose
  a password and for somebody who was never given one, so all thirteen
  existing kitchens reported "onboarded" without a single sign-in between
  them — the list needing the most work reporting as the list needing
  none.

### What the HomeKrafter sees

Signing in with an issued password lands on `/set-password`, not the
dashboard. Saving continues straight into the portal — no second sign-in
— because the change returns a fresh token pair.

### Why this is not "an admin can log in as a kitchen"

That was **already** possible before M32: `resendInvite` hands the same
admin a working set-password link whenever delivery is stubbed. This
replaces an unaudited capability with an audited one, and adds three
things that did not exist:

- **Forced rotation, enforced server-side.** `JwtAuthGuard` answers
  403 `PASSWORD_CHANGE_REQUIRED` on every route except the change screen
  and `GET /users/me` while `mustChangePassword` is set. A rotation a
  client can skip is decoration. It costs no extra query — the guard was
  already reading that row to check suspension.
- **The admin's copy dies on arrival.** Changing the password revokes
  every existing session, including one an admin opened with it, and
  refuses a "new" password equal to the old one — which would otherwise
  clear the flag while leaving their copy working.
- **An audit row** (`seller.temp_password_issued`) that never contains
  the password, the same rule the approve row already applied to the
  invite link.

### The tradeoff, stated plainly

`User.tempPassword` stores a password **in the clear** until it is
claimed. That is the price of it being readable aloud a day later, and it
is bounded three ways: it is only ever a credential its owner has not
used, every path that sets a real password nulls it in the same statement
(change *and* the emailed reset link), and it never leaves the admin
surface. **Retire the column once SendGrid/Twilio keys exist** — with real
delivery the link is strictly better and nothing needs to be legible to a
human.

### Also

- `POST /auth/password/change` — the first authenticated password change
  the platform has had. Requires the current password even though the
  caller holds a session.
- The error filter now honours a handler's own `code`, so
  `PASSWORD_CHANGE_REQUIRED` is distinguishable from any other 403
  instead of every 403 looking alike.
- The invite link is deliberately **not** burned when a password is
  issued. An earlier draft did, on "two ways in is one too many" — wrong
  here: the link goes to the kitchen's own inbox and the password goes
  via an admin, so they are two routes to one person. Killing the link
  would break the case where their email works.

### Two more things the queue could not tell you

- **A duplicate application is marked before the click.** Approving
  somebody who already has a HomeKrafter account has failed since M19 —
  `Seller.userId` is unique — but the refusal arrived *after* the button,
  on the one screen where a click sends a real person a welcome message.
  Somebody who does not hear back and applies again is the ordinary way
  it happens. The row now names the storefront they already have and the
  Approve button is disabled. One query for the page, matched on email —
  the same key approval matches on, so the badge and the button can never
  disagree.
- **`/admin/sellers/[id]` — one HomeKrafter, whole.** The list row
  carried a name, a status and three buttons; everything needed to decide
  anything about a kitchen was spread over five screens or was nowhere.
  The name is now a link to contact details, storefront, listings (on vs
  total vs awaiting review), orders, their share of sales, payouts
  waiting, verification, sign-in details while they are still pending,
  and the application they were approved on. Money there is the kitchen's
  **line-item share**, never the order total — an order can span several
  kitchens, and crediting each with the whole thing overstates what a
  home cook earned and disagrees with what they are paid.

### The form that lets a stranger's kitchen in

Two live storefronts are named `jashanpreetsingh3105@gmail.com` and
`abhinavsharma240520@gmail.com`. `businessName` was validated as
`MinLength(1)`, and it becomes `Vendor.name` and `Seller.displayName` at
approval — it is on every product card and every order — so a browser
autofilling the wrong box put an email address on the marketplace
permanently.

- **The name, contact name and phone are checked for shape**, and the
  messages are written to be read by a home cook on a phone: "that looks
  like an email address — this is the name buyers will see", not a failed
  regex. Shape, never taste: `Abc` is a poor storefront name and a valid
  one, and which it is belongs to the admin. The phone normalises to
  E.164 through the same `libphonenumber-js` seam sign-in uses — that
  number is how an admin reads out sign-in details, so `x` in that column
  is an approved kitchen nobody can reach.
- **The city question is gone.** Two boxes asked where somebody worked
  and disagreed constantly; the area is the one that decides where the
  kitchen sits for every buyer's distance filter, so the city is derived
  from it. Outside the tricity, where nothing can derive it, it is still
  asked.
- **Five new optional questions** — Instagram, website, years making,
  orders a day, and an FSSAI number shown **only** to somebody who says
  they make food (a specialty may decide what a form asks, never what a
  HomeKrafter can reach). All of it is carried onto `VendorProfile` at
  approval rather than left in a queue row nobody reads again. The
  licence lands **unverified**: the badge has exactly one write path and
  it is an admin decision, or anybody could type fourteen digits into a
  public form and arrive verified.
- **Photos were the obvious alternative and were deliberately not
  built.** `POST /uploads` is authenticated and `/sell` is public, so
  collecting sample images would mean opening an anonymous upload route —
  a new abuse surface on the one endpoint that writes files to disk. A
  link points at work they have already published.
- Errors appear under the field, on blur rather than on the first
  keystroke, wired with `aria-invalid`/`aria-describedby`. The client
  copy of the rules is deliberately **looser** than the server's, the
  same direction the two identifier parsers keep (M17): a false positive
  costs one request, a false negative strands somebody at a dead button
  with valid details typed in.

### Tests

`server/test/e2e/temp-password.e2e-spec.ts` (20 cases) covers the whole
lifecycle: the password is never stored in the clear once claimed, never
in the audit row, every other route is refused until rotation, the
admin's copy stops working, and an already-open admin session is revoked.
Five of them pin the three onboarding states and assert the filters are
disjoint — the two-state bug was invisible to every test that only ever
looked at one seller.
`duplicate-applications.e2e-spec.ts` (6) asserts the badge and the
refusal agree on exactly the same row; `admin-seller-detail.e2e-spec.ts`
(8) pins the line-item share against a two-kitchen order, the listing
counts against both switches, and that a shopper cannot read a
HomeKrafter's phone number.
The `/sell` rules are unit-tested on both sides
(`server/test/unit/application-fields.spec.ts`,
`client/lib/sell/application-fields.spec.ts`) rather than through HTTP:
the intake carries a real `@Throttle({ limit: 5, ttl: 60_000 })`, a
public endpoint should stay throttled, and a spec with twenty cases
should not be the reason it is weakened. What has to go through the front
door — a refusal, one canonical stored shape, and the carry-over to
`VendorProfile` — is `seller-application-fields.e2e-spec.ts` (6).
`seller-onboarding.e2e-spec.ts`'s "provisions an account with no
password, by design" is rewritten rather than deleted — the reversal is
recorded where the old rule was asserted.

## [M31] — The skeleton was the wait — 2026-08-11

Sign-in and sign-up performance, planned from two exploration passes and
measured at every step. Headline, on the local production build: **a
HomeKrafter's sign-in went from ~385ms to ~90ms** to a painted dashboard.
The single biggest cause was not on the server at all, and not what the
plan predicted.

### The finding

**`loading.tsx` cost ~285ms of the wait it was displayed to cover.**
Once React has committed a Suspense fallback it throttles replacing it,
so a boundary whose content resolves in 20ms still holds the fallback for
about three hundred milliseconds. Measured, client-side navigation to a
painted `<h1>`:

| route | with the boundary | without |
|---|---|---|
| `/seller` (sign-in destination) | 385–401ms | 80–100ms |
| `/shop` | 361–365ms | — |
| `/gifts`, `/hamper`, `/collections` (never had one) | — | 46–90ms |

This is the "~265ms of genuinely idle time between chunk-load and
dashboard mount" M30 recorded as undiagnosed. It was idle: no long tasks,
no pending requests, everything downloaded by 80ms and nothing rendered
until 366ms.

**Only the two dashboard boundaries were removed**, and the line is
principled rather than convenient: `/seller` and `/admin` pages are thin
wrappers over client components, so their RSC payload is static and the
boundary covered nothing but its own throttle. `/shop`, `/search` and
`/snacks` are `async` server components that genuinely `await` data —
there the skeleton covers real server work, and removing it would turn a
slow response into a dead click. **Never put a `loading.tsx` over a route
whose page is a thin wrapper around a client component**; it is pure cost.

### Fixed — client

- **The seller dashboard fetched `/seller/dashboard` twice, serially,
  undoing M30's fix.** `SellerDashboardClient`'s effect listed `seller` in
  its dependencies; the record landing from `/seller/me` changed the
  effect's identity, so the in-flight request's answer was discarded and
  an identical one was issued after it — putting back the exact round trip
  `sellerDataReady` was built to remove. `seller` is now read through a
  ref. Same pattern fixed in `SnackOrdersClient`, and in
  `SellerReviewsClient`, which was worse: its `load` early-returned on a
  missing `vendorId`, so in real mode it could not fetch at all until
  `/seller/me` landed, for a request that is JWT-scoped and ignores it.
- **The portal nav prefetched all ten `/seller/*` routes on mount** —
  about 75 requests and 15 chunks landing ahead of the dashboard's own
  read. `prefetch={false}`; they now happen after the dashboard, not in
  front of it.
- **`/login` and `/signup` awaited an upstream API call before their first
  byte.** `getSocialConfig()` is process-cached for five minutes
  (`lib/auth/social-config.server.ts`). A failed read is deliberately not
  cached, so one blip cannot hide the buttons for five minutes.

### Fixed — server

- **argon2 ran at the library's defaults — `m=65536, t=3, p=4` — which
  nobody had chosen.** Now the OWASP argon2id reference configuration
  (`m=19456, t=2, p=1`) in one place, `server/src/auth/hashing.ts`. `p=4`
  was the worst of it: four lanes contending for one core on the
  production box. Existing hashes keep verifying at their own cost and are
  upgraded in the background on their owner's next successful sign-in
  (`AuthService.maybeRehash`, fire-and-forget). One-time codes hash
  cheaper still (`m=8192`), justified in the file: a five-minute,
  single-use, attempt-capped six-digit code is protected by its caps, not
  by its hash.
- **Every HomeKrafter sign-in and every token refresh made a second,
  serial query for the seller row.** The id now rides along on the user
  lookup that was already happening. The refresh path matters most and is
  pinned: a refreshed token that lost its `sellerId` would 403 the entire
  portal fifteen minutes into a session.
- **`GET /seller/me` was two serial queries**, the second needing the
  first's `vendorId`. One `include`.
- **`GET /seller/dashboard` was ~14 queries in three forced waves** — one
  of them `laundryBooking.findMany()` over every booking ever recorded,
  summed in JS. Now ~12 aggregates in a single wave, with the UTC-day
  semantics of the pickup counters preserved exactly rather than quietly
  "corrected" to local midnight.
- **`POST /auth/otp/verify` wrote to `User` on every call**, including the
  repeat sign-ins that are the normal case for a HomeKrafter without a
  password. It now writes only when something changed.
- **Referral-code allocation made up to 15 sequential round trips** inside
  signup; it is one batched query. The insert-is-the-reservation retry
  loop is untouched — that is what actually guarantees uniqueness.
- **`connection_limit=10`** is now explicit in `DATABASE_URL`. Prisma's
  default is `num_cpus * 2 + 1`, i.e. **three** on the production box, so
  the dashboard's fan-out was executing three at a time. Config only —
  it must be set in `server/.env` on the box.

### Tests

- `server/test/unit/hashing.spec.ts` — pins both parameter sets by reading
  them back out of a real digest, and pins that a legacy digest still
  verifies and still reports `needsRehash`.
- `server/test/e2e/auth-performance.e2e-spec.ts` (9 cases) — `sellerId` in
  the token and across a refresh, `/seller/me`'s shape, the re-hash
  upgrade, the OTP no-op skip (proved with Postgres `xmin`, since `User`
  has no `updatedAt`), referral uniqueness.
- `server/test/e2e/seller-dashboard.e2e-spec.ts` (6 cases) — the numbers,
  computed by hand. **Verified against both implementations**: the spec
  was run against the pre-rewrite service and passes identically, which is
  what makes it a parity check rather than a recording of the new
  behaviour.
- `e2e/tests/login-transition.spec.ts` gains a case asserting
  `/seller/dashboard` is requested exactly once while `/seller/me` is held
  600ms — confirmed to fail against the old dependency array.
- `e2e/login-timing-dom.mjs` reports a second marker (`stats`, the first
  StatCard) alongside the heading, so "content painted" and "name arrived"
  stop being one number, and takes `LOGIN_TIMING_BASE` so the same script
  measures production.

### Not done, deliberately

- **The seller dashboard still waits for `/seller/me` to paint its
  heading.** Measured: the record lands at ~60ms and the figures at ~90ms,
  so the gate costs nothing. Un-gating it would have added a skeleton
  heading and an a11y surface for no win.
- **The 58KB of `lib/data` fixtures in the shared bundle stay.** Removing
  them means `AuthContext`'s two real-mode fallback branches return
  `undefined` instead of a fixture — an auth behaviour change, in exactly
  the code M17 warns about, for ~15KB compressed.
- **A middleware exemption for signed-out `/seller` prefetches was written
  and reverted.** Next strips its own routing headers before middleware
  runs, so the check matched nothing and only looked like it worked. The
  reasoning is left in `middleware.ts` so nobody writes it again.
- **`otp/request` still awaits the provider send.** Both providers are
  stubs in production, so it costs nothing today; the note says what to do
  when real keys land.

## [M30] — The states nobody seeded — 2026-08-11

Two defects reported from live use, both in states the QA instrument had
never photographed. Planned by one session, implemented by a second
(Opus) against a written brief, reviewed and verified by the first —
`e2e/` is fully green (199/199) at the end of it, which it had not been
since the morning's error-copy fix landed.

### Fixed — the two reports

- **`/seller/menu` crushed itself the moment a snack was rejected.**
  `SnackMenuRow`'s moderation note claims `flex-basis: 100%`, but the row
  only wrapped below 560px — above that the note joined the single flex
  line and squeezed the name column to nothing: the name painted over the
  price, the meta line wrapped one word per row. `MealPlanRow` (the file
  it was copied from) had the wrap; the copy dropped it. The row now
  wraps at every width and the note indents to the text column, matching
  the reference exactly.
- **The header search rendered a 0px-wide input for every role, at every
  width from 1190 to 1920 — and a signed-in HomeKrafter's cart icon sat
  59px past the right edge of a 1280px screen,** unreachable under the
  global `overflow-x: hidden`. Root cause is an arithmetic error M21
  wrote into `CLAUDE.md`: it recorded the container padding as 20px when
  it is 44px a side, declared a fit the row never had, and
  `.searchPill`'s `flex: 0 1 auto; min-width: 0` (a floor of zero, growth
  of none) let the search field absorb the entire shortfall silently.
  Capacity is fixed — `.container` caps the row at 1180px on any monitor
  — so no breakpoint move can fix it and nothing was removed to pay for
  it. Instead: the mode-switch chip went icon-only (147→38px, tooltip +
  aria-label + the drawer's labelled row keep it discoverable), the three
  gaps tightened (nav 16→12, actions 12→8, row 34→26), and **the search
  expands on focus** — a `.searchSlot` wrapper holds a 38px place in the
  flex line while the form overlays the nav at 420px (`:focus-within`;
  Escape or blur closes; the magnifier is now a real `<label>` so
  clicking it focuses the field with no JavaScript). Neighbours provably
  do not move when it opens. Pinned by `e2e/tests/header-capacity.spec.ts`
  (39 cases), and the wrong M21 paragraph in `CLAUDE.md` is corrected.

### Fixed — found while looking

- **Two more terracotta-on-tint pills failed AA** (3.77:1): the pickup
  queue's "Cancelled" and the listings' "Out of stock" — the 08-10 sweep
  fixed the same defect in `OrderStatusPill` and the admin `StatusPill`
  and missed these siblings. Both now use `--hk-terracotta-text`. The
  icon-tile uses in `TransactionRow`/`PayoutRow` were checked and left:
  non-text contrast, 3:1, passes.
- **`error-paths.spec.ts` was pinning the incident copy.** The morning
  commit `c11b56e` deliberately replaced "Can't reach Homekrafted…
  check your connection" (wrong party blamed) with the classified pair —
  "Something on our end isn't responding… us, not you" versus "You appear
  to be offline" — but never updated the spec, so 4 cases had been red
  since 10:15 asserting the deleted sentence. The spec now pins both
  classified sentences from both sides (each message's presence, the
  wrong message's absence); the raw-network-text guard is unchanged.

### Fixed — "logging in is taking a long time"

Measured before touching anything (`e2e/login-timing.mjs` +
`e2e/login-timing-dom.mjs`, production build): consumer sign-in is 62ms
click-to-dashboard and was left alone. The seller side had one real lie
and three real drags:

- **Every seller sign-in could flash the "Sign in as a HomeKrafter" wall**
  (3 of 8 logins locally; a full round trip long in production).
  `SellerShell` gated on `!seller`, and `seller` arrives from
  `GET /seller/me` — so "the record hasn't answered yet" rendered the same
  as "you are not a HomeKrafter". `AuthContext` now exposes
  `sellerResolving`; the shell renders instantly with a skeleton pill for
  the kitchen name (never a fixture — M17), and the wall is reserved for
  an *answered* no. `login-transition.spec.ts` holds `/seller/me` for
  600ms to force the race and asserts the wall never appears — and that
  the skeleton never reads "undefined" or another kitchen's name.
- **Eleven portal screens serialized their data fetch behind
  `/seller/me`** although every real-mode `/seller/*` read is JWT-scoped
  and ignores the record (`sellerDataReady`; mock mode still requires it —
  its branches genuinely filter on `vendorId`). Two screens stay gated on
  purpose: `getSellerListings`/`getSellerOrders` key a cache on
  `vendorId`. Local numbers don't move (the record answers in 5ms here);
  production, where that hop is a full round trip, is what this buys.
- **The portal bundle downloaded inside the critical path** (~310ms
  measured) — the sign-in screen now `router.prefetch`es `/account` and
  `/seller` while the password is still being typed.
- **The form un-busied between the auth response and the navigation
  painting** — a visible flicker and a real double-submit window on slow
  connections. It now stays busy until the new route paints.

Honest ledger: local click-to-dashboard is ~379ms before and after — the
first measurement's 850ms was mostly the harness's own selector
resolution, and ~265ms of genuinely idle time between chunk-load and
dashboard mount remains undiagnosed (needs a Chrome profile, not more
request logging). What users get is the wall-flash gone everywhere and
the round-trip/bundle costs off the critical path where they are
expensive — on the real network.

### The instrument, made honest about what it cannot see

Both reported defects lived in states no seed produces, which is why 87
routes × 4 roles × 2 viewports of sweeping never saw either. Three fixes
to the instrument itself:

- **One seeded listing is now deliberately not `active`**: Anjali's menu
  carries a rejected snack with a verbatim admin note (`sk-qa-rejected`,
  `server/prisma/seed.ts`), so the screen that shows a HomeKrafter why
  something is off the site is permanently on camera. Every other row
  keeps its explicit `active` — the CLAUDE.md rule stands.
- **`sweep.mjs` now flags `LOGINWALL`**: it had printed `ok` for
  `/seller/menu` while photographing the portal sign-in wall (storage
  states die when `hk_qa` is reseeded) — a 200 with one `h1` and no axe
  violations is a perfectly healthy page. Narrow heuristic (h1 starting
  "Sign in", non-anon roles only).
- **The sweep's OVERFLOW flag can never see this bug class**: the global
  `overflow-x: hidden` keeps `scrollWidth` at the viewport while controls
  sit unreachable past the edge. `header-capacity.spec.ts` therefore
  asserts per-child geometry, not page overflow — the note in that file
  says why.

## [M29] — The phone stopped being the second-class viewport — 2026-08-10

Planned against the whole tree at 390px (`docs/M29-MOBILE-PLAN.md`) and
implemented from the top of the list. The headline finding was that mobile
is in *better* shape than the raw numbers suggested — 105 of 193 CSS
modules have no media query, but most of those are components that don't
need one, and the consumer buy path had already been worked. What remained
was narrow, specific, and mostly invisible from a desktop browser.

### Fixed — five defects, four of which no screenshot would show you

- **Every form on the site zoomed an iPhone, permanently.** iOS Safari
  zooms the page when a focused `input`/`select`/`textarea` is under 16px
  and does not zoom back out. All **36 text controls across 34 modules**
  were 12.5–14.5px: the login field at the start of a session, the
  checkout address, the wallet top-up amount, the whole seller portal. One
  global rule in `styles/globals.css` fixes the class. It is `!important`
  because module *class* selectors beat any element selector that file can
  write, and it only ever raises a value — verified beforehand that nothing
  in the tree sets a control at or above 16px. Not fixed with
  `maximum-scale=1`, which stops the zoom by disabling pinch-zoom for
  everybody.
- ~~The home page showed one product per row.~~ **This was a false
  finding, and it is left here rather than deleted because of how it
  passed review.** `.featuredGrid` really was
  `repeat(auto-fill, minmax(210px, 1fr))`, which really does need 436px for
  a second column against a 358px content width — the exact arithmetic
  behind the real fix in `ShopClient.module.css`. Every part of it checked
  out at source level, so it was reported as the milestone's headline
  defect and "fixed". What nobody checked was whether anything renders it:
  `app/page.tsx` is that stylesheet's only importer and stopped referencing
  the class in M20. The live home page has no product grid at all, which a
  browser at 390px showed in about ten seconds after deploy. The dead rule
  (and `.servicesGrid`, dead since the same milestone) is now deleted, with
  the reasoning left in the file. **Dead CSS reads exactly like live CSS**,
  so a defect found by reading a stylesheet is a hypothesis until a
  rendered page confirms it.
- **`ReelViewer` claimed `aria-modal="true"` and honoured only the scroll
  lock**, from the day it shipped. No focus moved in, Tab walked out into
  the home page behind a full-screen video player, and closing it dropped
  the keyboard user at the top of the document. It also exposed a **latent
  bug in the M16 focus selector**: `:not([tabindex="-1"])` qualified only
  its last clause, so a `tabindex="-1"` *button* still matched
  `button:not([disabled])` and was returned as focusable. Measured: the
  trap compared against the scrim's click-to-close button, which focus can
  never land on, so Shift+Tab escaped after four presses. `MobileDrawer`
  and `LocationPrompt` carried the same hole and only got away with it
  because neither contains such a button.
- **The account and admin nav strips never got M28's fixes.** Ten and
  thirteen destinations, about four visible at 390px, no edge fades saying
  the strip scrolls, and `AccountShell` was also missing the
  `align-items: stretch` override both siblings carry with a comment
  explaining the content-clipping bug it fixes.
- **`/account/notifications` hid the WhatsApp column.** A `min-width: 400px`
  matrix inside an `overflow-x: auto` wrapper scrolled ~42px sideways with
  no affordance, on the screen where a buyer turns order updates on.
  Channel columns are now 44px (the touch floor — the columns shrank, the
  targets did not) and the `min-width` is gone.

Also: `/checkout` rendered **no `h1` at all** for a signed-in buyer with an
empty cart — its title was a `<p>` styled as a heading, and the signed-out
variant's own `h1` hid it. Found by the sweep's `h1x0` flag. Plus two touch
targets raised to 44px (the drawer's close button, `/shop`'s pagination),
and a comment in `SubscriptionsListClient.module.css` that had pointed at
"the media query at the end" of a file that has never had one.

### Fixed — the mobile portal nav, and a wrong diagnosis

`TODOS.md` carried this as blocked with three measured findings. Two stood.
The third — "something resets `scrollLeft` to 0 within 500ms, suspect App
Router scroll restoration" — **was not reproducible**: setting
`scrollLeft = 739` on `/seller/payouts` clamped to the strip's maximum of
726 and was still 726 twelve hundred milliseconds later, with no `scroll`
event in between. The cause was that finding's own second hypothesis, a
late mount: `SellerShell` gates its body behind an async HomeKrafter
resolve, so the nav does not exist on the first effect pass and `pathname`
never changes afterwards. `lib/useScrollActiveIntoView.ts` therefore takes
a **callback ref** — attaching the node is what schedules the work — and
carries no watchdog, which the original plan for this item called for and
which would have been permanent code defending against nothing.

The asymmetry is the part worth remembering: with a plain `useRef` the
account and admin strips scrolled correctly on every route while the seller
strip sat at 0 on all of them. A fix verified on one portal would have
looked complete.

### Changed — three recipes that existed in two or three copies

- **`lib/focus-trap.ts`** (new) holds `FOCUSABLE` and `trapTab`.
  `MobileDrawer` and `LocationPrompt` each had a private copy of the
  selector and the wrap arithmetic; `ReelViewer` had neither.
  `lib/focus-trap.spec.ts` now fails the build on a fourth copy *or* on any
  `aria-modal` component that doesn't import the module — verified red
  against the pre-M29 `ReelViewer`, which it named exactly.
- **`.hk-strip-fade`** in `styles/globals.css` holds the M28 edge-fade
  recipe (gradients over `background-attachment: local`, momentum scroll,
  scrollbar suppression), previously written out inside
  `SellerShell.module.css`. It carries its own `max-width: 780px` guard,
  because all three shells are a vertical sidebar above that width and a
  CSS Module cannot `composes` a global class.
- **Five breakpoint rails named** — 420 · 560 · 640 · 780 · 900, in
  `CLAUDE.md`, as convention for new code. There are 27 distinct
  `max-width` values in the tree; that tail is untidy rather than wrong,
  so it folds to the nearest rail **only when a file is already open for a
  real defect**. A standalone 193-file normalisation diff would be
  unreviewable and buy nobody anything.

### Added — tests, because four of these five were invisible

- `e2e/sweep.mjs` gains an **`inputzoom`** flag (mobile viewport only —
  printing it at 1280, where nothing zooms, would train people to ignore
  the column). It covers all 87 routes, which is what catches the 35th
  module rather than the 34 that exist today.
- `e2e/tests/presentation.spec.ts` gains the same check as a fast gate over
  the existing eight `PUBLIC_ROUTES` — **no routes added**, so the CI cost
  is one more pass over pages it already visits.
- `e2e/tests/portal-nav.spec.ts` (new) — 10 cases across all three portals.
- `e2e/tests/focus-traps.spec.ts` gains the reel viewer, including a case
  for the specific trap the split effect creates: moving between reels must
  not run the focus-restore cleanup.
- `client/lib/focus-trap.spec.ts` (new) — the duplication guard above.

Verified: 193 client unit tests, **163 browser tests**, a clean production
build, and both sweeps (87 routes × 4 roles, mobile and desktop) with **one
flagged row in each — `/laundry` 404, which is correct**: zero overflow,
zero axe violations, zero `inputzoom`, zero undersized targets. Then
verified again against the deployed site at 390px, which is what caught the
false finding above — every login input measured 16px, every buy-path route
measured zero horizontal overflow, and the home page turned out to have no
product grid to fix.

## [M28] — The site stopped sounding like everybody else — 2026-08-09

A brand and UX review of the public pages found copy that could have sat
on any startup's homepage, on a product whose entire argument is that it
is not interchangeable. Most of this milestone is words. Three of the
findings turned out to be defects rather than taste.

### Fixed — three claims that were wrong, not just off-brand

- **"200+ home chefs · 0 preservatives · 48 hr freshly made"** — a stat
  strip in the hero. Nobody can substantiate the first figure, and the
  third contradicted the announcement bar's "cooked this morning" two
  rows above it. Removed entirely, along with `trustStats` and its API
  getter; the hero's own sentences carry the page. An unverifiable number
  is worse than no number on a site asking you to trust a stranger's
  kitchen.
- **Ten kitchens shared one face.** Every vendor in both the mock data
  and the Postgres seed pointed `avatarSrc` at `/images/vendors/avatar.jpg`
  and `bannerSrc` at `banner.jpg` — two files, all ten storefronts. Both
  fields are now unset, so `ImageSlot` falls back to the per-vendor
  labelled placeholder and no two cards are identical. **Real
  photographs are an owner asset** and remain outstanding; dropping files
  under `public/images/vendors/` and setting the field is then a pure
  data change.
- **The `/about` team rendered the text "founder.jpg".** Reported as
  broken images; nothing was broken. `ImageSlot` prints its `label`
  inside the placeholder, and the label was a filename. It is now the
  person's name, with an optional `photoSrc` for when real photos exist.

Also: "Handkrafted" in the hero CTA and an occasions heading, against
"Handcrafted" everywhere else — standardised. And `/about` still
advertised handicrafts as "coming soon", two milestones after `/gifts`
shipped with them.

### Changed — copy that says what actually happens

`lib/data/about.ts` had carried the old marketing site's words verbatim,
deliberately, so the brand voice would survive the move. That voice was
the finding: "A Revolution in Home-Cooked Goodness", "more than just a
food delivery platform. We are a movement", "Experience the difference".

Rewritten around one rule, now recorded in the file: **a sentence that
would still be true if you swapped "homemade food" for "enterprise
software" is the wrong sentence.** The hero leads with "Someone's
kitchen. Not a cloud kitchen." and owns the wait rather than hiding it.

Team titles lost their ranks — "Chief Research Analyst" on a team of
eight is the org chart of a company that does not exist. They were *not*
replaced with invented duties: the review suggested "Runs the kitchens",
"Handles deliveries", and nobody here knows which of these named real
people does what. Same domain, no rank, with a note asking for the real
one-liners.

### Changed — "Backed by" moved to `/about`

It closed the home page directly beneath "Meet the Hands Behind the
Flavours", making three incubator marks the last thing a visitor read
after the makers. Borrowed credibility should not be the closing argument
on a page about the people cooking. Both editing rules moved with it
intact — never alter a mark, always keep the `detail` sentence — as did
the standing warning that **none of the three relationships is confirmed
in writing**.

### Added — kitchen-diary copy (`lib/kitchen-copy.ts`)

Loading states and the buyer's order stepper now sound like the product.
Two constraints shaped it:

- **Nothing is random.** A `Math.random()` line renders differently on
  the server and in the browser, which is React #418 — the same hydration
  failure M12 hit. `kitchenLoading(key)` hashes a stable surface key, so
  a screen shows one line consistently while screens differ from each
  other. Pinned in `kitchen-copy.spec.ts`.
- **Every stage must be true of a candle as well as a curry.** The same
  pipeline carries food and craft (M20), so the suggested "On the stove
  now" is wrong for half the catalogue. "Being made now" survives the
  difference. Also spec'd.

`OrderConfirmation` now derives its stepper from `getOrderStatusSteps`
instead of holding a second hardcoded copy of the five labels — which
also makes it honest about a `pending-payment` order rather than showing
a tick it has not earned. **The admin panel is deliberately excluded**:
an operator is usually on those screens because something needs deciding,
and "letting the dough rest…" over a queue somebody's income is stuck in
reads as a product not taking the job seriously.

### Changed — motion slowed

`--hk-dur` `.28s` → `.36s`, the second documented override in
`tokens.extend.css` (`tokens.css` stays untouched and stays law).
`--hk-ease` was left alone — it is already a decelerating curve with no
overshoot. Ten hardcoded `0.15s`/`120ms`/`140ms`/`160ms` transitions now
read the tokens, so the tempo is settable in one place. The upload
progress bar keeps `120ms linear` and says why: a meter reports bytes,
and easing it makes the fill lag the transfer.

### Fixed — the sweep was passing pages it could not see

Running the visual gate over these changes turned up two faults in the
instrument itself, both the same shape as M26's "browser layer reported
0 failed while running almost nothing".

- **A rendered error boundary is not always an error status.** Eleven
  routes came back showing "This page didn't load"; the ones that 500'd
  were flagged, but a Next error boundary can render on a **200** —
  `/shop` did — so the sweep printed `ok` next to a broken page. New
  `ERRBOUNDARY` flag.
- **`unlabelledInputs` reported twelve phantom findings** across the
  seller editors, every one the deliberately `aria-hidden`,
  `tabIndex={-1}` file input that `ImageUpload` keeps beside a named
  `role="button"` zone — the arrangement that *fixes* a real
  nested-interactive violation. axe reports no `label` violation on any
  of those routes; the probe simply didn't skip `aria-hidden` subtrees.
  It was also collected and never printed, so it was invisible noise.
  Both fixed.

And the documented setup itself was wrong: `server/.env` carries
`THROTTLE_LIMIT=20` against a code default of 120, so 174 back-to-back
page-visits trip the limiter and the pages render error boundaries
instead of content. Two full runs were discarded before this was found.
`docs/TESTS.md` now says to raise it.

**Clean run after all three:** 174 page-visits, 0 contrast failures, 0
broken images, 0 dead links, 0 horizontal overflow, 0 unlabelled inputs,
every page exactly one `h1`. The only flag left is `/laundry` 404ing,
which is correct — withdrawn in M19.

### Fixed — a snack could never go live

Reported as "it is in review, but nowhere in the admin dashboard". It was
worse than a missing screen.

M22 put the catalogue review gate on three tables — `Product`, `Snack` and
`MealPlan`. All three default to `pending`, all three are filtered out of
buyer-facing queries by `PUBLICLY_LISTED`. **The admin half was built for
`Product` alone.** The queue read `prisma.product`; the only moderation
endpoint was `PATCH /admin/catalog/products/:id/moderate`. So a snack or a
meal plan created after M22 sat pending forever: no screen listed it, no
endpoint could approve it, and the dashboard SLA card reported the queue
clear because it counted products. The maker was correctly told "waiting
for approval" and nobody on the platform could act on it. The only remedy
was a manual database write.

M22's own e2e proved a new snack stays off the public menu until approved.
Nothing checked it could ever *be* approved — the gate was tested from one
side.

Now: `GET /admin/catalog/queue` returns everything awaiting review across
all three kinds, oldest first; `PATCH …/snacks/:id/moderate` and
`…/meal-plans/:id/moderate` take the decision, with M22's rules intact
(reason required on a refusal, stored verbatim, audited, and the maker
told on every channel their `account` preferences allow). A panel on
`/admin/catalog` works the two kinds that have no tab of their own —
products keep theirs — and hides itself when the queue is clear.

The action-to-status mapping is now shared by all three
(`moderationDecision`), because three copies of "which action means which
status" is how one table comes to treat `takedown` differently from
another, visible only as a listing that quietly stayed up.

Two smaller faults fell out of it. The dashboard's "Oldest listing
waiting" card linked to `/admin/catalog/reviews` — the *customer review*
screen — so it sent an operator to the wrong queue. The M27 plan named
that route for this link too, so the mistake was written down before it was
coded. And the moderation notification told
every maker to "edit the listing in your Listings tab", which sends the
owner of a snack to a screen it is not on.

### Changed — the phone nav no longer ends mid-word

The HomeKrafter portal has ten destinations and about four fit at 390px.
The strip scrolled, but nothing said so: the fifth item was cut off
mid-word against a hard edge. It now carries edge fades painted with
`background-attachment: local`, so the hint appears and disappears with
the scroll position and costs no JS.

Auto-scrolling the active item into view was attempted and **is not in the
tree** — it provably did not work, and `TODOS.md` records all three
findings, including that `offsetLeft` measures from `BODY` here because the
nav sets no `position`, and that `scroll-snap` was re-snapping the strip
back to the first item.

### Fixed — the last sweep finding, by deletion

`/gallery` reported a `nested-interactive`: `ProductCard`'s `onCardClick`
prop turns the card into a `role="button"` div that still contains the
wishlist and add buttons. M22 fixed every *real* surface by giving it an
`href` and the stretched-link treatment, but kept the handler variant
alive for callers without a URL — and its only caller left in the entire
codebase was the gallery's own demo swatch.

So the prop is gone rather than worked around. A `ProductCard` with no
destination is simply not clickable now, and the gallery demos the card
with a real `href`, which is the only clickable shape it has. A component
API whose sole consumer is its own demo page is not an API; keeping it
would have left the shape available to the next grid that needed a card.

Verifying that turned up **a third instrument fault of the same family**.
Two sweep fixtures are cuids, and a cuid is regenerated by every reseed —
so after a `dropdb`, `/admin/corporate/<id>` rendered the admin "No such
record" card on a **200**, with one `h1` and no axe violations, and the
sweep printed `ok` for a page it had never opened. New `NOTFOUND` flag,
matched against the three `not-found.tsx` titles rather than by resolving
the ids live, so it catches any fixture drift and not just the two already
known to rot. `/laundry` trips it and is right to — it is withdrawn, and
already carried `HTTP404`.

### Fixed — `/sell` told every applicant that onboarding hadn't launched

Reported as "seller onboarding is not working". Walking it end to end in a
browser — apply, approve in the admin queue, open the invite link, set a
password, sign in — **every step worked**, and the new HomeKrafter landed
in their own portal under their own name.

What was broken was the page. Step four of "How it works" read *"Your
storefront opens once HomeKrafter onboarding launches."* That was true when
written and false from M9 on: the form has posted to a real endpoint since
then, M12 made an approved application a full HomeKrafter with every portal
module, and M17/M21 gave them two ways to sign in. It was live on
production, on the one page where a maker is being asked to join.

Nothing detected it, and nothing could have: the sentence is grammatical,
it renders, it passes axe and it passes the sweep. So the four steps are
now pinned by `lib/data/sell-copy.spec.ts`, which fails on any step
claiming the product is still coming. Two smaller lies went with it — step
three promised a "packaging + photography guide" nobody has written, and
step two promised "a short call" no mechanism arranges.

Also fixed: the confirmation screen ran the business name into the next
word ("for Test Kitchen QAand it's now under review") — JSX drops
whitespace between an element and a line break, and the branch three lines
above already used the `{" "}` fix, so one screen disagreed with itself.
And `docs/TESTING.md` still told testers to sign in on "the Phone tab",
which M25 removed, with no mention of the invite link at all.

**Clean run:** 174 page-visits, 0 axe violations of any rule, 0 overflow,
0 broken images, 0 dead links, 0 unlabelled inputs, 0 undersized targets,
every page exactly one `h1`. The only console errors left are an anon
visit to `/checkout` getting a 401 and `/laundry` getting a 404, both
correct.

### Fixed — a unit test that was green for about eighteen hours a day

Running the server suite after the seed edit turned up a failure that had
nothing to do with it. `availability.spec.ts` asserted that the blackout
query's lower bound was `<= Date.now()`.

Blackouts are `@db.Date` rows written at UTC midnight, so `startOfToday()`
correctly builds UTC midnight from the *local* calendar date — which is
**ahead of now** for the first UTC-offset hours of any day east of
Greenwich. At 00:43 IST the bound is 05:30 IST, and the assertion fails.
It passed on a UTC CI runner and failed on the developer's own machine
overnight.

The code was right; the test was wrong, and also too weak in the other
direction — a bound of last January would have satisfied it. It now
asserts the boundary itself: `gte` is UTC midnight of today's local date,
a row stored for today is included, yesterday's is not. Verified green
across UTC, Kolkata, Kiritimati, Midway and New York, and the old
assertion verified red under the two eastern zones.

### Not done, and why

- **Palette, texture and a handwritten typeface.** The review asked for
  turmeric/terracotta/kitchen-cloth warmth, paper texture on cards and a
  handwritten headline face. All three contradict standing design law —
  `tokens.css` is a verbatim copy of the handoff contract, and
  "white-first, warmth is accent-only, never reintroduce beige/cream
  fills" is explicit in `CLAUDE.md`. This is a design-system decision, not
  a styling task; it needs the owner, and it wants the handoff updated
  rather than overridden.
- **The rotating live-activity ticker.** "Anjali started her thokku
  tempering at 6:40 AM today" is exactly right in voice and would be a
  fabricated event — there is no activity data, and no real HomeKrafters
  yet. It becomes buildable from real order and listing rows once there
  are some.
- **A checkout prep-stage timeline replacing a delivery countdown.**
  There is no countdown in checkout; the review was written from the
  marketing pages and assumed one. The order stepper *is* the timeline,
  and it got the diary copy. No urgency UI exists anywhere in the shopper
  flow — that acceptance item was already met.
- **Images fading in on load.** Needs client state in `ImageSlot`, which
  is a server component used on nearly every route.

## [M27] — Two account takeovers, a money button that lied, and the cloud storage seam — 2026-08-09

Started as "fix what the production audit found". The review before the
build found two things the audit had not, and both were worse than
anything on the list.

### Fixed — social sign-in handed out sessions for a posted email address

`POST /auth/social/:provider` never verified a Google or Apple id-token.
It read `email` off the request body and issued a session for whatever
account matched — including the admin. Confirmed live, twice: once by the
2026-08-06 audit and again on 2026-08-09 immediately before the fix.

`SocialTokenVerifier` now verifies against the provider's published keys
before anything is looked up. Details that are load-bearing rather than
incidental:

- **One JWKS key set per provider, built once.** Constructed per request,
  `jose`'s ten-minute cache never survives to be used — every sign-in
  would hit Google, and Google throttling us would become a total sign-in
  outage.
- **Audience is a list.** `server/` is shared with the native apps and
  Google issues a client id per platform. A single-string audience passes
  every test written on the web id and fails closed on the first mobile
  build.
- **An unknown key id answers 503, not 401.** It is what a forgery with a
  made-up `kid` looks like *and* what a legitimate token looks like mid
  key-rotation. The two are indistinguishable, so the tie goes to the real
  user: 503 says "try again" and the next attempt works.
- **`providerAccountId` and `email` are deleted from the DTO**, not
  ignored. With `forbidNonWhitelisted` the old takeover body is now a
  structural 400 — an ignored field can be quietly re-read by a later
  change; a rejected one cannot.

Unset client id means the provider is simply off (503, no button), so
**this closed with no keys and no accounts**.

### Fixed — and verifying the token was not enough on its own

`register` never sets `emailVerified`. So an attacker could register
`victim@gmail.com` with a password of their choosing and wait: the
victim's first genuine Google sign-in was link-by-email'd straight into
the attacker's account, with the attacker's password still on it.

Auto-linking now requires an already-verified account. Otherwise the
sign-in **seizes** it — every refresh token revoked, `passwordHash`
nulled, address stamped verified, because the provider has just proved who
owns it. Admins are refused outright, matching `verifyOtp`'s refusal of the
OTP test-code bypass.

### Fixed — the admin status override would have told buyers they were refunded

M26 deferred this control as "a feature, not a repair". Reviewing the
endpoint before building the UI found why that was lucky: `overrideStatus`
writes a status and messages the buyer, and does nothing else. The real
cancel path refunds the wallet, restocks every line, reverses the cashback
placement credited and stamps `cancelledAt`, in one transaction. An admin
choosing "cancelled" would have sent a cancellation notice against no
money at all.

`cancelled` and `returned` are now refused server-side — not merely absent
from the dropdown, because the endpoint is reachable with curl — with a
message naming the path that does move money. Three more on the same
method: a no-op guard (re-selecting the current status notified the buyer
again), `deliveredAt` stamped once (re-applying `delivered` silently
restarted the seven-day return window), and `expectedStatus` making it a
compare-and-set (two admins both wrote, last one winning silently). The
audit row records what it changed *from*, which is the question a dispute
actually asks.

The control itself shipped: an inline two-step confirm following
`ProductModerationRow`, stating in as many words that no money moves.

### Fixed — Sentry would have installed cleanly and reported nothing

`AllExceptionsFilter` is a global `@Catch()`, so it terminates every error
before `@sentry/nestjs`'s own filter runs. Without
`@SentryExceptionCaptured()` on it, Sentry boots, accepts the DSN, passes
a `beforeSend` unit test and stays silent forever — a failure you discover
the week you need it. `test/unit/sentry-capture.spec.ts` fails if the
decorator is removed.

The scrub is a privacy control, not tidiness: while Twilio and SendGrid
are stubs this server writes **working OTP codes to its own log**, and
Sentry's defaults collect console output as breadcrumbs. So: 5xx only, no
request bodies, no headers or cookies, no breadcrumbs, and email / phone /
bare-code redaction. Boot logs whether it armed, because a quiet error
reporter looks exactly like an application with no errors.

### Added — Google Cloud Storage behind the existing driver seam

`STORAGE_DRIVER=gcs` switches new uploads to a bucket; local disk stays the
default and old relative URLs keep resolving from nginx indefinitely. Three
decisions worth keeping:

- **`application`-purpose uploads never reach the public bucket.** That
  purpose carries FSSAI licences and identity documents. A
  `PurposeRoutingDriver` keeps them on local disk, so `GcsDriver` needs no
  idea what an FSSAI licence is and `UploadsService` needs no idea there is
  more than one backend.
- **`ImageSlot.isUpload` is structural** — `/uploads/` or any absolute URL
  — rather than compared against a `NEXT_PUBLIC_*` build-time inline. That
  variant would have thrown `Invalid src prop` on every page with a
  HomeKrafter photo the first time somebody deployed without it set.
- **`scripts/sync-uploads-to-cloud.mjs`** copies the archive and rewrites
  the stored URLs across all ten columns that can hold one (including
  `LaundryBooking.photos`, the `String[]` that would have been missed). It
  refuses to report success while any row still points at the old prefix,
  because deleting the local archive early is unrecoverable.

### Added — `/admin/audit`

`GET /admin/audit` has recorded every admin mutation since M8 with no
screen in front of it, while `docs/PRODUCTION-AUDIT.md` listed an audit log
among the panel's features. Now true. Its filters are exactly what the
endpoint supports — action and date filters were cut rather than faked in
the browser over one page of fifty, which would have lied on the one screen
whose whole job is being complete.

### Added — moderation SLA on the dashboard

The count said a queue existed; nothing said how long somebody had been in
it. Two cards above the KPI grid, each linking to the queue that clears it,
with an explicit all-clear instead of "0 days".

### Fixed — smaller things

- Approve/Reject had no busy state, and Reject fired immediately: one
  misclick permanently rejected a real applicant. Both now guarded.
- Wallet top-up had no in-flight state across an `await` that spans the
  whole payment-widget session. "Waiting for payment…", amount controls
  disabled, reset in a `finally`.
- The corporate enquiry detail was the admin dead-end M26-015 missed;
  three screens kept a bare `Loading…`; the quote-line grid never stacked
  on a phone.
- `UPLOAD_MAX_BYTES` documented 5 MB in `.env.example` while the code used
  12 MB.
- 503 and 502 responses were labelled `INTERNAL_ERROR`.

### Not done, deliberately

Commission collection, cohort analytics, refund-to-card, payout execution
and stored image variants remain owner decisions or backlog. The take-rate
**decision** now carries a date rather than a number.

## [M26] — The QA sweep, and the test layer that had stopped running — 2026-08-08 (in progress)

`docs/M26-QA-PLAN.md` is the plan for a full-site sweep: every route, every
role, judged with four questions. It was reviewed before it was started,
and the review found that the layer the sweep depends on had been dead for
a milestone.

### Fixed — the browser suite reported "0 failed" while running almost nothing

`e2e/tests/auth.setup.ts` is a Playwright *setup project*, and both viewport
projects declare it in `dependencies`. M25 collapsed the sign-in form to one
field; the fixture still clicked `getByRole('tab', { name: 'Email' })` and a
button named "Continue with email". There are zero `role="tab"` elements in
`client/` and the button reads "Continue" — so two of three setup steps
timed out at 30 seconds each, and every dependent test **skipped**. A skip
is not a failure, so the run printed "0 failed" and read as green.

`.github/workflows/ci.yml` could not have caught it either: it set
`JWT_SECRET`, while `server/src/config/env.validation.ts` requires
`JWT_ACCESS_SECRET`. The API never booted, and the job failed two minutes
later as a `wait-on` timeout rather than as "you did not set a secret".

- **The form's selectors now live in one place** — `e2e/fixtures/sign-in.ts`
  — instead of being copy-pasted across the setup and six blocks of
  `error-paths.spec.ts`. That duplication is why it drifted. It anchors on
  the placeholder rather than the label, because the label *relabels itself
  as you type* (`Mobile number or email` → `Email address`), and it throws a
  named diagnosis instead of timing out.
- **Before:** 2 failed, 30.4 s, everything downstream skipped.
  **After:** 129 passed, 22.8 s.

### Fixed — a filter helper used the instant check its own README warns about

`openFilters` in `audit-regressions.spec.ts` probed with `isVisible()`,
which answers false on a page still hydrating. The click never happened and
the failure surfaced 30 seconds later at whichever checkbox the test wanted.
Mobile-only, because above the sidebar breakpoint the filters are always
rendered and there is no toggle to miss. Three tests.

### Added — a test for the door an approved HomeKrafter actually uses

`e2e/tests/auth-form.spec.ts`. `POST /auth/continue` answers **409** when an
account exists with `passwordHash: null`, and `auth-continue.e2e-spec.ts`
pins the server half. Nothing pinned the browser half — that the form turns
that 409 into the code step rather than "incorrect password" for a password
that never existed. Also asserts "Use a code instead" is offered *before*
any failure, not only after one.

### Fixed — a new buyer's first screen advertised a module withdrawn six milestones ago

`/account/orders` was subtitled "Marketplace orders and laundry bookings, in
one place", its empty state read "bookings made on **Laundry** will show up
here", and a Laundry filter chip sat above both. Laundry was withdrawn in
M19; `/laundry` calls `notFound()` unconditionally.

The fix is not deleting the word — somebody with six bookings still needs to
find them, which is exactly why the models were kept. All three are now
conditional on the account having a booking, so the offer is made only to
the people it is true for. The empty state also gained the third part it
owed: a way out. Ledger `M26-004`, guarded by
`e2e/tests/withdrawn-modules.spec.ts`.

### Added — `scripts/qa-up.sh` and a route inventory that cannot drift

The documented setup did not work on a cold clone: it assumed `npm install`,
never created `server/.env` (gitignored, and the API refuses to boot without
`JWT_ACCESS_SECRET`), ran one of the three catalogue seeds so `/gifts` and
`/meal-plans` came up empty and read as product defects, and left
`NEXT_PUBLIC_SITE_URL` unset so every canonical on a localhost build pointed
at production. `qa-up.sh` does all of it, parameterised (`QA_DB`,
`QA_API_PORT`, `QA_WEB_PORT`) so two sweepers can run side by side.

`scripts/route-inventory.sh --check` fails the build when `client/app` and
`docs/route-inventory.tsv` disagree. The inventory is a *coverage* file, not
a list: a clean route produces no ledger row, which is indistinguishable
from a route nobody opened, so `swept_1280` / `swept_390` columns are what
answer "what is left".

### Added — `prisma/seed-browser-orders.ts`, for the browser stack only

The admin-orders search test needs an order buried on page 2. The documented
demo dataset produces 21 rows against a page size of 25, so there is no page
2 and the test waited for a "Next" button that was correctly absent. Twenty
`HKB*` orders, idempotent, removing only its own rows — kept out of
`seed.ts`, where they would appear in every tester's order history.

### Added — `e2e/sweep.mjs`, the machine half of the sweep

Every route in `docs/route-inventory.tsv`, in every role that can reach it,
at 1280 and 390 — 172 page-visits — recording axe violations, horizontal
overflow, dead links, heading-order jumps, `h1` count, broken images,
unlabelled inputs, undersized pointer targets and console errors, with a
screenshot per visit.

It does not replace opening pages and looking at them; it is what makes
looking at them affordable. Nobody notices a 4.4:1 contrast ratio or an
h2→h4 jump across 87 routes by eye, and those are exactly the defects that
survive a visual pass. Three properties were worth the effort to get right:
it seeds `hk_location_v1` **and** the `hk_loc` cookie (setting only the
cookie leaves the location modal over every screenshot, which is how the
first run photographed the same dialog 172 times); it scrolls each page to
force lazy images before measuring, without which every below-fold image
reads as broken; and it models WCAG 2.5.8's *inline* and *spacing*
exceptions, without which one false positive per page buries the real ones.

### Fixed — an admin could refund the same order twice, and could not open it at all

Two defects on one screen, `/admin/orders/[type]/[id]`, found by opening it.

**The refund button did not use the refund endpoint.** It posted a raw
wallet credit to `POST /admin/wallet/:userId/refund` with an
operator-typed amount, no `Idempotency-Key`, and `refId` set to the order
*number* rather than its id. That path sets no `refundStatus`, so the same
order could be refunded again the next day with nothing on the screen
saying it already had been, and a retry after a timeout credited twice.
Reproduced against the running API: three calls on a ₹1,499 order took the
wallet from ₹2,749 to ₹7,246. `POST /admin/orders/:type/:id/refund` —
idempotent, audited, guarded on `refundStatus`, refuses an unpaid order —
already existed and was unused. M23 fixed this exact class on the buyer's
"Place order"; the admin path was never revisited.

The amount field is gone with it. It looked like a partial-refund control
and behaved like one, but nothing downstream knew the order had been
refunded at all. A partial adjustment is a different act with a different
reason and keeps its own screen at `/admin/wallet/[userId]`.

**The screen could not open an order older than the newest 25.** It
resolved its header — customer and HomeKrafter names, which the `Order`
table does not carry — by fetching page 1 of `GET /admin/orders` and
finding the row in the browser. Anything below the fold of that page
rendered "Order not found." for a record the API returns happily, and the
refund control lives on that screen. Same shape as `8298b4b`
(`/admin/catalog/[id]` resolving out of the *public* catalogue). New
`GET /admin/orders/:type/:id/summary`, built by the same row-builders the
list uses so the two can never disagree.

`server/test/e2e/admin-order-detail.e2e-spec.ts` covers both: red on the
parent (4 failed), green after.

### Fixed — gold as text, on every surface the a11y suite does not visit

114 axe `color-contrast` nodes across 24 page-visits. `--hk-gold` carrying
words measured **2.88:1** on the product page's maker line, 3.2:1 on the
gift-wrap label, the `/sell` section labels, the wallet and referral
eyebrows, the seller editors. `--hk-whatsapp` under white on the button
that starts every Snacks order was 3.09:1. Terracotta on tinted panels,
3.77–4.09:1.

`CLAUDE.md` has said "gold is never for text" since M1 and
`--hk-gold-text-sm` exists for exactly this — but the 2026-08-08 contrast
pass fixed the seven routes in `a11y.spec.ts`'s `PUBLIC_ROUTES` and
nothing else, which is finding M26-006 cashed out: what is not measured is
not fixed. 31 stylesheets moved to the text-safe tokens. Zero contrast
violations remain on any production route.

Three star-rating rules keep `--hk-gold` deliberately, with the reason in
the file: a filled star is a graphic (WCAG 1.4.11, 3:1, and it measures
3.2:1), the rating is stated in text beside it, and a muddied star stops
reading as a rating.

### Fixed — the photo upload could not be operated from a keyboard

`ImageUpload`'s file input sat inside its `role="button"` dropzone: two tab
stops for one control, the second announced as an unnamed file button.
42 axe nodes across 18 page-visits — every listing, menu, meal-plan,
storefront and profile editor, which is every screen where a HomeKrafter
adds the photograph their listing lives or dies by.

Worth recording for the next person: `tabIndex={-1}` plus `aria-hidden` is
**not** enough, and axe says so in as many words — "a negative tabindex on
an element inside an interactive control does not prevent assistive
technologies from focusing the element". The input has to stop being a
descendant.

### Fixed — a phone showed one product per screen

`repeat(auto-fill, minmax(200px, 1fr))` cannot fit two columns into a
358px content width, so every browse grid collapsed to one card per row: a
501px card on an 844px screen, 4864px of scrolling for six products. The
announcement strip wrapped to three lines on top of that, so with the
header there were 193px of chrome and the first product started 588px down
the opening screen.

Two-up under 640px across all eight browse grids and the loading skeleton;
the announcement strip is one swipeable line on a phone. Card 501→335px,
page 4864→2745px, first product 588→523px, no horizontal scroll at 390 or
320.

### Fixed — smaller things the sweep turned up

- **`/shop` offered filters that could only return nothing.** Facets with a
  count of zero were fully live — a tap, a page load, an empty grid. Dimmed
  and disabled now, never hidden (a zero is information, and a list that
  reshuffles as stock changes is one nobody can learn), and never disabled
  while *checked*, or the filter that emptied the grid could not be undone.
- **Six admin "not found" screens were dead ends** — one line in a centred
  card, no heading, no reason, no way onward. `/admin/orders/[type]/[id]`
  reported zero headings to a screen reader. One `NotFoundCard` now says
  what happened, why it might have, and offers the way back; the order
  detail also gained an `h1` in its success state, where the reference had
  been a `span`.
- **Six App Store / Google Play links went nowhere** — both hrefs defaulted
  to `"#"` and the promo data stored `"#"`. A missing href renders a badge
  rather than a link now: same shape, no pointer, no tab stop, "coming
  soon" in the accessible name. Shipping day is a data change.
- **`/account/notifications` still offered four Laundry switches** for a
  module withdrawn in M19 — the one screen M26-004 did not reach. Shown
  only to an account that actually has laundry notifications, on the same
  reasoning as there.
- **Header icon buttons rendered at 16px wide** despite declaring 38 —
  `width` is a suggestion inside a flex row and the search field was
  winning. Plus nav links at 23px, footer legal links at 18px, chips at 28.
- Heading-order jumps on `/storefront/[vendor]` and `/seller/reviews`; an
  unnamed support chat input; an unnamed product select on
  `/admin/collections/new`.
- **The admin order screen stopped citing an unshipped milestone.** "Status
  overrides are still M8 scope" was on the page for a feature
  `PATCH /admin/orders/:type/:id/status` has implemented and audited since
  M8. The control itself is deferred — it is a new audited write, not a
  repair — and recorded as M26-018 so it is not lost.

## [M25] — One sign-in field, and no photo leaves EXIF behind — 2026-08-08

Two things stood between this build and onboarding real chefs. Both were
in front of a HomeKrafter within their first two minutes on the site.

### Fixed — an uploaded photo published the cook's home address

`POST /uploads` stored the bytes it was given. A phone photo carries an
EXIF block, and a phone photo taken in a home kitchen carries **GPS
coordinates** in it — so a HomeKrafter's public listing image handed their
home address to anyone who ran `exiftool` on the URL. On a platform whose
sellers are individuals cooking at home, that is the most consequential
thing in this release.

`server/src/uploads/image-pipeline.ts` (sharp/libvips) now re-encodes every
accepted upload before it ever reaches the storage driver:

- **all metadata stripped**, with `.rotate()` applied *first* so the EXIF
  orientation is baked into the pixels rather than lost with the tag —
  otherwise every portrait phone photo would store sideways;
- longest edge capped at **2000px**, output always **WebP q82**. A
  straight-from-phone JPEG lands at roughly a tenth of its size;
- **decompression bombs refused** (`limitInputPixels`, ~90MP). A byte-size
  limit never caught these — the whole trick is that the file is small.

WebP rather than AVIF is a CPU decision, not a quality one: AVIF costs
seconds per image and this runs inline on a 1 vCPU box.

Storage stays **local disk on the VPS** (`STORAGE_DRIVER=local`,
`/var/lib/homekrafted/uploads`, served by nginx). `UPLOAD_MAX_BYTES` rose
5MB → **12MB**, because nothing that size is stored any more and 5MB
rejected an ordinary photo off a modern phone — which meant the *first*
thing a new HomeKrafter tried on the site failed.

### Changed — sign-in was a 2×2 grid of tabs; it is now one field

`/login` asked the visitor to classify themselves twice before typing
anything: Shopper/HomeKrafter, then Phone/Email. The role axis was the
worse of the two — a HomeKrafter who also buys is both, and the account's
own `role` decides the landing page regardless, so the question never
affected the outcome.

Now: **one box, one password, one button.** `POST /auth/continue` parses
the identifier (`identifier.util.ts`, India-default region so a bare
`9845012345` works), normalises it — E.164 for numbers, lowercase for
addresses, so one person cannot become two accounts — and decides for
itself whether this is a sign-in or a sign-up. `/signup` renders the same
screen. `RoleChoice` and `SignupClient` are gone; `register`/`login` are
untouched and still serve the native clients.

**The approved-HomeKrafter door stayed open, and is now pinned by a test.**
An account minted by approval has `passwordHash: null`, so the obvious
implementation answers "incorrect password" to every real kitchen on their
first visit. `/auth/continue` returns **409**, not 401, for that case and
the form switches to the code route — plus "Use a code instead" is always
visible, not only after a failure.

### Added — codes go to email as well as SMS, and verification is recorded

`POST /auth/otp/{request,verify}` take `{ identifier }` and pick the
channel; `{ phone }` is still accepted, because narrowing a shipped
request value breaks a client that cannot be redeployed. A successful
verify stamps `User.emailVerified` / `phoneVerified`.

Those columns are **records, not gates** — nothing checks them before
letting an account act. Delivery needs Twilio and SendGrid keys that are
still unset, so gating on an undeliverable code would block every real
sign-up. Rows predating the migration were backfilled to `true`: they had
no way to verify, and an un-satisfiable prompt is a nag with nothing
behind it.

`PhoneOtp` became `OtpChallenge` and its `phone` column reads as
`destination` — a pure Prisma rename via `@@map`/`@map`, **zero SQL**, so
that an email address is not sitting in a column called `phone` for the
next person to copy.

### Fixed on the day, by driving the deployed site

Three things that no check here could see, two of them found only because
the milestone was tested in production rather than declared done:

- **Uploaded photos rendered broken, and had since M16.** `next/image`
  resolves a local `src` against its own server; `/uploads/` is served
  only by nginx, so the optimiser fetched its own 404 page and returned
  `400`. `ImageSlot` now skips the optimiser for `/uploads/` — safe
  because the upload pipeline above already produced a capped WebP.
- **Sign-up skipped its own confirmation step.** Signing up signs you in,
  and the "already signed in" card returned early, making the code step
  unreachable. Guarded by `signed-in-short-circuit.spec.ts`.
- **The confirmation step handed out a code it could not accept.** The
  post-sign-up code was minted under a `verify` purpose while `verifyOtp`
  reads `login`, so the box rejected its own code. Purposes unified;
  pinned by an e2e that round-trips whatever code sign-up actually issues.

### Tests

+66 (`image-pipeline`, `identifier` on both sides, `auth-continue`
end-to-end, the short-circuit guard). The EXIF/GPS strip, the 409
HomeKrafter path and the code round-trip are the three worth keeping
green.

## [M21] — Production audit: browser sweep, hardening, load testing — 2026-08-06 (in progress)

The first time this build has been driven in a real browser or put under
load. `docs/PRODUCTION-AUDIT.md` item 21 and `docs/LAUNCH-READINESS.md` §5
had both named these as owed and neither had ever been scoped.

### Fixed — the contrast floor had been reviewed, never measured

`e2e/tests/a11y.spec.ts` runs axe over every public route and twelve
signed-in ones, at both viewports. It failed on all of them the first
time it ran.

- **`--hk-muted` is 3.50:1 on the canvas.** `tokens.css` documents it as
  "meta, captions" — body text — and it is used 306 times across 135
  files: every product card's maker line, every filter heading, every
  price-range label, the shop's breadcrumb and subtitle. `--hk-muted-2`
  is 4.14:1 and fails the same way. Both corrected in
  `tokens.extend.css`, which is the one place that file overrides
  `tokens.css` rather than adding to it — re-pointing 306 call sites at a
  new name would leave the failing token in place for the 307th.
- **Gold as text is 2.88–3.2:1.** `CLAUDE.md` carved out "pure decoration
  (eyebrows, view all)", which does not survive contact with the pages: an
  eyebrow labels a section, "View all" is a link, and `.maker` is the
  HomeKrafter's name on every card. The carve-out is deleted; small gold
  text takes `--hk-gold-text-sm`, itself darkened because it measured
  4.49:1 on the gold tint — one hundredth short.
- **White on the WhatsApp green is 3.09:1** on the 10px channel badge;
  terracotta on its own tint is 3.77:1, which is where "Cancelled" and
  "Returned" live in both order queues; the footer's legal row was
  4.18:1.
- **The header's wallet link had no accessible name** below the mobile
  breakpoint, where the balance is hidden and only the icon remains.

Every fix is a colour value or an `aria-label`; no layout moved.

### Fixed — two money fields took focus and showed nothing

`globals.css` rings everything on `:focus-visible`, and nine modules
override it with `outline: none` — usually correctly, because the input
is borderless inside a styled wrapper and the ring belongs on the
wrapper. `WalletClient` was the one that never put it back, so tabbing
into the box where somebody types an amount of money, and into the
auto-top-up thresholds, moved focus somewhere invisible. The tab-order
walk in `presentation.spec.ts` now asserts every stop shows a ring.

### Fixed — an unreachable server spoke browser, not English

A rejected `fetch` — API stopped, nginx down, a phone in a lift — has no
status and no error envelope, so it never reached the error handling in
`lib/api/http.ts` and propagated as a raw `TypeError`. Nineteen screens
render an error's `message` directly, so people saw "Failed to fetch" or
"Load failed" in the same red text a refused password uses: it reads as
the server rejecting what was typed, so the natural response is to edit a
form that was never wrong. It is now an `ApiError` with status `0` and
code `NETWORK_ERROR` carrying a sentence somebody can act on.

### Added — sign-in returns you to where you were sent from

The edge gates on `/seller/*` and `/admin/*`, and a session expiring
mid-request, all sent people to a login screen and threw the destination
away. They now carry `?next=`, interpreted in one place
(`lib/auth/return-to.ts`) under two rules: it must be a same-origin
relative path — an unvalidated one is an open redirect that makes our own
domain the referrer for a credential-harvesting page — and it must be
somewhere the signed-in role can actually reach, or the gate bounces them
straight back out and the round trip reads as a failed sign-in.

### Fixed — browsing lost its place the moment you opened a listing

Every filter on `/shop`, the sort and the page number lived in component
state and never touched the address bar. Sort by price, tick a category,
go to page 2, open a product, press Back: unsorted, unfiltered page 1 —
measured, not inferred. Two more followed from the same cause. A narrowed
catalogue could not be sent to anybody, because the URL said `/shop`
whatever was on screen. And `?category=`, which every category tile on the
home page links to, seeded the sidebar once and was never rewritten, so
un-ticking it left the URL still claiming the filter and a refresh
silently put it back.

`client/lib/browse-params.ts` is the encode/decode, kept pure so the
Server Component's first render and the client's rewrites read the same
rules. It parses defensively — `sort=cheapest`, `page=-3`, `minPrice=abc`
and an inverted range all resolve to the default, because the failure to
avoid is not a crash but a page that quietly filters itself to nothing.

The write is a debounced `router.replace`. `push` would make every
checkbox a history entry; `window.history.replaceState` needs no round
trip and is what Next documents for search params, and **it does not
survive Back** — the App Router restores its own `renderedSearch`, and
instrumenting it showed `popstate` firing with `location.search` already
reset to `""`. Keys the rewrite does not own are preserved: the first
click on a filter had been deleting `utm_source` off every shared link.

### Fixed — a refresh mid-payment left you staring at an empty cart

Forced with a real order: the POST reaches the server, the response is
held, the page is reloaded. The order lands and the cart is cleared with
it — which is the property that matters, because a buyer cannot re-place
what is no longer there. But the screen they come back to said only "Your
cart is empty", with nothing on it about whether ₹489 had moved. It now
says a refresh mid-payment can land you here and links to the order list,
because the state it explains outlives a toast.

**True offline is a navigation, and it is not handled.** Clicking a link
with the network off falls back to a hard load and Chrome's own error
page; there is no service worker and no offline shell. In-page actions do
speak our language — `error-paths.spec.ts` now asserts that through the
real network stack, not only through an aborted route.

### Fixed — `/about` told Google it was the home page

It hand-rolled a bare `Metadata` object with no `path`, so Next emitted
no `alternates.canonical` and the route inherited the root layout's,
which points at `/`. The only public route on the site with a wrong
canonical, and invisible on the rendered page.
`client/lib/canonical-metadata.spec.ts` now scans every route file:
metadata is built through `pageMetadata()` or the route says
`index: false`.

### Fixed — auth

- **Suspension now takes effect on the next request, not the next login.**
  `assertNotSuspended` ran only where a session *starts*, so an
  already-issued access token kept working for the rest of its 15-minute
  TTL. Confirmed against a running server: a suspended account still read
  `/wallet` and still wrote through `PATCH /users/me`. `JwtAuthGuard` now
  re-checks `User.suspended` per request, at the cost of one primary-key
  lookup on authenticated routes. A TTL cache in front of it would
  reintroduce the exact staleness being closed.

- **The OTP guess budget is per phone number, not per issued code.**
  `MAX_ATTEMPTS` counted against one `PhoneOtp` row and requesting a new
  code minted a fresh row with `attempts: 0` — five guesses, request, five
  more, indefinitely, against a six-digit space. Attempts are now summed
  across a rolling 15-minute window per number (10), and the number of
  codes one phone can be *sent* is capped too (5), which was separately
  uncapped: somebody else's phone buzzing all night on our SMS bill.

- **An unexpected error no longer describes itself to the client.**
  `AllExceptionsFilter` returned `exception.message` verbatim for any
  non-`HttpException`, so a `PrismaClientKnownRequestError` handed over
  table, column and constraint names. Kept outside production, where a
  500 you cannot read is a 500 you debug with `console.log`.

- **`GET /admin/exports/:kind` answers an unknown kind with a 400.** The
  `switch` had no `default`, so it returned `undefined` and the caller
  destructured `{ filename }` off it — a mistyped URL produced a 500
  reading "Cannot destructure property 'filename' of '(intermediate
  value)' as it is undefined", which is both bugs in one response.

### Fixed — money paths under concurrency

Five writes that were correct when walked once and wrong when walked twice
at the same time. All five are the same mistake — a read that establishes
a fact, then a write that assumes it still holds — and none is reachable
by clicking through the UI yourself, which is why all five shipped. Each
is now covered by a spec that races real in-flight requests.

- **A HomeKrafter could request the same earnings twice.** Two concurrent
  `POST /seller/payouts/request` calls both read "nothing pending" and
  both created a `pending` payout for the full balance. The
  `Idempotency-Key` header does not cover it: it de-duplicates a repeat of
  *one* request, and a double-click sends two. The request now takes a
  `FOR UPDATE` lock on the `Seller` row before reading — a lock rather
  than a partial unique index because Prisma's schema language cannot
  express `WHERE status = 'pending'`, so that index would live only in raw
  migration SQL and read as drift on every `migrate dev`.

- **Two admins could both decide one payout**, the second silently
  overwriting the first's `reference`, `decidedById` and `decidedAt` — so
  a payout settled under a real UTR could end up on record as rejected, or
  as paid under a reference nobody sent. `Payout.reference` is the only
  link to a transfer that happened outside this system, so losing that
  write loses the paper trail for real money. Both decisions now go
  through a conditional `updateMany` that puts `status: 'pending'` in the
  WHERE clause; the loser gets a 409 naming the outcome that won.

- **One order could open two payable Razorpay orders.** Every call to
  `POST /payments/razorpay/order` minted a fresh one, so a reload or a
  second tab left two live payment pages against the same `Order`. A buyer
  who paid both was charged twice and credited once — the webhook
  transitions the order on the first capture, and the second finds nothing
  to apply itself to. Now: an unlocked read catches the ordinary duplicate,
  and a genuine race is settled under a `FOR UPDATE` lock on the `Order`
  row. Minting happens *before* the transaction on purpose — the
  alternative holds a row lock across an HTTP call to Razorpay. Top-ups
  are deliberately not de-duplicated: two ₹500 top-ups are two legitimate
  top-ups and both credit.

- **A redelivered WhatsApp message created a second `SnackOrder`.** Meta's
  Cloud API retries any delivery it does not get a timely 200 for, and the
  handler had no dedup at all, so one customer list became two orders and
  a HomeKrafter cooked it twice. Inbound messages now claim
  `WebhookEvent(provider: 'whatsapp', eventId: 'message:<wamid>')` inside
  the same transaction as the orders — the shape the Razorpay webhook
  already used. Outbound confirmations moved after the commit, so a send
  to Meta no longer holds the transaction open for a network round trip.

- **Two people with the same first name could not sign up at the same
  time.** `generateReferralCode` is deterministic on the first name, so
  every "Priya" computes `PRIYA250`; the check-then-insert told both
  callers it was free and the loser died on a unique violation — a 500 on
  the signup form. Found because the payout spec registers its two admins
  in parallel. There is no gap-free way to reserve a value you have not
  inserted, so the insert is now the reservation and a lost race tries the
  next candidate; the pre-check stays as a fast path. The retry is
  narrowed to `referralCode`, so a duplicate *email* still reports itself
  as one.

### Added — load tests, and the thing they immediately found

`load/` — k6 scripts (`browse.js`, `mixed.js`, a shared `lib.js`) with the
50 → 200 → 500 → 1000 ramp `docs/PRODUCTION-AUDIT.md` asks for. A single
static binary, so nothing is added to either package's dependency graph.

**The first run was a false pass, and that is the finding.** Against the
16-product seed, 1000 VUs held p95 at 4.55 ms with zero errors — which
would have been reported as "the catalogue scales fine". Loading 2,017
products and re-running the identical ramp gave **p95 2.06 s**, tripping
the threshold.

A single request was still only 40 ms. The cost was that `GET /products`
read every matching row to return twenty, and concurrency multiplied it
until the connection pool queued. The pagination work earlier in this
release removed the *relation* hydration for the whole catalogue but left
that scan, and no amount of testing on seeded data would have shown it.

Two changes, both measured:

- **A SQL fast path for the default browse.** No search term, no price
  range, no coordinates, `most-loved` — which is the first request every
  visitor makes — is now `ORDER BY rating DESC, reviewCount DESC, id
  LIMIT 20` straight from the database. Everything else falls through to
  the general path, which still filters and sorts in application code
  because price and distance are not columns.
- **An index that actually serves it** (`Product(moderationStatus,
  isAvailable, rating DESC, reviewCount DESC, id)`). The `DESC` markers
  are load-bearing: an ascending index cannot serve a descending scan
  without the sort step being removed. Postgres went from a sequential
  scan of 2,016 rows plus a top-N sort to a 20-row index scan, 0.14 ms.

Result on the same ramp: **p95 2.06 s → 745 ms, zero errors, throughput
167 → 336 req/s.** Per request, 40 ms → 4 ms.

A split like this introduces a risk that is invisible — both paths return
plausible pages, and only a boundary or an ordering tie reveals they
disagree. `products-browse.e2e-spec.ts` runs the same query down both
paths (`minPrice=0` filters nothing but forces the general one) and
asserts identical ordering on page one and page two. Verified to fail when
the two tie-breakers are made to differ.

**What is still slow, stated rather than fixed:** search, price sort and
price filter all take the general path and cost ~28 ms against 2,000
listings — seven times the fast path. Doing better needs full-text search
(`tsvector`) for the first and a denormalised price column for the other
two. Both are real changes with real trade-offs, not a tuning pass.

**No production run.** `homekrafted.in` is one 1 vCPU / 4 GB VPS running
the Next server, the API and Postgres together with pm2
`max_memory_restart` at 600M/800M. 500–1000 VUs against it would not
stress it, it would take it down — and under memory pressure pm2 
restart-loops, so it can stay down after the load stops rather than
recovering. `load/README.md` says so at the top. Local numbers are an
upper bound on the code, not a prediction of that box.

### Fixed — the payouts queue reported nothing owed when you filtered it

Same shape as the support and catalogue badges, on the one screen in the
panel that is entirely about money somebody is waiting for. `summary` was
reduced over the loaded rows, so clicking "Paid" made the header read
`pendingCount: 0, pendingTotal: ₹0` — while three HomeKrafters waited on
₹14,010. Reproduced against a running server before the fix and after it.

`GET /admin/corporate-inquiries` had it too: filtering to "quoted" made
"how many nobody has touched" read zero.

Both summaries are aggregates now, both lists page, and both orderings
gained a unique final key — payouts tie on `periodEnd` by construction,
because they are cut for the same fortnight.

The payouts screen also stopped recomputing its own totals after a
decision (`pendingCount - 1`, `pendingTotal - amount`). That is the
"increment a denormalised aggregate" pattern this codebase rejects
everywhere else, and it would drift the moment two admins worked the queue
at once. It re-reads instead.

### Changed — the wallet oversight screens page, and their totals stopped following the page

`GET /admin/wallet` read **every wallet on the platform** — one per user,
each with a transaction-count subquery — and reduced over the array in
JavaScript to produce total liability, wallet count and lifetime saved.
`GET /admin/wallet/:userId` returned that user's entire ledger, the same
unbounded read the buyer-facing endpoint had.

Both are pages now, and the three money totals are aggregates that
**ignore the page**: a "total liability" summing only the twenty-five
wallets on screen is a platform-wide figure quietly meaning something
else, which is the same failure as the queue badges earlier in this
release. The e2e asserts page two reports the same liability as page one.

The balance list ties on every row when every wallet holds the same amount
— a brand-new platform, or one where nobody has topped up — so the
ordering gained a unique final key. Ledger paging is by cursor for the
usual reason: it grows at the end being read from.

While in there: the wallet detail screen footnote still told an admin that
what they were looking at was "mock-persisted for this session only — M8
makes this a real ledger". M8 shipped a long time ago. It now describes
what the screen actually is.

### Fixed — a name made entirely of spaces

`@MinLength(1)` counts **characters**, and `"   "` is three of them. So
every name-shaped field accepted pure whitespace and stored it verbatim:
`POST /auth/register` with `{"name": "   "}` returned 201, and that account
then rendered as a blank on the admin user list, in the wallet liability
table, as the `customerName` on every order row an admin sees, and as the
`refereeName` on a referral.

Found in a browser rather than by reading code — a row on `/admin/wallet`
with a balance, a transaction count, and no name at all.

`@TrimmedString(min, max)` (`server/src/common/decorators/`) trims *before*
validating and keeps the trimmed value, so `"  Ananya Iyer  "` is stored as
`"Ananya Iyer"`. Validating a trimmed copy and then saving the padded
original would pass every test and keep the bug — a leading space also
sorts an account to the top of every admin list, and makes "Ananya" and
" Ananya" look like two different people.

Applied to the fields other people read: the account name, profile name,
listing and menu-item names, the four address fields, a support ticket's
subject, a collection title, and the corporate company/contact names.
**Every existing upper bound is unchanged** — this adds a floor, not a
ceiling. The two exceptions are `companyName` and `contactName`, which had
no upper bound at all and now have one, closing the same unbounded-text
hole this audit closed on listings.

It follows `@BooleanField()`'s shape deliberately: that decorator exists
because a bare `@IsBoolean()` was the bug, and this one exists because a
bare `@MinLength(1)` is.

### Added — a fourth test layer: a real browser, the running app

`e2e/`, Playwright, wired into CI as its own job against a seeded stack.
`docs/PRODUCTION-AUDIT.md` item 21 and `docs/LAUNCH-READINESS.md` §5 have
both asked for this since M15; nothing in the repo had ever opened a page.

It exists because this audit found a whole class of defect that **passed
all 460 server tests and all 114 client ones**: a Save button that did
nothing and said nothing on fifteen screens, Place order charging three
times for three clicks in one second, product cards that were focusable
and un-openable from a keyboard, and two dialogs announcing `aria-modal`
while trapping no focus at all. None of that is visible without a rendered
DOM, a real click, or a status line.

Twenty-seven tests across a desktop and a 390px project, covering the two
focus traps `docs/TESTS.md` has named as owed since M16, the `/admin/login`
credential check, keyboard-operable product cards, the real 404 status on
an unknown slug, the admin search that has to reach page 2, and the queue
badges.

**The first browser test ever run against this app immediately failed on a
real bug.** `LocationPrompt` is mounted in the root layout, which the staff
surfaces share, so it opened over `/admin/login` — a focus-trapping modal
asking an admin which neighbourhood to deliver their groceries to, holding
Tab while they tried to type a password. It is now suppressed on `/admin`,
`/seller`, and the auth and checkout routes, where the visitor already has
a task in hand. Nothing is lost by waiting: `asked` is only recorded when
somebody actually answers, so the prompt simply appears on the next page.

Two things about writing these are worth keeping, and are in
`e2e/README.md` because both cost real time:

- **`isVisible()` does not wait.** On a page that is still hydrating it
  returns `false`, and the natural next line is `test.skip()` — so the test
  goes green having checked nothing. That happened twice here, and both
  times it looked exactly like a pass.
- **Every consumer page renders two `aria-modal` dialogs** (the mobile
  drawer, present but hidden on desktop, and the location prompt), so the
  obvious locator matches both and trips strict mode.

### Changed — the HomeKrafter list pages too

`GET /admin/sellers` is the slowest-growing list in the panel — bounded by
supply headcount rather than by customers or orders — and was still an
unbounded `findMany`. "Small today" is what every one of these had in
common. Now a page of 25 with `specialty` and `q` applied in SQL.

`specialty` is matched with `has`, not equality, so a HomeKrafter who bakes
*and* pickles appears under both tags — which is the entire point of the
field being a list, and is asserted rather than assumed. It stays a
discovery filter and never an access decision (`CLAUDE.md`, M12).

### Fixed — two admin queues whose own badge lied when you filtered them

`GET /admin/catalog/products` read every listing with its relations;
`GET /admin/support/tickets` read every ticket with its whole message
thread. Both are now pages of 25, with status, vendor and search applied in
SQL.

The pagination is the smaller half. **Each queue leads with a count of what
is waiting, and each derived that count from whatever rows it happened to
have loaded** — so narrowing the view changed the number. On support,
clicking "Resolved" made the header report `open: 0, in progress: 0,
awaiting reply: 0`: a support queue telling an admin that nobody is waiting,
on the one screen whose entire job is telling them who is. On the
catalogue, filtering to "Active" reported nothing waiting for review, which
is how a HomeKrafter waits a week for a listing nobody knows is queued.
Both are now their own queries, deliberately unscoped, with tests that
filter to something else and assert the badge did not move. Confirmed in a
browser: three seeded tickets, filter to Resolved, list narrows to one and
the header still reads "Waiting on us 2".

`awaitingReply` is "the newest message came from the customer", which is a
per-row lookup rather than a column — so it is a raw `COUNT` with a
correlated subquery rather than reading every thread into memory. Writing
that query surfaced two things worth recording: the status literals must be
the **database's** spelling (`SupportTicketStatus` declares
`in_progress @map("in-progress")`, and the Prisma-side name is not a member
of the enum type — a 500, caught by the test), and a DTO on a `@Query()`
validates *every* key in the query string under `forbidNonWhitelisted`, so
leaving `status` off the support DTO made filtering the queue 400.

The catalogue keeps "pending first, oldest submission first, then decided
newest first". Postgres cannot express that in one `ORDER BY` without a
`CASE` Prisma will not emit, so it stays two queries — but a page is now
cut out of the concatenation arithmetically instead of by materialising
both halves and slicing, and a page wholly inside one half reads only that
half.

Both orderings gained a unique final key on `id`. Listings created in the
same second and tickets sharing an `updatedAt` after a bulk status change
are the normal case, not a contrivance, and that is exactly when a page
boundary starts showing one row twice and dropping another.

A third subtitle was lying under a filter — "0 listings across every
vendor", on the Waiting tab of a catalogue holding seventeen.

### Fixed — the eleventh Priya could not create an account

A referral code is a first name plus a suffix, and the suffix was
`250 + attempt` with the caller trying exactly ten attempts. That is not
collision handling — it is a hard ceiling of **ten accounts per first
name, ever**. The eleventh person called Priya to sign up got
`409 Could not allocate a unique referral code — please retry`, and
retrying could never succeed, because the space was permanently exhausted.
On a marketplace whose market is India, with a signup form as the front
door.

Past the ten readable codes the suffix is now random, drawn from an
alphabet with `O`/`0`, `I`/`1` and `S`/`5` removed — a referral code is
read off one screen and typed into someone else's phone, and a misread
character is a friend who never gets credited. The first ten people with a
name still get `PRIYA250`…`PRIYA259`; the rest get `PRIYA` plus four
characters. Verified against the running server: thirteen registrations as
"Priya Audit" all returned 201, where 11 through 13 previously did not.

Found by an audit test that seeded thirty accounts for an unrelated
pagination check and could not get past the tenth — `createActor` names
every account the same thing, which turned out to be the exact production
scenario. The test deliberately still registers through the API rather
than writing rows through Prisma, which would have hidden it again.

### Fixed — the admin user list returned every account on the platform

`GET /admin/users` is the one query on this server that grows with the
entire customer base, and it had no limit; the screen filtered and
searched the array in the browser. Now a page of 25, with `role`, `status`
and `q` applied in SQL — search had to move for the same reason it did on
the order list, or an admin looking up the person on the phone to them is
told no such account exists.

Two subtitles were quietly lying under a filter: "44 accounts across every
role" became "6 accounts across every role" when filtered to HomeKrafters,
and the order list did the same. They now say "match these filters" unless
nothing is filtered.

### Fixed — a HomeKrafter's earnings were summed in JavaScript

`computeDeliveredEarnings` loaded **every** delivered line item, booking
and snack order a kitchen had ever had onto the heap to add up three
numbers — on the read behind both the dashboard and the payout request.
Now aggregates; the marketplace leg needs raw SQL because it multiplies by
a column, and it runs on the transaction client so a payout request still
reads inside its own transaction.

This number decides how much real money leaves a real bank account, and
**nothing asserted its arithmetic** — the payouts suite covers the state
machine around a payout, not the sum that sizes one. Eight tests now do,
each computed by hand: quantity is multiplied, only `delivered` counts,
only this kitchen's own products count, paise survive, an empty kitchen is
₹0 rather than NaN, and the balance never goes negative. Three of them
fail if the quantity multiplier is dropped.

### Fixed — three admin screens that read the whole platform

`GET /admin/orders` read three whole tables — every marketplace `Order`,
every `LaundryBooking`, every `SnackOrder`, each with relations — on every
visit, and `/admin/orders` then filtered and searched the result in the
browser. It is now a page: `{ items, page, pageSize, total }`, 25 a page,
with `?q=` and `?type=` applied in SQL.

**Search had to move with it.** A page plus a client-side filter means
"search the rows you happen to be looking at" — an admin typing a real
order reference would be told no orders match, because the order was on
page 2. The e2e for this searches for exactly that order.

Paging a union of three unrelated tables is done by reading `page ×
pageSize` from each and merging: any row in the newest N globally must
also be in the newest N of its own table, so this is exact, and it reads
at most 3N rows rather than three tables. Deep pages cost proportionally
more, so `page` is capped at 40 — search is the tool for finding one old
order. The CSV export keeps its wider read but gained a 20,000-row ceiling
and applies its date range in the query rather than filtering afterwards.

`GET /admin/dashboard` and `GET /admin/analytics` loaded the same three
tables to compute sums and counts. They are now aggregates: six
`aggregate`/`count` calls for the dashboard, and one grouped `UNION ALL`
for the daily GMV series.

**That rewrite shipped a bug, which is why it has its own test.** The
window boundary was bound as a JS `Date`, and the driver applied the
connection's timezone on the way in — on `Asia/Kolkata` this moved the
start of the window forward 5½ hours, so the oldest day of the chart
silently lost every order placed before 05:30 UTC while every other day
stayed correct. Found by running the same aggregate by hand in psql and
comparing: the two disagreed on exactly one day (₹1,427 against ₹1,847).
The fix casts a literal so both sides stay in the frame the data is stored
in, and the regression test fails when it is reverted.

### Fixed — every request looked like it came from the same person

`app.set('trust proxy', 1)` in `server/src/main.ts`. Production serves the
API through nginx on the same box, so Express saw `127.0.0.1` as the
client for **every** request on the internet and `@nestjs/throttler` keyed
its buckets on that: one shared budget for the whole world. Two failures
in one, pulling opposite ways — the first few visitors in a window
exhausted the limit and everyone else got a 429 they had done nothing to
earn, while the `/auth/*` limit that exists to stop credential stuffing
counted an attacker's guesses in the same bucket as everybody's ordinary
sign-ins, so it could neither protect nor be tuned.

`1`, not `true`. `true` trusts the whole `X-Forwarded-For` chain, which
means any caller can prepend a forged address and mint a fresh rate-limit
bucket on demand — a worse hole than the one being closed. One hop is
exactly what sits in front of us today. `docs/DEPLOY.md` now says so, and
says it becomes `2` if a CDN is ever added.

### Fixed — four missing indexes, one of them the seller portal's

Migration `20260807100000_m23_order_indexes`. Found by reading each
`findMany`'s `where` + `orderBy` against the index list rather than by
guessing, and measured on a scratch database loaded with 50,000 orders and
150,000 order items (single connection, warm cache):

| Query | Before | After |
|---|---|---|
| Buyer order history (`OrdersService.list`) | 0.067 ms | 0.053 ms |
| Seller order list (`SellerOrdersService.list`) | 9.573 ms | 4.319 ms |
| Vendor "delivered" count (`VendorProfileService.stats`) | 7.275 ms | 1.170 ms |
| Admin order list, `placedAt desc` | 1.809 ms | 0.067 ms |

- **`OrderItem.productId` had no index at all**, and it is the column the
  entire seller portal is defined in terms of: a HomeKrafter's orders are
  "orders containing one of my products". `SellerOrdersService.list` and
  `assertOwned`, `SellerAnalyticsService` and `VendorProfileService.stats`
  all scope that way, so every one of them scanned the whole `OrderItem`
  table — meaning each kitchen's dashboard got slower with every order
  placed by *anyone else on the platform*. The worst kind of slow, because
  it never shows up in development.
- **`Order.userId` became `Order(userId, placedAt)`.** Nothing queried by
  `userId` alone; every buyer-facing read sorts `placedAt desc`, so the old
  index found the rows and then left Postgres to sort them by hand. The
  measured win is small at seeded volume and grows with orders per buyer —
  it costs nothing because it *replaces* the old index rather than joining
  it.
- **`Order.placedAt`** for the admin and seller lists, and **`Order.status`**
  for the dashboard's status buckets and the vendor stats counts.
- **`PhoneOtp(phone, purpose, consumedAt, createdAt)`** replaces
  `PhoneOtp(phone)`, matching what `OtpService.verify` actually runs. On
  the phone column alone, every verification attempt re-read and re-sorted
  every code ever sent to that number — on the hot path of the only
  sign-in an approved HomeKrafter has.

The migration also drops a stray `DEFAULT CURRENT_TIMESTAMP` that M20 left
on `CorporateInquiry.updatedAt` (added so `ADD COLUMN ... NOT NULL` could
backfill, never declared in the schema). Prisma's `@updatedAt` has always
supplied that value, so the default had never once been used — but it
meant every `prisma migrate diff` emitted phantom drift.

### Fixed — ten more screens that swallowed a refusal, and a "Saving…" that never ended

The class from the previous entry, asked from the other side: a component
that **changes something on the server** must have a `catch`. Ten more
files failed that, none of them caught by the first rule — because they
had no `try` at all.

That shape is worse than silent. `SellerListingEditorClient` awaited
`createSellerListing` bare, so a rejected save left the promise rejected,
`setSaving(false)` never ran, and the button sat on **"Saving…" forever**
while a HomeKrafter watched the listing they had just written up go
nowhere. Same in the menu editor, and in all three `handleAdvance`
screens — a HomeKrafter marking an order packed got a permanently
spinning button and an order that had not moved.

`HomePromoEditorClient` was different and worse again: `setSaved(band.id)`
ran unconditionally, so a **failed** save still displayed "Saved." That is
home-page copy, and an admin would have walked away believing it had
changed.

Also fixed while in there: the listing form's own pre-check omitted
`description`, which the server requires — so submitting without one
produced the raw class-validator string *"description must be longer than
or equal to 1 characters"* on the screen a home cook writes their first
listing on.

### Fixed — a payout Amount box that was thrown away

`POST /seller/payouts/request` takes **no amount** — the server computes
the whole pending balance itself and never trusts a client-submitted
figure. The screen collected one anyway: an Amount input, validated as
"greater than zero", disabled the button until it was filled, and then
called the endpoint with no body. A HomeKrafter with ₹6,210 pending could
type 1,000, press the button, and get a request for ₹6,210.

The origin is in the api layer's own doc comment: the parameter was
"kept on the signature only so the call site doesn't need to change;
ignored". The call site duly built a form around it.

The field is gone, replaced by what actually happens — the pending figure,
in words, plus the fact that settlement is by hand. The parameter is gone
from the signature too.

The same handler had no `catch`, and this endpoint's *normal* answer on
this very screen is a 409: one payout may be pending at a time, and one
already was. So the button sat on "Requesting…" forever, on the screen a
HomeKrafter uses to ask for their money. It now says "A payout request is
already pending for this account".

Three admin handlers had the same gap — suspending an account and setting
a verification badge, neither of which may fail quietly: an admin who
believes they have locked an account or verified a kitchen, and has not,
is the wrong person to leave uninformed.

### Fixed — unbounded text on every listing

`CreateListingDto.name` and `.description` carried a `@MinLength(1)` and
**no upper bound at all**. A 5,000-character product name was accepted and
stored, and that string is rendered on every card, every grid, the admin
queue and every order line. The only thing that had ever bounded it was
Express's 100 KB body limit, which is not a product decision.

Capped across the DTOs a person can actually reach: listing name (120),
description (4000), sku, weight label and category id; menu item name and
description; collection title, description and image URL; the admin
refund title, wallet-adjust reason and status override. Both boundaries
are tested — a cap nobody has checked from below tends to be off by one.

### Fixed — a referral programme built from neither end

Found by opening `/account/referrals` and reading what the buttons did.

**Nothing created a `Referral`.** `POST /auth/register` accepted
`referredByCode` and `User.referredByCode` stored it, and no code path in
the server ever read that column. Every row on the page came from the
seed. So a real person could copy their code, watch a friend sign up with
it, and the invite would never appear — under a page promising "you both
get ₹250".

**And the reward was a button.** `POST /referrals/:id/apply-credit`
credited ₹250 of real wallet money gated on nothing but the row existing,
and the page shipped a card headed *See it in action* with **"Apply
referral credit (demo)"** wired straight to it. A shopper granting
themselves a wallet credit — the same shape as the open review endpoint
M15 closed, and a demo affordance moving real money on a production
screen, which `CLAUDE.md` (M17) already forbids.

- **Signup records the referral.** A matching code creates a
  `status: joined` row inside the signup transaction. An unknown code is
  ignored silently — a mistyped code must not fail a signup, and
  reporting a miss would make registration an oracle over the code space
  (same reasoning as `forgotPassword`).
- **Self-referral is refused, and it was reachable.** Codes are derived
  from the first name (`ANANYA250`) and the referrer lookup runs *inside*
  the signup transaction, after the row is inserted — so somebody signing
  up as "Ananya" and guessing `ANANYA250` found their own brand-new
  account. On a live programme that is ₹250 for registering.
- **The credit requires the friend's first order to be *delivered*.**
  Not placed: a place-then-cancel round trip would otherwise pay ₹250 for
  nothing, the exact hole M22 closed on cashback. Each refusal names
  which condition is unmet.
- **The demo card is gone** from the consumer screen.

Nine specs. What is *not* built here: nothing pays the referral out
automatically when that first order lands — the endpoint is now safe to
leave reachable, but somebody still has to call it. **That trigger is a
product decision and is left for the owner**, deliberately unimplemented
rather than guessed at.

### Fixed — five screens where Save did nothing and said nothing

One shape, found five times: `try { await save() } finally { setBusy(false) }`
with no `catch` anywhere in the file. The server refused with a perfectly
clear sentence, the UI showed none of it — form still open, button
un-greyed, the only trace an unhandled rejection in a console nobody has
open. Pressing Save appeared not to work.

- **Profile** — an invalid email or phone returned "email must be an
  email; phone must be a valid phone number" and the screen showed
  nothing.
- **The address book** — same, plus no client-side check at all.
- **Notification preferences** — worse than silent. The switch was flipped
  *before* the request and never put back, so a failed save left the page
  showing a preference the server had rejected, on the one screen whose
  whole job is "what may we send you".
- **Support** — somebody types out a problem they are having, presses
  send, and the message is dropped without a word.
- **The seller dashboard** — a failed load fell through to a render where
  every `?? 0` turned "we could not reach the server" into **"Today's
  orders 0 · Today's revenue ₹0 · Pending payout ₹0"**, indistinguishable
  from a quiet morning. A home cook deciding whether to cook today is
  precisely who must not be shown invented zeroes. It now says the numbers
  are missing, not zero.

Each now catches and shows the server's own sentence via
`apiErrorMessage()` — `ApiError.message` is already the right text,
including the wait-and-retry copy `http.ts` composes for a 429 — with a
plain fallback for a genuine network failure. The two optimistic toggles
revert.

`client/lib/silent-failure.spec.ts` makes `finally` imply `catch` across
`components/` and `lib/`. It is deliberately coarse: a handler that should
genuinely ignore a failure can still write an empty `catch` with a line
saying why, which records the decision rather than leaving the question
unasked. It found the fifth offender, which a grep had missed.

### Fixed — an address nobody could deliver to

`POST /users/me/addresses` validated `phone` and `pincode` as "a non-empty
string" and nothing else. `phone: "not-a-phone"` with `pincode: "ABCDEF"`
was accepted, stored, listed in the address book and shippable at
checkout — confirmed against a running server.

The cost lands entirely on the HomeKrafter. A delivery is routed by
pincode and rescued by phone, so a malformed pair means a home cook who
has already cooked the food, set out to deliver it, and has no way to find
or call the buyer.

- `phone` is `@IsPhoneNumber('IN')`, **not** the region-less form. Without
  a region class-validator demands strict E.164, which rejects a bare
  `9845012345` — the way the number is actually typed. Refusing the common
  format would have been a worse bug than the one being fixed. Measured:
  `'IN'` takes `9845012345`, `+919845012345`, `098450 12345` and
  `98450-12345`, and still refuses `not-a-phone` and `12345`.
- `pincode` is `/^[1-9][0-9]{5}$/` — six digits, never leading zero (the
  first digit is the postal region, 1–8, 9 being Army Postal Service).
  A format check, not a lookup against codes we serve: coverage is a
  delivery-radius question, decided elsewhere and for a reason a buyer can
  read.
- `PATCH /users/me` gets the same phone rule, so the address form no
  longer accepts what the profile form rejects.
- The edit path inherits it through `PartialType`, asserted anyway — a
  future rewrite giving updates their own DTO would otherwise reopen the
  hole on the path people use to *correct* a bad address.

23 specs. The client says it too, naming the field rather than
round-tripping a combined message, but the server is the authority.

### Fixed — clicking Place order twice bought it twice

Found by clicking it three times.

`POST /orders` accepted no `Idempotency-Key`, and nothing else on the
server deduplicated a checkout. The only thing between a shopper and a
duplicate purchase was `CheckoutClient`'s `placing` flag — a React state
update, which does not disable the button until the next render. Three
clicks inside one task produced **three orders, three stock decrements and
three wallet debits**: ₹894 taken for one ₹298 purchase, each duplicate a
real unit of inventory a home cook no longer has.

`POST /orders/:id/pay` had been idempotent since M8, which is what made
this look covered. It was not — paying twice was prevented, *ordering*
twice was not, and each duplicate order carried its own payable total.
Worse, the web client had never sent a key to that endpoint either, so
even the protection that existed was unused.

A real mouse double-click did not reproduce it, because React happened to
re-render in the ~50 ms between the two clicks. That is a timing accident,
not a guard: held Enter on a focused button, a slow render on a cheap
phone, or a client retry over a flaky connection all land in the same
place.

- **`POST /orders` accepts `Idempotency-Key`**, wrapped in the same
  machinery the wallet endpoints already use.
- **The key is checked before the cart validation**, not after. The first
  call empties the cart, so a sequential replay — a refresh, a retry —
  otherwise failed with `400 Cart is empty` for an order that had actually
  succeeded. `IdempotencyService.replay()` exists for exactly this shape.
- **Checkout mints one key per attempt** and keys the wallet payment on
  the order id. A failed attempt retries under the same key (the server
  does not consume a key whose work threw); a new purchase means a new
  mount and a new key.
- **A synchronous `useRef` guard** flips before any await, so the clicks
  never both reach the network. That is the fast guard; the key is the one
  that holds across renders, tabs and reconnects.
- **The kitchen is notified inside the transaction**, so a replayed key
  returns the stored order without messaging anyone twice about an order
  they already have.

Four specs, including that two genuinely separate purchases still produce
two orders — collapsing those would be worse than the bug.

### Fixed — "Top up wallet" did nothing, silently, forever

Found by clicking it.

`POST /payments/razorpay/order` returns `mock: true` when the server has
no usable Razorpay keys — it minted an `order_mock_…` id locally instead
of calling Razorpay. Both callers read every other field of that response
and dropped this one, then handed the fake id to the real `checkout.js`
SDK with the placeholder key.

That does not fail loudly, which is why it survived. Razorpay answers
`401`, the widget sets its own container to `display: none`, and **neither
the success handler nor `modal.ondismiss` ever fires** — so the promise
awaiting one of them stays pending and the SDK's scroll lock
(`document.body { overflow: hidden }`) is left behind. Measured in the
browser: no modal, no error, no toast, no console message, and the page
quietly stops scrolling. At checkout the same path ran *after* creating a
real `Order`, stranding it at `pending_payment`.

This is the state of every deployment there has ever been, production
included — `docs/LAUNCH-READINESS.md` §1 has always listed the Razorpay
keys as unset. So the two money entry points have been dead the whole
time, presenting as live.

- **`GET /payments/razorpay/config`** (public) reports whether a card
  payment can actually complete. A client checks it *before* offering the
  option rather than after creating something it cannot collect. Derived
  from the server's env, not `NEXT_PUBLIC_RAZORPAY_KEY_ID` — the key that
  decides whether a payment captures is that one, and the two can
  disagree. It answers one boolean and discloses no key.
- **The wallet's Add money card** is replaced with "not available yet"
  when payments are off — the same shape as the paused auto-top-up card
  beside it, and for the same reason: a dead control under a promise that
  is false is worse than an honest absence. The auto-top-up card's own
  copy ("top up manually above") is now conditional too, since it would
  otherwise point at something that isn't there.
- **Checkout disables the Card / UPI tile** and, when the wallet cannot
  cover the total, refuses the order *before* creating it, saying exactly
  why. Falling back to Razorpay for an uncovered balance was only ever
  correct while Razorpay could collect.
- Both call sites also check `mock` on the response itself. The config
  fetch is the gate; this is the second lock on the same door.

The client fetch **fails closed** — an unreachable API reads as "not
available" rather than routing a shopper into the hang.

Two guards, because there are two ways to undo this: an e2e spec asserts
the endpoint is public, honest and key-free, and
`client/lib/payments-guard.spec.ts` asserts no caller of
`openRazorpayCheckout` ignores `mock` — verified by deleting the check and
watching it fail.

**Also fixed here:** a typed top-up amount that wasn't a positive number
was silently swapped for the selected chip. Typing `-100` and pressing Top
up opened a **₹500** charge with nothing said. Whatever is in the box is
now what gets charged, or the form refuses it.

### Fixed — cancelling an order paid you

Found by doing it in a browser and checking the wallet afterwards.

Cashback is credited the moment an order reaches `placed`. Cancelling
refunded the full order total and **left that credit alone**, so a
completed place-then-cancel cycle left the buyer up by the cashback: a
₹1,029 order moved the wallet 1250 → 221 → 272 → **1301**, a ₹51 gain for
buying nothing. Nothing bounds how many times that runs — two API calls,
repeatable indefinitely, and it drains the promotional budget without a
single sale. The same loop also incremented `lifetimeSaved`, which drives
loyalty tier, so it bought tier progression for free too.

Cancellation now reverses the cashback in the same transaction as the
refund, and unwinds `lifetimeSaved` by the same amount. It is affordable
by construction — it runs immediately after crediting the full total
back, and cashback is a fraction of that total, so the balance can never
be short however the buyer spent in between. The reversal is marked
`skipAutoTopupCheck`, because taking a promotion back is an accounting
correction and must not trip an auto-top-up that charges someone's card.

The spec asserts the invariant — a place-then-cancel round trip leaves
the wallet exactly where it started — rather than the presence of a
reversal row, which would pass while the arithmetic stayed wrong.

### Fixed — no product could be opened from a keyboard

Found by pressing Enter, which is the only way it could have been found.

`ProductCard` was a `<div role="button" tabIndex={0} onClick>` — the
prototype's div+onClick technique, kept deliberately so the wishlist and
add buttons would not nest inside an `<a>`. The reasoning was sound and
the result was still broken: React's `onClick` on a div does **not** fire
for Enter or Space, and nothing supplied an `onKeyDown`. Every product
card on every grid — shop, gifts, storefront, home rails, occasion pages —
was focusable and could not be activated. A keyboard-only user could tab
through the entire catalogue and open nothing. Measured in a browser:
mouse click navigated, Enter and Space did not.

It had survived every review because it is invisible three ways. The
element is focusable, so it looks reachable. `role="button"` makes an
automated audit report a button. And every mouse test passes.

The card is now a real link — a stretched `<Link>` on the title whose
`::after` covers the card. That keeps the whole surface clickable, keeps
the two buttons out of the anchor (they sit above it in z-order, verified
by hit-testing), and makes the destination a genuine URL: openable in a
new tab, copyable, and activated by Enter like every other link on the
web. The div variant survives for the dev gallery, which has no
destination, and now carries the key handler it always owed.

`client/lib/keyboard-activation.spec.ts` scans every component for the
same shape and fails on any `role="button"` without an `onKeyDown` —
verified by reintroducing the bug.

### Changed — the marketplace stopped being food-first in its own type system

Owner request: *this marketplace is for everything that is homemade.* It
was not, and the problem was in the enums rather than the copy, so it
reached the apply form, the admin filters, discovery and the storefront.

- **`SellerSpecialty` had five food values and one `crafts` bucket** for
  the entire non-food half. A candle maker, a potter, a jeweller and an
  illustrator all submitted the same tag — no buyer could filter between
  them and no applicant could say what they made. Added `beverages`,
  `candles`, `ceramics`, `textiles`, `jewellery`, `art_prints`,
  `bath_body`, `stationery`, `home_decor`, `personalised`.

- **Existing `crafts` rows were deliberately not remapped.** Nothing
  records whether a given one pours candles or throws pots, and a guess
  would print the wrong thing on a real person's storefront. The value
  stays valid, relabelled "Other handmade", and those sellers can re-pick.

- **The apply form stopped asking applicants to classify themselves.**
  `SellerApplicationCategory` (`maker | baker | artist | home_chef |
  other` — its own schema comment said "the platform is food-first") was
  a second, coarser taxonomy overlapping the first, and its only consumer
  was `Vendor.type`, which is **rendered on no screen**: a question put to
  every applicant to fill a column that feeds another column nobody reads.
  Both are now derived from what they make. The field stays accepted so a
  shipped native client keeps working.

- **`/admin/sellers` could not filter to a single non-food HomeKrafter.**
  Four of its five filters were food and the fifth was `laundry`, a module
  withdrawn in M19. The list is now built from the specialty groups, so a
  new value appears without anyone remembering to add it.

- **A candle maker is no longer asked for a food licence.** The FSSAI
  number field and its unmet verification badge showed on every
  HomeKrafter's profile — on the screen that decides whether they finish
  setting up, a requirement they cannot meet for a product it does not
  apply to. Gated on `makesFood()`, which is the one legitimate thing to
  branch on a specialty for: it decides what a form *asks*, never what
  anyone can *reach*.

- **Copy swept**: `/sell`'s title was "Sell your homemade **food**", the
  seller dashboard said "how your **kitchen** is doing", the storefront
  banner asked for "a wide shot of your kitchen or your food", and the
  profile's photo section was "Inside your kitchen" (now workshop, for
  someone who doesn't cook). The eighteen specialty chips are grouped
  into the two halves rather than presented as one wall.

### Added — a listing is reviewed before it is public, and a refusal says why

Owner request, on priority. Before this, `Product.moderationStatus`
defaulted to **`active`**: a listing was live the instant it was saved, and
moderation was retrospective takedown. `ModerateProductDto` accepted an
action and *nothing else* — there was no field for a reason, nowhere to
store one, and **no notification of any kind**. A listing could be hidden
and its owner was never told, nor why; they would find out by noticing
their orders had gone quiet.

- **`pending` and `rejected` joined the enum**, and `pending` is now the
  default on `Product`, `MealPlan` **and** `Snack` — the last of which had
  no moderation column at all, the one catalogue an admin could not touch,
  sitting beside two that were gated. Existing rows stay `active`: the
  migration changes a column default and runs no `UPDATE`, because applying
  an approval gate retroactively would delist a live catalogue and take
  every kitchen's income with it. Verified against the audit database — 16
  live listings, all still `active`, default now `pending`.

- **Every public filter flipped from a denylist to an allowlist, and this
  was the whole risk.** Each browse query said `moderationStatus: { not:
  'hidden' }`, which was exactly equivalent to an allowlist while `hidden`
  was the only bad state. It stopped being equivalent the moment `pending`
  existed: shipping the enum change alone would have **published every
  unreviewed listing** while the feature looked like it worked. The rule
  now lives in one file (`server/src/catalog/moderation.ts`) with the
  reason attached, and a spec that fails if the denylist comes back.

- **Six ways round the gate, all closed.** `getBySlug` filtered on nothing,
  so a guessable slug was a preview of an unreviewed listing. `cart.addItem`
  had **never** checked moderation in its life — a pre-existing hole that
  let a hidden listing be bought by anyone holding its id, and that would
  have made every browse filter cosmetic. Reorder checked `=== 'hidden'`.
  Wishlist checked nothing. The WhatsApp inbound order path matched a snack
  by free text with no moderation filter — the one order path that never
  passes a browse surface, and so the one that would have kept working
  after every other gate closed. `hidden`/`flagged` still resolve by direct
  link, because carts and orders already reference them.

- **A refusal requires a reason, and it reaches the HomeKrafter verbatim.**
  `reject`/`hide`/`takedown`/`flag` 400 without one. It is stored on
  `Product.moderationNote` and delivered in-app, by email and over WhatsApp
  through the existing preference fan-out — confirmed live: three channels,
  reason intact, not paraphrased. Approving clears the note.
  `feature`/`unfeature` deliberately leave it alone, so putting an item on
  the home page cannot erase why it was flagged.

- **`/admin/catalog` is a queue**: `pending` first, oldest `submittedAt`
  first, "Waiting" as the default filter, the waiting count leading the
  page header, and an inline reason box that will not submit under ten
  characters. Two queries rather than a JS sort, so the first rides the new
  `(moderationStatus, submittedAt)` index.

- **The seller portal shows the state and the remark next to the Edit
  button**, and an edit resubmits. An edit re-queues only on a material
  change — name, description, category, photo, and `weeklyMenu` on a plan —
  not on price or stock. Re-queueing every edit makes editing something a
  kitchen avoids, and stale listings are how a marketplace rots;
  re-queueing nothing makes approval a formality you pass by listing
  something innocuous and rewriting it after. A `rejected` listing
  re-queues on any edit; a `pending` one keeps its place in the queue.

- **Fixed in passing: `/admin/catalog` has always rendered "Vendor · " with
  a dangling separator against a real server.** `categoryName` was in the
  client's type from the day the screen shipped and was never sent by the
  endpoint — only the mock produced it. Found in the browser, not by
  reading the code.

### Added — an approved HomeKrafter can actually sign in

The standing blocker `CLAUDE.md` has carried since M17, closed on the
software side. Approval used to mint the account with
`authProviders: ['phone']` and **no credential**, then post a welcome
notification reading "add your first items from the Listings tab" — into
the in-app inbox, **which sits behind the login that account cannot
pass**. Phone OTP was the only route in, and with Twilio unset a real OTP
reaches the server log and nowhere else. Every kitchen approved for real
was locked out of the product it had just been approved for.

- **Approval now sends a single-use, 7-day set-password link by email and
  SMS** (`SellerInviteService`). Seven days rather than the reset flow's
  hour, because an invite is sent when an *admin* clicks approve, not when
  the recipient is sitting at a form.

- **A link, not a mailed password.** The ask was "send login credentials";
  this sends something that becomes one on first use. It reuses the
  existing `PasswordResetToken` machinery — already single-use, expiring
  and session-revoking — so it adds no new security surface. A mailed
  password would sit readable in that inbox forever, could not be rotated,
  and on this platform is the credential that can change payout details.

- **Failure is reported, not swallowed.** Both providers degrade to a
  logged stub when unconfigured and say so. The admin screen now shows
  "Approved — but we could not reach them", with the link to hand over.
  The old behaviour showed a confident success for someone who had been
  sent nothing they could open. The invite link is **never** written to
  the audit log — only whether they were reached.

- **`POST /admin/sellers/:id/resend-invite`** — burns the previous link
  and issues a new one. The remedy for "it never arrived", and it refuses
  a suspended account, same rule `forgotPassword` already applies.

- **A duplicate application returned a 500.** `Seller.userId` is unique,
  so approving a second application from an address that already had an
  account hit a raw unique violation *inside the approval transaction*.
  Reachable by doing nothing strange: an applicant who does not hear back
  applies again. Now a `409` naming the existing storefront. Found by
  writing the spec above, not by reading the code.

- `/reset-password?welcome=1` says "Set your password", not "Set a **new**
  password" — nobody approved five minutes ago is resetting anything, and
  copy referring to a credential you do not recognise reads as phishing.

**Still config, not code:** with `SENDGRID_API_KEY` and Twilio unset,
every channel is a stub and nobody is reached. `docs/LAUNCH-READINESS.md`
§1.

### Fixed — a dead session that presented as a live one

- **A failed session restore left the browser claiming to be signed in,
  permanently.** `AuthContext`'s hydration had two "no real session
  survived, trust the local flags" branches for seller and admin, written
  when those surfaces predated real sessions. Since M8.4b/M8.5 every real
  sign-in persists one, so the only thing left that could fire them was a
  session that had just failed to restore — and they turned that into a
  claim of being signed in. Walked in the browser: an admin whose refresh
  token had expired got the admin shell, every request inside it 401'd,
  `http.ts` bounced them to `/login`, and `/login` — reading the same
  flags — answered "You're all set. You're signed in to your Homekrafted
  admin account" and offered "Go to the admin panel", which bounced
  straight back. No sign-in form anywhere in the loop; only the "Sign out"
  button escaped. Both branches are gone: no real session means signed
  out, for every role. Same rule as `getMySeller()` — anything derived
  from a session must fail empty, never fall back to a fixture.

- **…and it could not self-heal, because the flags were never rewritten.**
  The effect that persists `hk_auth_v1` and the `hk_role` cookie is keyed
  on `signedIn` changing, and `signedIn` starts at `false` — so hydration
  landing on "signed out" set it to `false` again, React bailed out of the
  no-op update, no re-render happened and the effect never ran. Stale
  flags therefore survived every failed restore. Hydration now writes them
  itself.

### Fixed — the food page was selling candles

- **`/shop` listed both verticals.** M20 added `Product.kind` precisely so
  Handcrafted Gifts could be a second vertical; `/gifts` was filtered to
  `kind: craft` and `/shop` was left calling the unfiltered `getProducts`
  it had used before crafts existed. So a page headed **Homemade Foods**,
  reached from a nav item reading **Homemade Food**, described in its own
  metadata as "small-batch pickles, sweets, bakes and snacks", listed
  8 crafts among its 16 products — and offered "Candles & Home", "Handmade
  Jewellery", "Art & Prints" and "Personalised Gifts" as filters in a food
  sidebar. New `getFoodProducts()`; the category facet is scoped with
  `Category.group` so the filters describe the catalogue the page shows.

- **A listing with no reviews was rendered as a listing rated zero.**
  `★ 0.0 (0)` on every product card, `★ 0.0 (0 reviews)` on every
  storefront header, `★ 0.0 · location` in search and following — and, on
  the product page, five filled stars beside "0.0 · 0 reviews", where the
  decoration said five and the number said zero and neither was true. It
  is the worst possible score, shown to every kitchen and every maker on
  their first day. Now "New" / "No reviews yet". Same rule as M16's
  `cancellationRate`, which is `null` rather than `0` before anything has
  closed: absence gets said as absence.

### Changed — Meal plans is in the nav

- **The one product that recurs was reachable only from the footer.** M19
  built the whole subscription engine — wallet debit, one `MealDelivery`
  row per meal owed, skip/pause/resume/cancel — and M20 built
  `/meal-plans` and `/meal-plans/[slug]` on top of it. Neither put it in
  the primary nav. This is the same argument M19 already made in
  `site.ts` when it promoted **Corporate & bulk** out of the footer
  ("reachable only from the footer — the least-read part of the page —
  while the enquiry form and the whole quote funnel behind it sat
  finished"), and it applies harder here: a cycle is ₹960–₹3,900 and it
  renews, against ₹120 for one thali.

  It **replaces About** rather than joining the row. About is already in
  the footer's Help column and is not something anyone arrives intending
  to buy; the nav, meanwhile, is full.

- **The header breakpoint moved 1120px → 1190px, and the nav gap tightened
  one step.** "Meal plans" is wider than "About", which took the row to
  1190px inside an 1180px container — so it no longer fitted at *any*
  viewport width, the same class of failure the M21 header fix already
  found twice. `--hk-s5` → `--hk-s4` on `.nav` buys back exactly the 20px.
  Measured, not guessed, and written down in `CLAUDE.md`: the next nav
  item added has to displace one.

### Added — the listing says where it is delivering to

`components/location/LocationBar.tsx`, on `/shop` and `/snacks`.

- **Nothing said what was being shown.** CLAUDE.md's location rule is "no
  coords → the API returns the *full* catalogue, **and the UI says so**".
  The first half shipped in M12; the second half never did. Measured
  during the sweep: `/shop` read "8 small-batch products from home
  kitchens across India" when unfiltered, "5 small-batch products from
  home kitchens across India" when filtered to Mohali Phase 7, and gave
  the buyer no way to tell those apart or to know a filter was on at all.

- **Answering the prompt was a one-way door.** `LocationPrompt` sets
  `asked: true` and never reappears, and nothing called `clear()` — whose
  own doc comment already called it "the change area affordance". Someone
  who skipped the prompt, or picked an area and then moved, had no route
  back short of clearing `localStorage`. The function existed; only the
  button was missing.

- **Changing the area did not change the listing.** `/shop` and `/snacks`
  read `hk_loc` during their *server* render, so setting an area updated
  the context and the header copy while the grid below kept showing the
  previous area's products — the page claimed a filter it had not
  applied. `LocationProvider.persist` now calls `router.refresh()`, and
  only when the coordinates actually move, so dismissing a prompt without
  answering it does not refetch the page.

### Fixed — SEO

- **Three routes shipped the brand twice in their title** — `/about`,
  `/search` and the 404 all rendered `… — Homekrafted — Homekrafted`,
  because they wrote the suffix that `app/layout.tsx`'s
  `title.template` already appends. A title is the one piece of SEO nobody
  reviews in a browser: the tab truncates it and the duplication only
  shows up in a search result. `lib/seo-titles.spec.ts` now asserts no
  route file writes the brand into its own title — checked over the route
  files, because `pageMetadata` cannot see it (the string it is handed is
  already wrong).

### Fixed — LCP

- **Four product grids left their above-the-fold images lazy-loaded**
  (`/shop`, `/gifts`, `/hamper`, `/search`), so the one image the LCP
  score is measured on was fetched only after layout. `ProductCard` and
  `ProductGridCard` now take a `priority` prop and each grid marks its
  first row. The **row**, not the first card: every card renders at the
  same size, so which one wins LCP is decided by paint order and is not
  stable — measured at 1280px, Next named the second card, and marking
  only the first was a fix that missed.

### Changed — auth UI

- **Social sign-in moved out of a third method tab** and now sits under
  whichever form is active on `/login` and `/signup`, behind an "or
  continue with" divider. A tab framed it as a fourth thing to go and
  find, and hid it from anyone who never clicked. Extracted to a shared
  `components/auth/SocialSignIn.tsx` — the glyphs and both buttons had
  been copy-pasted into `LoginClient` and `SignupClient`.

- **Removed the sign-in page footnote** that told every visitor social
  login "trusts the browser instead of verifying a real Google/Apple
  token". True, tracked, and not something to publish to the people best
  placed to use it.

### Known — carried, not fixed

- **`POST /auth/social/:provider` is an account takeover** and stays open
  by owner decision (2026-08-06): keep the endpoint, add real id-token
  verification before launch. Now a hard launch gate in
  `docs/LAUNCH-READINESS.md` §0.4 and in `CLAUDE.md`'s standing blockers,
  not a backlog item. Needs a Google OAuth client ID and an Apple service
  ID that do not exist yet.

### Tests

- `server/test/e2e/auth-hardening.e2e-spec.ts` — 10 specs covering all
  four fixes above, including that the new guard lookup still
  short-circuits on `@Public()` routes.

- `server/test/e2e/money-races.e2e-spec.ts` — 15 specs racing real
  in-flight requests against one Postgres, not a simulated interleaving.
  Each fix is paired with a spec asserting the legitimate case still
  works: a second payout after the first settles, a fresh Razorpay order
  once the total changes, a second top-up, a genuinely new WhatsApp
  message.

## [M20] — Two verticals, a home page that says so, and meal plans you can buy — 2026-08-04

The client's change document, read end to end. Most of it was copy. Two
items were not, and those decided the schema. See `docs/M20-PLAN.md`.

### Added

- **Handcrafted Gifts is a second vertical.** `Product.kind`
  (`food | craft`) and `Product.shippingScope` (`local | national`), plus
  `Category.group` and `Category.sortOrder`. All additive with defaults, so
  every existing row keeps its meaning without a backfill.

  **One column, not a second model** — the same call M18 made for hampers.
  `Product` was food-shaped throughout (`dietary`, `ingredients`,
  `shelfLife`, `isPackaged`, `defaultWeightSku`) and a candle is none of
  those, but a craft still needs a vendor, photos, price tiers,
  availability, moderation, reviews, cart, checkout and search. A parallel
  `CraftProduct` re-derives all of it and then drifts.

  `shippingScope` is the one that changes a query: **`national` listings
  skip the delivery-radius gate entirely** and are returned with or without
  buyer coordinates. A candle goes in the post, so how far a kitchen will
  drive a hot meal says nothing about whether it can reach you. It is an
  explicit column rather than derived from `kind`, because a kitchen
  shipping pickles across India is a real case and deriving it would forbid
  one. This extends the M12 rule rather than breaking it: location was
  never a gate, and now some listings are not even radius-eligible.

- **`/meal-plans` and `/meal-plans/[slug]`.** The subscription API shipped
  in M19 and nothing on the site linked to it. Now a buyer can pick their
  days, a 30-minute window and a cycle length, see the total **before** the
  button, and pay once from their wallet. Every refusal — a short balance,
  a full plan, a window the kitchen doesn't offer — is surfaced in an
  `aria-live` region rather than swallowed, and an idempotency key is
  minted per attempt so a double-tap cannot charge twice.

- **`/seller/meal-plans`** — the screen behind the API. Create, edit and
  close a plan; a work queue of every meal owed, grouped by day, with the
  customer, their address and a call button.

  Two things it must keep saying out loud. **Closing a plan is not
  deleting it**: the confirm names how many people are already on it and
  that they keep the meals they paid for, because a cook reading "close"
  as "stop cooking" would walk away from a prepaid commitment. And
  **"Delivered" is the only thing that spends a meal** from somebody's
  cycle — a skipped meal is still owed, so nothing else may decrement it.

  The plan editor shows **how many delivery windows the plan actually
  offers**, and says so in red when the answer is zero. That happens when
  a kitchen's opening hours don't overlap the meal — a real configuration
  error that otherwise presents as "nobody ever subscribes", with nothing
  on screen connecting the two.

  "Something else" sits as the **fourth peer** of breakfast/lunch/dinner
  rather than an advanced option, which is the M20 generalisation made
  visible: a monthly pickle box is an ordinary thing for a home kitchen to
  sell.

- **The corporate funnel — a queue, a notification, and a quote somebody
  can actually accept.** `CorporateInquiry` had a live public POST, a
  203-line form behind it, and **nothing anywhere that read a row**. One
  Diwali corporate order is ₹5k–₹50k against ₹120/day for a meal plan, so
  the leads sitting unread were the most valuable thing being discarded.

  `/admin/corporate` is the missing reader. Every admin is now notified on
  inbound, `void`-called outside the write, capped at ten recipients, and
  the public POST is throttled to 5/60s like its sibling intake — it had
  been on the app-wide 120/min while fanning out a message per admin per
  channel.

  **`CorporateQuote` + `CorporateQuoteLine`**, and a tokenised public page
  at `/corporate/quote/[token]` — no login, because procurement will not
  make an account to accept a quote. Rules worth not undoing:

  - **The token is a bearer credential.** Only its SHA-256 hash is stored,
    like `PasswordResetToken`. Not-found and revoked are byte-identical
    responses, so a stale link cannot be probed for whether it was ever
    real. Re-sending rotates it, killing the previous link.
  - **Accepting is a POST, never a GET.** An email-security scanner
    following the link must not accept a ₹50,000 order.
  - **The claim is a conditional `updateMany`.** A link forwarded to
    finance and opened twice at once accepts exactly once —
    `IdempotencyService` cannot help, it is user-scoped and this caller is
    anonymous. The losers get the receipt, not a 409.
  - **Every line names a kitchen, even a fully custom one.** Seller order
    visibility, notifications and payouts all resolve ownership through
    the vendor, so a line naming none is work nobody can see and money
    nobody can be paid.
  - **`total` is stored, and tax and delivery are their own columns.**
    Nobody can accept a number that is not the number they will be
    invoiced.
  - **Acceptance creates no `Order`s.** `Order.userId`,
    `OrderItem.addressId` and `OrderShipment.addressId` are all required
    and a `CorporateInquiry` has no user and no address — the schema
    cannot express a corporate order. Writing one anyway would push an
    uncollected five-figure amount into GMV, into the payouts queue as a
    real debt to a home cook, and through `computeCashback` as ~5%
    credited to an account auto-created for a stranger. The screen says so
    where an admin will read it.

  28 e2e cases, including the concurrent-accept race and the four token
  states.

- **A HomeKrafter can list a handcrafted gift.** `kind`, `shippingScope`
  and `isSnack` shipped on `Product` with readers and **no write path** —
  nothing but a direct database edit could set them, so `/gifts` was live
  and permanently empty and the snacks flag was decoration. All three are
  now on `POST/PATCH /seller/listings`, optional and defaulting to what a
  pre-M20 listing was.

  **The listing form branches on kind.** A jeweller is not asked whether
  their earrings are gluten-free, the category picker only offers the
  categories on that side of the catalogue, and switching kind clears a
  category that no longer applies rather than leaving a value nothing
  displays.

- **Craft catalogue seeded** — four categories (twelve in total, matching
  the client's tile list), two craft makers with real storefronts and
  logins, eight listings. `prisma/seed-crafts.ts`, additive and safe to run
  against production like `seed-meal-plans.ts`.

  **No photography on any of them.** We hold no craft images and CLAUDE.md
  forbids fabricating product imagery, so these render through
  `ImageSlot`'s labelled placeholder until a maker uploads their own.

- **`/gifts`**, the handcrafted-gifts catalogue, saying plainly on the page
  that these post nationally while food does not. That is not a detail to
  discover at checkout.

- **"Homemade, Your Way"** — four ways to order, rendered from
  `waysToOrder` in `lib/data/site.ts`. The section it replaces was itself a
  repair after laundry was cut from a hard-coded row and left a hole; a
  list makes the next removal a deleted array entry.

- **"Backed by"** — CUNA, ISB AIC and CGC, as text rather than logos.
  Reproducing a mark is a separate permission from stating a relationship
  and we hold neither in writing. **Confirm each before this is public.**

### Changed

- **The home page's product rail became a people rail.** "This week's small
  batches" is now **"Meet the Hands Behind the Flavours"** — four kitchens
  with their story and their bestseller. On a platform whose whole thesis
  is trusting a stranger's kitchen, the home page never showed a cook.
  `getFeatured` is untouched and still feeds `/shop`.
- **The wallet cashback band is now the meal-plan band** — "Ghar Ka Khana,
  Every Day". Edited in `homePromoBands`, not hardcoded in JSX, so the
  `/admin/collections` editor still reaches it.
- Hero is **"Everything homemade"** with two equally weighted CTAs, one per
  vertical. Nav is Homemade Food · Handcrafted Gifts · Gift Hampers ·
  Occasions · About — a rename, not a re-route: `/shop` is unchanged, so
  every indexed URL still resolves.
- Headings per the client: "Thoughtful Handkrafted Gifts for Every
  Occasion", "Explore Homemade Favourites", "Homemade on Your Feed",
  "Gifts that feel personal".

### Fixed

- **Two notifications racing for the same recipient silently dropped one
  of them — in production, not only in tests.** The first time a user is
  messaged in a category, `NotificationsDeliveryService` writes their
  `NotificationPreference` row as a read followed by a create on a unique
  key. `deliver()` is called concurrently by design: `OrdersService.create`
  fires two `void` deliveries back to back and `OrderNotificationsService`
  fans out over `Promise.all`. Two landing on the same `(userId, category)`
  before either commits means both miss the read and both insert, and
  Postgres rejects the loser with P2002.

  Because every caller `void`s the result, that exception was invisible and
  took the **whole** notification with it — not one channel of it. Losing
  the race is now the ordinary case it always was: the loser adopts the row
  the winner just wrote. M18's rule that every path writing `Order.status`
  owes the buyer a message was true of the call sites and untrue of the
  delivery underneath them.

- **Withdrawing the link of an *accepted* quote rewrote the deal as a
  draft.** `revoke` set `status: 'draft'` unconditionally. For a `sent`
  quote that is the point — nobody should be reading that number any more,
  so it becomes re-pricable. Applied to an accepted one it undid three
  things at once: the admin queue showed a closed deal as never sent,
  `acceptedAt`/`acceptedName` sat on a row calling itself a draft, and
  `PATCH .../quotes/:id` — drafts-only, 409 on a sent quote precisely so
  nobody edits a number a customer is reading — quietly reopened on a
  number a customer had already agreed to.

  Only a `sent` quote falls back now. Killing the link after acceptance is
  still allowed, because a forwarded email should stop working once the
  deal closes; it just no longer rewrites what happened. Found by revoking
  an accepted quote against production.

- **The e2e suite could be answered by a completely different server.**
  `request(server)` opens an ephemeral listener when `server.address()` is
  null and closes it again as soon as that one response lands. So request A
  bound a port, request B reused it without adopting the listener, and A
  then closed it out from under B — releasing the port back to an OS that
  hands ephemeral ports to whatever asks next. Observed: an intermittent
  `405 {"code":"MethodNotAllowed"}`, an envelope this API cannot produce.

  This is what the "notification timing flake" actually was. The dangerous
  half is the half that does not fail — a foreign server can also return a
  status a test accepts. The harness now binds once per spec file, and
  `createActor` reports the response body instead of a bare
  `expected 201, got 404`, which is the diagnostic whose absence kept this
  misfiled.

- `/meal-plans` reproduced the prerender landmine `/hamper` documents:
  `getBuyerCoords` swallows the error `cookies()` throws during a
  prerender, which hides the per-visitor signal from Next and leaves the
  route statically eligible — so the build fetched the catalogue at build
  time and failed when the API wasn't up. `force-dynamic`, like its
  siblings.
- **`GET /categories` never returned `group` or `sortOrder`**, so the
  seller listing form's craft category picker was permanently **empty** —
  a HomeKrafter could pick "Handcrafted gift" and then had nothing to file
  it under. The client resolves an absent `group` to `food`, which made
  every category look like a food one. Found by exercising the write path
  on production, not by reading the code: a column with no reader is the
  same bug as a column with no writer, and this milestone shipped one of
  each. Category listing now also honours `sortOrder`, which the schema
  already documented as driving the home page tiles and which nothing
  ordered by.
- `StatusPill` knew none of the corporate or quote statuses, so a sent
  quote and an expired one rendered identically. Added, plus a `tone`
  override for the one real collision: an accepted *snack order* is still
  in progress (gold), while an accepted *quote* is the outcome the whole
  funnel exists for (success).
- The generated corporate migration would have failed on production —
  `ADD COLUMN "updatedAt" NOT NULL` with no default against a table that
  already holds rows. Backfilled from `createdAt`.
- `mapProduct` never returned `isSnack`, so the seller's edit form read the
  "also list this on my snacks menu" checkbox as unticked on a listing that
  was already on the menu — and saving would quietly have taken it off.
  Caught by the new e2e, not by reading the code.
- Dropped `Product.isSubscribable`, added two commits earlier. Nothing read
  or wrote it, and `MealPlan.productId` already records that a listing is
  sold on subscription **and which plan** — so it was a second, weaker
  source of truth for one fact.
- `mapMealPlan` sent `mealType: null` while every sibling optional field on
  it sent `undefined`, so the field arrived as an explicit `null` the
  client type didn't declare. `?? undefined`, and it drops out of the JSON
  like the rest.

## [M19] — The wallet stops minting money, and the apply form gets honest — 2026-08-04

Planned as "trim the apply form, hide laundry, add corporate ordering,
build food subscriptions." A full plan review (two independent reviewers
per phase, run without sight of each other) rejected the subscription
premise on every dimension it measured, and found two money problems
underneath it. Subscriptions are **held**, not cancelled — the plan and
its unhold conditions are recorded. This entry is the first slice: the
money bug, and the silent-failure class the review kept finding next to it.

### Fixed

- **Auto top-up credited real spendable balance that nobody paid for.**
  `WalletService#maybeFireAutoTopupTx` posted a `credit`/`topup` ledger
  entry for `AutoTopupRule.topupAmount` after any debit that dropped a
  wallet below its threshold — with **no Razorpay charge and no captured
  payment behind it**. `PUT /wallet/auto-topup` is owner-scoped and its
  DTO capped nothing, so any signed-in shopper could set a large
  `topupAmount`, spend once, and mint balance that buys real food from
  real home kitchens who then draw real payouts against it.

  Auto-top-up now credits nothing and logs when a rule would have fired;
  `setAutoTopup` refuses `enabled: true` with a 400 (turning an existing
  rule *off* still works); both amounts are capped at ₹25,000 so a
  re-enabled rule can never be unbounded. Re-enabling means wiring a real
  recurring mandate first.

  The bug survived review because `wallet.controller.ts`'s own doc comment
  asserted that admin `adjust` was the only ungated credit path. It wasn't.
  That comment now says so, at length — a comment asserting an invariant
  the code does not hold is worse than no comment.

  `scripts/audit-uncollected-topups.sql` finds what already exists.
  The legitimate path always sets `refId`; this one never did, so
  `category = 'topup' AND refId IS NULL` is exactly the uncollected set.

- **Three forms swallowed every failure.** `SellerApplicationClient`,
  `CorporateInquiryClient` and admin `SellersClient` all ran their submit
  or approve through `try/finally` (or a bare `await`) with no `catch`.
  A failed request re-enabled the button and told the user nothing.
  `POST /seller-applications` is throttled at 5/60s, so the real sequence
  was: submit fails silently, click again, hit the throttle, still
  nothing, leave. On `/corporate` that is a five-figure lead disappearing.
  All three now catch, and render the message in an `aria-live` region.

### Added

- **The apply form matches what Homekrafted actually sells.** "Home chef
  (food)" is now the first category and the default selection; the laundry
  and cleaning chips are gone. The delivery-distance question moved behind
  an optional disclosure — a cook who wants to serve two sectors is the
  only person who knows that, and the old mandatory dropdown quietly
  committed everyone to 10 km.

- **Somebody outside the tricity can finally apply.** The area picker gains
  "Somewhere else" plus a free-text locality, and the application is filed
  as a **waitlist** entry that says so on the confirmation screen — rather
  than promising a decision the system has already decided not to make.
  `PATCH /admin/sellers/applications/:id/area` is how an admin resolves one;
  without it the waitlist would be a dead end.

### Fixed

- **Approval planted every unresolvable area at Chandigarh's centre.**
  `approveApplication` fell back to `TRICITY_CENTRE` whenever `areaById()`
  missed, so an out-of-area kitchen sorted ~0 km from every buyer and passed
  every delivery-radius filter. The fallback is gone; approval now refuses,
  naming the place. The guard is on **resolvability**, not on the literal
  `"other"` — legacy rows and typos went down the same path. The mock in
  `client/lib/api/admin.ts` carried an identical fallback and got the same
  guard, because a mock that behaves differently teaches the wrong thing.

- **Making the radius optional was a no-op without a migration.**
  `deliveryRadiusKm` was `Int NOT NULL DEFAULT 10`, so
  `deliveryRadiusKm || defaultRadiusKm` always saw a truthy 10 and
  `PlatformSetting.defaultDeliveryRadiusKm` was unreachable. The column is
  now nullable with no default; existing rows keep their stored answer.

- **`vendorTypeForCategory` was a cast, not a map.**
  `category as unknown as VendorType` compiled fine with `home_chef` added
  and would have thrown a Prisma invalid-enum error at `vendor.create`
  **inside the approval transaction** — an admin clicking approve gets a
  500. It is now an exhaustive `Record`, so the next category added fails
  to compile instead.

### Changed

- `GET`/`PUT /wallet/auto-topup` return `active: false` and
  `unavailableReason`. `server/` is shared with the native apps, so a
  client that only read `enabled` would tell people the feature works.
  Branch on `active`.
- The `/wallet` auto-top-up editor is now a **paused status card** showing
  any saved rule read-only. Not a disabled toggle under a promise that is
  now false, and not hidden — the people who most need the notice are
  exactly those who configured a rule.
- The mock wallet (`NEXT_PUBLIC_USE_MOCK=true`) no longer credits
  auto-top-up either. A mock that still minted balance would show a
  different wallet than real users get, which is how this stayed invisible.

### Documented

- `docs/LAUNCH-READINESS.md` §0.0 — the production audit, with the query
  and the rule that clawbacks go through `POST /wallet/adjust`, never a
  ledger deletion.
- `docs/LAUNCH-READINESS.md` §3b — **the platform collects no
  commission.** `commissionPct` is modelled on the admin dashboard and
  never deducted; `Payout.amount` is gross. A hard gate on anything
  recurring, since a daily subscription multiplies a per-order loss.
- Corrected `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/PRD.md` and
  `docs/DESIGN-SYSTEM.md`, which all still described auto-top-up as a
  working feature.

### Removed

- **Laundry, Cleaning & Ironing is withdrawn from the web.** Nav, footer,
  home page, sitemap, OG copy, the reels rail, the admin type filter and
  the seller nav no longer reach it; `/laundry` returns a real 404 and
  `POST /laundry/bookings` and `/laundry/subscriptions` return **410
  Gone**. Doing only one half would have been the worst option available:
  404ing the seller's pickup screen while bookings stayed creatable would
  produce orders no HomeKrafter could ever see.

  The models, `LaundryModule` and the order-history merge all stay, so a
  customer who booked a pickup last month still finds it in
  `/account/orders`. Hiding a service must not erase what people already
  paid for, and bringing it back is a revert rather than a rebuild.
  `ChannelRule` gains `enabled`, read through `isChannelEnabled`.

  The home page's "One home, three crafts" band was **two** `1fr 1fr`
  grids, not one, so deleting the laundry card would have left a single
  card beside a hole for every visitor. Rebuilt as one grid of the two
  remaining crafts with the app panel spanning underneath.

### Added

- **Meal subscriptions — the recurring product the platform did not
  have.** `MealPlan` → `MealSubscription` → `MealDelivery`, with
  30-minute delivery brackets, pause, resume, per-day skip and cancel.
  This replaces `LaundrySubscription`, which had no management surface,
  no pause/skip/resume and no generation job: it recorded intent and
  produced nothing.

  **A cycle is prepaid, in one wallet debit, and nothing charges in the
  background.** That is not a simplification — there is no saved card and
  no recurring mandate, and this is the same milestone that opened by
  deleting a path which credited wallet balance nobody paid for. A daily
  auto-charge on that footing would be the identical mistake pointed the
  other way. It also avoids the worst failure a daily-food product can
  have: "lunch didn't arrive because you were ₹20 short." When UPI
  AutoPay is wired, `amountPaid` + `mealsRemaining` is the seam.

  The rules that carry the design, each with a test:

  - The debit is posted **last, inside the same transaction** as the
    subscription and its deliveries, so an insufficient balance rolls all
    of it back. Nobody ever holds a schedule they did not pay for.
  - `pricePerMeal` is **snapshotted at subscribe time**. A kitchen raising
    its price cannot change what somebody already agreed to pay.
  - **A skipped meal is owed, not lost** — the cycle grows a day at the
    far end. Paid for 24 meals, get 24 meals.
  - **Cancelling moves no money.** Same rule M15 set for returns: an
    automatic refund makes the most abusable path the most frictionless,
    and the loss lands on a home cook who already bought the ingredients.
  - `MealPlan.maxSubscribers` is the **first capacity ceiling the platform
    actually enforces**. `VendorProfile.capacityPerDay` has existed since
    M16 and is read in sixteen places, none of them the order path. This
    one is counted inside the subscribe transaction, so two simultaneous
    buyers cannot both take the last seat.
  - A **paused** subscription keeps its seat; a **cancelled** one gives it
    back. Somebody away for a week has not given up their tiffin.
  - `meal-brackets.ts` never reads the clock, so a Server Component can
    compute a window once and ship it as text — the M12 React #418 lesson.

### Fixed

- **The notification e2e was flaky, and got flakier.** Delivery is
  fire-and-forget by design, so a test could end with an `INSERT` into
  `Notification` still in flight; `resetDatabase` then truncated
  underneath it and the *next* test polled forever for a row that had been
  written and destroyed. Raising the poll deadline cannot fix that case —
  the row is gone, not late — so the spec now drains before each reset.
  Adding one more spec file was enough to expose it, on a different test
  each run.

## [M18] — Hampers as listings, order notifications, password reset — 2026-08-03

Two product changes and one long-standing gap. The gap is the one that
had been "done" the longest: the notification fan-out has existed since
M9 and the order lifecycle never called it, so a buyer heard nothing
after checkout and a HomeKrafter got an in-app row they'd only see by
opening the portal.

### Changed

- **A gift hamper is now a listing, not something a buyer assembles.**
  The three-step builder (pick a box tier, fill it from the whole
  catalogue) is gone. `Product.isHamper` marks a listing a HomeKrafter
  assembles and prices themselves, and `/hamper` is the catalogue
  filtered on it. Two reasons: the person who knows what travels well
  together and what's in season is the one making it, not the buyer
  guessing; and a hamper is now an ordinary `Product`, so it inherits
  reviews, availability, distance filtering, cart, checkout and search
  instead of needing its own version of each.

  The flag is a *listing attribute*, deliberately not a `Category` — a
  hamper is still a sweets or pickles hamper, and overloading the browse
  taxonomy would force a false choice. It stays visible in `/shop` and
  search: hiding it there would cost the kitchen sales for ticking a box.
  Existing listings in the "Hampers" category are backfilled, so the page
  isn't empty on deploy and nobody re-ticks anything.

  `Hamper`, `HamperItem`, `HamperBox` and `POST /cart/hamper-items` are
  **not** dropped — pre-M18 orders reference them and a customer's order
  history has to keep rendering. Nothing new should build on them.
- **Transactional notifications default to WhatsApp on.** In-app-only was
  honest while nothing could send; it is wrong now. Order, laundry,
  snacks, wallet and account default to WhatsApp + email + in-app;
  `promo` stays in-app only, because opting somebody into marketing on
  WhatsApp is how a sender gets blocked — and a block is per-sender, so
  one promo would cost every future order update to that person. SMS
  stays off outside OTP: it duplicates WhatsApp at a per-message cost.
  The migration only touches rows still at the exact old default, so
  nobody who muted themselves gets un-muted.
- **The runtime feature-flag mechanism (M17) went with its only flag.**
  `hamperBuilderEnabled` gated the builder; with the builder gone it was
  dead config in the DB, the admin panel and the client. `lib/features/`,
  `FeaturesProvider` and the root layout's per-render settings fetch are
  removed with it. `GET /settings/public` and `PUBLIC_SETTING_KEYS` stay
  — an empty allowlist is still the seam a future public setting goes
  through, and its tests were rewritten rather than deleted.

### Added

- **Order notifications, both directions (`OrderNotificationsService`).**
  Every path that writes `Order.status` — buyer checkout, HomeKrafter
  advance, admin override, wallet capture, Razorpay webhook, cancellation
  — now messages the buyer, and a new order or a cancellation messages
  each HomeKrafter in it (once per kitchen, not per line, with the items
  named so they can start without opening anything). Fire-and-forget
  throughout: a paid order must never roll back because a message failed.
- **Password reset (L2 of `docs/LAUNCH-READINESS.md` §2).** There was no
  way back into an account whose password was lost. `POST
  /auth/password/forgot` and `/auth/password/reset`, plus
  `/forgot-password` and `/reset-password`. The token is 32 random bytes
  stored SHA-256-hashed, single-use, one-hour expiry; requesting a second
  link kills the first; a reset revokes every session and adds `email` to
  `authProviders` — which is how an approved HomeKrafter with no password
  gains one. Forgot **always answers the same**, so the endpoint can't be
  used as an account-existence oracle.
- **A scoped OTP test code.** `OTP_TEST_CODE` verifies without an SMS,
  but only for a number in `OTP_TEST_PHONES` and never for an admin.
  Phone OTP creates an account for an unrecognised number, so an
  unscoped fixed code would be a complete authentication bypass rather
  than a testing shortcut — the scoping *is* the feature. Proven by
  mutation: deleting the allowlist check fails exactly one test.

### Operations and policy

- **Database backups (`scripts/backup-db.sh --install`).** There were
  none. Nightly `pg_dump -Fc`, 14 kept, each one verified with
  `pg_restore -l` immediately after writing and deleted if it doesn't
  read back — a backup nobody has read is a guess. `--restore-drill`
  restores the newest dump into a throwaway database and prints row
  counts. Still local-disk only: this covers a bad migration and a
  dropped table, not losing the box.
- **Uptime checks (`scripts/healthcheck.sh --install`).** `/health` and
  `/health/db` had existed since M8 with nothing looking at them. Every
  five minutes, plus the web process and the public HTTPS URL; three
  consecutive failures restarts the affected pm2 process, because one
  failure is a blip and restarting on it turns a hiccup into an outage. A
  failing `/health/db` is reported but never restarts anything — if
  Postgres is down, bouncing the API destroys the evidence.
- **Log rotation** documented (`pm2-logrotate`). pm2 logs filling the
  disk looks exactly like an application failure.
- **Policy pages** — `/terms`, `/privacy`, `/refunds`, `/contact`, in the
  footer of every page and in the sitemap. Razorpay won't activate a live
  account without a published refund policy and a reachable contact.
  Written from what the code enforces, not from a template: the
  cancellation cut-off, the seven-day return window and the wallet-first
  refund on those pages are the rules the server actually applies. While
  `lib/legal.ts` holds placeholders for the registered name and address,
  every page carries a banner saying so — a policy with an invented
  address looks compliant while being false. **They have not been
  reviewed by a lawyer.**

### Tests

- 240 e2e tests (was 189), 88 + 88 unit. New specs: `otp-bypass`,
  `password-reset`, `hamper-listings`, `order-notifications`.
- `resetDatabase` now retries on deadlock. Fire-and-forget notification
  writes outlive the request that triggered them, and `TRUNCATE CASCADE`
  in the next test's setup deadlocked against them. Retrying is right;
  making delivery synchronous to suit the tests would not be.

## [M17] — Tests, CI and runtime feature flags — 2026-08-02

Phase 2 left two items open. This closes both — and the first one
immediately earned its keep by finding a real bug in code that had been
shipped, reviewed and manually verified.

### Added

- **A test suite, in three layers (L4).** 365 tests. `client/lib/**` unit
  tests for the pure modules that decide what the app may do (the
  scheduler, the channel matrix, occasion grouping, geo, formatting,
  SEO); `server/test/unit/` for CSV escaping, the trust model,
  availability defaulting and settings parsing; and `server/test/e2e/` —
  **a real Nest app against a real Postgres, no mocks** — for everything
  expressed as a query. Prisma is never mocked in the e2e layer: a
  mocked one would let a scoping test pass while the query said
  something else entirely. See `docs/TESTS.md`.
- **CI (`.github/workflows/ci.yml`).** Typecheck, lint, unit, e2e (with a
  Postgres service) and both builds, on every push and PR. `migrate
  deploy` against an empty database is part of it, so a broken migration
  lineage fails here rather than during a deploy.
- **Cross-package parity test (L1).** `client/lib/geo.ts` and
  `server/src/common/geo.ts` each carry a copy of the tricity area table
  because the packages have no shared build. CLAUDE.md has always said
  they must stay identical and nothing checked. A drift of 0.0001° — 11
  metres — now fails the build. Verified by mutation.
- **Runtime feature flags (the open half of M5).** `GET /settings/public`
  serves an allowlisted subset of platform settings, and `lib/features/`
  threads it from the root layout to every reader — the `/hamper` route
  gate and all four client components resolve one value, so a flip can
  no longer open the route while the buttons still say "coming soon".
  An admin flips it on `/admin/settings`.

### Fixed

- **An approved HomeKrafter could not log in at all.** Approving an
  application mints an account with **no password** — deliberate, since
  an admin should never set someone's — reachable by phone OTP
  (`authProviders: ['phone']`). But the HomeKrafter sign-in tab offered
  only email and password, so `POST /auth/login` answered "Incorrect
  email or password" for a password that had never existed, and there was
  no other door. Every kitchen onboarded through the real application
  flow was locked out of the product it had just been approved for. The
  tab now leads with Phone; the email path no longer falls through to
  account creation, and a 401 there says to use the phone tab.
- **Every real HomeKrafter was shown another kitchen's identity.** The
  portal resolved the signed-in seller by looking the session user up in
  the **mock** `lib/data/sellers.ts` list; a real kitchen is never in it,
  so the miss fell through to a demo record. A genuine HomeKrafter saw a
  seeded demo kitchen's name in the header and its `vendorId` behind
  their storefront links. Added `GET /seller/me` — which had no
  equivalent before — and the client now reads its own record from the
  session, keyed by user id so it cannot survive into another account.
- **`/admin/login` ignored the credentials it was given.** The handler
  called `signInAsAdmin()` and discarded the typed email and password, so
  any email plus any four characters authenticated as the seeded admin.
  The page is publicly routable, so this was full administrative access —
  settling payouts, granting verification badges, suspending users — to
  anyone who found the URL. It now performs a real `POST /auth/login` and
  verifies the returned role, signing a non-admin straight back out.
- **The seeded admin's credentials shipped in the public JS bundle.**
  `AuthContext` is a `"use client"` module and held the demo emails and
  the shared seed password as constants, so `admin@homekrafted.example`
  and its password were readable with view-source on the live site, where
  that account exists. Removed, along with the `signInDemo` /
  `signInAsSeller` / `signInAsAdmin` helpers and every "continue as
  demo ___" button. The seeded accounts still exist and are still how the
  site is tested — their credentials live in `docs/TESTING.md` and a
  tester types them into the ordinary form.
- **`"false"` evaluated as `true` on every boolean field in the API.**
  The global `ValidationPipe` runs with `enableImplicitConversion`
  (query DTOs need it so `?days=30` is a number); for a `Boolean` field
  that conversion is `Boolean(value)`, and `Boolean('false')` is `true`.
  Every non-empty string therefore set a flag to **true** and returned
  200 — including `PATCH /admin/sellers/:id/verification`, where
  `{"fssaiVerified": "false", "identityVerified": "no"}` **granted both
  badges**. It reached 24 fields across 18 DTOs: wallet auto-top-up,
  review moderation, user suspension, and a HomeKrafter's "am I making
  this today" switch. In every one of them it failed in the *enabling*
  direction, and `"false"` is exactly what an HTML form field or a
  hand-written `curl` sends. Fixed with `@BooleanField()`, now the only
  correct way to declare a boolean request field: it reads the raw value
  before conversion, accepts the four unambiguous spellings, and 400s
  anything else rather than guessing at `"yes"`.
- **Site revalidation dropped from an hour to a minute.** A route's
  `revalidate` caps how fresh it can be, whatever the underlying fetch
  says — so `/` and `/collections` at 3600s would have kept saying
  "coming soon" for up to an hour after the flag opened `/hamper`. The
  interval now follows the fastest-moving thing on the page.

### Changed

- `lib/features.ts` became `lib/features/` — `index.ts` (types and the
  held-by-default fallback), `server.ts` (`getFeatures()` for Server
  Components), `FeaturesContext.tsx` (`useFeatures()` for client ones).
  The flags are runtime values now, not build-time constants.
- The admin settings screen's "not here on purpose" note is gone,
  replaced by the toggle it was explaining.

### Notes

- **Every flag fails closed.** The default, the fallback when the
  settings endpoint is unreachable, and the parse of any stored value
  that isn't exactly `'true'` all resolve to *held*. A flag that fails
  open is a flag that ships itself during an outage.
- **`GET /settings/public` is an allowlist, not a denylist.** A new
  setting is private until it is named in `PUBLIC_SETTING_KEYS`. The
  setting sitting next to the flag is the commission rate.
- **Still owed:** browser-level tests for the dialog focus traps
  (`MobileDrawer`, `LocationPrompt`) — jsdom would assert that markup
  looks like markup — and load testing.

## [M16] — Phase 2 — 2026-07-31

Phase 1 made trust *mechanically* possible: a review can be written, a
dispute can be answered, a HomeKrafter can be paid. But the profile that
trust attaches to was still a store page — a banner, a bio and a product
grid. Phase 2 starts there.

### Added

- **Rich HomeKrafter profiles (H5).** `VendorProfile` (1:1 with `Vendor`)
  and `VendorPhoto`: story, tagline, what they are known for, languages,
  working days and hours, preparation and response time, daily capacity,
  minimum order, hygiene and packaging notes, cancellation/return/custom
  order policies, FSSAI licence, social links, kitchen photos. The
  storefront now leads with the profile, because the question a buyer is
  answering on a home-kitchen page is not "which jar" but "do I want food
  from this person's house".
- **Verification, admin-only.** `PATCH /admin/sellers/:id/verification`
  sets identity / address / FSSAI. Expanded inline from the seller row,
  showing the submitted licence number, profile completeness and a link
  to the live storefront. Notifies the HomeKrafter with what was granted
  or withdrawn plus the admin's note, and audits the full before/after
  flag state.
- **Trust signals, computed.** A tier ("Trusted kitchen") plus every
  check behind it — the three verifications, review aggregate, delivered
  order count, tenure, cancellation rate — each with its real detail
  line, met and unmet. Derived achievement badges (`250+ orders`,
  `Top rated`, `2 years on Homekrafted`) alongside.
- **`/seller/profile`** with a completeness meter that names what is
  missing in plain words ("Your story", "Kitchen photos") rather than
  showing a percentage and stopping.

- **Occasion hub and gift guides (H8).** `/collections` is a real
  destination now: what is coming up, with a countdown; gift guides; and
  evergreen occasions listed separately. `Collection` became a first-class
  gift guide with its own page at `/guides/[slug]`, so a guide that
  belongs to no occasion ("If you have never ordered home-made before")
  finally has somewhere to live and something to link to. The home page
  gained a seasonal band, and its "Shop by occasion → View all" now goes
  to the hub instead of dumping you on `/shop`.
- **`/admin/collections/occasions`** — where festival dates get rolled
  forward, with taglines for the hub cards.
- **Seller analytics (H6).** `/seller/analytics` — earnings over time,
  busiest weekdays, what sells, repeat rate, and period-over-period
  deltas, across 7/30/90-day windows. The portal had eight screens and
  none of them answered "what is selling, and when".

- **Accessibility pass (M3).** A skip-to-content link (first in the tab
  order — a keyboard user previously tabbed through the announcement bar,
  the header and the whole nav on every page before reaching anything),
  a focusable `<main>` landmark for it to target, focus management on
  both modals, and one shared screen-reader-only utility replacing three
  copy-pasted local ones. Real alt text landed with H7.
- **Admin reports, exports and settings (M5).** A date range on
  analytics (was pinned at 14 days), CSV exports for orders,
  HomeKrafters and payouts, and a settings screen for the commission
  rate and default delivery radius — both previously constants in
  source, changeable only by shipping a build.
- **Pre-order follows the kitchen (M2).** Per-HomeKrafter prep time,
  weekly cooking days and specific days off with reasons, a 14-day
  horizon (up from 7), a "next available" line on the storefront, and
  closed days struck out on the picker instead of silently missing.
  `GET /vendors/:slug/availability` is public, because the picker runs
  before anyone signs in.
- **`next/image` everywhere (H7).** `ImageSlot` rendered a raw `<img>`,
  so a HomeKrafter's phone photo shipped at whatever resolution their
  camera produced, in the original format, to every buyer's phone.
  Now AVIF/WebP with a responsive srcset, per-call-site `sizes`, and
  `priority` on the two images that are actually an LCP. Measured on the
  home hero: **265 KB → 59 KB** at 640px, a 78% saving.
- **Real alt text.** `ImageSlot` used to put `role="img"` on the wrapper
  with the placeholder caption as its label and mark the real image
  `aria-hidden`, so every product photo announced its filename
  ("MANGO THOKKU — HERO"). The image now carries proper alt, and
  genuinely decorative art (storefront banner, category tile, guide
  cover) carries `alt=""` because the name is already the next thing in
  the DOM.
- **`/uploads/*` now works in local dev.** It is served by nginx in
  production and by nothing on :3000 in dev, so an uploaded photo used to
  404 locally and render in production — the worst way round for a bug to
  behave. A dev-only rewrite proxies it to the API.

### Caught in review

- **The closed mobile drawer was fully tabbable.** It slid off-screen
  with `translateX(100%)` and stayed in the tab order, so Tab on any page
  walked through the entire closed menu — and because the panel also
  carried `aria-hidden="true"`, focus could land on elements assistive
  tech had been told didn't exist, which is a violation in its own right.
  Fixed with `visibility: hidden`, delayed by the animation duration so
  the slide-out still plays.
- **Both modals claimed `aria-modal="true"` and did none of what that
  obliges.** Focus never moved in, Tab walked straight out into the page
  behind, and the location prompt ignored Escape. Both now move focus in,
  trap Tab at each end, and return focus to whatever opened them —
  landing back at the top of the document after closing a menu is how a
  keyboard user loses their place. Escape on the location prompt maps to
  "skip" rather than a silent close, because dismissing is a real answer
  there and it records that we asked.

### Decisions worth keeping

- **CSV exports neutralise spreadsheet formulas.** A cell beginning `=`,
  `+`, `-`, `@`, tab or CR is executed by Excel, Sheets and LibreOffice,
  so a HomeKrafter naming their shop `=cmd|'/c calc'!A1` would get it run
  on the machine of whoever opened the export. Every value passes through
  one escape function that quotes it and prefixes a leading formula
  character — applied at the single choke point, so it can't be forgotten
  per column.
- **The settings screen only holds settings something reads.** A screen
  full of knobs that change nothing is worse than no screen: it tells an
  admin their change took effect. `commissionPct` drives the analytics
  commission line and says on its face that it is modelling only;
  `defaultDeliveryRadiusKm` is read at seller approval.
- **Feature flags deliberately did not move into the database.** Four of
  `lib/features.ts`'s call sites are client components deciding button
  copy; only the route is the real gate. A DB flag would open the gate
  immediately and leave those four saying "coming soon" until the next
  deploy, and a half-open feature is worse than a closed one. Making them
  runtime-correct needs the flag threaded from the root layout through a
  context — its own change, logged as still open in the audit.

- **The rolling-day scheduler was extended, not replaced.**
  `getScheduleDays` gained an optional `availability` argument and every
  default reproduces the pre-M16 behaviour exactly — a caller with
  nothing to pass gets the same rolling week, the same 90-minute lead,
  the same expired-window handling.
- **Availability is three separate things and stays that way**: the
  weekly pattern, the exceptions to it, and how much notice is needed.
  A recurring blackout rule would collide with the weekly pattern and
  make "am I open on the 14th" answerable two ways.
- **Absence is never a closure.** No working days means open every day;
  no prep time means the platform's 90-minute default, not zero. A
  HomeKrafter who has filled in nothing must not silently stop taking
  orders — the rule location filtering has followed since M12.
- **Closed days are shown, not dropped.** Struck through, unpickable,
  with the reason in the accessible name rather than only a tooltip. A
  date that just isn't there reads as a bug; "closed for Diwali" is
  information.

- **A HomeKrafter's revenue is their line-item share, never the order
  total.** A marketplace order can span several kitchens, so crediting
  each with the whole basket would overstate what a home cook earns and
  disagree with what they are paid. (The admin GMV figure does use whole
  orders — deliberately, as a platform-wide proxy, and it says so.)
  Measured on the seed data: three orders totalling ₹2,404 are ₹2,086 of
  actual earnings for the kitchen involved, because one of them was
  shared with another vendor.
- **Ratios are `null`, not `0`, when there is nothing to divide by.** A
  percentage change from an empty previous period is a division by zero
  wearing a percent sign, and "0% repeat customers" reads as a verdict on
  a kitchen that has simply not had orders yet. The UI says "no earlier
  period" and "not enough orders yet" instead.
- **`images.remotePatterns` is deliberately empty.** Uploads and bundled
  assets are both same-origin, so nothing needs allowlisting. Widening it
  to `**` to make a CDN work later would be deciding, silently, that we
  trust any host to serve images into our own pages.
- **Snack orders contribute nothing to the cancellation rate.**
  `SnackOrderStatus` has no `cancelled` member — a WhatsApp order that
  falls through is a conversation, not a state transition — so counting
  them as successes would report a flattering rate we cannot observe.

- **A seller cannot verify themselves.** The flags are absent from
  `UpdateSellerProfileDto` entirely, so `forbidNonWhitelisted` rejects an
  attempt with a 400 rather than dropping it silently; the service also
  assembles its Prisma payload field-by-field instead of spreading the
  DTO, so a field added later cannot reach a column by accident. A badge
  a seller can award themselves is worth nothing to the buyer who is
  trusting it.
- **Changing the FSSAI number clears the verification.** Otherwise
  editing the thing being verified preserves the badge that verified it —
  the one route by which a seller could have set their own.
- **The licence number is never published.** A buyer needs the verified
  fact; the identifier belongs to the HomeKrafter. It is returned to
  them and to admins only.
- **Nothing derived is stored.** Trust, badges and completion are all
  computed on read, for the reason M15 recomputes rating aggregates
  rather than incrementing them: a stored score has no owner and quietly
  stops being true. `cancellationRate` is `null` rather than `0` before
  anything has closed — an unknown rate is not a perfect one.
- **The score is never shown to a buyer as a bare number.** "75/100" is
  not something a shopper can act on, and a number with no working shown
  is exactly the kind of platform-invented metric that stops meaning
  anything. The storefront shows the tier and the full signal list.
- **An empty profile renders as a shorter page, not an empty one.** Every
  section is conditional; a kitchen approved this morning is the normal
  case. The gaps are named in the portal, to the person who can fill
  them.
- **Festival dates are absolute, not recurrence rules.** Diwali, Raksha
  Bandhan and Karwa Chauth are lunisolar and land on a different
  Gregorian date every year, so "repeats yearly on 8 Nov" would be wrong
  for exactly the occasions the hub exists to sell into. A person rolls
  them forward. `null` means evergreen — a birthday has no season, and
  sorting one into a countdown invents an urgency it does not have.
- **The seasonal band is temporary by design.** It appears only when the
  nearest dated occasion is within six weeks. A band that is always on
  screen is furniture, and nobody reads furniture.
- **The countdown is computed once, on the server.** `lib/occasions.ts`
  takes `now` as a parameter and never reads the clock itself, so nothing
  recomputes "today" during hydration — the failure recorded from M12
  (React #418). `/` and `/collections` carry `revalidate = 3600` so a
  static prerender cannot freeze a countdown at build time.
- **Seed verification is deliberately partial** — one kitchen fully
  verified, one with a licence submitted and unchecked, eight with no
  profile at all — so "verified" still means something on a seeded
  database and all three states are testable.

### Migrations

- `20260731130000_m16_vendor_profile` — `VendorProfile`, `VendorPhoto`,
  `VendorPhotoKind`.
- `20260731140000_m16_occasion_season_and_guides` — `Occasion.celebratedOn`
  / `tagline` / `imageSrc`, `Collection.imageSrc` / `featured` /
  `sortOrder`.
- `20260801090000_m16_vendor_blackout_dates` — `VendorBlackoutDate`.
- `20260801100000_m16_platform_settings` — `PlatformSetting`.

## [M15] — Phase 1 production readiness — 2026-07-31

A full production audit (`docs/PRODUCTION-AUDIT.md`) found the build was
unusually disciplined for its stage and that its gaps were not sloppiness
but **loops built from one end and never joined at the other**. Five of
them blocked launch. This milestone closes all five, plus the two things
that made the marketplace unusable and unfindable.

### Added

- **Site search.** There was none — anywhere. `SearchField` existed as a
  primitive used only by the dev gallery and admin orders; the header's
  search pill was a `<Link href="/shop">`; no endpoint took a query. Now
  `q` on `GET /products`, `/vendors` and `/snacks` (AND across terms, OR
  across each entity's fields, so "mango pickle" narrows rather than
  widens), a `/search` route fanning out to all three in parallel, and a
  real form in the header and the mobile drawer.
- **Review submission.** `POST /reviews` had shipped in M8 with **no call
  site anywhere** — `lib/api/reviews.ts` said so in its own comment — so
  every rating on the site was seed data. Now a `<ReviewForm>` reachable
  from a delivered order and from the product page, `/account/reviews`
  with a "waiting for your review" list, and ratings that actually move.
- **Buyer cancellation and returns.** `RefundStatus.requested` had been
  in the enum since M8 with nothing able to reach it; a buyer whose order
  went wrong could only file a support ticket nobody read.
- **Admin payout settlement** (`/admin/payouts`). A HomeKrafter could
  request a payout from M8.3b onward and nothing could act on it —
  `pending` was terminal in practice. Money went in and had no way out.
- **Admin dispute queue** (`/admin/support`). Tickets had been written
  since M7b and read by nothing. `SupportService.addMessage` even carried
  a comment reserving `sender: "agent"` for a surface that was never
  built. Customers can now see and reply to their own tickets too —
  `getSupportTickets` had had no call site either.
- **Reorder** (`POST /orders/:id/reorder`), which `/app-promo` had been
  advertising as an app feature the web didn't have.
- **Real follows.** `FollowButton` was `useState` with a comment
  admitting "no persistence yet"; `VendorFollow` had sat in the schema
  since M8.1 with no endpoint. Adds the endpoints, `/account/following`,
  and a follower count counted from the rows.
- **Error, 404 and loading boundaries** on all three surfaces. The app
  had none: `notFound()` landed on Next's unstyled default and any thrown
  render error whited out the document.
- **SEO.** Two of ~65 routes exported metadata. Adds `metadataBase`, a
  title template, per-route metadata and canonicals, `sitemap.ts` built
  from the live catalogue, `robots.ts`, and JSON-LD (Product with Offer,
  LocalBusiness per storefront, Organization + WebSite with a
  SearchAction).

### Changed

- **A review now requires a delivered order.** The old rule was "anyone
  signed in", with `verifiedPurchase` recorded as a decorative badge. An
  open review endpoint on a platform built on trusting a stranger's home
  kitchen is a review-bombing surface aimed at whichever HomeKrafter has
  three reviews. Delivered rather than merely not-cancelled: a review
  written while the parcel is still in the kitchen reviews the checkout.
- **Ratings and follower counts are recomputed from rows, never
  incremented** (`ReviewAggregatesService`) — and admin review moderation
  calls the same recompute, because a hide that leaves the average
  untouched is a moderator's action silently not applying.
- **`Order` gains `deliveredAt`**, stamped at both places an order
  actually reaches `delivered`. The return window counts from it rather
  than `placedAt`, which on a made-to-order item can be a week earlier.
- **The seed stopped inventing follower counts.** 612 followers with zero
  `VendorFollow` rows behind them was harmless only while nothing could
  follow.
- **A customer replying to a `resolved` ticket reopens it** — otherwise
  "that didn't actually fix it" lands in a bucket the queue treats as
  done.
- `/cart` split into a server wrapper plus `CartPageClient`, since a
  `"use client"` route file can't export `metadata`.

- **Occasion hub and gift guides (H8).** `/collections` is a real
  destination now: what is coming up, with a countdown; gift guides; and
  evergreen occasions listed separately. `Collection` became a first-class
  gift guide with its own page at `/guides/[slug]`, so a guide that
  belongs to no occasion ("If you have never ordered home-made before")
  finally has somewhere to live and something to link to. The home page
  gained a seasonal band, and its "Shop by occasion → View all" now goes
  to the hub instead of dumping you on `/shop`.
- **`/admin/collections/occasions`** — where festival dates get rolled
  forward, with taglines for the hub cards.
- **Seller analytics (H6).** `/seller/analytics` — earnings over time,
  busiest weekdays, what sells, repeat rate, and period-over-period
  deltas, across 7/30/90-day windows. The portal had eight screens and
  none of them answered "what is selling, and when".

- **Accessibility pass (M3).** A skip-to-content link (first in the tab
  order — a keyboard user previously tabbed through the announcement bar,
  the header and the whole nav on every page before reaching anything),
  a focusable `<main>` landmark for it to target, focus management on
  both modals, and one shared screen-reader-only utility replacing three
  copy-pasted local ones. Real alt text landed with H7.
- **Admin reports, exports and settings (M5).** A date range on
  analytics (was pinned at 14 days), CSV exports for orders,
  HomeKrafters and payouts, and a settings screen for the commission
  rate and default delivery radius — both previously constants in
  source, changeable only by shipping a build.
- **Pre-order follows the kitchen (M2).** Per-HomeKrafter prep time,
  weekly cooking days and specific days off with reasons, a 14-day
  horizon (up from 7), a "next available" line on the storefront, and
  closed days struck out on the picker instead of silently missing.
  `GET /vendors/:slug/availability` is public, because the picker runs
  before anyone signs in.
- **`next/image` everywhere (H7).** `ImageSlot` rendered a raw `<img>`,
  so a HomeKrafter's phone photo shipped at whatever resolution their
  camera produced, in the original format, to every buyer's phone.
  Now AVIF/WebP with a responsive srcset, per-call-site `sizes`, and
  `priority` on the two images that are actually an LCP. Measured on the
  home hero: **265 KB → 59 KB** at 640px, a 78% saving.
- **Real alt text.** `ImageSlot` used to put `role="img"` on the wrapper
  with the placeholder caption as its label and mark the real image
  `aria-hidden`, so every product photo announced its filename
  ("MANGO THOKKU — HERO"). The image now carries proper alt, and
  genuinely decorative art (storefront banner, category tile, guide
  cover) carries `alt=""` because the name is already the next thing in
  the DOM.
- **`/uploads/*` now works in local dev.** It is served by nginx in
  production and by nothing on :3000 in dev, so an uploaded photo used to
  404 locally and render in production — the worst way round for a bug to
  behave. A dev-only rewrite proxies it to the API.

### Caught in review

- **The closed mobile drawer was fully tabbable.** It slid off-screen
  with `translateX(100%)` and stayed in the tab order, so Tab on any page
  walked through the entire closed menu — and because the panel also
  carried `aria-hidden="true"`, focus could land on elements assistive
  tech had been told didn't exist, which is a violation in its own right.
  Fixed with `visibility: hidden`, delayed by the animation duration so
  the slide-out still plays.
- **Both modals claimed `aria-modal="true"` and did none of what that
  obliges.** Focus never moved in, Tab walked straight out into the page
  behind, and the location prompt ignored Escape. Both now move focus in,
  trap Tab at each end, and return focus to whatever opened them —
  landing back at the top of the document after closing a menu is how a
  keyboard user loses their place. Escape on the location prompt maps to
  "skip" rather than a silent close, because dismissing is a real answer
  there and it records that we asked.

### Decisions worth keeping

- **CSV exports neutralise spreadsheet formulas.** A cell beginning `=`,
  `+`, `-`, `@`, tab or CR is executed by Excel, Sheets and LibreOffice,
  so a HomeKrafter naming their shop `=cmd|'/c calc'!A1` would get it run
  on the machine of whoever opened the export. Every value passes through
  one escape function that quotes it and prefixes a leading formula
  character — applied at the single choke point, so it can't be forgotten
  per column.
- **The settings screen only holds settings something reads.** A screen
  full of knobs that change nothing is worse than no screen: it tells an
  admin their change took effect. `commissionPct` drives the analytics
  commission line and says on its face that it is modelling only;
  `defaultDeliveryRadiusKm` is read at seller approval.
- **Feature flags deliberately did not move into the database.** Four of
  `lib/features.ts`'s call sites are client components deciding button
  copy; only the route is the real gate. A DB flag would open the gate
  immediately and leave those four saying "coming soon" until the next
  deploy, and a half-open feature is worse than a closed one. Making them
  runtime-correct needs the flag threaded from the root layout through a
  context — its own change, logged as still open in the audit.

- **The rolling-day scheduler was extended, not replaced.**
  `getScheduleDays` gained an optional `availability` argument and every
  default reproduces the pre-M16 behaviour exactly — a caller with
  nothing to pass gets the same rolling week, the same 90-minute lead,
  the same expired-window handling.
- **Availability is three separate things and stays that way**: the
  weekly pattern, the exceptions to it, and how much notice is needed.
  A recurring blackout rule would collide with the weekly pattern and
  make "am I open on the 14th" answerable two ways.
- **Absence is never a closure.** No working days means open every day;
  no prep time means the platform's 90-minute default, not zero. A
  HomeKrafter who has filled in nothing must not silently stop taking
  orders — the rule location filtering has followed since M12.
- **Closed days are shown, not dropped.** Struck through, unpickable,
  with the reason in the accessible name rather than only a tooltip. A
  date that just isn't there reads as a bug; "closed for Diwali" is
  information.

- **A HomeKrafter's revenue is their line-item share, never the order
  total.** A marketplace order can span several kitchens, so crediting
  each with the whole basket would overstate what a home cook earns and
  disagree with what they are paid. (The admin GMV figure does use whole
  orders — deliberately, as a platform-wide proxy, and it says so.)
  Measured on the seed data: three orders totalling ₹2,404 are ₹2,086 of
  actual earnings for the kitchen involved, because one of them was
  shared with another vendor.
- **Ratios are `null`, not `0`, when there is nothing to divide by.** A
  percentage change from an empty previous period is a division by zero
  wearing a percent sign, and "0% repeat customers" reads as a verdict on
  a kitchen that has simply not had orders yet. The UI says "no earlier
  period" and "not enough orders yet" instead.
- **`images.remotePatterns` is deliberately empty.** Uploads and bundled
  assets are both same-origin, so nothing needs allowlisting. Widening it
  to `**` to make a CDN work later would be deciding, silently, that we
  trust any host to serve images into our own pages.
- **Snack orders contribute nothing to the cancellation rate.**
  `SnackOrderStatus` has no `cancelled` member — a WhatsApp order that
  falls through is a conversation, not a state transition — so counting
  them as successes would report a flattering rate we cannot observe.

- **A return request moves no money.** Whether a homemade jar that
  "tasted off" earns a refund is a judgement call, and auto-refunding
  would make the platform's most abusable path also its most
  frictionless one — with the loss landing on a home cook. An admin
  resolves it.
- **Cancellation closes at `packed`.** Once a home cook has cooked and
  boxed it, the cost of a cancellation is theirs, not a warehouse's.
- **"Mark paid" records a settlement, it does not perform one.** There is
  no payout-provider integration; an admin transfers out of band and
  stores the bank reference, which is the only link between the row and a
  real transfer. Implying otherwise would be worse than an honest ledger.
- **Reorder reports what it skipped, by name.** A home kitchen's
  catalogue moves between one order and the next; a reorder that silently
  drops half an order is the failure worth designing against.
- **No `GET /search` endpoint.** The client fans out to the three list
  endpoints, reusing each one's visibility rules — moderation status,
  availability, delivery radius — rather than keeping a fourth copy of
  "what may a buyer see".

### Migrations

- `20260731090000_m15_review_unique_per_target` — one review per person
  per target (dedupes first, so it can't fail on the one database that
  has the problem).
- `20260731100000_m15_order_cancel_and_return` — `refundReason`,
  `refundRequestedAt`, `cancelledAt`, `deliveredAt`.
- `20260731110000_m15_admin_payout_settlement` — `PayoutStatus.rejected`
  plus `reference`, `note`, `decidedById`, `decidedAt`.

### Caught in review

- **A soft-404 regression, introduced and removed inside this
  milestone.** The first pass added an app-wide `app/loading.tsx`. A
  `loading.tsx` is a Suspense boundary, and a dynamic route behind one
  starts streaming its response — status line included — before the page
  body runs, so a later `notFound()` can no longer set 404: `/product/nope`
  and `/storefront/nope` began returning **200 with the 404 page**. On a
  catalogue site in the same milestone that added a sitemap, that is
  about the worst thing to hand a crawler. Verified by measurement in a
  production build, not by reading docs. Loading boundaries now live only
  on routes that never call `notFound()` (`/shop`, `/search`, `/snacks`)
  plus the two dashboard groups, whose paths `robots.ts` disallows
  anyway. Rule recorded in `CLAUDE.md`.

### Known gaps

- Seeded products carry decorative `rating`/`reviewCount` that don't
  match their few seeded review rows, so the first real review snaps a
  product to its true average. Recorded rather than back-filled —
  back-filling would drop most demo products to a handful of reviews.
- Phases 2–4 of `docs/PRODUCTION-AUDIT.md` are untouched: rich
  HomeKrafter profiles, the occasion hub, seller analytics, the
  pre-order calendar, `next/image`, subscriptions, admin reports.

## [M14] — Real image uploads — 2026-07-30

Every image field in the app was a text input asking a home cook to type a
path at a file they had no way to put on the server. They upload now.

### Added

- **`POST /uploads?purpose=…`** (`server/src/uploads/`) — multipart, behind
  the global `JwtAuthGuard`. Not role-gated: buyers upload dry-clean photos
  as well as HomeKrafters uploading product shots, so authorization is "a
  valid session", and `purpose` plus the caller's own id decide the folder.
- **`StorageDriver` seam** — local disk today, cloud later as a config
  change rather than a rewrite. What gets persisted is the URL the driver
  returned, not a driver-specific key, so rows written to disk keep
  resolving alongside rows written by a future bucket driver. An
  unrecognised `STORAGE_DRIVER` throws at boot instead of falling back.
- **`ImageUpload`** (single value) and a rebuilt **`PhotoUpload`** (lists).
  Drag, click and paste all reach the same handler — drop suits a desktop,
  the file picker is the only one that works on a phone, paste catches the
  screenshot workflow. Real progress, because uploads go through
  `XMLHttpRequest`: `fetch` cannot report upload progress, and multipart
  needs the browser to set its own boundary header.
- Wired into product listings, the snack menu, storefront avatar + banner,
  the dry-clean booking, and the dev gallery.

### Security

- **Accepted type comes from sniffing the leading bytes**, never the
  multipart `Content-Type` or the filename — both are caller-supplied. A
  file stored as `.jpg` and served back from our own origin as HTML is
  stored XSS, not a cosmetic bug. SVG is rejected for the same reason: it
  is XML that can carry script.
- **Stored filenames are UUIDs.** A client filename is a path-traversal and
  collision vector and is worth nothing for an image.
- Multer buffers in memory with a hard cap above the configurable limit, so
  an oversized body is cut off by the parser while the real limit stays in
  the service where it cannot be bypassed.
- nginx serves `/uploads/` with `X-Content-Type-Options: nosniff` and a
  sandboxing CSP, from a directory outside the git clone.

### Fixed

- Five comments under `server/src/seller/*` still described the per-type
  `403`s that M12 deleted ("Maker-only", "Branches by `seller.type`").

### Known gap

- Nothing reclaims disk yet: replacing a photo leaves the old file behind,
  since the row only ever held the new URL. The endpoint returns a `key`
  specifically so a caller can delete later. Recorded in `docs/DEPLOY.md`.

## [M13] — Brand identity, /about, live on homekrafted.in — 2026-07-30

The app moves off the bare IP onto its real domain, picks up the supplied
brand lockup, and gains the story page carried over from the marketing
site it replaces.

### Added

- **Brand lockup.** `client/public/images/site/logo.svg` — the supplied
  artwork dropped in byte-for-byte, replacing seven hand-typed
  `Home<span>krafted</span>` text lockups (header, footer, HomeKrafter
  shell, admin shell, admin login, consumer login, signup).
- **`/about`.** Story, mission, the four differentiators, offerings, team
  and contact, sourced from homekrafted.in — see `lib/data/about.ts` for
  which lines are verbatim. The header's "About" nav pointed at `/` for
  want of a destination; it now points here, superseding that M0 standing
  decision. The footer's Help column links it too.

### Changed

- **Live at https://homekrafted.in.** Hostinger DNS `@` and `www` now A
  records to the box; Let's Encrypt cert covers both, `certbot.timer`
  renews it, and plain HTTP 301s to https. `CLIENT_ORIGIN` and
  `NEXT_PUBLIC_API_URL` moved to the https origin. Every other record on
  the zone — mail, and the `order`/`ordernew`/`admin`/`kitchen` hosts on
  the older ordering box — was left untouched.

### Fixed

- **Squashed logo in the header and footer.** `.logo` and `.brandCol` are
  flex columns, so the default `align-items: stretch` set the image's
  cross size — its width — which beats `width: auto`. A 1.75:1 mark was
  being drawn at roughly 3.7:1. Both now pin `align-self: flex-start`.
- **Invisible footer logo.** The lockup's "Krafted" is `#004e19` against
  `--hk-pine-deep`. The three dark surfaces knock the artwork to white in
  CSS rather than forking the supplied file.

### Docs

- `docs/DEPLOY.md` gains a "Domain & TLS" section (which records are ours
  vs. mail vs. the other box, the certbot commands, and the cached-NXDOMAIN
  trap when swapping a CNAME for an A). Its "Going to a real domain"
  section described this as future work and was rewritten as an ordered
  runbook. `docs/TESTING.md` and `CLAUDE.md` moved to the https URL, and
  TESTING's "no padlock is expected" notes are gone — there is a padlock now.

## [M12] — One HomeKrafter role, local discovery, pre-order — 2026-07-30

Turns the supply side into a single role and makes the marketplace local
to the Chandigarh tricity. Shipped straight to the live staging box
(http://187.127.171.48) with a deliberate database reset — the schema
changes are destructive and the box was demo data.

### Changed

- **One supply role, "HomeKrafter".** `Seller.type`
  (`maker|laundry|snack`) removed. It was a role in all but name: it
  decided which portal modules you could open, and `server/src/seller/*`
  threw `403 "only available to <type> sellers"` at everything else — so
  two of the three account types literally could not add an item to sell.
  Replaced by `Seller.specialties: SellerSpecialty[]`, a discovery/display
  tag that must never decide access. Every HomeKrafter now has a required
  `vendorId` (storefront) and all eight modules.
  `resolveMaker`/`resolveLaundryPartner`/`resolveSnackSeller` collapse into
  one `resolveHomeKrafter`.
- **One dashboard snapshot** covering storefront orders, pickups and snack
  orders, replacing three mutually exclusive per-type shapes. Modules a
  HomeKrafter doesn't use read zero rather than being hidden.
- **Payouts sum every stream.** `computeDeliveredEarnings` picked one
  stream by `seller.type`; an account that both cooked and ran pickups was
  paid for only one of them.
- **Laundry partner routing** matches `specialties: { has: 'laundry' }`
  instead of `type: 'laundry'`.
- **User-facing copy says HomeKrafter(s).** Code keeps `seller` —
  `role: "seller"`, `/seller/*`, the `Seller` type, DB columns — since
  renaming those churns middleware, the `hk_role` cookie, JWT claims and
  the Prisma enum for nothing a user sees.
- **Landing page** leads with home-cooked food from kitchens near you
  rather than reading as a gifting site; announcement bar and footer blurb
  follow.
- **Seed relocated to the tricity** — ten kitchens across Chandigarh
  sectors, Mohali, Panchkula and Zirakpur, each with real coordinates.
- **Migrations collapsed to one init.** This ships with a reset, so
  replaying four historical migrations that create and then drop the same
  columns would be noise.

### Added

- **Item availability.** `Product.isAvailable` / `Snack.available` with
  `PATCH /seller/{listings,menu}/:id/availability`, surfaced as one-tap
  toggles in the dashboard's "Today's menu" panel. Deliberately distinct
  from admin `moderationStatus`: an item can be perfectly allowed and
  simply not being cooked today, and neither actor should silently
  override the other.
- **Location.** `Vendor.area`/`lat`/`lng`/`deliveryRadiusKm`, haversine
  filtering in `common/geo.ts` (application code, not SQL — no PostGIS and
  the candidate set is one row per HomeKrafter). Buyers get a location
  prompt on first visit with a manual tricity area picker behind it, and a
  "Delivering to…" confirm at checkout. **Nothing is ever gated on having
  a location**: declining is first-class, and with no coordinates the API
  returns the full catalogue rather than an empty page.
- **Everyone applies.** `/sell` now captures specialties, tricity area and
  delivery radius; approving creates the user, a geo-located Vendor and a
  full HomeKrafter, and notifies them. Rejection notifies too when the
  applicant already has an account.
- **HomeKrafter notifications** — `NotificationsService.notify()`, honouring
  per-category preferences and never throwing into the caller's path (a
  paid order must not roll back because an inbox write failed). Wired to
  new orders and application decisions.
- **Pre-order** for Snacks and full meals, on a shared `lib/schedule.ts`.
  New `ChannelRule.hasPreOrderOnWeb`, kept separate from
  `hasCheckoutOnWeb`: scheduling is information, not a transaction, so the
  chosen slot travels in the WhatsApp message rather than becoming an order
  record. Snacks still has no cart; full meals still has no web menu.
- **`PreOrderPicker`** — delivery-window scheduler (month header, paged day
  strip, time grid). Design ported from a supplied Tailwind/shadcn
  component onto CSS Modules + tokens; its date logic was *not* ported,
  because `getWeekDays()` returns Mon–Sat of the current week including
  days already past and never filters expired times.

### Fixed

- **The near-me filter never reached `/shop` or `/snacks`.** Both are
  Server Components, so they fetch during the server render where
  `localStorage` doesn't exist — the buyer's area could never reach the
  query. Now mirrored into an `hk_loc` cookie and read via
  `getBuyerCoords()`.
- **React #418 hydration mismatch** on any page rendering the scheduler:
  the day list derives from `new Date()`, and server and browser disagree
  on "Today". Time-dependent UI is now built in an effect after mount
  behind a stable placeholder.
- **`mapVendor` never returned `area`/`lat`/`lng`/`deliveryRadiusKm`**,
  though `client/lib/types` marks them required — every storefront got
  `undefined` for fields it type-guarantees.
- **Application responses dropped `area`/`specialties`/`deliveryRadiusKm`**,
  so the admin review queue couldn't show what it was deciding on.
- **`THROTTLE_AUTH_LIMIT` was dead config** — `configuration.ts` read it and
  nothing consumed it; `AuthController` hardcoded `limit: 5`. Raised to
  120/60s overall and 20/60s on auth: the old ceiling was low enough that
  ordinary use tripped it, and the 429s surfaced as blank modules and
  "Missing bearer token", reading as a broken site. Brute-force protection
  verified still active.
- **Module-unavailable copy** rendered "doesn't include menuyet" — JSX was
  eating the space around an expression.
- **`.env.example` files were untracked**, swallowed by the blanket `.env*`
  ignore, so a fresh clone had none of the templates `docs/DEPLOY.md` tells
  you to copy.

### Docs

- `CLAUDE.md` rewritten for the single role, location/availability rules
  and the no-Tailwind constraint, with a **Docs upkeep** table naming which
  file to update for which kind of change.
- `docs/API.md` — per-type `403`s removed (they no longer exist), new
  availability + location-filtering endpoints documented.
- `docs/DATA-MODEL.md` — `Seller.type` → `specialties`.
- `docs/DEPLOY.md`, `docs/TESTING.md` — deploy runbook, rate limits, and a
  tester handout covering location, pre-order and the reset accounts.

## [M9] — Integrations: WhatsApp Cloud API, notification delivery, seller onboarding closed — 2026-07-28

Final planned milestone (M0–M9 now complete). Real WhatsApp Cloud API
integration, real per-preference notification delivery (SMS/WhatsApp/
email), the OTP sender wired to a real SMS provider, and the public
seller-application create endpoint that closes the `/sell` → admin-
approve → seller-active loop end-to-end. Every new provider (WhatsApp,
SMS, email) is env-gated: real credentials → real send, the
`.env.example` placeholders → an obviously-labeled logged stub, same real
code path either way — no separate mock/real branch to maintain, same
convention M8.2 established for Razorpay. `handoff/`, root `app/`, root
`CLAUDE.md` untouched; hamper stays on hold; no commits made by this
milestone.

### Added

- **`server/src/whatsapp/`** — `WhatsAppService.sendStatus(recipient,
  orderRef, state)`, the shared outbound seam: real Meta Graph API call
  (`POST /{phoneNumberId}/messages`, template-based when
  `WHATSAPP_STATUS_TEMPLATE` is set, else plain-text) or a logged
  `[WHATSAPP STUB]` when `WHATSAPP_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID` are
  still placeholders. `SellerSnackOrdersService.advance` (M8.3b) now calls
  it on every status transition — verified live: advancing a real order
  logs the exact rendered message + recipient.
- **WhatsApp webhook** (`GET`/`POST /whatsapp/webhook`) — `GET` handles
  Meta's one-time subscription verification handshake
  (`WHATSAPP_VERIFY_TOKEN`); `POST` verifies `X-Hub-Signature-256` (HMAC-
  SHA256 over the **raw** body, keyed with `WHATSAPP_APP_SECRET`,
  constant-time compared) before trusting anything, mirroring the
  Razorpay webhook's verify-first pattern exactly — an invalid signature
  is `400` with zero state change. A verified inbound message is parsed
  by `WhatsAppInboundService` against the exact "NNx Snack Name" shape
  `client/lib/snacks/message.ts#buildSnackListMessage` emits, matched
  against real `Snack` rows, and turned into a real `SnackOrder` (+
  items) per seller referenced — closing the gap where a snack seller's
  order queue only ever held seeded demo rows. Sends the customer a
  "received" confirmation via `WhatsAppService.sendStatus` right after.
- **`server/src/notifications/notifications-delivery.service.ts`** —
  `NotificationsDeliveryService.deliver(...)`: reads the target user's
  `NotificationPreference` for the given category and, per enabled
  channel, calls that channel's provider then persists one `Notification`
  row per channel actually delivered (so the inbox reflects exactly what
  went out). Wired into `AdminWalletService.adjust`/`issueRefund`
  (category `"wallet"`) as the concrete, curl-provable example this
  milestone shipped; exported from `NotificationsModule` for future call
  sites (order/laundry/snack status changes) to use the same way.
- **`server/src/notifications/providers/`** — `SmsProviderService`
  (Twilio-shaped: Account SID + Auth Token Basic auth, form-encoded
  `Messages.json`; MSG91 or any REST SMS provider is a drop-in swap) and
  `EmailProviderService` (SendGrid-shaped: Bearer API key, `POST
  /v3/mail/send`; an SMTP transport is a drop-in alternative). Both
  degrade to an obviously-labeled logged stub (`[SMS STUB]`/`[EMAIL
  STUB]`) on placeholder credentials.
- **`OtpService` → real SMS delivery** — routes through
  `SmsProviderService` instead of a console-only stub; still logs the raw
  code at `[OTP STUB]` when the provider itself reports stub mode
  (skipped once delivery is real, so a live verification code never hits
  the server log).
- **`POST /seller-applications`** (`server/src/seller-applications/`,
  `@Public()`, throttled `{limit:5, ttl:60_000}`) — persists a real
  `SellerApplication` (status `"new"`) into the existing admin approval
  queue (`GET /admin/sellers/applications`, M8.3c). `lib/api/sell.ts#createSellerApplication`
  swapped to call it for real; `/sell`'s copy updated to drop the old
  "coming soon" / waitlist framing now that onboarding actually works —
  verified end to end: submit → appears in `?status=pending` → approve →
  new account logs in via phone-OTP with `role: "seller"`.
- **Wallet mutation shape gap closed** — `POST /admin/wallet/:userId/adjust`
  and `.../refund` now respond `{wallet, balanceAfter, transactionId}`
  (previously discarded the created `WalletTransaction`'s own id, see
  M8.4b's flagged gap below); `WalletService.adjust`/`postLedgerEntryTx`
  updated to surface it, `lib/api/admin.ts`'s `adjustWallet`/`issueRefund`
  use the real id instead of synthesizing one.
- **`.env.example`** — `WHATSAPP_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID`/
  `WHATSAPP_VERIFY_TOKEN`/`WHATSAPP_APP_SECRET`/`WHATSAPP_API_VERSION`/
  `WHATSAPP_STATUS_TEMPLATE`, `TWILIO_ACCOUNT_SID`/`TWILIO_AUTH_TOKEN`/
  `TWILIO_FROM_NUMBER`, `SENDGRID_API_KEY`/`EMAIL_FROM` — each annotated
  with where to get a real value. `server/README.md`'s "Needs real
  credentials" section lists the exact go-live steps.

### Verified (server up, seeded Postgres, curl)

Webhook GET-verify (correct token echoes the challenge, wrong token
`403`s); webhook POST (bad HMAC `400`s with no `SnackOrder` written, good
HMAC `200`s and creates a real, seller-visible `SnackOrder` from a
"2x Masala Mathri / 1x Besan Ladoo"-shaped message); the snack seller
advancing that order logs a second, distinct `[WHATSAPP STUB]` line;
setting a consumer's `wallet` notification preference to
`{sms:true, whatsapp:false, email:true, inapp:true}` then triggering an
admin wallet credit produces exactly 3 new inbox rows (`sms`/`email`/
`inapp`, no `whatsapp`) plus matching `[SMS STUB]`/`[EMAIL STUB]` log
lines with the exact rendered message; the full seller-onboarding loop
(`POST /seller-applications` → appears in the pending queue → approve →
phone-OTP login → JWT carries `role:"seller"` + a real `sellerId`).

### Known gaps (flagged, not silently half-working)

- `NotificationsDeliveryService.deliver` is only wired into the wallet
  admin-adjustment flow — order/laundry/snack status-change call sites
  are a future pass (the service is exported and ready; wiring every
  producer wasn't worth the diff size for one milestone's proof).
  Support-ticket/corporate-inquiry admin review queues remain unbuilt
  (flagged since M8.3a/M9's API doc, not new here).
- Real Google/Apple OAuth token verification (currently a trusted-payload
  stub, `SocialLoginDto`) is unchanged — out of this milestone's scope.
- The WhatsApp inbound parser is deliberately minimal free-text matching
  against `buildSnackListMessage`'s exact line shape, not a production
  WhatsApp Flow/interactive-list integration — documented as a seam in
  `docs/API.md`, not a hidden limitation.

## [M8.4b] — Client mock→real swap: seller + admin (client/) — 2026-07-27

Completes the M8.4 client swap: `lib/api/seller.ts` (~35 fns) and
`lib/api/admin.ts` (~30 fns) now call the real M8.3b/M8.3c `server/`
endpoints instead of `lib/data` mock arrays, following M8.4a's exact
`if (isMockMode()) {...} return http.<method>(...)` pattern. Admin sign-in
(`AuthContext.tsx#signInAsAdmin`) also swapped to a real `POST /auth/login`.
`handoff/`, root `app/`, root `CLAUDE.md` untouched; hamper stays on hold;
no commits made by this milestone.

### Added

- **`lib/api/seller.ts` → real** — listings CRUD, orders + fulfilment
  advance, storefront update, payouts + request, reviews + reply,
  laundry-partner bookings + advance, snack menu CRUD, snack-order advance,
  all 3 dashboard shapes. Every function kept its mock-era
  `vendorId`/`sellerId` argument for call-site stability even though the
  real endpoints resolve ownership from the JWT and ignore it.
- **`lib/api/admin.ts` → real** — users list/detail/suspend, sellers +
  approval queue (approve/reject/status), unified orders + per-type detail
  + refund, catalog + review moderation, wallet overview/user-wallet/
  refund/adjust, collections CRUD, categories/occasions (delegates to the
  existing public `lib/api/catalog.ts` reads), dashboard, analytics.
- **`signInAsAdmin` real** (`lib/auth/AuthContext.tsx`) — real
  `POST /auth/login` against the seeded admin account
  (`admin@homekrafted.example`), same `completeRealSignIn` tail every
  other sign-in method uses. `hydrate()`'s mock-only bypass no longer
  special-cases `role === "admin"` — a persisted admin session now
  restores through the same `loadStoredSession`/`getMe()` path
  consumer/seller sessions already use, with a defensive local-flags
  fallback (mirroring the existing seller one) if no real session
  survived. `AdminLoginClient.tsx` updated to await the now-async call.

### Fixed

- **`describeSellerOrderItems`** (`lib/api/seller.ts`) — this pure helper
  resolved "which of a mixed-vendor order's lines are mine" via a mock
  product lookup that could never match a real order's Postgres-generated
  `productId`, so every real-mode seller order row would have silently
  shown "—" instead of its items. Fixed with a small per-vendor product-id
  cache warmed by `getSellerListings`/`getSellerOrders`.
- **Storefront edit now actually reaches the public page** — `updateSellerStorefront`
  (`PATCH /seller/storefront`) writes the real `Vendor` row the
  server-rendered `/storefront/[vendor]` page reads on every request; the
  mock-era "edit never reaches the consumer page" limitation (documented
  since M10a) is a real fix now, verified live.

### Known gaps (flagged, not silently half-working)

- `updatePartnerBookingSlots`, `updateProductAdmin`, `updateHomePromoBand`/
  `getHomePromoBands` stay mock-only — no real endpoint exists for any of
  them (see doc comments at each definition + `docs/API.md`'s M8.4b
  section for why). `lib/api/sell.ts#createSellerApplication` (the public
  `/sell` form) also has no real endpoint yet, so a real-mode admin
  approval queue only ever shows the seeded applications, not a live
  submission.
- `POST /admin/wallet/:userId/refund`/`adjust` respond `{wallet,
  balanceAfter}`, discarding the created `WalletTransaction`'s own id —
  `issueRefund`/`adjustWallet` synthesize a client-side transaction object
  from the request + `balanceAfter` so the UI still gets a full row to
  prepend; only `id`/`createdAt` are client-generated.
- `GET /admin/audit` has no frontend screen in any prior milestone —
  verified directly via `curl` with an admin token instead.

### Verification

- `client/` `npx tsc --noEmit` + `npm run build` + `npm run lint` clean
  (2 pre-existing lint errors in `LoginClient.tsx`/`SignupClient.tsx`,
  untouched by this milestone, unrelated to the seller/admin swap).
- **Live e2e** (headless browser, seeded Postgres, one continuous session
  across all 3 roles): seller sign-in as maker/laundry/snack (real
  `POST /auth/login`, confirmed no network call in mock mode); maker
  dashboard, listing create (verified live on the public storefront),
  order-advance (placed→confirmed), storefront bio edit (verified live on
  `/storefront/[vendor]`), payouts, review reply; laundry-partner
  dashboard + pickup-advance (scheduled→picked-up); snack-seller dashboard
  + menu + order-advance (received→accepted); the shop⇄sell dual-mode
  switch (confirmed the M8.5 changelog's "still owed" e2e pass); admin
  sign-in, **approve a seller application → seller immediately active**
  in "All sellers" + dashboard's "Active makers" count incremented,
  **take down a product → instantly gone from public `/shop`**, restored
  on approve/unhide; wallet refund from both the wallet-detail and
  order-detail screens (balance survives a hard reload); analytics;
  audit log (via `curl`). Zero console errors throughout, at 360/768/1180.

## [M8.5] — Auth UX: role-choice login/signup + seller dual-mode — 2026-07-27

Reworks the auth entry so `/login` and `/signup` both **lead with a role
choice** ("I'm a shopper / I'm a seller"; admin stays internal-only), and
gives a **seller a single account that can also shop** via a "Switch to
shopping / Switch to selling" toggle — no re-login, no second account.
`handoff/`, root `app/`, root `CLAUDE.md` untouched; no commits.

### Added

- **Role-select login/signup** (`components/auth/LoginClient.tsx`, new
  `app/signup/page.tsx`) — shared "shopper / seller" tabs on both screens
  (`authRole` state, honours `?role=seller` from the folded-in old
  `/seller/login` redirect). Shopper is self-serve; **seller signup routes
  into the `/sell` application flow** (apply → admin-approve → sign in as
  seller). The signed-in account's own `role` decides where it lands, not
  which tab was used. "Continue as demo shopper / demo seller" retained.
- **Seller dual-mode** (`lib/auth/AuthContext.tsx`) — `sellerMode`
  (`"selling" | "shopping"`), persisted in `hk_session_v1`, defaults to
  `selling`; a switch in `HeaderClient` / `MobileDrawer` / `SellerShell`
  flips chrome + landing surface on the **same session/token** (no
  re-login). A seller in shopping mode uses the exact consumer surfaces
  (cart/wallet/checkout) as a normal buyer.
- **Middleware** (`middleware.ts`) — `/seller/*` requires `role==="seller"`;
  its `matcher` covers only `/seller/*`+`/admin/*`, so **consumer routes are
  never gated** (a seller shops freely, same session). Consumer→`/seller`
  redirects to `/sell` ("become a seller"); signed-out→`/login?role=seller`;
  admin unchanged/internal-only.

### Fixed

- **`server/src/auth/auth.service.ts` — `/auth/refresh` 500** (found in
  M8.4a): two refreshes within the same second signed byte-identical JWTs
  → duplicate `RefreshToken.tokenHash` unique-constraint. Fixed by adding a
  per-issuance `jti: crypto.randomUUID()` nonce to the token payload, so
  every issued token (and its hash) is unique. Two rapid refreshes now both
  succeed.

### Verification

- `client/` `npx tsc --noEmit` + `npm run build` clean; `server/`
  `npm run build` clean. Feature + fix verified by code review + a clean
  build. NOTE: a full headless-browser e2e pass (seller shop⇄sell
  round-trip against a running server) is still owed — the building agent
  was interrupted (session limit) before running it; flagged as a
  follow-up to confirm at the next server-up pass.

### For M8.4b

- Seller/admin `lib/api` still mock — the dual-mode switch works over mock
  seller data today; M8.4b swaps `lib/api/seller.ts`+`admin.ts` to the real
  API. Hamper remains **on hold** (untouched).

## [M8.4a] — Client mock→real swap: auth + consumer (client/) — 2026-07-27

Points the **consumer** side of `client/` at the live `server/` API —
zero visible behavior change, same screens, same call-site shapes almost
everywhere. Seller/admin (`lib/api/seller.ts`, `lib/api/admin.ts`) stay
mock, M8.4b scope. `server/`, `handoff/`, root `app/`, root `CLAUDE.md`
untouched; no commits made by this milestone.

### Added

- **HTTP client** (`client/lib/api/http.ts`) — `fetch` wrapper over
  `NEXT_PUBLIC_API_URL`; attaches the bearer access token; on `401`
  attempts one de-duplicated `POST /auth/refresh` then retries, else
  clears the session and redirects to `/login`; parses the server's
  `{error:{code,message}}` envelope into `ApiError`. `isMockMode()`
  (`NEXT_PUBLIC_USE_MOCK`) gates every domain module's real-vs-mock
  branch — still `false`/unset by default now that a live `server/`
  exists to point at.
- **Session store** (`client/lib/auth/session.ts`) — access+refresh
  tokens + the `PublicUser` snapshot: in-memory + `localStorage`
  (`hk_session_v1`) for reload-survival (the server never sets a
  cookie itself — confirmed reading `AuthController`), plus a
  non-httpOnly `hk_access` cookie mirror (same documented
  not-a-security-boundary caveat as `middleware.ts`'s pre-existing
  `hk_role`) so a Server Component can attach a token during SSR.
  `isAccessTokenStale()` decodes the JWT `exp` so refresh is only called
  when actually needed — see "Fixed" below.
- **Real auth** (`lib/api/auth.ts` + `AuthContext.tsx` rewrite) — phone
  OTP (`/auth/otp/request`+`/verify`), email login-or-register fallback
  (`/auth/login` → `/auth/register` if no account exists yet — the
  pre-M8.4a UI only ever collected an email, so a password field was
  added to `LoginClient`'s email tab), social stub
  (`/auth/social/:provider`, a stable per-provider fake
  `providerAccountId` persisted in `localStorage` so repeat clicks
  resolve to the same demo account), "sign in as demo user"/auto-sign-in
  both real-login the seeded `ananya.iyer@example.com` account
  (preserves the pre-M8.4a "fresh browser = signed in" default —
  explicitly signing out persists that choice, same shape as before).
  Seller/admin sign-in (`signInAsSeller`/`signInAsAdmin`) is untouched
  mock, mutually exclusive with the real consumer session as before.
- **Domain swaps** — `products`, `vendors`, `catalog`, `reviews`,
  `snacks` (menu reads), `laundry` (services/availability/bookings/
  subscriptions), `orders` (+`payOrder`, +`getOrder`), `addresses`,
  `history` (unified order/booking history), `referrals`/`loyalty`,
  `notifications`, `support`, `corporate` (submit only — no list
  endpoint yet), `site` (`getCurrentUser`/`updateUser`/`getDefaultAddress`/
  `getAddresses`/`getHamperBoxes`), plus new `lib/api/cart.ts`/
  `wishlist.ts`. Every file keeps its exact export surface and branches
  on `isMockMode()` — `lib/data` is untouched and still the fallback
  source.
- **`Cart`/`Wallet`/`Wishlist` stores are server-backed** — every
  `useCart()`/`useWallet()`/`useWishlist()` call site is unchanged.
  `CartContext` reads the real `GET /cart`'s richer `ServerCartLine`
  fields directly instead of computing `lineInfo()` from a separately-
  fetched catalog; `addHamperItem`'s return type changes `ID` →
  `Promise<ID>` (its one call site, `HamperBuilderClient`, now awaits it
  before navigating). `WalletContext.pay` becomes `async` (`Promise<PayResult>`,
  now with an optional `message`) and posts to `POST /orders/:id/pay`;
  `topUp` opens Razorpay Checkout (`lib/payments/razorpay.ts`, new); `earnCashback`/
  `refund`/`earnReferralCredit` no longer compute anything client-side —
  the server is the only ledger writer now, so they just trigger a
  refetch (a new `refresh()` method does the same for
  `LaundryBookingClient`'s atomic wallet-paid booking debit, which no
  longer calls `pay()`/`earnCashback()` at all). All three gate hydration
  on `useAuth()`'s real consumer session.
- **Checkout rework** (`CheckoutClient.tsx`) — `POST /orders` creates from
  the caller's *server-side* cart (no client-submitted line items);
  gift-to-recipient now saves the recipient as a real `Address` first
  (`createAddress`) since `gift.recipientAddressId` must be one of the
  caller's own saved addresses (the mock's synthetic `"gift-recipient"`
  id doesn't carry over — flagged in `docs/API.md`); wallet-pay calls
  `payOrder`, Razorpay-pay opens the real Checkout SDK
  (`createRazorpayOrder` + `openRazorpayCheckout`), COD stays
  `pending-payment` server-side (a real backend gap, see "Known gaps").
- **Type seams applied** (`lib/types/marketplace.ts`) — `OrderStatus`
  gained `"pending-payment"`; `OrderGift.recipientAddressId`'s doc
  comment updated for the real-address requirement; new
  `ServerCartLine`/`ServerCart` types mirror the real `GET /cart`
  response shape.
- **Owner-scoped Server Component pages converted to client-fetch** —
  `app/checkout`, `app/laundry`, `app/account/{addresses,notifications,
  referrals,page}` used to fetch owner-scoped data server-side; since a
  Server Component render has no reliable live session token (see
  `session.ts`'s file header), each now fetches its own data client-side
  on mount instead (the same pattern `OrdersListClient` already
  established pre-M8.4 for exactly this reason) — only the still-public/
  static reads stay server-fetched props.

### Fixed / flagged

- **Server bug found live, not fixed (out of scope — `server/`
  untouched)**: `POST /auth/refresh` (`auth.service.ts`) hashes the
  *newly-signed* JWT as `RefreshToken.tokenHash`; two refresh calls for
  the same user inside the same wall-clock second mint byte-identical
  tokens, and the second insert `500`s on a unique-constraint violation
  (reproduced live via back-to-back `curl`). Mitigated client-side:
  `AuthContext`'s hydration only calls `/auth/refresh` when
  `isAccessTokenStale()` says the stored access token is actually
  expired/near-expiry, instead of unconditionally on every mount — cut
  real-world refresh-call frequency from "every full navigation" to
  "roughly once per 15-minute access-token TTL."
- **COD orders have no forward transition** — every real order
  (`OrdersService.create`) starts `"pending-payment"` regardless of
  `paymentMethod`, including `"cod"`; there's no `M8.2` endpoint that
  ever moves a COD order past that (only `"wallet"` has `POST
  /orders/:id/pay`, `"razorpay"` has the webhook). `docs/API.md` already
  flagged this as a real backend gap. `ORDER_STATUS_LABEL["pending-payment"]`
  ("Payment pending") keeps the account/orders screens honest rather
  than silently mislabeling it.

### Still on mock (deliberately, M8.4b scope)

- `lib/api/seller.ts`, `lib/api/admin.ts` and every `/seller/*`/`/admin/*`
  screen — unchanged, still resolve `lib/data`.
- `lib/api/sell.ts` (`/sell` seller-application submit) — no public
  create-application endpoint exists yet server-side.
- `lib/api/corporate.ts#getCorporateInquiries` — no list endpoint yet
  (seamed for M11 admin panel per `docs/API.md`); `createCorporateInquiry`
  is real.

### Verified live

- `npm run build` / `npx tsc --noEmit` / `npm run lint` clean.
- Full consumer loop exercised against a live `server/` + seeded
  Postgres via a headless browser: home → shop → product detail → add
  to cart (`POST /cart/items`) → `/cart` (server-resolved line pricing)
  → `/checkout` → **wallet-paid order placed** (`POST /orders` →
  `POST /orders/:id/pay`, wallet debited + cashback credited, confirmed
  in `/account/orders`) → `/laundry` booking placed (`POST
  /laundry/bookings`, atomic wallet debit) → `/account/referrals`
  "apply referral credit" (`POST /referrals/:id/apply-credit`, wallet
  refreshed) — zero console errors across the whole loop, at 360/768/1180.
  `NEXT_PUBLIC_USE_MOCK=true` re-verified to fall back to the pre-M8.4a
  mock layer with zero network calls.

## [M8.3c] — Admin API (server/) — 2026-07-27

The unscoped admin-panel endpoints — `server/src/admin/`, gated
`@Roles('admin')` on every route — completing the backend's 3-role API
surface (consumer + seller + admin). Unlike `SellerModule` (M8.3b), this
module is deliberately **unscoped**: every read spans every user/seller/
order/wallet rather than the caller's own resource, so the milestone's
critical requirement is that **every mutation writes an
`AdminAuditLog` row** (new model — actor, action, target type/id, JSON
metadata) and that the RBAC gate is airtight (verified live below).
Money actions never write a balance directly: order refunds and wallet
adjust/refund all funnel through `WalletService`'s existing row-locked
ledger primitives (`OrdersService.refundOrder` reused as-is for
marketplace orders). `client/`, `handoff/`, root `app/`, root `CLAUDE.md`
untouched; no commits made by this milestone.

### Added

- **`AdminAuditLog`** (`prisma/schema.prisma`, new model) +
  **`AdminAuditLogService`** (`server/src/admin/audit-log.service.ts`) —
  every admin mutation across this module calls `log()` *after* the
  mutation succeeds (never before, so a rolled-back action leaves no
  misleading row). `GET /admin/audit` (`?targetType=&actorId=&page=&pageSize=`)
  surfaces it, newest first, actor name/email joined in.
- **Dashboard + analytics** (`server/src/admin/dashboard.{controller,service}.ts`)
  — `GET /admin/dashboard` (GMV, orders today/total, orders/active-sellers
  by type, users, pending applications, pending payouts, wallet
  liability — all real server-side aggregates: `Seller.groupBy`,
  `Payout`/`Wallet` `.aggregate()`) and `GET /admin/analytics` (14-day GMV
  series, top-6 seller/product leaderboards, new users by month, wallet
  flow by category).
- **Users** (`server/src/admin/users.{controller,service}.ts`) —
  `GET /admin/users[/:id]`, `PATCH /admin/users/:id` (`{ suspended }`) —
  the same `User.suspended` flag `AuthService` already gates login/OTP/
  social/refresh on, so a suspended user's very next sign-in attempt is
  rejected `401` (verified live: registered a fresh account, suspended
  it, confirmed login now `401`s, reactivated, confirmed login works
  again).
- **Sellers + the onboarding approval queue**
  (`server/src/admin/sellers.{controller,service}.ts`) — `GET
  /admin/sellers[/:id]`, `PATCH /admin/sellers/:id/status` (suspend/
  reactivate), `GET /admin/sellers/applications` (`?status=pending` for
  the queue), `POST /admin/sellers/applications/:id/{approve,reject}`.
  **Approve is one atomic transaction**: finds-or-creates the
  applicant's `User` (reuses an existing account by email, upgrading
  `consumer`→`seller`; otherwise mints a fresh `role: "seller"` account
  with `authProviders: ["phone"]` + a `Wallet` + `LoyaltyAccount`, same
  recipe `AuthService.verifyOtp`'s first-time-phone signup uses) →
  creates a `Vendor` storefront from the application's business details
  → creates the `approved`-status `Seller` pointing at it → marks the
  application `approved`. Unlike the M11a frontend mock (which pointed
  `Seller.userId` at a synthetic placeholder id), this schema has a real
  FK there, so a live account is provisioned rather than faked.
- **Catalog + review moderation**
  (`server/src/admin/catalog.{controller,service}.ts`) — `GET
  /admin/catalog/products[/:id]` (every product, any vendor, including
  hidden/flagged), `PATCH .../moderate` (`hide`/`unhide`/`flag`/`unflag`/
  `takedown`/`feature`/`unfeature`); `GET /admin/catalog/reviews`, `PATCH
  .../moderate` (`{ hidden }`). Verified live: hid a real seeded product
  and confirmed it immediately disappeared from the public `GET
  /products` listing, then confirmed it reappeared after unhiding.
- **Orders oversight** (`server/src/admin/orders.{controller,service}.ts`)
  — `GET /admin/orders` (`?type=`, unified marketplace `Order` +
  `LaundryBooking` + `SnackOrder` list) and `.../:type/:id` detail;
  `POST .../:type/:id/refund` (marketplace delegates to the existing
  admin-gated `OrdersService.refundOrder`; laundry credits the wallet
  directly via `WalletService`'s ledger primitives, idempotent-by-content
  since `LaundryBooking` has no `refundStatus` field to flip; snack is
  `400` — no linked wallet); `PATCH .../:type/:id/status` (manual
  override, any valid status for the type, distinct from a seller's
  one-step `advance`).
- **Wallet oversight** (`server/src/admin/wallet.{controller,service}.ts`)
  — `GET /admin/wallet` (every wallet, balance descending) and
  `.../:userId`; `POST .../:userId/adjust` (forwards into the existing
  `WalletService.adjust`) and `.../:userId/refund` (a standalone credit
  via `postLedgerEntryTx`, not necessarily order-tied) — both support
  `Idempotency-Key`, neither ever writes `Wallet.balance` directly.
- **Collections & CMS** (`server/src/admin/collections.{controller,service}.ts`)
  — full `Collection` CRUD (title/description/occasion + ordered
  `productIds`, written as `CollectionProduct.sortOrder` — delete +
  recreate on every save, so "reorder" is just resubmitting the array in
  the new order).

### Verification

Verified live via curl against the seeded local Postgres, as the seeded
admin (`admin@homekrafted.example` / `Passw0rd!123`): dashboard/analytics
returned real aggregates matching the seed data; suspended a freshly
registered test user and confirmed their next login attempt `401`s, then
reactivated and confirmed login works again; listed the 3 pending seed
`SellerApplication`s, approved one (`sa-seed-1` → a real new `Seller`
row, `Vendor` "Kaveri's Kitchen", and a real `User` account, all in one
transaction) and rejected another (`sa-seed-2`); hid a real product
(`pr3`, Ragi Almond Cookies) and confirmed it vanished from the public
`GET /products` response, then unhid it and confirmed it came back;
hid and unhid a flagged review; listed unified orders (19 total across
marketplace/laundry/snack, filterable by `?type=`); refunded a
marketplace order (`ord-seed-2039`, ₹987 wallet-credited via the ledger,
`refundStatus` → `refunded`) and a laundry booking (`lb-seed-1044`, ₹474
credited), confirmed the consumer wallet balance rose by exactly both
amounts, then retried the marketplace refund with the same
`Idempotency-Key` and got back the identical cached result (no double
credit); confirmed a snack-order refund attempt `400`s (no linked
wallet); overrode a laundry booking's status directly to `delivered`;
adjusted the same wallet (+₹50 credit) and issued a standalone refund
(+₹25) — both landed via `WalletService`'s ledger, balance correct after
each; created, reordered, and deleted a test `Collection`. **`GET
/admin/audit`** showed every one of the above mutations, newest first,
with the correct actor/action/target/metadata. **RBAC** — every
`/admin/*` route tested (`dashboard`, `users`, `sellers`, `orders`,
`wallet`, `collections`, `audit`, `catalog/products`) returned `403` for
both a `consumer` token and a `seller` token, and `401` for no token at
all; the same routes returned `200`/expected data for the admin token.
`npm run build` and `npm run lint` both clean; app boots. Database
reseeded to the canonical demo state afterward (`npm run prisma:seed`,
after adding `AdminAuditLog` to the seed script's `clearTables()` —
needed once `User` had a new FK-referencing child table) — none of the
test mutations (the approved/rejected applications, refunds, wallet
adjustments, suspended test user, test collection) persist.

### Completes the M8 backend API surface

With M8.3c landed, all three role surfaces (`consumer`, `seller`,
`admin`) now have a real, RBAC-gated, audit-where-it-matters backend API.
**M8.4** (swap `client/lib/api/*` mock function bodies to real `fetch()`
calls against `server/`) and **M9** (WhatsApp Cloud API, real SMS/email/
push notification delivery) remain.

## [M8.3b] — Seller API (server/) — 2026-07-27

The owner-scoped seller-portal endpoints for all 3 seller types (maker,
laundry partner, snack seller) + payouts — `server/src/seller/`, gated
`@Roles('seller')` and scoped entirely off `req.user.sellerId` (minted
into the JWT server-side at login, never a client-supplied id). This is
the isolation boundary the milestone brief called out as critical:
**every** read and write re-derives ownership from a live `Seller` row
and 404s (never 403, never a partial response) on a resource that exists
but belongs to a different seller — verified live with a second seeded
account per seller type (see "Verification" below). `client/`, `handoff/`,
root `app/`, root `CLAUDE.md` untouched; no commits made by this
milestone.

### Added

- **`SellerService`** (`server/src/seller/seller.service.ts`) — the
  ownership seam every controller in this module goes through.
  `resolveSeller` re-reads the `Seller` row fresh from the DB on every
  call (not just trusting the JWT's claim, so a seller suspended after
  their token was issued can't ride on a stale token);
  `resolveMaker`/`resolveLaundryPartner`/`resolveSnackSeller` additionally
  gate on `seller.type` (`403` for a wrong-type token, distinct from the
  404-for-another-seller's-resource case). Also owns `GET`/`PATCH
  /seller/storefront` (maker-only — edits the caller's own `Vendor` row,
  no `vendorId` field on the DTO) and `GET /seller/dashboard`, which
  branches its response shape by `seller.type` (mirrors the 3 mock
  snapshot shapes in `client/lib/api/seller.ts` 1:1).
- **Listings** (`server/src/seller/listings.{controller,service}.ts`,
  maker-only) — full CRUD over `Product` rows scoped to
  `vendorId === seller.vendorId`. Validates `categoryId`/`occasionIds`
  exist and every `weightOptions[].sku` is globally unique (`409` on
  clash) before writing; `slug` server-generated. Unlike the
  consumer-facing catalog, price/stock fields *are* caller-supplied here
  deliberately — it's the seller pricing their own listing, not a buyer's
  request being trusted. `DELETE` → `409` if the product still has
  order/cart/wishlist/hamper references (FK-protected).
- **Orders** (`server/src/seller/orders.{controller,service}.ts`,
  maker-only) — `GET /seller/orders[/:id]` (any order with ≥1 item from
  my vendor), `POST /seller/orders/:id/advance` advancing `placed →
  confirmed → packed → shipped → delivered` one step per call, `409` at a
  terminal or still-unpaid (`pending-payment`) status.
- **Reviews** (`server/src/seller/reviews.{controller,service}.ts`,
  maker-only) — `GET /seller/reviews` (reviews targeting my vendor or any
  of my products), `POST /seller/reviews/:id/reply` — ownership resolved
  by the review's *target* (vendor id or the target product's vendor),
  not a direct FK.
- **Bookings** (`server/src/seller/bookings.{controller,service}.ts`,
  laundry-partner-only) — `GET /seller/bookings[/:id]` scoped to
  `partnerId === seller.id`, `POST /seller/bookings/:id/advance`
  advancing `scheduled → picked-up → in-progress → out-for-delivery →
  delivered`.
- **Menu** (`server/src/seller/menu.{controller,service}.ts`,
  snack-seller-only) — full CRUD over `Snack` rows scoped to
  `sellerId === seller.id`, same unique-slug/price-is-caller-supplied
  reasoning as Listings. `DELETE` → `409` if still referenced by a
  snack-list/order line.
- **Snack orders** (`server/src/seller/snack-orders.{controller,service}.ts`,
  snack-seller-only) — `GET /seller/snack-orders[/:id]`, `POST
  /seller/snack-orders/:id/advance` advancing `received → accepted →
  out-for-delivery → delivered`. Completes the M8.3a-flagged seam
  (`SnackOrder` reads were noted as pending this milestone).
- **Payouts** (`server/src/seller/payouts.{controller,service}.ts`, all 3
  types) — `GET /seller/payouts` → `{ items, summary, pendingBalance }`;
  `POST /seller/payouts/request` computes the pending balance
  **server-side** from the seller's own *delivered* records (maker: Σ
  `OrderItem.price×quantity` for my vendor's items on delivered orders;
  laundry: Σ `LaundryBooking.estimatedTotal` for my delivered bookings;
  snack: Σ `SnackOrder.total` for my delivered orders) minus everything
  already recorded in `Payout`, and inserts a new `pending` row — `400`
  if there's nothing to pay out, `409` if one's already pending. `Payout`
  is its own ledger row here, not a `WalletTransaction` — no money
  actually moves in this milestone, per the brief (a real payout-provider
  integration + admin "mark paid" is a later seam). Supports
  `Idempotency-Key`.
- **`server/src/seller/mappers/`** — `mapPayout`, `mapSnackOrder` (+
  `snackOrderStatusToFrontend`, same declared-identifier-vs-`@map`'d-DB-value
  reasoning as `laundry.mapper.ts#bookingStatusToFrontend`). Listings/
  orders/reviews/bookings/menu reuse the existing catalog/orders/reviews/
  laundry/snacks mappers rather than duplicating them.
- **Docs** — `docs/API.md` gained the full "Seller portal (M8.3b)"
  contract and a `lib/api/seller.ts` mock→real mapping table; updated the
  Snacks section's `SnackOrder` note and the top-of-file/"Not yet
  stubbed" milestone summary.

### Verification

Verified live via curl against the seeded local Postgres, one demo
account per seller type (`Passw0rd!123`): **maker** (`anjali@
anjaliskitchen.example`) — dashboard; created/read/patched/deleted a real
listing (confirmed gone via a follow-up `404`); advanced a real order
`placed → confirmed → packed` then a second order `shipped → delivered`;
patched the storefront bio/location; replied to a product review and a
vendor review. **Laundry partner** (`ravi@freshfoldlaundry.example`) —
dashboard; advanced a booking `scheduled → picked-up`. **Snack seller**
(`meera@meerassnackbox.example`) — dashboard; created/patched/deleted a
menu item; advanced a snack order `received → accepted`. **Payouts** —
listed existing seed payouts + computed `pendingBalance`; a request
against an already-`pending` seeded payout → `409`; cleared payout
history for the maker via direct DB manipulation (test-only) and
confirmed a fresh request computes the real delivered-order total (₹899,
matching the order just advanced to `delivered`) and inserts it, then a
second immediate request → `409` (one in flight at a time).

**Cross-seller isolation** (the critical part) — registered 3 fresh
accounts, flipped each to `role: "seller"` with a `Seller` row of a
different owner (maker → a second vendor; laundry/snack → no vendor) via
direct DB insert (no self-serve seller signup exists yet), logged in for
fresh JWTs, then confirmed every one of these returned `404` and left the
target row unchanged: seller B reading/patching/deleting seller A's
listing; seller B reading/advancing seller A's order; seller B replying
to a review on seller A's product and on seller A's vendor; a second
laundry partner reading/advancing seller A's booking (and their own
`GET /seller/bookings` correctly listed empty, not seller A's rows);
a second snack seller reading/patching/deleting seller A's menu item and
reading/advancing seller A's snack order (own menu list correctly empty).
Also confirmed: a laundry-partner token on `/seller/listings` (maker-only)
→ `403`; a snack-seller token on `/seller/bookings` (laundry-only) → `403`;
a maker token on `/seller/menu` (snack-only) → `403`; a `consumer` token
and an `admin` token on `/seller/dashboard` → `403` for both; no token →
`401`. `npm run build` and `npm run lint` both clean; app boots and
serves all new routes. Database reseeded to the canonical demo state
afterward (`npm run prisma:seed`) — none of the isolation-test fixtures
persist.

### Seam left for M8.3c + M8.4

**M8.3c** (admin): every seller/order/booking/payout/menu view above,
unscoped — an admin needs to see *all* sellers' data, not just their own,
plus approve `SellerApplication`s and mark a `Payout` `paid`. None of
that is built here; `SellerService.resolveSeller`'s pattern (re-derive
from a verified session, never a client-supplied id) is the seam an admin
module reuses with `assertAdmin` instead of `assertOwnSellerScope`.
**M8.4**: `client/lib/api/seller.ts`'s function bodies swap to real
`fetch()` calls — every function's `vendorId`/`sellerId` first argument
becomes unnecessary (the real endpoints resolve it from the session) and
should be dropped at the call sites in `client/app/seller/**`/
`client/components/seller/**`; `advanceSellerOrderStatus`'s bare
`orderId` argument stays as-is (already matches the real endpoint 1:1).

## [M8.3a] — Services API (server/) — 2026-07-27

Laundry, snacks, referrals/loyalty, notifications, support and corporate —
six new modules on top of M8.0–M8.2's foundation/commerce/wallet, plus the
`GET /orders/history` merge extended to include laundry bookings. Every
money movement (wallet-pay a laundry booking, apply a referral credit)
routes through `WalletService.postLedgerEntryTx`, the same M8.2 ledger
primitive `OrdersService` uses — nothing here writes `Wallet.balance`
directly. Verified live against the seeded local Postgres — see
"Verification" below. `client/`, `handoff/`, root `app/`, root
`CLAUDE.md` untouched; no commits made by this milestone.

### Added

- **Laundry module** (`server/src/laundry/`) — `GET /laundry/services[/:slug]`,
  `GET /laundry/availability/{days,slots}` (`@Public()`); `GET`/`POST
  /laundry/bookings`, `GET /laundry/bookings/:id`, `GET`/`POST
  /laundry/subscriptions`, `GET`/`PATCH`/`DELETE /laundry/subscriptions/:id`
  (owner-scoped). Booking price is **server-authoritative**:
  `LaundryService.price` × the quantity field matching the service's
  `pricingModel` (`per-kg`/`per-item`/`per-hour`), computed inside the
  request's own transaction — the create DTO has no `price`/`estimatedTotal`
  field, so `ValidationPipe`'s `forbidNonWhitelisted` rejects any
  client-submitted amount. `paymentMethod: "wallet"` debits the computed
  total and credits cashback atomically with the booking insert (no
  `pending-payment` staging status for laundry, unlike marketplace orders
  — the debit happens inline, not via a separate `/pay` call);
  insufficient balance → `402`, whole transaction rolls back (booking
  never created). Supports `Idempotency-Key`. Auto-assigns bookings to the
  one seeded demo laundry partner (real pickup-based dispatch is M9/M10b).
- **Snacks module** (`server/src/snacks/`) — `GET /snacks[?category=]`,
  `GET /snacks/:slug` (`@Public()`). Menu reads only — consumer ordering
  stays WhatsApp-only per `lib/channel.ts`; deliberately no order-creation
  endpoint. `SnackOrder` (seller-side WhatsApp-order record) is seamed for
  M8.3b (read) / M9 (real WhatsApp Cloud API ingestion writes the rows).
- **Referrals + loyalty module** (`server/src/referrals/`) — `GET
  /referrals/code`, `GET /referrals`, `POST /referrals/:id/apply-credit`,
  `GET /loyalty` (owner-scoped). `apply-credit` targets one referral id
  (a deliberate shape change from the client mock's argument-less
  auto-pick — flagged in `docs/API.md` for the M8.4 call-site update),
  credits `REFERRAL_REWARD_AMOUNT` (₹250) via the wallet ledger
  (`category: "referral"`), and is **once-only per referral**: an
  already-`rewarded` referral → `409`, checked by re-reading the row
  inside the same transaction as the ledger write.
- **Notifications module** (`server/src/notifications/`) — `GET`/`PATCH
  /notifications/preferences[/:category]`, `GET /notifications`, `PATCH
  /notifications/:id/read` (owner-scoped). Lazily backfills any of the 6
  `NotificationCategory` preference rows a user doesn't have yet. Actual
  delivery (SMS/WhatsApp/email) stays M9 — persist + read only.
- **Support module** (`server/src/support/`) — `POST`/`GET
  /support/tickets`, `GET /support/tickets/:id`, `POST
  /support/tickets/:id/messages` (owner-scoped). `sender` on a new message
  is derived from the caller's own role (`agent` for admin, `user`
  otherwise), never client-supplied.
- **Corporate module** (`server/src/corporate/`) — `POST
  /corporate-inquiries` (`@Public()` — `CorporateInquiry` has no `userId`
  FK, an inquiry may predate an account). No list/review endpoint yet
  (seamed for M11 admin panel).
- **Unified order history extended** (`server/src/orders/order-history.util.ts`,
  `orders.service.ts`) — `GET /orders/history` now merges marketplace
  `Order`s and `LaundryBooking`s into one newest-first list (`kind:
  "order"` \| `"laundry"`), matching `client/lib/api/history.ts`'s mock
  merge exactly. `SnackOrder` is **not** merged — it has no `userId` FK
  (WhatsApp-origin, seller-scoped only per `client/lib/types/food.ts`'s
  own doc comment), so there's no "my snack orders" to fold in; flagged
  as an intentional deviation from the brief's literal wording for
  Opus/Opus-review to confirm.
- **Docs** — `docs/API.md` gained the full "Services (M8.3a)" contract
  (laundry, snacks, referrals/loyalty, notifications, support, corporate,
  the history merge) and updated the Snacks/Laundry/"Not yet stubbed"
  placeholder tables from M0-era to real-endpoint status.

### Verification

Verified live via curl against the seeded local Postgres (`user-demo`,
`Passw0rd!123`): `GET /laundry/services|availability/*` (public);
`POST /laundry/bookings` COD (per-kg, 3kg × ₹79 = ₹237, server-computed)
and wallet (per-item, 4 × ₹99 = ₹396 debited + ₹20 cashback credited,
wallet balance 1522 → 1146 exactly); retried the wallet booking with the
same `Idempotency-Key` — identical booking returned, balance unchanged;
an oversized wallet booking (₹49,900) → `402`, confirmed **not** created
via a follow-up list call; subscription create/list/update (pause);
owner-isolation on a booking (a second account → `404`, not `403` or
`200`); `GET /snacks` (6 items) and `?category=sweet` filter; referral
`apply-credit` on a `"joined"` referral → wallet `+250` exactly (1146 →
1396), second apply on the same id → `409`, apply on an
already-`"rewarded"` seed referral → `409`, cross-account apply on
someone else's referral → `404`; notification preferences (6-category
lazy backfill for a user with none), preference patch, inbox list,
mark-read, cross-account mark-read → `404`; support ticket create +
list + add-message (`updatedAt` bump confirmed), cross-account ticket
read → `404`; public `POST /corporate-inquiries` with no auth header;
`GET /orders/history` returning 24 merged entries (16 `order` + 8
`laundry`, correctly interleaved by date); every owner-scoped route
rejected an unauthenticated request `401`. `npm run build` and `npm run
lint` both clean; app boots and serves all new routes.

### Seam left for M8.3b + M9

**M8.3b** (seller/admin views over this same data): a laundry partner's
pickup queue, a snack seller's `SnackOrder` inbox, admin-unscoped support
queue / corporate inquiry review / referral moderation — none of that is
built here, only the consumer-facing side. **M9** (WhatsApp Cloud API +
notification delivery): nothing in this milestone sends a real
SMS/WhatsApp/email; notifications/preferences are persist-and-read only,
and `SnackOrder` rows are still seeded, not written from real inbound
WhatsApp messages.

## [M8.2] — Wallet + Payments (server/) — 2026-07-27

Server-authoritative wallet ledger and Razorpay integration — the
money-critical milestone. Closes the M8.1 `pending-payment` seam: a
`paymentMethod: "wallet"` order is now actually paid (`POST
/orders/:id/pay`) and a `paymentMethod: "razorpay"` order actually
captures (`POST /payments/razorpay/order` + a verified webhook). Every
balance mutation is row-locked and computes `balanceAfter` server-side;
every money-mutating endpoint supports an `Idempotency-Key` for
retry/double-submit safety. Verified live against the seeded local
Postgres — see "Verification" below. `client/`, `handoff/`, root `app/`,
root `CLAUDE.md` untouched; no commits made by this milestone. Seller
payouts (M8.3) stay explicitly out of scope.

### Added

- **Wallet module** (`server/src/wallet/`, owner-scoped) — `GET /wallet`,
  `GET /wallet/transactions`, `GET`/`PUT /wallet/auto-topup`, `POST
  /wallet/adjust` (`@Roles('admin')`, caller-supplied amount+reason —
  the one intentional exception to "never trust a client amount", since
  it's role-gated and exists for support cases). Deliberately **no**
  `POST /wallet/topup`/`/pay`/`/earn-cashback`/generic `/refund` endpoint
  — every real credit/debit instead derives its amount from a DB row or a
  verified Razorpay webhook (see `docs/API.md`'s "Wallet & Payments
  (M8.2)" for the full reasoning).
- **`WalletService.postLedgerEntryTx`** (`server/src/wallet/wallet.service.ts`)
  — the single write primitive for every ledger mutation in the app.
  Locks the wallet row (`SELECT ... FOR UPDATE` via raw SQL inside the
  open `Prisma.TransactionClient`), reads the current balance, computes
  `balanceAfter` server-side, appends the `WalletTransaction`, updates
  `Wallet.balance` — atomically. Rejects a debit that would go negative
  with `402`. Fires the wallet's `below-threshold` auto-top-up rule (if
  enabled) immediately after a qualifying debit, mirroring
  `client/lib/wallet/WalletContext.tsx#pay`'s reactive-only firing.
- **Idempotency** (`server/src/common/idempotency/`) — `IdempotencyService.run`
  wraps a money-mutating op in a transaction that claims a unique
  `(userId, scope, key)` row before running the op and stamps it with the
  result before committing; a concurrent/retried duplicate call loses the
  DB-level unique-insert race and returns the first call's cached result
  instead of re-running — no polling, no separate lock. Read via the
  `Idempotency-Key` header (`@IdempotencyKey()` param decorator, header
  or `idempotencyKey` body-field fallback) on `POST /wallet/adjust`,
  `POST /orders/:id/pay`, `POST /orders/:id/refund`.
- **Payments module** (`server/src/payments/`) — `POST
  /payments/razorpay/order` (opens a Razorpay order for an existing
  `Order`'s DB-read total or a declared top-up amount; mints a local
  `order_mock_<uuid>` when `RAZORPAY_KEY_ID`/`_SECRET` are still the
  `.env.example` placeholders, so the flow is fully exercisable without a
  live Razorpay account — the real `fetch`-based API call path
  (`razorpay.client.ts`, no SDK dependency) still exists and takes over
  once real keys are set) and `POST /payments/razorpay/webhook`
  (`@Public()` — verifies `X-Razorpay-Signature` as HMAC-SHA256 over the
  **raw** request body, keyed with `RAZORPAY_WEBHOOK_SECRET`,
  `crypto.timingSafeEqual` comparison, **before** touching any state; an
  invalid/missing signature is `400` with nothing evaluated further; only
  acts on `payment.captured`, deduped by `(event, paymentId)` via a
  `WebhookEvent` unique-insert, then credits a wallet top-up (+3% bonus
  above ₹2,000) or transitions the linked `Order`
  `pending-payment -> placed` + credits cashback, depending on the
  `RazorpayOrder` row's `purpose`).
- **`server/src/main.ts`** — `NestFactory.create(AppModule, { rawBody:
  true })` so `req.rawBody` (the pre-JSON-parse byte buffer) is available
  to the webhook handler for signature verification, while every other
  route keeps parsing `req.body` normally.
- **Orders module extended** (`server/src/orders/`) — `POST
  /orders/:id/pay` (wallet-pay: debits the wallet for `order.total`,
  credits `order.cashbackEarned`, transitions `pending_payment -> placed`,
  atomically; `402` + order untouched on insufficient balance) and `POST
  /orders/:id/refund` (`@Roles('admin')`; credits the order owner's
  wallet for `order.total`, sets `refundStatus: "refunded"`; idempotent
  both via the optional key and via an "already refunded" short-circuit).
  `OrdersService.markPaidByRazorpayTx` is the tx-scoped primitive the
  webhook handler calls for the Razorpay path.
- **Schema additions** (`server/prisma/migrations/20260727033808_m8_2_wallet_payments/`)
  — three new tables with no `lib/types` counterpart (server-only, same
  pattern as `RefreshToken`/`PhoneOtp`): `IdempotencyKey`, `WebhookEvent`,
  `RazorpayOrder` (+ `RazorpayOrderPurpose`/`RazorpayOrderStatus` enums).
  Applied against the real local Postgres.
- **Docs** — `docs/API.md` gained the full "Wallet & Payments (M8.2)"
  contract (idempotency, wallet endpoints, Razorpay order+webhook) and
  updated the M8.1-era "Seam for M8.2" note to reflect it's now closed;
  `docs/ARCHITECTURE.md` gained a "Payment & ledger flow (M8.2)" section
  (the row-lock/idempotency/webhook-verification design in full) and
  updated its security-model bullets from "planned" to "real as of M8.2";
  `docs/DATA-MODEL.md`'s M8.1–M8.3 notes section updated to record the
  wallet-write path landing + the three new tables.

### Verification

Verified live via curl against the seeded local Postgres (see the
milestone's report for full transcripts): top-up via a signed
`payment.captured` webhook (3% bonus above ₹2,000 applied correctly,
`balanceAfter` correct at every step); wallet-pay of an M8.1
`pending-payment` order (debit + cashback + `placed` transition, all in
one call); insufficient-balance pay rejected `402`, order and balance
both unchanged; idempotency replay (`POST /orders/:id/pay` and `POST
/wallet/adjust` called twice with the same key — second call returns the
identical cached result, balance unchanged, exactly one ledger row per
op); invalid webhook signature rejected `400` with no state change;
webhook redelivery (same event replayed) acknowledged as a duplicate, not
reapplied; **two concurrent `POST /orders/:id/pay` calls** whose combined
total exceeded the wallet balance — exactly one succeeded, the other got
a clean `402`, final balance reflected exactly one debit (no negative
balance, no double-spend); admin-only `/wallet/adjust`/`/orders/:id/refund`
correctly `403` for a non-admin caller; Razorpay order-purpose payment
(mock order + signed webhook) transitioned the order to `placed` and
credited only cashback, no wallet debit. `npm run build` and `npm run
lint` both clean.

### Seam left for M8.3

Seller payouts: `Seller`/`Payout` tables exist (M8.0) but nothing credits
a seller's payout ledger from a captured payment — a distinct flow
(platform share vs. a specific seller's share of a line item) not
implemented or stubbed here. Also left open (flagged in `docs/API.md`):
no failure/cancellation path yet that restocks an abandoned
`pending-payment` order's held `WeightOption.stock`.

## [M8.1] — Commerce API (server/) — 2026-07-27

Builds the Gifting Marketplace's real endpoints on top of M8.0's
foundation: catalog browse, reviews, wishlist, cart, and orders —
DTO-validated, owner-scoped, with server-authoritative pricing
everywhere. Verified end to end against the seeded local Postgres,
including cross-user isolation. `client/`, `handoff/`, root `app/`, root
`CLAUDE.md` untouched; no commits made by this milestone. Wallet/Razorpay
payment capture (M8.2) and laundry/snacks/seller/admin (M8.3) stay
explicitly out of scope — this milestone exposes the seam for both
instead of implementing either.

### Added

- **Catalog module** (`server/src/catalog/`, all `@Public()` — Marketplace
  browse is anonymous per `lib/channel.ts`) — `GET /products` (filters:
  `category`/`occasion`/`vendor` by comma-separated slug,
  OR-within/AND-across; `dietary` by comma-separated frontend tag;
  `featured`; `minPrice`/`maxPrice` against the `defaultWeightSku` price;
  `sort` = `most-loved`\|`price-asc`\|`price-desc`; `page`/`pageSize` —
  mirrors `ShopClient.tsx`'s filter/sort semantics exactly), `GET
  /products/:slug` (no `hidden` filter — direct-link/cart/order/wishlist
  resolves must still work), `GET /vendors`, `GET /vendors/:slug`, `GET
  /vendors/:slug/products`, `GET /categories(/:slug)`, `GET
  /occasions(/:slug)`, `GET /collections(/:slug)` (`productIds` ordered by
  `CollectionProduct.sortOrder`), `GET /hamper/boxes`.
- **`DietaryTag`/`OrderStatus` wire-format conversion**
  (`src/catalog/dietary-tag.util.ts`, `src/orders/order.mapper.ts`) —
  Prisma enum members with a `@map`'d hyphenated DB value (e.g.
  `gluten_free` → `"gluten-free"`) still come back from Prisma Client as
  the underscored identifier at runtime; every JSON response converts to
  the frontend's hyphenated form so the wire format matches
  `client/lib/types/*.ts` exactly.
- **Reviews module** (`server/src/reviews/`) — `GET /reviews?targetType=&
  targetId=` (public, excludes moderator-hidden), `POST /reviews` (authed
  — `targetType` `product`\|`vendor`\|`service`, rating 1–5; server sets
  `userId`/`userName` from the session and computes `verifiedPurchase`
  from the caller's own non-cancelled orders; `service` targets validate
  against `LaundryService` today and always read `verifiedPurchase:
  false`, an explicit M8.3 seam).
- **Wishlist module** (`server/src/wishlist/`, owner-scoped) — `GET
  /wishlist` (lazily creates an empty row), `POST /wishlist/items`
  (idempotent upsert), `DELETE /wishlist/items/:productId`.
- **Cart module** (`server/src/cart/`, owner-scoped) — `GET /cart` (richer
  than the frontend `Cart` type: every line resolved server-side to
  name/unitPrice/lineTotal/weightLabel/maxQuantity via the shared
  `resolveCartLine` helper, plus cart-level subtotal/shipping/total/
  cashback estimate), `POST /cart/items` (add-or-increment, stock-capped),
  `POST /cart/hamper-items` (creates a real `Hamper` row + one
  `CartItem{hamperId}` line — the product-or-hamper polymorphic line,
  mirroring `CartContext`), `PATCH /cart/items/:id`, `DELETE
  /cart/items/:id`, `POST /cart/items/:id/address` (must be one of the
  caller's own addresses), `DELETE /cart`. Every mutation re-derives
  ownership from the parent cart's `userId`, never a client-submitted id.
- **Orders module** (`server/src/orders/`, owner-scoped) — `POST /orders`
  creates an order from the caller's **current `Cart`**: every line's
  price is recomputed fresh from `WeightOption.price`/`HamperBox.price`
  (never read from the request body — the DTO has no price field, and an
  extra one is rejected by `forbidNonWhitelisted`), **snapshotted onto
  `OrderItem.price`** so the order can't drift from a later catalog price
  change, stock is checked then re-checked+decremented atomically inside
  the creation `$transaction` (closes the two-concurrent-requests race),
  `OrderShipment`s are built per distinct address with per-address
  delivery dates, gift-to-recipient ships the whole order to one of the
  caller's own saved addresses (`giftRecipientAddressId`). New orders
  start at **`status: "pending-payment"`** (a new `OrderStatus` enum
  value/migration this milestone adds) — no money moves here, that's the
  M8.2 seam (see below). Also: `GET /orders` (own orders, paginated), `GET
  /orders/:id` (owner-scoped, 404 not 403 for someone else's order), `GET
  /orders/history` (`client/lib/api/history.ts#getOrderHistory`'s unified
  shape, marketplace orders only — the M8.3 seam for merging in laundry/
  snack bookings).
- **`server/prisma/migrations/20260727031017_add_order_pending_payment_status/`**
  — additive: adds `OrderStatus.pending_payment` (`@map("pending-payment")`)
  for the M8.2 payment-capture seam. Applied against the real local
  Postgres.
- **Shared pricing utilities** (`server/src/common/pricing/`) —
  `pricing.util.ts` ports `client/lib/cart/pricing.ts`'s
  `computeShipping`/`computeCashback` verbatim (flat ₹49 shipping under
  ₹999, free at/above; flat 5% cashback, rounded); `resolve-cart-line.ts`
  is the one place a `CartItem` (product-or-hamper) is resolved to
  display+pricing data — both `CartService.getCart` and
  `OrdersService.create` call it, so a cart preview and what's actually
  charged can never disagree.
- **Docs** — `docs/API.md` gained the full "Commerce (M8.1)" contract
  (every new endpoint, request/response shapes, the pricing/snapshotting
  writeup, the M8.2 and M8.3 seam callouts, and a "Response-shape notes
  for M8.4" section flagging what the client swap needs to know); the
  pre-M8.1 mock-layer tables updated to point at the real endpoints;
  `server/README.md` gained an M8.1 commerce curl walkthrough and updated
  security-measures/seams sections.

### Verified (see `server/README.md`'s curl walkthrough for the commands)

- `npm run build` + `npm run lint` clean; app boots.
- Browse: `GET /products?category=pickles&sort=price-asc` returns
  correctly filtered+sorted results with `price`/`rating`/etc. as real
  numbers (not Prisma `Decimal` strings); `dietary`/`featured`/pagination
  filters all confirmed; `GET /products/:slug` and `404` on an unknown
  slug both confirmed.
- Cart: adding/updating/removing lines recomputes `subtotal`/
  `shippingFee`/`total`/`cashbackEstimate` correctly every time; adding
  past `WeightOption.stock` → `400`; a hamper line (`POST
  /cart/hamper-items`) prices correctly as `HamperBox.price` + sum of its
  items' default-weight prices.
- Orders: a multi-address order recomputed `subtotal`/`shippingFee`/
  `cashbackEarned`/`total` correctly from fresh DB prices (verified by
  hand against the cart contents at order time, independent of what the
  cart previously showed), `OrderItem.price` confirmed snapshotted,
  `OrderShipment` rows built per distinct address with the right
  `deliveryDate`, `WeightOption.stock` confirmed decremented by exactly
  the ordered quantity, the cart confirmed emptied after order creation,
  status confirmed `"pending-payment"`. An extra `price` field on the
  request body confirmed rejected (`400 VALIDATION_ERROR`, "property
  price should not exist") — proves the server never trusts a
  client-submitted amount. A gift order to an address not owned by the
  caller, and an order attempted with an empty cart, both confirmed
  `404`/`400` respectively.
- **Cross-user isolation**: a second registered account confirmed to get
  its own empty `Cart` (never user-demo's) from `GET /cart`; confirmed
  `404` (not the order) on `GET /orders/:id` for user-demo's order id;
  confirmed `404` (not the item) attempting `PATCH`/`DELETE` on
  user-demo's `CartItem` ids; confirmed `404` attempting to place an
  order using user-demo's address id as `defaultAddressId`; confirmed its
  own `GET /orders`/`GET /wishlist` both come back empty rather than
  showing user-demo's data.
- Wishlist add/remove confirmed idempotent and owner-scoped. Review
  creation confirmed `verifiedPurchase: true` immediately after ordering
  the reviewed product, and correctly rejects (`404`) a review for a
  nonexistent product/vendor/service id.

### Notes / follow-ups

- **M8.2 seam**: `Order.status` starts at `"pending-payment"`;
  `walletApplied` records payment-method intent only (no debit, no
  balance check) — M8.2 owns the actual wallet debit / Razorpay capture,
  the `pending_payment` → `placed` transition (or a restocking failure
  path), and wallet-balance-sufficiency validation.
- **M8.3 seam**: `GET /orders/history` returns marketplace orders only;
  laundry/snack bookings should merge into the same
  `OrderHistoryEntry`-shaped list. `targetType: "service"` reviews always
  read `verifiedPurchase: false` pending `LaundryBooking`-based
  verification.
- **M8.4 (client swap) heads-up**: `GET /cart`'s response is richer than
  the frontend `Cart` type (server-resolved line display/pricing fields +
  cart-level totals) — recommended the client drop `CartContext.lineInfo()`
  entirely and read the server's numbers directly. `OrderStatus` needs a
  `"pending-payment"` member added to `client/lib/types/marketplace.ts`
  before rendering a real order. Gift orders now need a real
  `recipientAddressId` from the caller's address book, not the mock
  checkout's synthetic `"gift-recipient"` string — full detail in
  `docs/API.md`'s "Response-shape notes for M8.4" section.

## [M8.0] — Backend foundation (server/) — 2026-07-27

Scaffolds the standalone backend API (`server/`, NestJS + Prisma +
Postgres), authors the full domain schema (every entity in
`client/lib/types/*.ts` becomes a real Prisma model), and lands one real
vertical slice — JWT auth (email+password, phone OTP, stub social) + RBAC
+ a Users/Addresses resource — proven end to end against a real local
Postgres. Domain endpoints for every other module (catalog, cart, orders,
wallet, laundry, snacks, seller, admin) are explicitly **out of scope**
for this milestone: their Prisma models exist so M8.1–M8.3 only need to
add controllers/services, never new tables. `client/`, `handoff/`, and
root `app/` are untouched.

### Added

- **NestJS scaffold** (`server/package.json`, `tsconfig*.json`,
  `nest-cli.json`) — own build (`nest build`), dev server (`nest start
  --watch`), no shared tooling with `client/`.
- **`server/docker-compose.yml`** — `postgres:16` for local dev. Also
  verified against a plain (non-Docker) local Postgres 15 install, since
  Docker wasn't available in the environment this milestone was built in
  — see `server/README.md`'s setup section for both paths.
- **`server/.env.example`** — every env var annotated (`DATABASE_URL`,
  `JWT_ACCESS_SECRET`/`_TTL`, `JWT_REFRESH_SECRET`/`_TTL`, OTP config,
  `RAZORPAY_KEY_ID`/`_SECRET`/`_WEBHOOK_SECRET` placeholders reserved for
  M8.2, throttle config, `CLIENT_ORIGIN`). No real secrets committed —
  covered by the repo root `.gitignore`'s unanchored `.env*` rule.
- **`server/prisma/schema.prisma`** — 43 models translating every entity
  in `client/lib/types/*.ts` (`shared`/`wallet`/`marketplace`/`laundry`/
  `food`/`seller`) into Postgres tables, plus 3 auth-infrastructure models
  with no frontend counterpart (`RefreshToken`, `PhoneOtp`,
  `SocialAccount`) and one new model the mock never backed
  (`VendorFollow`, for `Vendor.isFollowing`). 34 enums mirror every TS
  union 1:1, `@map`-ing hyphenated literals (`"per-kg"`, `"in-progress"`,
  etc.) so the DB round-trips the exact string the frontend contract
  expects. See `docs/DATA-MODEL.md`'s new "M8.0 Prisma mapping" section
  for the full model list and every TS→Prisma modeling decision
  (id-array many-to-manys → real join tables, `CartItem`/`OrderItem`
  polymorphism, `OrderGift`/`pickupSlot`/`deliverySlot` embedded-object
  flattening, `Decimal` money columns, etc.).
- **`server/prisma/migrations/20260727024657_init/`** — generated and
  **applied against a real local Postgres** (`prisma migrate dev`).
- **`server/prisma/seed.ts`** — ports `client/lib/data/*.ts` into
  Postgres: all 5 demo accounts (consumer + 3 seller types + a new admin
  account, since the frontend mock has none seeded yet — see that file's
  doc comment), addresses, wallet + full ledger, 8 vendors, 8 products
  (images/weight options/occasion joins), 30 reviews (with lightweight
  reviewer-only `User` rows), cart/wishlist/hamper boxes, 3 sellers + 9
  payouts, 9 orders with items + shipments, 4 laundry services + 6
  bookings, 6 snacks + a snack list + 4 snack orders, notifications +
  preferences, referrals + loyalty, a support ticket, a corporate
  inquiry, and 4 seller applications. Idempotent — clears every table it
  owns before re-inserting. Verified against real Postgres: seeded row
  counts confirmed via `psql`.
- **Auth module** (`server/src/auth/`) — `POST /auth/register` (email+
  password, **argon2**-hashed), `POST /auth/login`, `POST
  /auth/otp/request`/`/verify` (phone OTP, argon2-hashed codes, stub
  sender that logs to the server console pending a real SMS/WhatsApp
  provider at M9), `POST /auth/social/:provider` (stub — trusts a
  client-submitted profile payload instead of verifying a real OAuth
  token, flagged inline), `POST /auth/refresh` (**rotating** — the
  presented refresh token is revoked and replaced atomically; reusing an
  already-rotated token is rejected, the standard reuse-detection
  signal), `POST /auth/logout`. JWT payload carries `{ sub: userId, role,
  sellerId? }`.
- **RBAC** (`server/src/common/`) — global `JwtAuthGuard` +
  `@Public()` opt-out; `RolesGuard` + `@Roles(...)` decorator; ownership-
  scoping helpers (`assertOwnUserScope`/`assertOwnSellerScope`/
  `assertAdmin`, `common/scoping/ownership.util.ts`) ready as the seam
  every M8.1–M8.3 seller/admin query must route through.
- **Users module** (`server/src/users/`) — `GET`/`PATCH /users/me`,
  full address CRUD (`GET`/`POST /users/me/addresses`, `PATCH`/`DELETE
  /users/me/addresses/:id`, `POST /users/me/addresses/:id/default`) —
  every address mutation resolves ownership from the verified JWT, 404s
  on someone else's address rather than leaking existence. A minimal
  `@Roles('admin') GET /users/:id` proves `RolesGuard` end to end against
  a real resource (not a throwaway diagnostic route).
- **Platform hardening** — global `ValidationPipe` (whitelist +
  reject-unknown-fields + transform), `helmet()`, CORS allow-list
  (`CLIENT_ORIGIN`), `@nestjs/throttler` (global default + a tighter
  `@Throttle` override on every `/auth/*` route — verified to actually
  return `429` after repeated login attempts), a global exception filter
  normalizing every error to `{ error: { code, message } }`, `/health` +
  `/health/db` (liveness/readiness, unauthenticated), fail-fast env
  validation (`src/config/env.validation.ts` — refuses to boot with
  placeholder secrets once `NODE_ENV=production`).
- **Docs** — `server/README.md` rewritten (setup, curl walkthrough,
  security measures, seams for M8.1–M8.3, credentials the user still
  needs to supply); `docs/API.md` gained the real auth+users endpoint
  contract, error envelope, and auth model; `docs/DATA-MODEL.md` gained
  the "M8.0 Prisma mapping" section; `docs/ARCHITECTURE.md` gained a
  "Backend (M8.0)" section (why JWT not Auth.js, request/auth flow) and
  an updated security model section; `docs/adr/0002-backend-stack.md`
  (NestJS + Prisma + Postgres + JWT decision record).

### Verified (see `server/README.md`'s curl walkthrough for the commands)

- `npm install` + `npm run build` clean; app boots (`start:prod`) with
  `/health` and `/health/db` both `200`.
- Local Postgres **was** reachable (Homebrew Postgres 15, no Docker in
  this environment) — `prisma migrate dev` applied a real migration,
  `prisma:seed` populated it, and `GET/PATCH /users/me` +
  full address CRUD were exercised against those real rows.
- Login → access+refresh; `/users/me` with no token → `401`; with a
  garbage token → `401`; consumer hitting the admin-only route → `403`;
  admin hitting it → `200`. Refresh rotation confirmed (old token
  rejected after rotating); logout confirmed (refresh revoked,
  previously-issued access token still valid until natural expiry, by
  design). Repeated `/auth/login` attempts confirmed to `429` under the
  throttler.

### Notes / follow-ups

- Seams for M8.1 (commerce), M8.2 (wallet/Razorpay), M8.3 (services/
  roles), and M8.4 (the `client/lib/api` mock→real swap) are documented
  in `server/README.md`.
- Needs real credentials before going further than local dev: a managed
  `DATABASE_URL`, real `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET`, a real
  SMS/WhatsApp OTP provider, real Google/Apple OAuth app credentials, and
  real Razorpay test-mode keys — all flagged in `server/README.md`'s
  final section.

## [M11b] — Admin panel: moderation, wallet/refunds, CMS, analytics — 2026-07-26

Completes the admin surface M11a scaffolded: enables the 4 "Soon" nav
slots (Catalog, Wallet, Collections, Analytics) as real, functional
modules, closes the M11a orders-oversight refund stub, and wires the
home page's promo bands into a real admin-editable config. M8 (real
backend/RBAC, server-authoritative wallet ledger, audit log) is still
explicitly out of scope — every write below is a session-scoped mock
mutation, same convention as every other pre-M8 data layer.

### Added

- **`/admin/catalog` + `/admin/catalog/[id]`** (`CatalogClient`/
  `ProductModerationRow`/`AdminListingEditorClient`) — every `Product`
  across every vendor, unscoped, search + vendor/status filters.
  Approve/hide/flag/feature actions (`lib/api/admin.ts#moderateProduct`)
  mutate a new `Product.moderationStatus?` field (`active`\|`hidden`\|
  `flagged`, absent reads as `active`) and `Product.featured?`
  (`lib/types/marketplace.ts`). `lib/api/products.ts`'s browse/listing
  getters now filter out `"hidden"` products, and `getFeatured()` derives
  from `.featured` (seeded on the same 4 products the old hardcoded
  `featuredProducts` list picked) instead of a hardcoded id array. Full
  edit reuses `components/seller/ListingForm.tsx` verbatim (a pure
  props-driven form, no seller-shell coupling) via a new
  `updateProductAdmin` — the unscoped sibling of `updateSellerListing`.
- **`/admin/catalog/reviews`** (`CatalogReviewsClient`/`AdminReviewRow`)
  — every `Review` (product + vendor), a flagged queue, hide/unhide.
  `Review` gained `flagged?`/`hidden?` (`lib/types/shared.ts`);
  `lib/api/reviews.ts#getProductReviews`/`getVendorReviews` now filter
  out hidden reviews. Seeded 3 flagged reviews
  (`lib/data/reviews.ts`, rv28–rv30) so the flagged queue isn't empty on
  first load.
- **`/admin/wallet` + `/admin/wallet/[userId]`** (`WalletOverviewClient`/
  `AdminUserWalletDetailClient`) — platform-wide wallet liability +
  every seeded account's balance, plus **issue a refund** (appends a
  `category: "refund"` `WalletTransaction`, same shape
  `WalletContext.refund` writes client-side for the consumer wallet) and
  **manual adjustment** (credit/debit with a reason, new
  `WalletTransactionCategory` value `"adjustment"`, distinct from
  `"refund"` for audit clarity). `lib/data/admin.ts` gained
  `adminWalletsByUser`/`adminWalletTransactionsByUser` — M0–M11a only
  ever modeled one `Wallet` (`user-demo`'s); this seeds one per account
  in `users[]` (8 total) so `/admin/wallet` has real per-user balances to
  show. Deliberately a separate ledger from the consumer's own
  `WalletContext` (`localStorage`) — the two can drift within one mock
  session, closed for good once M8's server-authoritative ledger is the
  one thing both surfaces read/write through. The ledger UI reuses
  `components/ui/TransactionRow.tsx` verbatim.
- **Orders → wallet refund tie-in** — `OrderDetailClient`'s M11a-stubbed
  "Issue refund" button is now wired for marketplace and laundry orders:
  `AdminOrderSummary` gained `customerUserId?` (set from `Order.userId`/
  `LaundryBooking.userId`, left `undefined` for `SnackOrder`s — WhatsApp-
  only orders have no registered account/wallet to refund into, so that
  branch shows an explanatory note instead of a form). Refund amount
  pre-fills from the order total; a success message links straight to
  `/admin/wallet/[userId]`'s ledger. Status-override actions remain M8
  scope (need a real, audited fulfillment write).
- **`/admin/collections` + `/admin/collections/[id]`/`new`**
  (`CollectionsClient`/`CollectionEditorClient`) — every occasion
  `Collection` (what `/collections/[occasion]` renders), create/edit
  title/description/occasion, and product membership with move-up/
  move-down reordering (array order is the collection's real display
  order) + add/remove. New `upsertCollection` in `lib/api/admin.ts`; no
  `lib/types` change (`Collection` was already fully modeled in M0).
- **`/admin/collections/promo`** (`HomePromoEditorClient`) — edits the
  home page's two promo bands. `app/page.tsx` previously hardcoded these
  as JSX; they're now a real config record, `HomePromoBandContent[]`
  (`lib/data/site.ts#homePromoBands`, site-chrome copy tier — not a
  `lib/types` domain entity), read by a new `getHomePromoBands()`
  (`lib/api/site.ts`) and written by a new `updateHomePromoBand()`
  (`lib/api/admin.ts`).
- **`/admin/analytics`** (`AnalyticsClient`) — GMV over the last 14 days
  (one inline `<svg><polyline>` sparkline, no chart library), orders by
  module, top sellers (by `Vendor` revenue for makers, by `Seller`
  revenue for laundry/snack partners), top marketplace products, new
  users by month, and wallet flow by category — all derived from
  existing mock arrays via a new `getAnalytics()` (`lib/api/admin.ts`),
  no new data model. Every bar chart reuses `AdminDashboardClient`'s
  M11a `<span>`-track-plus-fill recipe.
- **Bug fix, found while reusing the M11a bar-chart recipe:**
  `.barFill`/`.barFillGold` (nested `<span>`s, not themselves flex/grid
  items) were rendering at 0×0 — CSS ignores `width`/`height`
  percentages on non-replaced inline boxes, and neither span had an
  explicit block-level `display`. Every bar in `AdminDashboardClient`'s
  "Orders by module" chart has been invisible since M11a. Fixed by
  adding `display: block` to both files' `.barFill`(`Gold`) classes —
  bars now render visibly in both places.

### Changed

- `components/admin/AdminShell.tsx` — the 4 "Soon" nav slots
  (Catalog/Wallet/Collections/Analytics) are live `Link`s now, no
  `disabled`/`aria-disabled` styling left.
- `components/admin/StatusPill.tsx` — tone map gained `hidden`→danger,
  `flagged`→gold, `visible`→success for product-moderation and
  review-visibility statuses.
- `components/admin/AdminDashboardClient.tsx` — "Wallet liability" hint
  updated ("Single seeded wallet" → "See /admin/wallet for per-user
  balances") now that the figure sums every seeded wallet, not one.
- `lib/api/admin.ts#getAdminDashboard`'s `walletLiability` now sums
  `adminWalletsByUser` instead of reading the single demo `Wallet`.
- Tap targets bumped to 44px on two new icon-only controls that started
  under that minimum: `ProductModerationRow`'s edit link (ported from
  `ListingRow.module.css`'s 36px) and `CollectionEditorClient`'s
  move/remove buttons (originally 30px).

### Verification

`npx tsc --noEmit`, `npm run lint`, `npm run build` all clean. Live QA
at 360/768/1180: moderated a product (hide → confirmed
`moderationStatus` flips and the row updates; feature/unfeature
toggles), hid a flagged review, issued a refund from both
`/admin/wallet/[userId]` and an order detail page (confirmed the
ledger entry and balance update via same-tab client-side navigation —
a `browse` hard-navigation `goto` resets the mock module state, a
pre-existing, documented limitation of every mutation in this codebase,
not a bug), applied a manual debit adjustment, edited a collection
(added/reordered/removed a product, saved, confirmed the title change
persisted), edited home promo copy, viewed analytics (all 5 chart
sections render with real numbers, no library). Caught and fixed one
real bug along the way: `issueRefund`/`adjustWallet` were mutating the
same transactions array a caller had already read into React state via
`list.unshift`, then the caller prepended the new transaction again —
a duplicate-React-key console error on every refund/adjustment. Fixed
by having both functions build a new array instead of mutating in
place. Regression-checked the consumer app (home — including the new
data-driven promo bands and the `.featured`-derived rail, shop, product
detail — flagged-but-not-hidden reviews still show, snacks, laundry,
cart, wallet), all 3 seller-portal types (maker, laundry partner, snack
seller — listings/menu/pickups/orders/payouts/reviews/storefront), and
M11a's own screens (dashboard, users, sellers, orders) — no console
errors, no horizontal scroll, real photos via `<ImageSlot src=...>`
still load throughout.

**Known mock-architecture limit (pre-existing, newly visible in this
milestone):** `/admin/catalog`, `/admin/catalog/reviews`, and
`/admin/collections/promo` are `"use client"` screens mutating
`lib/data` arrays in the browser's own module graph. The consumer pages
that read those same arrays (`/shop`, `/`, `/product/[slug]`,
`/storefront/[vendor]`, `/collections/[occasion]`) are Server
Components, fetching in the Next.js server's separate module graph — a
moderation/feature/CMS edit here is instantly visible to every other
admin client component in the same tab, but never reaches a
server-rendered consumer page without a real backend round-trip. Same
boundary `lib/api/seller.ts#updateSellerStorefront`'s doc comment
already flags for `/storefront/[vendor]`. M8's real API is what removes
this gap.

## [M11a] — Admin panel: foundation + core oversight — 2026-07-26

Opens the third and last role surface (`/admin/*`, internal staff,
unscoped access) alongside the consumer app and the M10 seller portal —
`middleware.ts` already reserved the gate since M10, so this milestone
only needed the routes, `/admin/login`, `signInAsAdmin()`, `AdminShell`,
and an unscoped `lib/api/admin.ts` data layer. Closes the M7b `/sell` →
M11a loop: a pending `SellerApplication` can now actually become an
active `Seller`. M11b (moderation, wallet/refund control, CMS,
analytics) and M8 (real backend/RBAC) are explicitly out of scope —
every M11b nav slot is visible-but-disabled, every refund/status-
override action is a labelled stub, not silently missing.

### Added

- **`signInAsAdmin()`** (`lib/auth/AuthContext.tsx`) — a third sign-in
  path alongside `signIn()`/`signInAsSeller()`, mutually exclusive with
  both, resolving to a new demo `User` (`adminUser`, role `"admin"`,
  `lib/data/admin.ts`). Mirrors `role` into the same `hk_role` cookie
  `middleware.ts` already checked for `/admin/*` since M10's scaffolding
  — no `middleware.ts` change needed, only a doc-comment update
  reflecting that the routes now exist.
- **`/admin/login`** (`AdminLoginClient`) — staff-only sign-in: a mock
  email/password form (no real credential check, same convention as
  every other pre-M8 login) plus "continue as demo admin". Deliberately
  **no public sign-up affordance anywhere on the screen** (unlike
  `/seller/login`'s "Apply to sell" link) — the copy states this
  explicitly.
- **`AdminShell`** (`components/admin/`) — its own pine-deep topbar +
  sticky-sidebar-collapsing-to-horizontal-scroll-strip shell, mirroring
  `SellerShell`'s structure without importing it (see
  `docs/DESIGN-SYSTEM.md`'s M11a section for why the two stay
  independent components). Nav: Dashboard, Users, Sellers, Orders (live)
  plus Catalog/Wallet/Collections/Analytics rendered as visible,
  `aria-disabled`, "Soon"-tagged slots for M11b. Client-side role gate
  (`role !== "admin"` → sign-in prompt) as a defensive fallback behind
  `middleware.ts`'s server-side redirect, same pattern as `SellerShell`.
- **`/admin` Dashboard** (`AdminDashboardClient` +
  `lib/api/admin.ts#getAdminDashboard`) — platform-wide KPI tiles (GMV
  across all 3 order-shaped tables, orders today/total, active sellers
  by type, users, pending applications, pending payouts, single-seeded-
  wallet liability) and a CSS-only orders-by-module bar chart (no chart
  library — a width-percented `<span>` fill, the same technique
  `CapacityMeter` already uses). A pending-applications callout links
  straight to the approval queue when the count is nonzero.
- **`/admin/users` + `/admin/users/[id]`** (`UsersClient`/`UserRow`/
  `UserDetailClient`) — the full unscoped `User` directory
  (`lib/api/admin.ts#getAllUsers`), search by name/email/phone, filter
  by role and active/suspended status, inline suspend/reactivate from
  either the list row or the detail page. `User` gained an optional
  `suspended?: boolean` field (`lib/types/shared.ts`) — a mock flag only,
  doesn't yet block sign-in (no real session to gate against until M8).
  `lib/data/admin.ts` seeds 3 extra consumer accounts (one pre-suspended)
  alongside the existing consumer + 3 seller demo users so the list
  isn't trivial (8 accounts total).
- **`/admin/sellers`** (`SellersClient`/`SellerRow`/`ApplicationRow`) —
  two tabs on one screen: "All sellers" (every `Seller` unscoped, type-
  filterable, suspend/reactivate) and "Approval queue" (pending
  `SellerApplication`s → approve/reject). **Approving mints a `Vendor` +
  an `approved` `Seller` in one action**
  (`lib/api/admin.ts#approveSellerApplication`) — `SellerApplicationCategory`
  maps 1:1 onto `VendorType` except `"other"`, which becomes a plain
  `"maker"` storefront — immediately visible in the "All sellers" tab.
  `SellerApplicationStatus` gained two terminal values, `approved`/
  `rejected` (`lib/types/shared.ts`), alongside `/sell`'s pre-existing
  `new`/`reviewing`/`waitlisted`, which the queue treats as one "pending"
  bucket. `lib/data/sell.ts#seedSellerApplications` seeds 3 pending
  applications (one per pre-existing status) + 1 pre-decided `rejected`
  one, spliced into `lib/api/sell.ts`'s live `sellerApplications` array
  at module init, so the queue isn't empty on first load and every
  status the pill can show has a real row.
- **`/admin/orders` + `/admin/orders/[type]/[id]`** (`OrdersClient`/
  `UnifiedOrderRow`/`OrderDetailClient`) — unifies marketplace `Order` +
  `LaundryBooking` + `SnackOrder` into one list/detail shape
  (`lib/api/admin.ts#AdminOrderSummary`, keyed `${type}:${id}`), type-
  filterable + searchable by reference/customer/seller, unscoped across
  every vendor/partner/seller. Full read visibility only — refund
  (marketplace) / status-override (laundry, snack) actions render as a
  labelled, disabled stub ("lands in M11b") rather than being silently
  absent, per the brief's "at minimum full visibility" requirement.
- **`StatusPill`** (`components/admin/`) — one generic status pill for
  the whole admin surface (raw status string → tone + auto-title-cased
  label from a shared map), a deliberate departure from the seller
  portal's one-pill-per-domain pattern (`OrderStatusPill`/
  `PickupStatusPill`/`SnackOrderStatusPill`, left untouched) — see
  `docs/DESIGN-SYSTEM.md`'s M11a section for the reasoning.
- **`lib/api/admin.ts`** — the unscoped admin data layer: `getAllUsers`/
  `getUserById`/`setUserSuspended`, `getAllSellers`/`getSellerById`,
  `getPendingSellerApplications`/`approveSellerApplication`/
  `rejectSellerApplication`/`setSellerStatus`, `getAllOrdersUnified`/
  `getAdminOrderById` + 3 full-record getters, `getAdminDashboard`. Every
  function reads/writes across every seller/user/order with no
  `vendorId`/`sellerId` filter — trusted purely because only
  `AdminShell`'s gated screens call it, exactly like every other mock
  data layer in this codebase; flagged throughout for M8's real
  server-side RBAC + audit logging.
- **`lib/api/seller.ts#getAllSnackOrders`** — an unscoped companion to
  the existing seller-scoped `getSnackOrders`, added here (not in
  `lib/api/admin.ts`) because `liveSnackOrders` is this module's private
  state; `getAllOrdersUnified` reads it the same way it reads
  `seedOrders`/`getPlacedOrders` for the marketplace side.

### Changed

- `middleware.ts` — no logic change (the `/admin/*` gate branch already
  matched the seller branch exactly since M10's scaffolding); updated
  the stale "no pages yet" doc comment now that `app/admin/**` exists.
- `lib/api/sell.ts` — `sellerApplications` now seeds from
  `seedSellerApplications` instead of starting empty; gained
  `getSellerApplicationById`/`setSellerApplicationStatus` for
  `lib/api/admin.ts`'s approve/reject to call into (same "each api
  module owns its own state" convention every other mutation in this
  codebase follows).

### Verification

`npx tsc --noEmit`, `npm run lint`, `npm run build` all clean. Live QA
at 360/768/1180: admin login → dashboard → users (suspend/reactivate,
both from the list and the detail page) → sellers (approved a pending
application live, confirmed it appeared in "All sellers" as `approved`)
→ orders oversight (all 3 order-shaped detail types). Role redirect
verified both directions: signed-out → `/admin` → `/admin/login`; signed
in as a seller → `/admin` → `/admin/login` (cookie `hk_role=seller`
rejected). Regression-checked the consumer app (home, shop, product
detail, snacks, laundry, account — real photos via `<ImageSlot src=...>`
still load) and all 3 seller-portal types (maker, laundry partner, snack
seller dashboards) — no console errors, no behavior change.

## [M10b] — Seller portal: laundry partner + snack seller — 2026-07-26

Extends the M10a seller-portal shell (`/seller/*`, `SellerShell`, the mock
`AuthContext` seller path) to the other two `SellerType`s — laundry
partner and snack seller — reusing every M10a primitive (`StatCard`,
`SellerPageHeader`, `PayoutRow`/`SellerPayoutsClient`, `OrderRow`/
`OrderStatusPill`'s pattern, `StatusTimeline`, the listings-CRUD shape)
rather than duplicating them. `docs/PRD.md`/`docs/DATA-MODEL.md`/
`docs/DESIGN-SYSTEM.md` had no M10a section (an M10a doc-update gap);
this entry's doc updates cover the seller portal's full current state
(M10a + M10b), not just this milestone's diff.

### Added

- **`signInAsSeller(type)` now resolves per type** (`lib/auth/AuthContext.tsx`)
  — a new `sellerType` field persists alongside `role` (`localStorage` +
  the existing `hk_role` cookie story unchanged) so `signInAsSeller("laundry")`/
  `("snack")` resolve to two new demo `User`+`Seller` records
  (`laundryPartnerUser`/`sl2` "Fresh Fold Laundry Co.",
  `snackSellerUser`/`sl3` "Meera's Snack Box", `lib/data/sellers.ts`)
  instead of always falling back to the M10a maker demo account.
  `/seller/login` (`SellerLoginClient`) gained two more "continue as
  demo ___" buttons alongside the existing maker one.
- **`SellerShell` nav now branches 3 ways** (`navForType`,
  `components/seller/SellerShell.tsx`) — `LAUNDRY_NAV` (Dashboard,
  Pickups, Payouts) and `SNACK_NAV` (Dashboard, Menu, Orders, Payouts)
  alongside the existing `MAKER_NAV`; laundry/snack sellers don't get
  Listings/Storefront/Reviews (maker-only concepts).
- **Dashboard, Orders — type routers, not branching components.**
  `SellerDashboardClient`/`SellerOrdersClient`/`SellerOrderDetailClient`
  are now thin `seller.type` switches over sibling components
  (`MakerDashboardClient`/`PartnerDashboardClient`/`SnackDashboardClient`;
  `MakerOrdersClient`/`SnackOrdersClient`; `MakerOrderDetailClient`/
  `SnackOrderDetailClient`) rather than one component with a conditional
  return before its hooks — the M10a maker components were renamed
  (`SellerDashboardClient`→`MakerDashboardClient`, etc.) and moved
  unmodified into the new sibling files; behavior for `type: "maker"` is
  byte-identical to M10a.
- **Laundry partner — Pickups** (`/seller/pickups`, `/seller/pickups/[id]`):
  `PartnerPickupsClient` (status-filterable list of `LaundryBooking`s
  assigned via the new `partnerId` field) and `PartnerPickupDetailClient`
  (a `StatusTimeline` over `scheduled→picked-up→in-progress→
  out-for-delivery→delivered`, an advance-status action, and editable
  pickup/delivery day+slot selects — the brief's "set/confirm the two
  slots" — via `updatePartnerBookingSlots`). `PartnerDashboardClient`
  shows today's pickups/deliveries count, this week's earnings, pending
  payout, and rating/review count (new optional `Seller.rating`/
  `reviewCount` fields, since laundry/snack sellers have no `Vendor` to
  read a rating off of).
- **Snack seller — Menu CRUD** (`/seller/menu`, `/seller/menu/new`,
  `/seller/menu/[id]`): `SellerMenuClient`/`SellerMenuEditorClient`/
  `SnackMenuForm` (name, category, diet, price, description, `available`
  toggle, image path via `<ImageSlot src>`) over a lazily-seeded
  per-seller copy of `Snack`s (same isolation pattern as the maker
  Listings store) — mirrors `ListingsClient`/`SellerListingEditorClient`/
  `ListingForm` one level down (no weight tiers/occasions; a `Snack` is
  flat single-price).
- **Snack seller — Orders** (`/seller/orders` when `seller.type ===
  "snack"`): a new `SnackOrder` entity (`lib/types/food.ts`) — the
  seller-portal's own mock stand-in for an incoming WhatsApp-origin
  order, since consumer Snacks orders never become a server-side `Order`
  (no on-site checkout, `lib/channel.ts`). `SnackOrdersClient`/
  `SnackOrderDetailClient` advance status `received→accepted→
  out-for-delivery→delivered` — the exact WA timeline sequence
  `StatusTimeline tone="whatsapp"` already shows the consumer on
  `/snacks`. 4 seed `SnackOrder`s (`lib/data/sellers.ts`) exercise all 4
  statuses.
- **`LaundryBooking.partnerId`** (`lib/types/laundry.ts`) — every seed
  booking (`lib/data/laundry.ts`) and every live booking
  (`lib/api/laundry.ts#createBooking`) now assigns to `"sl2"`, the one
  seeded demo partner (no real assignment/dispatch logic yet — M8/M9
  scope). 2 new seed bookings (`LB1044`/`LB1045`, dated "today") added so
  the partner dashboard's today-pickups/deliveries stat has real data;
  `bookingSequence`'s floor bumped 1042→1046 to stay clear of them.
- **`Snack.sellerId`** (`lib/types/food.ts`) — all 6 seed snacks now
  belong to `"sl3"`; the consumer `/snacks` grid is unaffected (it never
  filtered by seller).
- New `lib/api/seller.ts` exports: `getPartnerBookings`/`getPartnerBooking`/
  `advancePartnerBookingStatus`/`updatePartnerBookingSlots`/
  `BOOKING_SEQUENCE`/`nextBookingStatus`/`getPartnerDashboard`;
  `getSellerMenu`/`getSellerMenuItem`/`createSellerMenuItem`/
  `updateSellerMenuItem`/`deleteSellerMenuItem`; `getSnackOrders`/
  `getSnackOrder`/`advanceSnackOrderStatus`/`SNACK_ORDER_SEQUENCE`/
  `nextSnackOrderStatus`/`getSnackDashboard`. Same "trusts a
  client-passed `sellerId`/`partnerId`, session-scoped in-memory
  mutation" caveat as every M10a function in this file — M8 must
  re-derive the id from a verified server session.

### Fixed

- **`SellerShell`'s mobile (≤780px) stacked layout could silently clip
  `.content`** (`components/seller/SellerShell.module.css`) — the base
  `.body { align-items: flex-start }` (correct for the desktop row
  layout, where the sticky sidebar shouldn't stretch to content's
  height) became a *cross-axis width* rule once `.body` switches to
  `flex-direction: column` on mobile, so `.content` shrink-to-fit its
  own children instead of filling the row. M10a's maker dashboard never
  hit this (its content happened to always fit under ~328px at 360px
  viewport); M10b's wider stat-grid labels ("This week's earnings") and
  longer pickup-row text ("Steam Ironing · Pickup 26 Jul 2026 · Delivery
  27 Jul 2026") pushed past it, and `body { overflow-x: hidden }`
  (`globals.css`) silently clipped the overflow instead of showing a
  scrollbar — found via live QA at 360px. Fixed with `align-items:
  stretch` inside the existing `@media (max-width: 780px)` block only
  (desktop unaffected). Re-verified clean (`document.body.scrollWidth`
  matches `documentElement.clientWidth`) across all 3 seller types at
  360/768/1180.

### Notes / deviations

- The mock laundry day-picker (`lib/data/laundry.ts#laundryDays`) is
  still a fixed 4-day window (19–22 Jul 2026, unchanged from M4) while
  "today" in this environment is 25–26 Jul — a pre-existing M4-era
  mismatch, not introduced here. Its one visible effect on M10b: the
  Pickups detail slot-editor's day `<select>` shows a blank "Select day"
  for a booking dated outside that window (e.g. `LB1044`'s 25 Jul pickup)
  even though the underlying state and the read-only "Booking summary"
  panel show the correct date — cosmetic only, `updatePartnerBookingSlots`
  still saves correctly once a day is explicitly picked. Left
  `laundryDays` untouched rather than widening it, since that's a
  shipped M4 consumer-facing screen (`/laundry`'s day-tile grid) outside
  M10b's scope and carries its own regression risk.
- **M8/M9 must make real:** partner-assignment/dispatch logic (every
  booking auto-assigns to the one demo partner today);
  WhatsApp Cloud API inbound-order ingestion (creating a real `SnackOrder`
  per incoming WA message instead of seeding it) + outbound status-push
  notifications when a seller advances a `SnackOrder`'s status; and, same
  as every M10a function, re-deriving `sellerId`/`partnerId`/`vendorId`
  from a verified server session instead of a client-passed argument.

### Verified

`npx tsc --noEmit`, `npm run lint`, `npm run build` all clean. Live QA
(headless browser) at 360/768/1180: signed in as all 3 demo sellers,
verified type-correct nav + dashboard stats for each; laundry pickup
status advance (`scheduled→picked-up`) and slot save both confirmed
against the live UI; snack menu create/edit/delete all confirmed
(including a session-scoped-mutation check — reset on hard reload, as
expected); snack order status advance (`received→accepted`) confirmed;
maker dashboard/listings/orders/storefront/payouts/reviews and the
consumer `/`, `/shop`, `/snacks`, `/laundry`, `/account/orders` all
re-checked with zero console errors and no `scrollWidth` overflow at any
width — no regressions from either the type-router refactor or the
`SellerShell` CSS fix above.

## [M7b] — Shared screens — 2026-07-25

Referrals + loyalty, notifications, support, corporate/bulk-gifting
inquiry, and seller onboarding — the five screens M7a's brief explicitly
left for a later milestone.

### Added

- `lib/wallet/WalletContext.tsx#earnReferralCredit` — a new ledger op
  alongside `topUp`/`pay`/`earnCashback`/`refund`: same shape as
  `earnCashback` but appends `category: "referral"` (matching
  `WalletTransactionCategory`) and doesn't add to `lifetimeSaved` (a
  referral bonus isn't a shopping saving).
- `lib/api/referrals.ts` + `lib/data/referrals.ts` — `getReferralCode`,
  `getReferrals`, `getLoyaltyAccount`, `getLoyaltyTiers`,
  `getReferralHowItWorks`, `getReferralRewardAmount`, and
  `applyReferralCredit()` (advances the oldest non-`rewarded` `Referral`
  to `rewarded`, session-scoped mock mutation — same pattern as
  `lib/api/addresses.ts`'s CRUD). Seeds a `LoyaltyAccount` for the demo
  user (`tier: "silver"`, `lifetimePoints: 1820`) and a `LOYALTY_TIERS`
  ladder (`{ tier, label, threshold, perk }` × 4) driving tier/next-tier
  math off `lifetimePoints` thresholds rather than a hardcoded flag.
  Seeds 3 `Referral`s exercising all 3 `ReferralStatus` values — the
  `rewarded` one's `rewardAmount: 100` deliberately matches the existing
  "Referral credit — Priya" row already in `lib/data/wallet.ts`'s ledger;
  the *current* invite rate is `REFERRAL_REWARD_AMOUNT = 250`.
- `app/account/referrals/page.tsx` + `components/account/ReferralsClient.tsx`
  — referral code with copy (`navigator.clipboard`) and share
  (`navigator.share` with a clipboard fallback), an "Apply referral
  credit (demo)" button that calls `applyReferralCredit()` then
  `useWallet().earnReferralCredit()` (real wallet ledger write, verified
  live), a loyalty tier badge + points + `<CapacityMeter>` progress to
  the next tier + a 4-tier perk ladder, and a "how it works" list.
- `lib/api/notifications.ts` + `lib/data/notifications.ts` —
  `getNotifications`, `getNotificationPreferences`,
  `updateNotificationPreference(category, patch)`,
  `setNotificationRead(id, read)`. Seeds 6 `Notification`s (all 6
  categories, all 4 channels, mixed read/unread) and one
  `NotificationPreference` row per category with deliberately varied
  channel defaults (transactional categories default to SMS+WhatsApp+
  email+in-app; `promo` skips SMS/WhatsApp by default).
- `app/account/notifications/page.tsx` +
  `components/account/NotificationsClient.tsx` — a category × channel
  toggle grid (styled checkboxes, same convention as `WalletClient`'s
  auto-top-up editor; mock-persisted per toggle) and a read/unread inbox
  with an All/Unread `<Chip>` filter — clicking a row toggles its read
  state via `setNotificationRead`.
- `lib/support/autoReply.ts#getAutoReply` — keyword-matched canned-reply
  helper for the mock chat widget (order/laundry/refund/wallet/referral/
  snacks keyword buckets + a generic fallback); a plain logic helper
  colocated under `lib/support/`, not a `ui/` primitive or mock-data file
  (same shape as `lib/cart/pricing.ts`/`lib/snacks/message.ts`).
- `lib/api/support.ts` + `lib/data/support.ts` — `getSupportPhone`,
  `getSupportChatGreeting`, `createSupportTicket` (session-scoped mock
  `SupportTicket` "table", same pattern as `lib/api/orders.ts#orders`),
  `getSupportTickets`.
- `app/support/page.tsx` + `components/support/SupportClient.tsx` — a
  standalone route (not wrapped in `AccountShell` — support is reachable
  signed-out): a `tel:` call CTA, a local ephemeral chat widget (message
  thread + input, canned auto-reply after a short delay, no persistence),
  and a ticket form (subject, optional order/booking ref, preferred
  follow-up channel via `<Chip>`, message) → `createSupportTicket` → a
  confirmation card showing the ticket id/status.
- `lib/api/corporate.ts` + `lib/data/corporate.ts` —
  `getCorporateOccasions`, `getCorporateBudgetRanges`,
  `createCorporateInquiry` (session-scoped mock `CorporateInquiry`
  "table").
- `app/corporate/page.tsx` + `components/corporate/CorporateInquiryClient.tsx`
  — bulk-gifting inquiry form (company/contact/email/phone/estimated
  quantity required; occasion + budget range as removable `<Chip>`
  selects; message via `<Textarea>`) → `createCorporateInquiry` → a
  thank-you state.
- `lib/types/shared.ts#SellerApplication` (+`SellerApplicationCategory`/
  `SellerApplicationStatus`) — the one new domain type M7b adds; modeled
  identically to the existing standalone `CorporateInquiry` (no user FK).
  Every other M7b entity (`Referral`, `LoyaltyAccount`, `Notification`,
  `NotificationPreference`, `SupportTicket`) was already fully modeled at
  M0.
- `lib/api/sell.ts` + `lib/data/sell.ts` — `getSellerBenefits`,
  `getSellerSteps`, `getSellerCategories`, `createSellerApplication`
  (session-scoped mock `SellerApplication` "table"; every application
  seeds with `status: "waitlisted"`, not `"new"` — matching the plan's
  "future-flagged" framing rather than an active review queue).
- `app/sell/page.tsx` + `components/sell/SellerApplicationClient.tsx` —
  a prominent "Coming soon" banner, a benefits grid, a "how it works"
  4-step ladder, and a real, submittable application form (business/
  contact/email/phone/city/category/description) → `createSellerApplication`
  → a "you're on the waitlist" confirmation. The future-flag is expressed
  as banner copy + a `"waitlisted"` status, not a disabled control — a
  literally-disabled submit would block exercising the mock submit →
  confirmation flow the brief calls for.

### Changed

- `components/account/AccountShell.tsx` — `ACCOUNT_NAV_ITEMS` gained
  Referrals (`Gift` icon) and Notifications (`Bell` icon) between
  Wishlist and Profile — the exact extension point M7a's brief left for
  it; no other shell logic touched.
- `lib/data/site.ts#footerColumns` — Services column gained "Corporate
  gifting" (`/corporate`) and "Sell on Homekrafted" (`/sell`); Account
  column gained "Referrals & loyalty" (`/account/referrals`). "Support"
  already linked `/support` since M0 (the route just didn't exist until
  now).

### Notes / decisions for Opus to confirm

- **`applyReferralCredit()` picks the oldest `joined` referral before
  falling back to the oldest `pending` one**, advancing it straight to
  `rewarded` in one step rather than modeling the `pending`→`joined`
  transition separately — the demo button represents "a friend accepted
  your invite and completed their first order" as a single simulated
  event, not two.
- **The referral/notification/support/corporate/seller mock "tables" are
  session/module-instance-scoped**, same caveat as every prior mock
  mutation in this codebase (`createOrder`, address CRUD, etc.) — live
  browser QA confirmed a hard reload / fresh tab always sees the pristine
  server-seeded state, never a previous tab's mutations (verified via a
  direct `curl` of the SSR'd `/account/referrals` HTML after mutating
  client-side, and via a fresh `newtab` navigation).
- **`NotificationsClient`'s preference grid scrolls inside its own card**
  (`overflow-x: auto`, `min-width: 400px` on `.prefsRow`) at the
  narrowest supported width (360px) rather than a redesigned stacked
  layout — the page itself never gains horizontal scroll (verified via
  `document.documentElement.scrollWidth` vs `clientWidth` at
  360/768/1180), but the 5-column category×channel table is tight at
  360px. Flagging as a candidate for a stacked-card redesign if a future
  design pass wants to remove the internal scroll entirely.

### Verified

`npx tsc --noEmit`, `npm run lint`, and `npm run build` all clean from
`client/`. Live browser QA (`browse` skill) at 360/768/1180px: referral
copy/share, the demo "apply referral credit" flow end-to-end (wallet
balance +₹250, a new `category: "referral"` ledger row titled "Referral
credit — Karthik Rao", referral status flips to Rewarded), loyalty
tier/points/progress-meter rendering, notification preference toggles
persisting (mock) across a toggle + inbox mark-as-read + unread-filter
round trip, the support chat widget (keyword-matched auto-reply verified
for a laundry-themed message), the `tel:` call CTA, the support ticket
form → confirmation, the corporate inquiry form → thank-you state, and
the seller application form → waitlist confirmation. Re-verified the
M7a account shell (`/account`, `/account/orders`, `/account/addresses`,
`/account/wishlist`, `/account/profile`) still renders cleanly with the
two added nav entries, no console errors on any route. No page-level
horizontal scroll at any width; all interactive controls meet the 44px
tap-target guideline.

## [M7a] — Account core — 2026-07-25

Auth UI, the account shell, unified order history, address book,
profile, and the wishlist store. M7b (referrals, notifications, support,
corporate, sell) is a separate later milestone, not built here.

### Added

- `lib/wishlist/WishlistContext.tsx` — the third real cross-page client
  store after `CartContext`/`WalletContext`, `localStorage`-persisted,
  hydration-guarded the same way, exposing `useWishlist()`: `productIds`,
  `has(id)`, `toggle(id)`, `remove(id)`, `count`. Wired into
  `ProductGridCard` and `ProductPurchasePanel`'s hearts (previously
  local-only `useState`) and the header wishlist icon's badge
  (`HeaderClient`/`MobileDrawer`), matching the wallet-chip/cart-badge
  pattern.
- `lib/auth/AuthContext.tsx` — mock auth store: a `localStorage`-persisted
  `isSignedIn` flag over the single seeded `currentUser` (M0), exposing
  `useAuth()`: `user`, `isSignedIn`, `ready`, `signIn(provider?)`,
  `signOut()`. Defaults to signed-in on both server and pre-hydration
  client render (per the brief, "account pages assume the demo user is
  signed in") — only `signOut()` (Profile) flips it. No real credential
  check; every sign-in path converges on the one demo user until Auth.js
  lands in M8.
- `app/login/page.tsx` + `components/auth/LoginClient.tsx` — phone-OTP
  (number → send → enter code → verify), email, and social (Google/Apple,
  inline SVG glyphs) tabs, plus a "sign in as demo user" shortcut. All
  mock — every path calls `useAuth().signIn()` and redirects to
  `/account`. Shows an "already signed in" state with a sign-out option
  when revisited while signed in.
- `app/account/layout.tsx` + `components/account/AccountShell.tsx` — the
  account section nav (Overview/Orders/Addresses/Wishlist/Profile, a
  plain array — `ACCOUNT_NAV_ITEMS` — so M7b can append Referrals/
  Notifications without restructuring). Sidebar on desktop, sticky;
  collapses to a horizontally-scrollable tab strip below 780px via a CSS
  layout swap (same technique `Header.module.css` uses for its own
  desktop/mobile split — no conditional-JS hydration risk). Gates on
  `useAuth()`: signed-out shows a "sign in" prompt instead of a broken
  tree.
- `app/account/page.tsx` + `components/account/AccountOverviewClient.tsx`
  — greeting, a live wallet-balance snapshot (`useWallet()`), and
  quick-link tiles into Orders/Addresses/Wishlist/Profile with counts
  (order/address counts server-fetched from the seeded history; wishlist
  count and wallet balance read live).
- `lib/api/history.ts` — unified order-history read layer.
  `OrderHistoryEntry` normalizes a Marketplace `Order` or Laundry
  `LaundryBooking` into one shape (`kind`, `number`, `date`, `statusLabel`,
  `steps`, `total`, `summary`). `getOrderHistory()` merges
  `lib/data/orders.ts`'s new `seedOrders` + `lib/data/laundry.ts`'s new
  `seedLaundryBookings` (6 orders + 4 bookings spanning the full status
  range, three order numbers — HK1987/HK2031/HK2043 — deliberately
  matching `lib/data/wallet.ts`'s existing ledger references) with
  whatever `createOrder`/`createBooking` placed live this session
  (`getPlacedOrders()`/`getPlacedBookings()`, new exports on
  `lib/api/orders.ts`/`lib/api/laundry.ts`), sorted newest-first.
  `getOrderStatusSteps`/`getLaundryStatusSteps` reuse the exact
  Placed→Confirmed→Packed→Shipped→Delivered /
  Scheduled→Picked up→In progress→Out for delivery→Delivered pipelines
  `OrderConfirmation`/`LaundryBookingConfirmation` (M3/M4) already port;
  `cancelled`/`returned` collapse to a short two-step line.
- `app/account/orders/page.tsx` + `components/account/OrdersListClient.tsx`
  — unified list, filterable (All/Marketplace/Laundry via `Chip`), each
  row tagged by kind with its status and total. Fetches
  `getOrderHistory()` client-side on mount (not a server prop) so a live
  order/booking placed earlier in the session surfaces on top of the
  seeded history when reached by client-side navigation — see
  `docs/DESIGN-SYSTEM.md`'s M7a section for why.
- `app/account/orders/[id]/page.tsx` +
  `components/account/OrderDetailClient.tsx` — basic status
  `<StatusTimeline>` (no live tracking), items/booking-line summary,
  shipping/pickup-delivery address, payment method, cashback line, and
  `<AppTrackingBand>` for laundry bookings still in flight (per
  `lib/channel.ts`'s `liveTracking: "app-only"`).
- `lib/api/addresses.ts` — full address-book CRUD
  (`createAddress`/`updateAddress`/`deleteAddress`/`setDefaultAddress`,
  plus `getAddressById`), mutating the same in-memory `addresses` array
  `lib/api/site.ts#getAddresses` already reads (and Checkout's
  `initialAddresses` seeds from) — same session-scoped mock-mutation
  pattern as `createOrder`/`createBooking`, not a new `localStorage`
  store. `deleteAddress`/`setDefaultAddress` enforce exactly one default
  address at all times.
- `app/account/addresses/page.tsx` +
  `components/account/AddressBookClient.tsx` — full CRUD UI: add, edit,
  delete, set-default, over the M3-seeded address book. Deleting the
  current default promotes the first remaining address automatically.
- `lib/api/site.ts#updateUser` — mock profile-edit mutation
  (`Object.assign` onto the shared `currentUser` record). `app/account/
  profile/page.tsx` + `components/account/ProfileClient.tsx` — view/edit
  name/email/phone, member-since/referral-code meta, sign-out (→
  `/login`).
- `app/account/wishlist/page.tsx` +
  `components/account/WishlistPageClient.tsx` — grid of wishlisted
  products (filters the catalog by `useWishlist().productIds`), remove
  (unwishlist), "move to cart" (adds to the real cart via `useCart()` and
  removes from the wishlist in one action).

### Changed

- `app/layout.tsx` — wraps the app in `<AuthProvider>` (outermost) and
  `<WishlistProvider>` (innermost, alongside `CartProvider`), joining the
  existing `WalletProvider`/`CartProvider`.
- `components/product/ProductGridCard.tsx`,
  `components/product/ProductPurchasePanel.tsx` — wishlist hearts now
  read/write `useWishlist()` instead of local `useState` no-ops.
- `components/layout/HeaderClient.tsx`,
  `components/layout/MobileDrawer.tsx` — wishlist icon now shows a live
  count badge (desktop header pill; mobile drawer's utility row), same
  pattern as the existing cart badge/wallet chip.
- `lib/api/orders.ts`, `lib/api/laundry.ts` — added `getPlacedOrders()`/
  `getPlacedBookings()` (read the existing in-memory `orders`/`bookings`
  arrays `createOrder`/`createBooking` already wrote to — no behavior
  change to either mutation).

### Notes / decisions for Opus to confirm

- **Address CRUD stays a separate mock-mutation layer from Checkout's
  own inline "add address" flow**, not unified into one shared client
  store this milestone. Both ultimately read/write the same
  `lib/data/user.ts#addresses` array, but Checkout's `CheckoutClient`
  keeps its own local `addressList` state (unchanged from M3) rather than
  calling `lib/api/addresses.ts`'s mutations — verified this still works
  end-to-end (checkout still shows the seeded 3-address book and places
  orders correctly). Worth unifying once a real backend makes "the
  address book" a single source of truth everywhere, but forcing that now
  would mean touching M3's checkout flow inside an M7a brief.
- **Order/booking history fetched client-side, not via a server prop** —
  necessary (not just a style choice) for live-session orders/bookings to
  ever be visible on `/account/orders`, since `createOrder`/`createBooking`
  have no server boundary yet. This means a *server-rendered first paint*
  of `/account/orders` (e.g. a hard reload, or an SEO crawler) only ever
  sees the seeded history — acceptable for a pre-M8 account screen, but
  flagging it as a real limitation of the mock layer, not just this
  milestone's implementation choice.
- **Icon-button tap targets in new M7a components standardized on 44px**
  (address book row actions), diverging from a few pre-existing ~36-38px
  icon buttons elsewhere (`Header`, `MobileDrawer`) that this milestone
  didn't touch — flagged rather than silently drifting the convention;
  worth a follow-up pass to align the older ones if that bar matters
  platform-wide.

### Verified

`npx tsc --noEmit`, `npm run lint`, and `npm run build` all clean from
`client/`. Live browser QA (`browse` skill) at 360/768/1180px: wishlist
round-trip (shop card heart → header badge → product-detail heart →
wishlist page → move-to-cart → cart), mock login (phone OTP happy path,
demo-user shortcut, sign-out → signed-out gate on `/account`), account
shell (sidebar at 1180, tab strip at 360/768, no horizontal overflow at
any width), unified orders list + detail (all 10 seeded entries, status
colors, stepper, `<AppTrackingBand>` on in-flight laundry bookings),
address CRUD (add/edit/set-default/delete, exactly one default enforced
throughout), profile edit + sign-out, and a live order placed through
Checkout mid-session correctly surfacing on `/account/orders` (client-side
navigation) with a working detail page. Re-verified M2 product/shop
hearts and M3 checkout's saved-address-book usage still work unchanged.
No console errors on any account route.

## [M6] — Wallet — 2026-07-25

The single cross-module wallet: a real (mock) ledger store
(`lib/wallet/WalletContext.tsx`, `localStorage`-persisted, mirrors
`CartContext`'s pattern exactly) backing a new `/wallet` screen, and the
back-wiring of M3 Checkout's and M4 Laundry's previously display-only
wallet-pay into real balance debits + cashback credits. New route
`/wallet` under `app/`; new feature component under `components/wallet/`
(see `docs/DESIGN-SYSTEM.md` → "M6 feature components").

### Added

- `lib/wallet/WalletContext.tsx` — `WalletProvider` + `useWallet()`:
  `balance`, `pendingCashback`, `lifetimeSaved`, `transactions`,
  `autoTopup`, `ready`, and `topUp`/`pay`/`earnCashback`/`refund`/
  `setAutoTopup`. Every ledger-mutating op appends a `WalletTransaction`
  with the correct `direction`/`category`/`balanceAfter`/`refType`/
  `refId`. `pay(amount, ref)` returns `{ ok: false }` without mutating
  state when the balance can't cover `amount`; a successful `pay` that
  drops the balance under the configured `AutoTopupRule.thresholdAmount`
  (when `enabled` + `trigger: "below-threshold"`) auto-appends a second
  `topup` credit for `topupAmount` — reactive only, it never rescues an
  insufficient payment. `topUp(amount)` above `TOPUP_BONUS_THRESHOLD`
  (₹2,000) also appends a 3% bonus credit (`category: "cashback"`),
  actually wiring the prototype's "Get 3% extra..." copy instead of
  leaving it decorative. Wrapped around the app in `app/layout.tsx`
  alongside `CartProvider`. Hydrates post-mount from `localStorage`,
  falling back to `lib/api/wallet`'s seeded mock wallet/ledger/rule on
  first-ever load — same SSR/client markup-mismatch guard `CartContext`
  established in M3, same "deliberate pre-backend client exception"
  status.
- `app/wallet/page.tsx` + `components/wallet/WalletClient.tsx` (+ CSS) —
  ported from the prototype's `isWallet` block: `WalletBalanceCard`
  (live balance, pending cashback, lifetime saved), an "Add money" card
  (`AmountPicker` presets + custom amount input → `topUp`, bonus note),
  an auto-top-up rule editor (enable checkbox + threshold + amount inputs
  — genuine M6 addition, the prototype never shows one), a pay-with-
  wallet info card (default-on messaging, no toggle), and a transaction
  history (`TransactionRow` list, all 6 categories, "View full history"
  expand with month grouping).
- Back-wired wallet-pay into `CheckoutClient.handlePlaceOrder` and
  `LaundryBookingClient.handleConfirm`: both now call `useWallet().pay()`
  when `paymentMethod === "wallet"` (referencing the created order/
  booking's number as `refId`), then `earnCashback()` — Checkout
  unconditionally (matches its pre-existing `cashbackEarned`, earned
  regardless of payment method), Laundry only when the booking's
  `walletCashback` is set (matches M4's existing wallet-only scoping).
  Both components now read `useWallet().balance` live for the
  `walletSufficient` gate and the payment-tile hint text, instead of the
  server-fetched `wallet` prop's point-in-time balance — the prop is
  still used to seed the *initial* payment-method preference (see
  "Decisions" below).
- `HeaderClient`/`MobileDrawer` — the wallet chip now reads
  `useWallet().balance` live instead of a `walletBalance` prop `Header.tsx`
  fetched once server-side (same upgrade M3 gave the cart badge). Shows
  "…" instead of a misleading ₹0 while the wallet store is still
  hydrating.
- `lib/data/wallet.ts` — added a `refund` and a `loyalty` ledger row (the
  prototype's 6 sample rows only covered `topup`/`cashback`/`payment`/
  `referral`) so the seeded history exercises all 6
  `WalletTransactionCategory` values; `balanceAfter` reconciled backwards
  from the unchanged ₹1,250 current balance across all 8 rows. Added
  `defaultAutoTopupRule` (off by default, `below-threshold`, ₹300/₹1,000).
  `lib/api/wallet.ts` — added `getAutoTopupRule()`.

### Decisions for Opus to confirm

- **`preferredPaymentMethod`'s initial value is seeded from the
  server-fetched `wallet` prop, not the live `useWallet().balance`** —
  found during QA: `WalletContext` hydrates from `localStorage`
  *after* mount (same as `CartContext`), so on a hard navigation/reload
  the live balance briefly reads 0, which would wrongly default this
  one-time preference to Razorpay even when `payWithWalletDefault` is on
  and the real balance is healthy. The prop is only ever a starting
  guess; `walletSufficient` (live) still gates the *effective*
  `paymentMethod` on every render, so this can never let an actually-
  insufficient wallet get selected — just avoids a wrong default.
- **Cashback timing: earned immediately into `balance` + `lifetimeSaved`
  at order/booking placement**, not held in `pendingCashback` until some
  later "clearance" event — no clearance flow is scoped for M6, and this
  matches the pre-existing UI copy ("Earn ₹X cashback on this order")
  and the seed ledger's own cashback rows, which were always direct
  balance credits. `pendingCashback` stays a separate, currently-static
  display figure (not touched by any M6 op) — flagging as a gap a real
  clearance-window feature would need to fill in later (M7/M8).
- **`refund()` credits `balance` but not `lifetimeSaved`** — a refund
  returns the shopper's own money rather than saving them anything, so it
  shouldn't inflate the "lifetime saved" figure the way cashback does. No
  order-level "request a refund" UI exists yet (out of scope per the
  brief — "a full order-level UI can live in M7"); `refund()` and the
  `refund` ledger category are exercised today only via the seed data.
- **Auto-top-up editor has no UI for the `scheduled` trigger** — only
  `below-threshold` (enable + threshold + amount), matching the DoD's
  "auto-top-up fires on low balance." `AutoTopupRule.trigger` stays a
  2-value union on the type; a scheduled/recurring top-up UI is a fair
  future add if wanted.

### Verified

- `npx tsc --noEmit`, `npm run lint`, `npm run build` all clean from
  `client/` — `/wallet` prerenders statically alongside every other
  route; `/checkout`/`/product/[slug]`/`/shop`/`/storefront/[vendor]`/
  `/collections/[occasion]` still build as before (dynamic/static
  unchanged).
- Live QA via headless browser at 360/768/1180px: `/wallet` — selected a
  preset tile then a custom amount (₹3,000, above the ₹2,000 bonus
  threshold) and confirmed both `topUp` calls updated the balance card,
  the header chip, and prepended the correct ledger rows (a "Top-up bonus
  (3%)" row above its "Wallet top-up" row, exact 3% amount); toggled
  auto-top-up on with a threshold above the live balance; expanded "View
  full history" (11 rows, correctly month-grouped) and collapsed it back.
  Full wallet-paid checkout loop: added a product to cart, `/checkout`
  defaulted to Wallet (live balance/cashback shown), placed the order —
  balance debited the order total, then auto-top-up fired (balance had
  dropped under the configured threshold), then cashback credited; header
  chip and `/wallet`'s ledger reflected all three new rows in the correct
  order with correct signs/colors. Repeated for a full wallet-paid
  Laundry booking (`/laundry` → Confirm pickup) with the same result,
  confirming cashback was correctly gated to the wallet-paid case only.
  Forced an insufficient-balance state (₹50) via `localStorage` and
  reloaded both `/checkout` and `/laundry`: the Wallet tile correctly
  showed `disabled` + "insufficient for this order/estimate" and the
  effective payment method fell back to Razorpay on both screens; placed
  a Razorpay order from that state and confirmed cashback still credited
  (Checkout's "earned on every order" rule) with no wallet debit. Zero
  console errors at any width, zero horizontal overflow
  (`document.documentElement.scrollWidth === clientWidth` verified at
  360px), auto-top-up-rule fields and toggle measured — the toggle
  row initially measured 21px tall (a real gap found during QA, same
  category as M3's under-44px text-link fix); padded its hit area to 45px
  without changing the visible checkbox/label size.
- Colors verified: pine primary (balance card gradient, buttons), gold
  decorative-only (`ADD MONEY`/`AUTO TOP-UP` eyebrows, bonus note at
  small size via `--hk-gold-text-sm`, "Last 30 days"/"All time" meta),
  terracotta on debit rows (`↑ − ₹560` etc.) — matching `TransactionRow`'s
  existing credit-green/debit-terracotta convention. Wallet gold-tint
  surfaces (`--hk-gold-tint`/`--hk-gold-border` on the pay-with-wallet
  info card) match the prototype's own `#FBF1D6`/`#E4CF8F` panel exactly.

### Notes for M7/M8

- **M7 (Account)** owns a real order-level "request a refund" UI —
  `refund()` and the `refund` ledger category exist and work today, just
  with no UI trigger beyond the seed data.
- **`pendingCashback` has no clearance flow** — it's a static seeded
  figure M6 displays but never mutates; a real "cashback pending N days
  before it clears into balance" feature is unbuilt (see "Decisions"
  above). Whoever builds it should decide whether `earnCashback` moves to
  crediting `pendingCashback` first, with a separate "release" op moving
  it into `balance` once real clearance timing exists.
- **M8 (backend)** must make the ledger **server-authoritative and
  idempotent** — today's entire implementation
  (`lib/wallet/WalletContext.tsx`) computes `balanceAfter` client-side and
  trusts its own `localStorage`, exactly the anti-pattern
  `docs/DATA-MODEL.md` already flags as unacceptable long-term. M8 needs:
  a real `/api/wallet` ledger table where the server (not the client)
  computes and writes `balanceAfter` inside the same transaction that
  mutates `Wallet.balance`; idempotency keys on `pay`/`topUp` calls (so a
  retried request from a flaky connection can't double-charge or
  double-credit); and the order-placement + wallet-debit sequence in
  `CheckoutClient`/`LaundryBookingClient` becoming one atomic transaction
  server-side (today `createOrder`/`createBooking` and the wallet `pay()`
  are two separate, non-rollback-able mock calls — a `pay()` failure after
  a successful mock `createOrder` leaves an inconsistent local order with
  no wallet debit, a known mock-layer gap called out inline in both
  components).

## [M5] — Snacks + Food Delivery promo — 2026-07-25

Snacks' browsable menu + WhatsApp-only ordering, and a new `/app-promo`
page for full meals. Channel-critical milestone: Snacks carries no
on-site cart/checkout (`lib/channel.ts` — `hasCartOnWeb`/
`hasCheckoutOnWeb` both `false`), and full meals carries no menu
(`hasMenuOnWeb: false`) — both pages assert their channel rule in code
and throw if it's ever relaxed without a deliberate redesign. Snacks is
ported from the prototype's `isSnacks` block
(`handoff/prototype/Homekrafted.dc.html`); `/app-promo` has no prototype
screen and is new M5 content. New routes `/snacks`, `/app-promo` under
`app/`; new feature components under `components/snacks/` (see
`docs/DESIGN-SYSTEM.md` → "M5 feature components").

### Added

- `app/snacks/page.tsx` (+ `Snacks.module.css`) — server wrapper: fetches
  snacks + category filters via `lib/api`, renders the hero (`ChannelBadge
  channel="snacks"`, "No checkout — we reply on chat" pill, title, copy),
  asserts `getChannelRule("snacks")` still has `hasCartOnWeb`/
  `hasCheckoutOnWeb` both `false`, hands data to `SnacksClient`.
- `components/snacks/SnacksClient.tsx` (+ CSS, `"use client"`) — category
  `Chip` row filtering a `SnackCard` grid; a local snack-list selection
  (`Record<snackId, quantity>` state, never `useCart`) rendered through
  `StickySummary` (`stickyOnMobile`) with a `QuantityStepper` + remove per
  line and a real computed estimate total; "Send list on WhatsApp"
  (`Button variant="whatsapp"`) opens a `wa.me` link built from
  `buildSnackListMessage` + `buildWhatsAppLink`; a second card below shows
  the informational WA order-status `StatusTimeline` (`tone="whatsapp"`:
  received → accepted → out for delivery) and a "full meals & live
  tracking are on the app" note.
- `app/app-promo/page.tsx` (+ `AppPromo.module.css`) — full-meals promo:
  dark-gradient hero (`ChannelBadge channel="full-meals"`, headline,
  `mealPromo.description`, `StoreBadges`, hero `ImageSlot`), a "why the
  app" 4-card value-prop grid (fresh copy — live rider tracking, full
  meal menus, faster reordering, app-only offers), and a "get the app"
  section reusing `components/home/AppInstallPanel` as-is. Asserts
  `getChannelRule("full-meals").hasMenuOnWeb` is still `false`.
- `lib/snacks/message.ts` — `buildSnackListMessage(items, estimateTotal)`,
  formats the WhatsApp order text from a live selection, matching
  `sampleSnackList.whatsappPayload`'s wording so a real list and the mock
  fixture read identically in chat.
- `lib/messaging.ts` — exported `HOMEKRAFTED_WHATSAPP_NUMBER` (was a
  private literal inside `ClickToChatMessaging`) so `SnacksClient` can
  build its own outbound `wa.me` link via `buildWhatsAppLink` directly
  (the customer messages the business here, not the reverse, so it
  doesn't go through `Messaging.sendStatus`) without re-hardcoding the
  number.
- `lib/data/snacks.ts` — `SnackCategoryFilter` type + `snackCategoryFilters`
  ("All" + the 4 `SnackCategory` values, ported from the prototype's
  `snackCats`), typed locally like `NavItem` rather than joining
  `lib/types/food.ts` (it's a UI filter option, not a schema entity).
  `lib/api/snacks.ts` — `getSnackCategoryFilters()` getter, re-exports the
  `SnackCategoryFilter` type.

### Decisions for Opus to confirm

- **`SnackCard`'s add/added toggle sets quantity 1; a `QuantityStepper`
  in the sticky list adjusts it from there** — the prototype's snack list
  only ever renders a static "×1", no interactivity. `SnackListItem`
  already had a `quantity` field, so this uses the schema as designed
  rather than leaving every line permanently at 1.
- **`ChannelBadge` replaces the prototype's plain mono-text eyebrow** on
  both pages (same substitution `CraftCard` made on Home in M2) — badge
  copy now sources from `lib/channel.ts` instead of being hand-typed per
  screen.
- **`/app-promo`'s "why the app" value props are new copy**, not a port —
  the prototype has no dedicated Food Delivery screen (only the dark
  "Coming soon" card on Home, already ported as `CraftCard` in M2).
- **WA status timeline is static/illustrative** (received done, the rest
  pending) exactly like the prototype's fixed `waSteps` — not wired to
  the actual send action. A real per-order status feed is an M9 (WhatsApp
  Cloud API) concern, noted below.

### Verified

- `npx tsc --noEmit`, `npm run lint`, `npm run build` all clean from
  `client/` — both `/snacks` and `/app-promo` prerender statically.
- Live QA via headless browser at 360/768/1180px on both routes: zero
  console errors, zero horizontal overflow at any width. On `/snacks`:
  category chips filter the grid without clearing the snack list;
  clicking "+ Add"/"✓ Added" toggles list membership; the
  `QuantityStepper` recomputes the estimate live (verified 2× Masala
  Mathri (₹120) + 1× Chakli Spirals (₹110) → Estimate ₹350); "Send list on
  WhatsApp" is disabled with an empty list and opens
  `https://wa.me/919999999999?text=Hi%20Homekrafted!%20I'd%20like%20to%20order%3A%0A2x%20Masala%20Mathri%0A1x%20Chakli%20Spirals%0A%0AEstimated%20total%3A%20%E2%82%B9350`
  once populated; the sticky list's CTA bar confirmed `position: fixed`
  to the viewport bottom below 640px (`stickyOnMobile`, same M3
  mechanism). On `/app-promo`: hero/value-props/install panel all render,
  no menu/cart/checkout markup present at any width.
- Tap targets: `QuantityStepper` buttons and `SnackCard`'s "+ Add"/quantity
  controls measured; the snack-list row's remove "✕" is 24×24px, matching
  `HamperBasket`'s already-reviewed M3 remove-button precedent exactly
  (not a new gap introduced here) — flagging since it's under the 44px
  guideline, same as that established pattern.
- Colors verified: WhatsApp green (`--hk-whatsapp`/`-deep`/`-tint`/
  `-border`) confined to `/snacks` and the Snacks-related Home surfaces
  only; `/app-promo` reuses the existing dark-gradient/gold-bright
  "app-only" palette, no WhatsApp green on that page.

### Notes for M9

- **WA status timeline is display-only** — `StatusTimeline`'s three steps
  (received/accepted/out-for-delivery) don't reflect a real per-order
  state today. M9's WhatsApp Cloud API integration is the natural hook to
  make this live: a real `SnackList.status` transition (already modeled
  in `lib/types/food.ts`) driving which step shows `done`/`current`,
  pushed via `Messaging.sendStatus` (the `Messaging` interface in
  `lib/messaging.ts` is already implementation-swappable — see its
  `CloudApiMessaging` stub) instead of the current click-to-chat-only
  flow where a human replies manually in WhatsApp.
- **`buildSnackListMessage`/`buildWhatsAppLink` stay the "compose" half**
  of ordering even after M9 — Cloud API automation would consume the same
  formatted list server-side (e.g. to auto-acknowledge an inbound
  message) rather than replacing how the message is built.

## [M4] — Laundry booking flow — 2026-07-24

The Laundry, Cleaning & Ironing bookable flow: service picker (all 3
pricing models), two-slot pickup/delivery scheduling, dry-clean item
count + photo estimate, special instructions, a recurring-subscription
toggle, wallet/online/COD payment, and a mock booking confirmation with a
basic status line + an app-tracking band. Ported from the prototype's
Laundry screen (`handoff/prototype/Homekrafted.dc.html`, `isLaundry`
block: hero, service picker, pickup slot, how-it-works, booking summary,
app-tracking band), extended with the pieces the prototype doesn't have
(separate delivery slot, item photos, special instructions, subscription,
COD, real confirmation state). New route `/laundry` under `app/`; new
feature components under `components/laundry/` (see
`docs/DESIGN-SYSTEM.md` → "M4 feature components").

### Added

- `app/laundry/page.tsx` — server wrapper: fetches services, pickup/
  delivery availability, "how it works" steps, subscription plan
  options, the wallet, and the default address via `lib/api`, hands them
  to `LaundryBookingClient`.
- `components/laundry/LaundryBookingClient.tsx` (+ CSS) — the full
  booking form: `ServiceCard` grid (Wash & Fold `per-kg`, Dry Clean
  `per-item`, Steam Ironing `per-item`, Home Cleaning `per-hour`, all
  three pricing models exercised), a shared `QuantityStepper` relabeled
  per pricing model (weight/items/hours) driving the live estimate,
  `PhotoUpload` shown only for the item-priced services, two independent
  `SlotPicker` pairs (pickup day+time, delivery day+time — the prototype
  only had one pickup picker), `Textarea` for special instructions, a
  recurring-subscription toggle + weekly/biweekly/monthly `Chip` picker,
  wallet/online(Razorpay-stub)/COD payment tiles (wallet defaults on when
  `wallet.payWithWalletDefault && balance > 0`, auto-falls-back to
  Razorpay if the balance can't cover the estimate — same derived-value
  pattern as `CheckoutClient`'s bugfix), and a `StickySummary`
  (`stickyOnMobile`) booking summary whose CTA calls the mock
  `createBooking` (+ `createSubscription` when the toggle is on) and
  swaps in `LaundryBookingConfirmation`. Validates the delivery date
  isn't before the pickup date before submitting.
- `components/laundry/LaundryBookingConfirmation.tsx` (+ CSS) — post-
  booking state (not a separate route, mirrors `OrderConfirmation`):
  booking number, `StatusTimeline` (scheduled → picked-up → in-progress →
  out-for-delivery → delivered, first step done, no live tracking), line-
  item summary, cashback line when paid by wallet, "Book another pickup"
  CTA that resets the form.
- `components/laundry/AppTrackingBand.tsx` (+ CSS) — the closing "Live
  rider tracking is on the app" band, ported from the prototype's dark
  gradient card (same `#2B241C→#3a3025` recipe as Home's food-delivery
  `CraftCard`). Composes `<ChannelBadge channel="full-meals">` (reusing
  its "On the app · Coming soon" gold-dark pill for this app-only
  feature) and `<StoreBadges variant="outline">` (real store links,
  replacing the prototype's static "Notify me →" pill). Rendered
  whether or not a booking has been placed yet, enforcing
  `lib/channel.ts`'s `liveTracking: "app-only"` rule in the UI itself —
  no map/rider tracking is ever rendered on web.
- `lib/api/laundry.ts` — `createBooking(input)` and
  `createSubscription(input)` mock mutations (in-memory arrays, same
  reset-on-reload caveat as `lib/api/orders.ts`'s `createOrder`), plus
  `getLaundrySubscriptionPlanOptions()`. `lib/data/laundry.ts` —
  `laundrySubscriptionPlanOptions` (weekly/biweekly/monthly labels+
  hints) and `nextBookingNumber()` (an "LB"-prefixed sequence, kept
  visually distinct from `Order.orderNumber`'s "HK" prefix for the M7
  unified order-history list).
- `lib/types/laundry.ts` — `LaundryBooking.bookingNumber: string`, the
  same id/human-number split `Order` already has. Every other M4 field
  (`pickupSlot`/`deliverySlot`, `photos`, `specialInstructions`,
  `subscriptionId`, `paymentMethod`) was already on the type from M0.

### Decisions for Opus to confirm

- **`LaundryBooking.bookingNumber` is a new field**, added because the
  confirmation screen needed a short human-readable number ("Booking
  #LB1042") the same way `Order.orderNumber` backs Checkout's
  confirmation — `id` alone (`lb-<timestamp>`) isn't customer-facing.
- **`AppTrackingBand` reuses the `full-meals` channel badge** ("On the
  app · Coming soon") rather than adding a fourth `ChannelBadgeVariant` —
  the band's message is specifically about live tracking being an
  app-only feature, which is exactly what that badge already says;
  flagging in case a dedicated "tracking" badge variant is wanted later.
- **Booking form keeps the last-picked service selection across "Book
  another pickup"** (only the booking/photos/instructions reset) —
  matches a real re-order flow better than snapping back to Wash & Fold
  every time, but flagging since nothing in the brief specified this
  either way.
- **No address picker on `/laundry`** — bookings post to the account's
  single default address (`getDefaultAddress()`), same simplification
  Checkout's M3 build didn't have this problem for (it has full
  multi-address). Full address selection here is a fair M7 add once
  address-book CRUD exists, not required by this milestone's brief.

### Verified

- `npx tsc --noEmit`, `npm run lint`, `npm run build` all clean from
  `client/` — `/laundry` prerenders statically.
- Live QA via headless browser at 360/768/1180px: service picker cycles
  through all 4 services (photo upload confirmed appearing only for Dry
  Clean/Steam Ironing, disappearing for Wash & Fold/Home Cleaning),
  independent pickup + delivery day/slot selection, item photo add/
  remove, subscription toggle + plan chip selection, all three payment
  tiles (wallet auto-shows cashback, wallet tile disables when balance
  is insufficient), delivery-before-pickup validation confirmed blocking
  submission with an inline error, successful booking → confirmation
  screen (booking number, status timeline, summary, no cashback line
  when paid COD, app-tracking band) → "Book another pickup" resets and
  returns to the form. Zero console errors, zero horizontal overflow at
  any width, sticky summary's CTA correctly bottom-anchors below ~640px
  (clears via the same `stickyOnMobile` pattern M3 established), all
  M4-specific tap targets (`ServiceCard`, photo tile, payment tiles,
  "Confirm pickup") measured ≥44px.
- Colors verified: pine primary/headings, gold decorative-only (eyebrows,
  "choose a service"/"how it works" labels), terracotta on service prices
  (matches the M1-documented laundry-price-uses-terracotta port), the
  prototype's laundry green tint reused via `--hk-pine-tint` for the hero
  gradient and `AppTrackingBand`'s dark gradient reusing the exact
  `CraftCard` food-variant recipe.

### Notes for M6/M7/M8

- **M6 (Wallet)** owns the real wallet-debit ledger entry — `createBooking`
  currently only records `walletCashback` on the `LaundryBooking` without
  writing a `WalletTransaction` or decrementing `Wallet.balance`, same gap
  M3's `createOrder` has.
- **M7 (Account)** unifies Marketplace `Order`s and `LaundryBooking`s into
  one `/account/orders` list (per `docs/PRD.md`) — the "LB"/"HK" number
  prefixes are deliberately distinct so that list can visually
  disambiguate the two without a separate "type" column. No address
  picker exists on `/laundry` yet (bookings use the single default
  address) — worth adding once address-book CRUD lands.
- **M8 (backend)** swaps `lib/api/laundry.ts`'s in-memory `bookings`/
  `subscriptions` arrays and `nextBookingNumber()` sequence for real
  Postgres tables/endpoints (`POST /api/v1/laundry/bookings` +
  `/subscriptions`, per `docs/API.md`) — same call-site-stable swap
  `lib/api/orders.ts` is already set up for.

## [M3] — Buy flow — 2026-07-24

The Gifting Marketplace's buy flow: Hamper builder, Cart, and
multi-address Checkout with gift-to-recipient — the first milestone with
real cross-page client state. `lib/cart/CartContext.tsx` is a
`localStorage`-persisted React context (no backend yet); every
add-to-cart control from M2 (`ProductPurchasePanel`, `ProductGridCard`)
and the header cart badge now read/write it for real. New routes
`/hamper`, `/cart`, `/checkout` under `app/`; new feature components
under `components/{hamper,cart,checkout}/` (see `docs/DESIGN-SYSTEM.md` →
"M3 feature components").

### Added

- `lib/cart/CartContext.tsx` — `CartProvider` + `useCart()`: `items`,
  `hampers` (assembled `Hamper` records handed off from `/hamper`),
  `addItem`/`updateQty`/`removeItem`/`assignAddress`/`addHamperItem`/
  `clear`, derived `count`/`subtotal`, and `lineInfo()` (resolves a
  product-or-hamper line to display data). Hydrates from `localStorage`
  after mount (avoids an SSR/client markup mismatch) and loads the
  product/hamper-box catalog once via `lib/api` for price resolution.
  Wrapped around the whole app in `app/layout.tsx`. Documented as the
  deliberate pre-backend exception to "components only read via
  `lib/api`" — M8 swaps its internals for server-backed calls without
  changing any `useCart()` call site.
- `lib/cart/pricing.ts` — shared shipping/cashback math
  (`computeShipping`, `computeCashback`, `SHIPPING_FEE`,
  `FREE_SHIPPING_THRESHOLD`, `CASHBACK_RATE` — flat 5%, matching the
  existing product/home copy) so Cart, Checkout, and the mock
  `createOrder` never compute different numbers for the same cart.
- `app/hamper/page.tsx` + `components/hamper/HamperBuilderClient.tsx` (+
  `HamperFillTile`, `HamperBasket`) — the hamper builder, ported from the
  prototype's combined Box+Fill screen but split into a real 3-step
  wizard (Box → Fill → Message; `StepPills`' 4th "Checkout" pill is
  reached by navigating away, not rendered locally): box-size picker,
  capacity-capped fill grid, gift note/wrap/ribbon/name-card message
  step. Finishing calls `useCart().addHamperItem` (assigns the hamper an
  id, stores it, adds one `hamperId` cart line) and routes into
  `/checkout`.
- `app/cart/page.tsx` (+ CSS) — line items (`CartLineRow`: image, name,
  weight/hamper label, unit price, `QuantityStepper`, remove), order
  summary (subtotal, shipping, wallet-cashback preview, total), empty
  state, "Proceed to checkout" CTA. Client component directly (no
  server/client split) — there's no unique server fetch, the cart store
  already resolves its own pricing.
- `app/checkout/page.tsx` + `components/checkout/CheckoutClient.tsx` (+
  `AddressForm`, `OrderConfirmation`) — multi-address split (group cart
  lines by assigned address, per-group `SlotPicker` delivery date, inline
  "add address"), a single order-wide gift-to-recipient toggle (recipient
  address + hide-price + message — ships the *whole* order to one
  recipient rather than mixing with per-item multi-address splitting),
  wallet/Razorpay payment (wallet auto-falls-back to Razorpay when
  balance can't cover the total), and an in-place order-confirmation
  state (order number, basic status stepper, no live tracking) on
  successful `createOrder`.
- `lib/api/orders.ts` — `getDeliveryDateOptions()`, `createOrder(input)`
  (mock mutation: computes subtotal/shipping/cashback from
  `lib/cart/pricing`, generates an id + order number, "persists" to an
  in-memory array). `lib/data/orders.ts` — `deliveryDateOptions` (4
  real-2026-weekday options) + `nextOrderNumber()` sequence continuing
  from the wallet ledger's existing `HK2043` sample. Both mutation and
  sequence run in the browser tab (called from a client component, no
  "use server" boundary) — they reset on a hard reload/new tab, not a
  server restart; same caveat as the cart itself would have without
  `CartContext`'s `localStorage` persistence.
- `lib/data/user.ts` — `addresses[]` (3 seeded addresses: Home/Office/
  Amma's place) replacing the single M0 `demoAddress`, + `getAddressById`.
  `lib/api/site.ts` — `getAddresses()`.
- `lib/api/products.ts` / `lib/data/products.ts` — `getProductById`
  (cart/hamper lines only persist `productId`, need this to resolve a
  line's product record).
- `components/ui/StickySummary` gained two additive props —
  `beforeLines?` (slots a `<CapacityMeter>` between the title and line
  items, keeping the Hamper basket one bordered card) and
  `stickyOnMobile?` (pins the CTA to a fixed bottom bar below ~640px so
  a long scrollable list never buries the primary action). Both
  off-by-default; every existing call site renders unchanged.
- `lib/types/marketplace.ts` — `CartItem`/`OrderItem` are now
  polymorphic (`productId`+`sku` *or* `hamperId`, optional instead of a
  required `productId`) to model a hamper as a real cart/order line;
  `Order.deliveryDate` (single, order-wide) replaced by `Order.shipments:
  OrderShipment[]` (`{addressId, deliveryDate?}`, one per shipping
  address) for real per-address delivery dates.

### Decisions for Opus to confirm

- **Gift-to-recipient ships the whole order to one recipient**, rather
  than being combinable with per-item multi-address splitting — you're
  either shipping your cart across your own saved addresses, or sending
  the entire order to someone else as a gift, not both at once. Simpler
  mental model, matches how gifting actually works; flag if a mixed
  "some items to me, one item to a gift recipient" flow turns out to be
  wanted.
- **Hamper's recipient/hide-price fields go unused by the builder UI** —
  `Hamper.recipientAddressId`/`hidePrice` exist on the type (from M0) but
  the Message step only sets `giftNote`/`wrap`/`ribbon`/`nameCard`;
  gift-to-recipient is Checkout's order-wide `Order.gift`, applied
  uniformly whether the cart holds products, a hamper, or both.
- **Hamper builder is 3 real wizard steps, not the prototype's one
  combined Box+Fill screen** — `StepPills` implies a genuine wizard, so
  Box and Fill were split into their own screens (box picker only, then
  fill grid only) rather than reproducing the prototype's single static
  view with both visible at once.
- **Checkout's inline "add address" and the gift-recipient form share
  one `AddressForm` field-set component** rather than each rolling their
  own inputs — same fields (name/phone/line1/line2/city/state/pincode),
  no existing `ui/` text-input primitive to reuse.

### Verified

- `npx tsc --noEmit`, `npm run lint`, `npm run build` all clean from
  `client/` — `/hamper`, `/cart`, `/checkout` all statically prerender.
- Live QA via headless browser at 360/768/1180px: full flow exercised
  end-to-end — add from Product detail *and* a Shop grid card → header
  badge updates on both → Cart (qty edit, remove, merge-on-re-add
  confirmed) → Checkout (multi-address reassignment, per-address
  delivery date, gift-to-recipient with hide-price + validation on an
  incomplete recipient form, wallet vs. Razorpay) → place order → order
  confirmation → cart cleared (`localStorage` verified empty) — twice,
  once as a plain product order and once as a hamper (Box→Fill,
  capacity-capped at 5/5 for Signature confirmed disabling further
  "+ Add"s →Message→ hand-off into Checkout as one line). Reloaded mid-
  cart to confirm `localStorage` persistence survives a refresh.
  Zero console errors, zero horizontal overflow at any width, tap
  targets re-checked ≥44px on mobile (two found under 44px during QA —
  Cart's "Remove"/"Continue shopping" text links — padded to a 44px hit
  area without growing the visible text).
- Colors verified: pine primary/headings, gold decorative-only (eyebrows,
  capacity fraction, cashback lines), terracotta on marketplace prices/
  remove — the Hamper fill-grid/basket item prices intentionally stay
  pine (not terracotta), matching the prototype's own hamper screen
  exactly (only the box-tier price is terracotta there).
- Found and fixed one real bug during QA: the wallet payment tile could
  end up simultaneously `disabled` (insufficient balance) and visually
  "selected" when a hamper hand-off grew the cart total after Checkout
  had already picked a default payment method — `paymentMethod` is now a
  *derived* value (`walletSufficient ? preferredPaymentMethod :
  "razorpay"`) instead of state that could go stale, so it can never
  under-report `walletApplied` at order time.
- Found and fixed one design gap during QA: the initial mobile "sticky
  aside" (`position: sticky; bottom: 0` on the whole card) never
  actually stuck — a long fill grid or address list scrolls the aside's
  normal-flow position far below the fold before sticky has anything to
  pin against. Replaced with `StickySummary`'s new `stickyOnMobile` prop
  (fixed-position CTA bar only, card stays in flow) — verified by
  scrolling a long Hamper fill grid and confirming the CTA stays pinned.

### Notes for M4/M6/M8

- **M4 (Laundry)** can reuse `StickySummary`'s new `beforeLines`/
  `stickyOnMobile` props for its own booking summary if useful — both
  are additive and off by default.
- **M6 (Wallet)** owns the real wallet-debit ledger entry on order
  placement — `createOrder` currently just records `walletApplied` on
  the `Order` without writing a `WalletTransaction` or decrementing
  `Wallet.balance`; M6 should wire that ledger write in.
- **M7 (Account)** owns full address-book CRUD — Checkout's inline "add
  address" only appends to an in-session list (`lib/data/user.ts`'s
  `addresses[]` isn't mutated); order history/detail (`/account/orders`)
  reads the `Order`s `createOrder` produces.
- **M8 (backend)** swaps `lib/cart/CartContext`'s `localStorage`
  read/write for server-backed calls (same `useCart()` shape), and
  `lib/api/orders.ts`'s in-memory array/sequence for a real Postgres
  `Order` table — both currently run client-side with no persistence
  beyond a browser tab/session, called out inline in each file's
  comments.

## [M2] — Marketplace browse — 2026-07-24

The Gifting Marketplace's read/browse surfaces: Home, Shop listing,
Product detail, Maker storefront, Occasion collections, and a new
Reviews UI — all ported from `handoff/prototype/Homekrafted.dc.html`
(Home/Shop/Product) or built from the same design language for the two
screens the prototype doesn't cover (Storefront, Collections — both
spec'd in `handoff/specs/screens.md` under "To build"). Composes the 26
M1 primitives; adds feature components under `components/{home,product,
storefront,review}/` (see `docs/DESIGN-SYSTEM.md` → "M2 feature
components"). Cart/checkout/hamper stays out of scope — M3.

### Added

- `app/page.tsx` (+ `page.module.css`) — full Home, replacing the M0
  placeholder: hero (`components/home/Hero.tsx`), shop-by-occasion
  (`OccasionTileLink` → `/collections/[occasion]`), shop-by-category
  (`CategoryTileLink` → `/shop?category=`), "this week's small batches"
  featured rail, hamper + wallet `PromoBand`s, "One home, three crafts"
  services band (`CraftCard` × 3 — Laundry/Food Delivery/Snacks, each
  sourcing its badge from `lib/channel.ts`), and the app-install panel
  (`AppInstallPanel`).
- `app/shop/page.tsx` + `ShopClient.tsx` (+ CSS) — filter sidebar
  (category/dietary/occasion checkboxes + `PriceRange`), sort (most
  loved/price asc/desc), removable active-filter chips, `ProductGridCard`
  grid, pagination (6/page). All filter/sort/pagination state is
  client-side over the mock catalog. `?category=`/`?occasion=` query
  params (set by Home's tiles) seed the initial selection. Sidebar
  collapses to a "Filters" toggle below 900px.
- `app/product/[slug]/page.tsx` (+ CSS, `notFound()` on a bad slug) —
  gallery (`ProductGallery`), maker eyebrow linking to the storefront,
  title, rating, `ProductPurchasePanel` (weight chips, quantity, wallet
  cashback line recomputed per selected weight, add-to-cart as a local
  no-op + inline toast — M3 owns real cart, add-to-hamper CTA, gift
  block), and `ProductTabs` (Description + spec table / Reviews).
- `app/storefront/[vendor]/page.tsx` (+ CSS, `notFound()` on a bad slug)
  — `StoreHeader` (banner, avatar, name, rating, `FollowButton`, bio,
  location), that vendor's `ProductGridCard` grid, and their reviews.
- `app/collections/[occasion]/page.tsx` (+ CSS, `notFound()` on a bad
  slug) — occasion hero + `ProductGridCard` grid. Uses the curated
  `Collection` (title/description/hand-picked order) when one exists for
  the occasion (Diwali, Corporate), else falls back to a plain
  `getProductsByOccasion` filter so every occasion slug still resolves.
- `components/review/ReviewCard.tsx` + `ReviewList.tsx` (+ CSS) — star
  row, author + `formatDate`, verified-purchase badge, body; reused on
  Product detail and Storefront.
- `components/product/ProductGridCard.tsx` — thin client wrapper around
  `ProductCard` (navigate on click, local wishlist/"added" state); the
  one shared piece every product grid in M2 reuses.
- `lib/data/reviews.ts` + `lib/api/reviews.ts` — 27 seeded reviews across
  products and vendors (`getReviewsForProduct`/`getReviewsForVendor` data
  helpers, `getProductReviews`/`getVendorReviews` API functions).
- Small `lib/data`/`lib/api` additions needed for the new lookups:
  `getCategoryById`, `getVendorById`, `getCollectionByOccasionId` (data)
  and their `lib/api` counterparts — all following the existing
  by-slug getter pattern.

### Decisions for Opus to confirm

- **Home's occasion tiles now link to `/collections/[occasion]`** rather
  than the prototype's undifferentiated `goShop()` — a deliberate M2
  extension now that Collections is a real route, not a demo screen
  switch. Category tiles link to `/shop?category=[slug]` for the same
  reason (real filtering vs. the prototype's flat click-through).
- **Shop's price-range bounds are computed from the live product set**
  (`Math.min`/`Math.max` over each product's default-weight price)
  rather than the prototype's hardcoded ₹120–₹1,500 — ties the filter to
  real data instead of a demo constant that would silently go stale.
- **Reviews tab on Product detail is a genuine M2 addition** — the
  prototype never shows reviews anywhere; built to spec via
  `handoff/specs/screens.md`'s "Ratings & reviews" line item and the
  `Review` type that was already in `lib/types/shared.ts` from M0.

### Verified

- `npx tsc --noEmit`, `npm run lint`, `npm run build` all clean from
  `client/` — all 6 new/changed routes compile (`/`, `/shop`,
  `/product/[slug]`, `/storefront/[vendor]`, `/collections/[occasion]`
  dynamic; `/` static).
- Live QA via headless browser at 360/768/1180px across all 6 surfaces
  plus `?category=`/`?occasion=` query variants: zero console errors,
  zero horizontal overflow, two-column sections collapse to one column
  on mobile, Shop's sidebar collapses to a working "Filters" toggle,
  weight-selector price/cashback recompute live, Reviews tab renders,
  `notFound()` confirmed on bad `/product`, `/storefront`, `/collections`
  slugs. Fixed one bug found in QA: `StoreHeader`'s vendor name/rating/
  follow button were overlapping the banner image at all three widths
  (the banner-overlap negative margin was applied to the whole header row
  instead of just the avatar) — moved the `-40px` overlap onto `.avatar`
  alone so only the avatar pokes over the banner, matching the intended
  profile-header look.
- Colors verified: pine primary, gold decorative-only (eyebrows, "view
  all"), terracotta on prices, WhatsApp green confined to the Snacks
  `CraftCard` and its `ChannelBadge`.
- Channel correctness on Home confirmed against `lib/channel.ts`:
  Laundry badge is "Book online now" (pine) linking to `/laundry`, Food
  Delivery is "On the app · Coming soon" (gold-dark) with no web
  order path, Snacks is "Order on WhatsApp" (whatsapp) linking to
  `/snacks`.

### Notes for M3

- Add-to-cart in `ProductPurchasePanel` is a local no-op (`added` state +
  inline toast, no cart mutation) — M3 should wire it to a real
  `lib/api` cart mutation, using `selectedSku` + `quantity` (already
  tracked in that component's local state) as the payload shape.
- `ProductGridCard`'s wishlist toggle is local-only (no persistence) —
  M3/M7 should lift this to a real wishlist mutation once one exists;
  the prop shape (`wishlisted`/`onToggleWishlist`) is already what
  `ProductCard` expects.
- `Product.weightOptions` (sku/label/price/mrp/stock) is the shape M3's
  cart line items should key off — `ProductPurchasePanel` already
  resolves the selected `WeightOption` by `sku`, so a cart item is just
  `{ productId, sku, quantity }` plus whatever `giftWrap`/`addressId`
  checkout adds.

## [M1] — UI primitives — 2026-07-24

26 `components/ui/` primitives ported from `handoff/design-system/components.md`
into CSS Modules over `tokens.css`, plus the dev-only gallery used to QA them.
Built against the now-monorepo layout (`client/` holds all web source;
`server/` and root `app/` are M8+/future placeholders).

### Added

- `client/components/ui/` — all 26 primitives from the component inventory:
  `Button`, `QuantityStepper`, `Chip`, `ChannelBadge`, `Tag`, `DietDot`,
  `Card`, `ProductCard`, `CategoryTile`, `OccasionTile`, `SnackCard`,
  `ServiceCard`, `PromoBand`, `WalletBalanceCard`, `StickySummary`,
  `SearchField`, `SlotPicker`, `AmountPicker`, `PriceRange`, `PhotoUpload`,
  `Textarea`, `StepPills`, `CapacityMeter`, `StatusTimeline`,
  `TransactionRow`, `QRTile`, `StoreBadges`. Named exports, `Thing.tsx` +
  `Thing.module.css` co-located, every image area routed through
  `<ImageSlot>`, every color a `var(--hk-...)` token reference.
- `client/styles/tokens.extend.css` — centralizes the M0-flagged token
  gaps (on-pine copy, small-size gold text, the footer's on-pine-deep
  ramp, the scrollbar tint) as real custom properties instead of
  hardcoded-per-component hex; imported once in `app/layout.tsx` right
  after `globals.css`. `tokens.css` itself stays untouched. See
  `CLAUDE.md` → "Known token gaps" and `docs/DESIGN-SYSTEM.md` for the
  full var list.
- `client/app/gallery/` (`page.tsx` + `GalleryClient.tsx` +
  `gallery.module.css`) — dev-only gallery rendering every primitive in
  every documented state against real `lib/api` mock data. Guarded with
  `notFound()` when `NODE_ENV === "production"` (verified: the production
  build emits a 404 response for `/gallery`); unlinked from any nav.

### Verified

- `npx tsc --noEmit`, `npm run lint`, `npm run build` all clean from
  `client/` (cleared `.next` first to rule out stale-cache errors).
- Live QA via headless browser at 360 / 768 / 1180px: every primitive +
  documented state renders, zero console errors, zero horizontal scroll
  (`document.documentElement.scrollWidth === clientWidth` at all three
  widths), colors correct — pine primary, gold decorative-only (eyebrows/
  labels, never small regular-weight body text), terracotta on
  prices/remove/ServiceCard pricing, WhatsApp green confined to the
  `whatsapp` Button variant and the `snacks` ChannelBadge.
- Icon-button `sm` size (36px) is intentionally below the general 44px
  tap-target guideline — `components.md` itself documents the icon-button
  range as "30–52px", so this is spec-compliant, not a gap.

### Notes / decisions for Opus to confirm

- A small set of intentional deviations from the prototype are documented
  inline in the affected component and summarized in
  `docs/DESIGN-SYSTEM.md` → "Documented deviations from the prototype":
  `ProductCard`'s filled-heart wishlisted state (prototype never shows
  one), `StatusTimeline`'s `current` (in-progress) step, `PriceRange`
  built as two real range inputs instead of the prototype's static bar,
  and a few near-identical prototype hex values normalized to the nearest
  existing token (`#C9A24a` → `--hk-gold-border`, `#EEEDE9` →
  `--hk-border`).
- `ServiceCard`'s per-unit price uses `--hk-terracotta` — `design-system.md`'s
  color table scopes terracotta to "Marketplace prices... remove ✕", but
  the prototype's own laundry service cards render `s.price` in the
  identical `#B65D3C` (confirmed in `Homekrafted.dc.html` line 248), so
  this is a faithful port, not a scope violation — the doc's wording is
  just narrower than the prototype's actual usage.

## [M0] — Foundation — 2026-07-23

Greenfield scaffold. No feature screens yet (those start M2) — this
milestone is tokens, types, mock data, the app shell, and living docs.

### Added

- Next.js app scaffolded at the project root (App Router, TypeScript,
  ESLint, npm), `@/*` path alias, git repo initialized (no commits made).
  `handoff/` left untouched alongside it.
- `lucide-react` + `clsx` added as dependencies. Prisma/Auth.js/Razorpay
  intentionally **not** added (M8).
- `styles/tokens.css` — verbatim copy of
  `handoff/design-system/tokens.css` (single source of truth).
  `styles/globals.css` — reset, base body, `::selection`, scrollbar,
  `hkfade` keyframe, next/font-to-token variable bridge, `.container`
  layout utility.
- `lib/tokens.ts` — typed mirror of `tokens.json`.
- Fonts wired via `next/font/google` in `app/layout.tsx`: Fraunces
  (400–700 + italic), IBM Plex Sans (400/500/600), IBM Plex Mono
  (400/500) — exposed as CSS vars that `--hk-font-*` tokens consume.
- `lib/types/` — full domain model (schema contract for the M8 Prisma
  pass): `shared.ts`, `wallet.ts`, `marketplace.ts`, `laundry.ts`,
  `food.ts`, barreled via `index.ts`. Every entity from the plan's domain
  model section is present with precise union types for every enum-like
  field (order/booking status, payment method, transaction category,
  pricing model, etc.).
- `lib/data/` — mock data seeded from the prototype's real sample data:
  8 products (+ featured subset), 8 vendors, 8 categories, 8 occasions, 2
  collections, 6 snacks (+ a sample snack list), 4 laundry services + 4
  pickup days + 3 slots + 4 how-it-works steps, 1 wallet + 6 reconciled
  ledger transactions, 3 hamper boxes, 4 top-up options, footer columns,
  trust stats, announcement items, a demo user + address + cart.
- `lib/format/` — `formatCurrency` (₹, `en-IN` grouping,
  optional signed ledger format) and date helpers (`formatDate`,
  `formatShortDate`, `formatDayLabel`).
- `lib/channel.ts` — `CHANNEL_RULES` encoding the plan's channel matrix
  (Marketplace/Laundry web-checkout, Snacks WhatsApp-only-no-cart, full
  meals promo-only-no-menu) as data, plus channel badge config.
- `lib/messaging.ts` — `Messaging` interface, `buildWhatsAppLink`
  (`wa.me` deep link), `ClickToChatMessaging` implementation, documented
  stub for the M9 WhatsApp Cloud API implementation.
- `lib/api/` — typed `async` client-stub functions over `lib/data`
  (products, vendors, catalog, snacks, laundry, wallet, site chrome) —
  the only data-access boundary components should use; swapping to real
  endpoints in M8 only touches this layer.
- App shell (`components/layout/`): `AnnouncementBar`, `Header` (server
  data-fetch wrapper) + `HeaderClient` (interactive), `MobileDrawer`,
  `Footer` — wired into `app/layout.tsx`. Header collapses to a hamburger
  + slide-in drawer below ~840px; wallet chip and cart badge stay visible
  at all widths.
- `components/placeholder/ImageSlot.tsx` — labelled diagonal-hatch
  placeholder (ratio/label/size/shape props), the only sanctioned way to
  render an image slot until real photography exists.
- `app/page.tsx` — minimal, token-styled Home placeholder (real Home is
  M2).
- Root `CLAUDE.md`, `docs/{PRD,API,ARCHITECTURE,DATA-MODEL,
  DESIGN-SYSTEM}.md`, `docs/adr/0001-stack.md`, this `CHANGELOG.md`.

### Notes / decisions for Opus to confirm

See "Decisions made in M0 that Opus should confirm" in `CLAUDE.md` —
covers the `/about` nav target, Wishlist added to `MobileDrawer`,
`LoyaltyTier` naming, laundry `pricingModel` assignment, corrected
laundry day-picker calendar labels, the recomputed snack-list estimate,
and seeding all 8 vendors rather than a subset. Also see "Known token
gaps" — a handful of prototype colors (on-solid-pine text, small-size
gold-family text, the footer's on-pine-deep ramp) aren't in `tokens.css`
yet; hardcoded locally with comments rather than invented or left
under-contrasted.

### Verified

`npm run build`, `npx tsc --noEmit`, and `npm run lint` all clean.
Dev server boots with no console/runtime errors; shell + minimal Home
render correctly. Compiled CSS confirmed to carry the 840/780/640/480/
420/400px responsive rules; no horizontal-overflow-prone fixed widths
found.
