# Homekrafted — CLAUDE.md

Quick context for any future session (human or agent) working in this repo.
Read this first, then the plan and docs it points to.

## What this is

Homekrafted is a home-craft platform: a **Gifting Marketplace**
(multi-vendor, hampers, occasions) and **Snacks + Food Delivery** (Snacks
browsable + WhatsApp order; full meals promo-only), unified by one
**Wallet** and one shared account layer. **Laundry, Cleaning & Ironing**
was a third module and is **withdrawn as of M19** — the route 404s, the
create endpoints return 410, and the models stay so existing bookings
still render. Don't build on it; see the channel table below. It ships as a **monorepo**: `client/` (the Next.js
web app — all web source lives here), `server/` (a standalone backend API
**shared by the web + the native apps**, arriving in M8), `mobile/` (the
native mobile apps — React Native/Expo; scaffolded 2026-09-06, see
`docs/APP.md`) and `rider/` (the delivery-partner app, a second Expo project —
see "Rider fleet"). The web is built
frontend-first with typed mock data before the backend lands; `client/lib/api`
now makes **real calls** against `server/` (`NEXT_PUBLIC_USE_MOCK=true`
reverts every module to the old in-memory mocks for offline frontend work).

**Live:** https://homekrafted.in (www redirects to apex; Let's Encrypt,
auto-renewing) — see `docs/DEPLOY.md` (runbook,
env, one-command redeploy) and `docs/TESTING.md` (tester handout, demo
accounts).

- **Approved plan (scope authority):** `~/.claude/plans/read-the-handoff-i-jolly-hennessy.md`
- **Design system (visual contract):** `handoff/design-system/` + the reference
  prototype `handoff/prototype/Homekrafted.dc.html`
- **Docs:** `docs/` (PRD, API, architecture, data model, design system, ADRs)
- **Launch readiness (keys, ops, legal):** `docs/LAUNCH-READINESS.md` —
  what stands between this build and real customers. Mostly *not* code:
  provider keys, database backups, monitoring, and the paperwork
  Razorpay needs. Read it before claiming anything is production-ready.
- **Production audit + launch roadmap:** `docs/PRODUCTION-AUDIT.md` —
  every gap between this build and a public launch, ranked, with a
  four-phase roadmap. **Phase 1 shipped (M15); phases 2–4 are the
  standing backlog** — check it before proposing new work, so a "great
  idea" isn't already a ranked item there.
- **Gifting rework (plan, 2026-09-15):** `docs/GIFTING-REWORK.md` — the
  `/gifts` redesign, a department + attribute taxonomy, one auto-reveal
  listing form replacing both, and the hooks for AI-assisted listing later.
  §0 holds the owner's answers; several reverse rules in this file. **G0 and
  G1 built 2026-09-16, not yet deployed** — the production migration and
  data pass still need a go-ahead and a backup in the turn they happen;
  read the plan before touching `/gifts`, categories or the listing forms.
- **Notifications (what the platform sends, and when):**
  `docs/NOTIFICATIONS.md` — every trigger, its recipient, its channel and
  the line of code it comes from. Two paths: direct email (credentials
  and documents, preferences do not apply) and `deliver()` (everything
  else, gated per person per category). Add a trigger, add a row.
- **Native apps (`mobile/`):** `docs/APP.md` — the bootstrap, which API URL
  to point a device at, the `client/lib` shared-code contract and the
  aliases that make it resolve, the native-module ledger, and a catalogue
  of the build failures this architecture produces. Read it before
  touching `mobile/`, and note its shared-boundary rules bind `client/`
  too (see Non-negotiable rules).
- **Changelog:** `CHANGELOG.md`, one entry per milestone

## Standing blockers (true as of 2026-08-15)

**Production carries no seeded data since 2026-09-03.** Every demo
user and kitchen was purged from the live database (only the admin
account and the platform storefront `vd8` remain — `vd8` is the default
vendor for admin-created listings, M44). The demo accounts in
`docs/TESTING.md` exist in a *local* seed only, and `OTP_TEST_PHONES` on
the box is empty. Don't re-run `seed.ts`/`seed-crafts.ts`/
`seed-catalogue.ts` against production: they would put all of it back.

**Social sign-in is verified since M27; the remaining gap is config.**
`POST /auth/social/:provider` requires a real Google/Apple **id-token**,
checked by `server/src/auth/social-token-verifier.ts` (jose + JWKS,
issuer + audience allowlist, nonce, bounded age) — the pre-M27 "trusts a
posted email" takeover is closed and pinned by tests. What's left is
that **no Google OAuth client ID or Apple service ID is configured**:
with the env unset the verifier registers no provider and the endpoint
refuses every token, so the buttons can't work until someone creates
those IDs (`docs/LAUNCH-READINESS.md` §0.4). Don't "fix" a failing
social login by weakening the verifier — set the IDs.

**Razorpay is on real test keys since 2026-09-01, and going live is
config only.** Nothing branches on `rzp_test_` vs `rzp_live_`: the one
key-sensitive gate is `PaymentsService.isMockMode`, comparing against the
`.env.example` placeholders. The browser takes the key from the API
response (`rzpOrder.keyId || NEXT_PUBLIC_RAZORPAY_KEY_ID`), so the
server's key wins and a live switch needs **no client rebuild** — set the
two server vars plus `RAZORPAY_WEBHOOK_SECRET`, subscribe
`payment.captured` in the dashboard, restart. See `docs/DEPLOY.md`.

**Featured ranking is live on production (deployed 2026-09-19, `9cfc50c`).**
Migration `20260919120000_product_featured_rank` — one nullable
`Product.featuredRank` and one index, nothing backfilled — was applied by
`deploy.sh` after a fresh backup and a lineage check. The six listings that
were already `featured` (all crochet, rating 0) now lead the default browse
in unranked order until an admin ranks them on `/admin/catalog/featured`;
that is the rule working, not a bug. Twenty listings still carry badges their
makers set before tags became admin-only (10 Bestseller, 8 New, 2 Festive, 1
Curated) — an admin clears or keeps them in the Merchandising section, and
nothing deletes them for you. `docs/DEPLOY.md` has the runbook.

**These are not code.** The build is feature-complete against
every approved plan and deployed; these are what still stand between it
and real customers, and each is the kind of thing a session will otherwise
assume is already handled.

- **An approved HomeKrafter can now be onboarded by hand (M32; show-once
  since M37), and the provider keys are still the real fix.** Approval
  issues a username and a short temporary password, returned **once** in
  the approve/issue response so an operator can read them down a phone —
  **nothing stores the plaintext** (M37 dropped `User.tempPassword`; only
  the argon2 hash exists). A lost password is re-issued from the row
  ("Issued ‹date›, not yet used → Re-issue"), which rotates the hash and
  revokes sessions — never re-read. It is force-rotated at first sign-in
  (`User.mustChangePassword`, enforced in `JwtAuthGuard`) and never
  written to an audit row. **This reverses the M21 rule that an admin
  must never set a HomeKrafter's password** — that rule assumed the
  invite arrives, and it does not. Retire the whole mechanism once
  SendGrid/Twilio are set. The M21 machinery below still exists and still
  runs alongside it.
- **Email leaves the box (verified 2026-09-17).** Production runs Resend
  with `EMAIL_FROM` at `no-reply@homekrafted.in`, and
  `server/scripts/send-test-email.mjs` got a **200 + message id** from it
  — which Resend does not give an unverified sending domain, so the
  DKIM/SPF task that stood here from 2026-09-04 is done. Prove it that
  way, never by approving a real kitchen to find out. `TWILIO_*` is
  **also set on the box, and that is not the same as verified** — a
  revoked key looks exactly like a working one from here, and nothing has
  sent a real SMS through it yet. WhatsApp moved to **MSG91** (2026-11-21):
  templates only (`WA_TEMPLATES`; a new message = a new approved
  template), `MSG91_*` not yet on the box; the old `WHATSAPP_*` keys are
  read by nothing.
  `EmailProviderService` still speaks Resend (default) and SendGrid, and
  **no key is still a logged stub** — a *supported* state the admin
  approve screen reads, so never make it throw; local dev has no key and
  must keep working. Three rules: **every message goes through
  `notifications/email-template.ts`** (one shell, inline styles and
  literal hex because a CSS variable resolves to nothing in an inbox, no
  images because a blocked remote logo on a sign-in email is worse than
  type, and always an HTML **and** a text part); **never email a
  plaintext password** — the invite is a single-use expiring link, and
  that has not changed; and **`EMAIL_FROM`'s domain is the thing Resend
  checks**, so changing it means redoing the DNS records at Hostinger.
- **The invite link half (M21).** Approval now mints a single-use,
  7-day set-password link and sends it by **email and SMS**
  (`SellerInviteService`), so phone OTP is no longer the only door. What
  remains is purely config: with SendGrid and Twilio unset both channels
  degrade to a logged stub, and **the admin screen says so** — "Approved,
  but we could not reach them", with the link shown so it can be handed
  over by hand. `POST /admin/sellers/:id/resend-invite` re-sends and burns
  the previous link. Until the keys are set, **this still caps supply
  growth**; it is now one afternoon of config and nothing else.
- **Commission is a markup the buyer pays, not a deduction from the
  seller (2026-09-16, reverses M37).** A HomeKrafter types the price
  they want to receive; the buyer is charged that plus Homekrafted's fee
  plus GST on the fee. `WeightOption.price`/`mrp` and
  `MealPlan.pricePerMeal` are the maker's **base** — every buyer-facing
  read marks it up on the fly (`server/src/common/pricing/commission.ts`
  — `markUp`/`buyerPrice`/`markUpFactor`/`baseFromBuyerPrice`, all pure,
  no clock, no database), and nothing stores a marked-up price. Reversed
  because the listing form was rewritten to markup wording ("you receive
  ₹100 → customer pays ₹120") on 2026-09-09 and the server did not move
  with it for a week — a maker was promised ₹100, a buyer was charged
  ₹100, and the payout paid ₹76.40 (M37's deduction still running
  underneath). `commissionEnabled` (PlatformSettings, default **false**,
  strict `'true'` parse) still gates whether the fee is charged at all —
  off means the buyer pays exactly the base, safe to flip either
  direction with nobody charged for something they were not shown.
  **Production has had it on (20%, 18% GST) since 2026-09-05**, under the
  old deduction model; `prisma/migrate-to-markup-prices.ts` is the
  one-time, operator-run data pass that has to run at cutover — it
  divides every stored price by the live markup factor so a buyer sees
  the identical number immediately after, only the meaning of the column
  changes. Read its own header before running it.
  - **`mapProduct(product, rate)` vs `mapProductForMaker(product, rate)`**
    (`catalog/mappers/product.mapper.ts`) — two named functions, not one
    with a flag, because the failure mode of confusing them is
    asymmetric: a maker shown a buyer price is confused, a buyer shown a
    base price under-charges and the platform eats the fee. `mapProduct`
    is every buyer surface (`/products`, `/gifts`, `/shop`, a storefront,
    a cart line via `resolveCartLines`). `mapProductForMaker` is the two
    surfaces that legitimately show a maker their own figure — the
    seller's own listing read/write (`SellerListingsService`) and the
    **admin edit form** (`AdminCatalogService.getById`/`create`/`update`,
    feeding the shared `ListingForm`) — never the admin catalogue *list*,
    whose "Preview card" renders `<ProductCard>` labelled "As a buyer
    sees it" and therefore needs `mapProduct` like every other shopper
    surface (`PaginatedCatalog`'s doc comment has the reasoning). `rate`
    is a **required** argument on both — a call site nobody updated is a
    compile error, not a silently wrong price.
  - **An order records its own split, once, at checkout.** `OrderItem`
    gained `sellerAmount`/`commissionAmount`/`gstAmount`/`commissionPct`/
    `gstPct` (nullable) alongside the existing `price` (now the
    buyer-charged figure). A rate change must never move money on an
    order already placed, so a payout **sums `sellerAmount`**
    (`COALESCE(sellerAmount, price)`), never re-derives the split against
    whatever the rate happens to be on the day it's requested — the same
    shape M37 gave `Payout` itself, one layer down.
  - **A marketplace line is paid in full, always — never deducted at
    payout.** The fee is either already collected from the buyer
    (`sellerAmount` populated) or forgiven on transition
    (`sellerAmount IS NULL`, a pre-migration row — "fully payable" is a
    documented one-time rule, not a bug). `commissionEnabled` no longer
    touches a marketplace payout at all. **Laundry (withdrawn) and
    WhatsApp snack orders were never migrated to markup pricing** — still
    typed at the maker's sticker price with no fee embedded — so
    `computePayoutSplit`'s deduction still applies to that combined
    "legacy" total exactly as it did before this model existed
    (`SellerPayoutsService`, `payout-split.ts`).
  - **Mixed-era gross tracking is an estimate, and it is safe in one
    direction only.** No pre-2026-09-16 `Payout` row recorded a
    marketplace/legacy split, so `allocateClaimedGross` (`payout-split.ts`)
    attributes as much of a seller's already-claimed gross to marketplace
    as could possibly be true — capped at the total marketplace gross
    they have ever earned — which guarantees marketplace is never
    double-paid. The estimate can only ever be wrong in the other
    direction (a slight, self-correcting overstatement of the legacy
    share), never toward paying out money twice.
  - The rate rides on `GET /seller/me` (`commission: { pct, enabled,
    gstPct }`) — the listing form and payout screen compute from it,
    **never a hardcoded percentage**, and `client/lib/commission.ts`'s
    `markupBreakdown` mirrors the server's arithmetic exactly (GST
    included) for the live "customer pays ₹X" preview while typing a
    price; absent/unloaded reads as **no fee**, never a guessed rate.
    Flipping `commissionEnabled` is a business decision (audited, on
    `/admin/settings`), not a bug fix — don't turn it on in passing, and
    don't recalculate a payout already requested.
- **The "Backed by" strip is unverified, and now carries the
  logos.** CUNA, ISB AIC and CGC-J VentureNest — `backedBy` in
  `lib/data/site.ts`, rendered by `components/about/AboutClient.tsx`
  (**on `/about` since M28**, moved off the home page where it closed the
  page under the makers), marks under
  `public/images/backers/`. Until M24 this was plain text on the reasoning
  that reproducing a mark is a separate permission from stating a
  relationship; the owner supplied the three files and chose to ship them
  (2026-08-08), which settles the second permission and **not the first**.
  The exposure is therefore *larger* than it was — an affiliation asserted
  with the other party's mark attached is a bigger claim to withdraw than
  one in small grey text. Confirm each relationship in writing before the
  site is promoted publicly. Two rules when editing: **never alter a mark**
  (no recolour, no grayscale, no crop — optical differences are handled by
  per-logo display height in `AboutClient.module.css`), and **keep the `detail`
  sentence under each mark** — the logo identifies the organisation, the
  sentence states the relationship, and dropping it turns a stated
  affiliation into an implied endorsement. M24 also corrected "Supported by
  CGC" to name the entity on the mark; the verb was deliberately left alone
  so a name fix did not quietly upgrade the claim.

## Execution model

**Opus plans + reviews, Sonnet builds.** Opus writes each milestone's brief,
dispatches a Sonnet subagent per milestone with the brief + this file +
Definition-of-Done, then reviews the diff (`/review`, `/design-review`,
`/security-review` for backend) before integrating. If you are a Sonnet
session picking up a milestone: read the brief, read this file, read the
design system, build exactly to spec, self-check the Definition-of-Done,
then report back — don't expand scope into later milestones.

Milestones (see the plan for full detail): **M0 Foundation** → M1 UI
primitives → M2 Marketplace browse → M3 Buy flow → M4 Laundry → M5 Snacks
+ Food promo → M6 Wallet → M7 Account & shared (done) → **M10 Seller
portal** (`/seller/*`) → **M11 Admin panel** (`/admin/*`) → M8 Secure
backend (role-based auth/RBAC, Postgres+Prisma, wallet ledger + payouts,
Razorpay) → M9 Integrations (WhatsApp Cloud API, notifications) → **M12
HomeKrafter + local** (single supply role, item availability, tricity
location filtering, pre-order) → M13 brand/domain → M14 image uploads →
**M15 Phase 1 production readiness** (search, review submission, buyer
cancel/return, admin payouts, admin disputes, follow, reorder, error/404
boundaries, SEO — see `docs/PRODUCTION-AUDIT.md` + CHANGELOG) → **M16
Phase 2** (rich HomeKrafter profiles + verification, occasion hub, seller
analytics, pre-order calendar, `next/image`, admin reports, a11y).

**Three role surfaces, one app, route groups in `client/`:** consumer `/`
(built), seller `/seller/*` (M10), admin `/admin/*` (M11) — each its own
login + shell, gated by `client/middleware.ts` on `User.role`
(`consumer|seller|admin`), all sharing `components/ui` + tokens + `lib`.
**One supply role — "HomeKrafter" (M12).** `Seller.type`
(maker/laundry/snack) is gone; it gated module access and is replaced by
`Seller.specialties: SellerSpecialty[]`, a **discovery/display tag that
must never decide access**. Every HomeKrafter has a `vendorId` (required)
and every portal module. All `/seller/*` controllers resolve through the
single `SellerService.resolveHomeKrafter` — no per-type 403s. Dashboards
stay scoped to the caller's own `vendorId`/`sellerId`; admin unscoped.

**The taxonomy is not food-first any more (M22).** `SellerSpecialty` had
five food values and one `crafts` bucket for the entire non-food half;
`SellerApplicationCategory` said "the platform is food-first" in its own
schema comment and sent a candle maker to `other`. Now: one question on
`/sell` — *what do you make* — over a set that covers both halves evenly,
and `category` + `Vendor.type` are **derived** from it
(`server/src/seller-applications/specialty-taxonomy.ts`). The `/sell`
form no longer sends `category`; the DTO still accepts it, because
narrowing a request value breaks native clients.

- **Existing `crafts` rows stay `crafts`** (relabelled "Other handmade").
  Nothing records whether one pours candles or throws pots, and a guess
  mislabels a real storefront.
- **`Vendor.type` is rendered on no screen.** Don't add a question to
  collect it. If a surface ever needs to tell a baker from a potter,
  read `specialties` — that's the field with resolution.
- **A specialty may decide what a form *asks*, never what a HomeKrafter
  can *reach*.** `makesFood()` gates the FSSAI question, because asking a
  candle maker for a food licence reads as a requirement they can't meet.
  That is the only legitimate branch — and since M32 it gates storage
  too: a licence typed by a non-food applicant is not recorded.
- **A HomeKrafter edits their own tags, and it is not a second
  registration (M33).** `PATCH /seller/specialties` is the only route that
  changes `Seller.specialties` after approval — one account takes on
  gifting, or drops sweets, from **/seller/profile → "What you make"**.
  It is a **full replacement**, because a bag that only grows is a filter
  that stops meaning anything. It grants nothing (access has never read
  this field) and re-queues nothing (a tag is not a listing; every listing
  still enters the M22 queue on its own). Don't answer "let them sell
  gifts too" with a second application — that mints a **second `Vendor`**
  and splits one kitchen's reviews, followers and payouts in two. A
  withdrawn tag (`laundry`/`cleaning`) may be **kept but never newly
  added**; refusing the whole payload for carrying one would lock legacy
  partners out of the screen. `Vendor.type` is re-derived in the same
  transaction, or the column disagrees with its own input.
- **`businessName` is the storefront name, and it is validated (M32).**
  It becomes `Vendor.name` and `Seller.displayName`, so it is on every
  product card and every order; as a bare `MinLength(1)` string it let
  two production storefronts be named after somebody's email address.
  Rules live in `server/src/seller-applications/application-fields.ts`
  (authority) mirrored **looser** in `client/lib/sell/application-fields.ts`
  — same direction as the two identifier parsers, and for the same
  reason. They check *shape*, never taste: "Abc" is a poor name and a
  valid one. The `/sell` form asks no city — it is derived from the area,
  which is the field that decides anything — and its optional
  Instagram/website/FSSAI/capacity answers are carried onto
  `VendorProfile` at approval, the licence **unverified**.

**Naming:** user-facing copy says **HomeKrafter(s)**. Code keeps `seller`
— `role: "seller"`, `/seller/*` routes, `Seller` type, DB columns —
because renaming those churns middleware, the `hk_role` cookie, JWT claims
and the Prisma enum for nothing a user sees.

## Stack

- **Next.js** (App Router, React, TypeScript), npm
- Styling: **CSS Modules** over `styles/tokens.css` (no Tailwind, no inline
  styles like the prototype)
- Fonts: `next/font/google` — Fraunces (variable), **Hanken Grotesk**,
  IBM Plex Mono, Kalam (annotations) — see Fonts & tokens wiring
- Icons: `lucide-react` (line icons) + inline SVG for brand marks
  (WhatsApp/App Store/Play) when needed
- `clsx` for conditional className composition
- **server/**: NestJS + Prisma + Postgres 16, JWT auth, Razorpay (test keys),
  WhatsApp/SMS/email providers all env-gated (placeholder → logged stub)
- **No Tailwind, no shadcn, no framer-motion, no cva.** Components sent in
  that style get *ported* to CSS Modules + `--hk-*` tokens, never pasted.

## Run commands

**All web commands run from `client/`** (the Next.js app root):

```
cd client                # <- do this first for any web work
npm run dev              # dev server, http://localhost:3000
npm run build            # production build (also type-checks)
npm run lint             # ESLint (flat config, eslint.config.mjs)
npx tsc --noEmit         # standalone type-check
```

**`npx tsc --noEmit` does not resolve a CSS module path** — `*.module.css`
is a wildcard ambient declaration, so deleting one and leaving an import
behind passes typecheck, lint and jest and fails only in `next build`.
That is how a portal commit reached the box and broke the deploy on
2026-09-04. **Run `npm run build` before pushing anything that deletes or
renames a file.**

`handoff/**` is excluded from lint scope (see `eslint.config.mjs`) — it's a
reference file, not app source; don't "fix" lint errors in it, and don't
remove the ignore.

## Directory map

Monorepo. **All the web paths named elsewhere in this file (`app/`, `lib/`,
`components/`, `styles/`) are relative to `client/`.**

```
<repo root>                MONOREPO
  client/                  Next.js web app — ALL web source lives here
    app/                     App Router routes
      layout.tsx              root layout — fonts, tokens.css/globals.css, shell
      page.tsx                Home (minimal in M0; full Home is M2)
      gallery/                dev-only primitives gallery (unlinked; M1 QA)
    components/
      layout/                 AnnouncementBar, Header (+HeaderClient), MobileDrawer, Footer
      placeholder/            ImageSlot — labelled placeholder, see below
      ui/                      ~26 primitives from handoff/design-system/components.md (M1)
      product/ laundry/ snacks/ wallet/ account/ vendor/   (M2+)
    lib/
      types/                  THE SCHEMA CONTRACT — domain types → Prisma in M8
        shared.ts wallet.ts marketplace.ts laundry.ts food.ts index.ts
      data/                   mock data, typed against lib/types, seeded from the prototype
      tokens.ts               typed TS mirror of tokens.json (for JS-side use only)
      format/                 formatCurrency, formatDate helpers
      channel.ts              channel rules — what each module may do on web
      messaging.ts            Messaging interface + click-to-chat (wa.me) impl
      api/                    typed async fns — the ONLY way components read data
                              (real HTTP to server/; NEXT_PUBLIC_USE_MOCK=true reverts to mocks)
      geo.ts                  haversine + TRICITY_AREAS — mirror of server/src/common/geo.ts,
                              KEEP THE TWO IN STEP or buyer/kitchen resolve to different points
      schedule.ts             rolling delivery days + windows; suppresses today's expired slots
      featured-order.ts       featured-first ordering (compareFeatured, pinFeaturedFirst, …) — pure
      home-rails.ts           how the home page's uncurated rails are ordered — pure
      product/merchandising-badge.ts   the product-card badge chain — pure
      location/               LocationContext (localStorage + `hk_loc` cookie mirror)
                              + server.ts#getBuyerCoords for Server Components
    styles/
      tokens.css              verbatim copy of handoff/design-system/tokens.css — LAW
      tokens.extend.css       app-level vars for the known token gaps (M1) — NOT part of handoff
      globals.css             reset, base body, font-variable bridge, .container utility
  server/                  standalone backend API — NestJS + Prisma + Postgres (live)
    src/common/geo.ts        haversine, TRICITY_AREAS (source of truth for kitchen coords)
  scripts/deploy.sh        pull main + build + migrate + pm2 restart on the box
  ecosystem.config.cjs     pm2 process definitions
  mobile/                  native app — Expo SDK 57, expo-router; see docs/APP.md
    src/platform/            the 5 shims — env, session, http, reachability, upload
    metro.config.js          watchFolders + resolveRequest ALIASES into client/lib
  rider/                   delivery-partner app — Expo, own project (does NOT compile client/lib);
                           see "Rider fleet" and rider/README.md
  handoff/                 DESIGN SYSTEM ONLY — read, never edit, never delete
  docs/                    PRD, API, architecture, data model, design system, ADRs
  CLAUDE.md  CHANGELOG.md
```

## Non-negotiable rules

- **`handoff/` is the design system, not code to copy, and it stays
  untouched.** `tokens.css`, `tokens.json`, `design-system.md`,
  `components.md` are the visual contract. `Homekrafted.dc.html` (the
  `x-dc`/`DCLogic` comp) is a proprietary reference for exact colors,
  layout and sample data — never lift its markup or its inline-style
  approach, and never edit or delete anything under `handoff/`.
- **`styles/tokens.css` is law.** It's a verbatim copy — don't edit it to
  "fix" something; if a value is missing (see "Known token gaps" below),
  hardcode it locally with a comment and flag it, don't invent a token
  name and drop it straight into `tokens.css`.
- **White-first, warmth is accent-only.** Canvas `#F4F3F0`, cards
  `#FFFFFF` + `1px #ECEAE4` border. Never reintroduce beige/cream fills.
- **Gold (`--hk-gold` `#B98724`) is for fills, borders and rules — never
  for text.** Its contrast is 3.2:1 on white and 2.9:1 on the canvas.
  This rule used to carve out "pure decoration (eyebrows, 'view all')";
  the 2026-08-08 contrast audit deleted that carve-out, because an
  eyebrow labels a section and "View all" is a link — both are words
  somebody reads, and axe fails them. Small gold text takes
  **`--hk-gold-text-sm`**, which exists for exactly this. Terracotta
  (`--hk-terracotta`) is for prices/remove in the marketplace.
- **Every new surface owes a contrast pass, and two things measure it.**
  `e2e/tests/a11y.spec.ts` runs axe's `color-contrast` plus the structural
  WCAG rules over `e2e/tests/public-routes.ts` — **fourteen routes** since
  R4 added the three `/rider*` pages and R6a a fourth (`/rider/delete-account`) (this line said eight when the list
  held ten), a fast CI gate, not "every public route" (the claim this file
  carried until M26, and why 114 contrast failures accumulated on the
  other eighty).
  That list is shared with `presentation.spec.ts` since M27; the two used
  to disagree. Add a route there when you add one, and run `node e2e/sweep.mjs` (every
  route in its `ROUTES` list as the role that can reach it,
  at 2 viewports, screenshots included) before calling a
  visual change done. `--only=/some/route` while iterating.
- **Real photos where supplied, placeholder otherwise — always via
  `<ImageSlot>`.** Brand photography lives under
  `client/public/images/{products,categories,snacks,vendors,site}`;
  HomeKrafter- and buyer-uploaded photos live at `/uploads/...` (M14, see
  below). Both are just a `src` — `<ImageSlot src={...}>` falls back to the
  labelled diagonal-hatch placeholder when it's absent. **Never generate or
  AI-fabricate product/food imagery** (Firefly/Canva/Higgsfield image-gen
  stay unused) — only real assets, real uploads, or the placeholder.
  **Licensed stock photography counts as a real asset with two
  conditions (M56):** every committed stock file is recorded in
  `docs/IMAGE-LICENSES.md` (source URL, photographer, licence — Pexels
  only so far, and never a platform-labelled AI image), and it is a
  stand-in for the *demo* catalogue, replaced listing-by-listing as real
  makers upload their own work. New batches go through
  `client/scripts/process-stock-images.mjs` (1000×1000 JPEG q80, EXIF
  stripped — the M25 rule applied to our own assets).
- **CSS Modules only**, consuming token vars (`var(--hk-...)`), not
  scattered hex. No inline `style={{...}}` styling (that was the
  prototype's technique, not ours) except for genuinely dynamic values
  (e.g. `<ImageSlot>`'s `aspect-ratio`).
- Mobile-first, fluid. No fixed 430/1180 "stage" (that was the
  prototype's reviewer chrome). Container maxes out at 1180px via the
  `.container` utility class (`styles/globals.css`), grace­fully down to
  360px.

  **The consumer surface is 1440px wide; the portals stay 1180
  (2026-09-05).** `ConsumerChrome` renders a hidden
  `[data-surface="consumer"]` marker in the server HTML, and
  `styles/globals.css` widens `.container` inside `body:has()` of it — so
  every consumer page, the header and the footer share one left edge.
  The morning's version widened only `/`, `/shop`, `/gifts` and the
  chrome, and the design review measured the result: on every other
  route the lockup sat at x=44 and the page's first word at x=94, a 50px
  kink the eye reads as "off" without naming. The two portals have their
  own shells and their kit was measured against 1180 the day before, so
  they are deliberately outside the marker. **Running copy opts out with
  `container-prose`** (1180 — the legal pages and the home explainer
  band), because a 1352px line of body text is a readability failure.
  `container-wide` is now a no-op inside the consumer surface and is kept
  as the explicit spelling for a grid that must stay wide if this rule
  ever moves. The marker is server-rendered on purpose: setting a body
  attribute in an effect renders 1180 first and jumps to 1440, a layout
  shift on every navigation. The owner's brief was that the site read
  empty with 414px of dead canvas either side on a 1920 monitor — which
  is `DESIGN.md`'s own diagnosis ("premium = specificity + texture, never
  emptier whitespace"). It is **not a new breakpoint**: the five rails
  below are untouched and nothing changes under 1268px.

  Two things move with it. **Page sizes are a whole number of rows**:
  `/shop` dishes and `/gifts` page in **24** (divides by 6, 4, 3 and 2 —
  every column count the grid produces — and is inside Baymard's 24–48
  band), `/shop` kitchens in **9** (three clean rows of three). Both are
  free, because the page fetches 100 and filters client-side (M49).
  **And a rail of fixed-width cards that now under-fills takes
  `justify-content: safe center`**, never a plain `center` — an
  overflowing centred flex row clips its first item unreachably
  (`ReelsRailClient.module.css`). Header collapses to a hamburger + `<MobileDrawer>` below ~1190px.
  **1190 is not a fit width, and there isn't one** — corrected 2026-08-11.
  M21 recorded the row as needing "1170px plus 20px of container padding";
  the padding is `--hk-s8`, **44px a side**, so the row has **1092px**, not
  1160px. It was over capacity from that day, and `.searchPill`'s
  unlimited shrink meant the shortfall came silently out of the **search
  box, which rendered a 0px-wide input for every role from 1190 to 1920**
  — it looked like a search box and could not be typed in. Raising the
  breakpoint fixes nothing: `.container` caps the row at 1180px at *any*
  screen width, so capacity above 1190 is a constant.

  **M34 paid for the field by cutting the nav, and deleted the expansion
  that had been hiding the problem.** M21's fix kept all six labels and
  made the form go `position: absolute` over the nav on focus; it worked,
  and it still shipped a 38px circle claiming to be a search box (the
  2026-08-13 design audit measured it rendering as "Sear…" on
  production). `primaryNav` now carries **three catalogue items**
  (Homemade Food · Handcrafted Gifts · **Occasions** — M35 traded this
  slot: it was Gift Hampers, but /hamper listed one product and a top-3
  slot has to carry a catalogue; hampers return when ~6+ are live); Gift
  Hampers, Meal plans and Corporate & bulk live in **`secondaryNav`**,
  which renders as the home page's quick-entry strip under the hero
  (`QuickEntryRow`) and as the drawer's second group — joined there by
  Snacks on WhatsApp, which had never been in the nav at all. That is a
  promotion: a tile in the first screenful saying who a thing is for
  beats a 90px link that only names it. The freed ~287px goes to the
  slot (~325–370px by role, 210px floor), so the field is typable at
  rest.

  **2026-09-05 split the header into two rows, and that is what makes six
  items affordable (owner).** The ask was Homemade Food · Handcrafted
  Gifts · Occasions · Subscription Plans · Bulk & Party Orders · About Us
  — the exact set M34 measured as unaffordable. Everything above stays
  true of a *single* row, so the row was split instead of the nav cut
  again: the lockup, the search field and the controls keep the top row,
  and the tabs get a strip of their own (`.navBar` in
  `Header.module.css`), both on `container-wide`. The search field is a
  **sibling of `.actions`, not a member of it**, so it takes the row's
  slack rather than its leftovers — 509px measured at a 1280px viewport,
  against the 210px floor.

  Four rules. **The drawer keeps both groups** — dropping the secondary
  one there would leave the home strip and `/sitemap` as the only routes
  to `/corporate` on a phone — but it now **drops entries `primaryNav` already carries**,
  compared on `href` (the two lists word the same destination
  differently, and on the home page a tab and an explaining tile are two
  offers; in one vertical list they are the same link twice). **The tabs
  strip is the site's table of contents**, so an item earns a slot by
  being somewhere a visitor decides to go, not by being a catalogue —
  that is what lets About Us sit beside Homemade Food, and it replaces
  M34's "is it a catalogue you browse?". **Re-measure against 1352px**
  (`container-wide` less its 44px-a-side padding), not 1092px: these six
  labels spend ~800px of it, and a seventh is still a decision made with
  a tape measure. And **`/` is exempt** — the landing bar floats over the
  hero and keeps its single row with the tabs centred (M52), so a second
  strip is never rendered there. Pinned by
  `e2e/tests/header-capacity.spec.ts`, which asserts the field works with
  **no interaction** and does not resize on focus; it reads the row's box
  off the live DOM, which is why widening the container needed no edit in
  it.
- **`client/lib` is a two-package contract (2026-09-06).** The native app
  compiles these exact files through Metro rather than copying them, so a
  file under `lib/` may not import `react`, `react-dom`, `next`,
  `@/components/*`, or any `@/` alias that is not `@/lib/` — and may not
  touch a DOM global. Divergence goes in the app's own `platform/` shim,
  never here. Pinned by `client/lib/shared-boundary.spec.ts`, whose
  allowlist is a registry with a reason per entry (the React providers and
  `seo.ts` are web-only by construction and are listed there). Two of the
  bans are already scars: `lib/taxonomy-actions.ts` imported a type from
  `@/components/ui/Combobox`, which `tsc` follows into a CSS module whose
  ambient declaration lives in the **gitignored** `next-env.d.ts`; and a
  shared file importing `react` resolves to `client/node_modules/react`
  rather than the app's, which is "Invalid hook call" with a stack trace
  naming neither package. The app does not merely *avoid* the three
  web-coupled modules, it **aliases** them (`metro.config.js`), because
  with the path map in place a wrong import resolves rather than failing —
  so `client/lib/api/http.ts`, `auth/session.ts` and `api/unreachable.ts`
  are the three files a `client/` change must never assume the app is
  running. **The two `http.ts` forks share more since 2026-09-19:**
  `refreshOnce`, `doRefresh` (`RefreshOutcome`) and `unreachableError` are
  identical, and both import `syncFromStorage`, `withRefreshLock` and
  `isAccessTokenStale` from their session module (web: a real `localStorage`
  re-read and a Web Lock; app: a passthrough over memory).
  `mobile/test/http-parity.spec.ts` pins them — but its `extractBlock` stops
  `request` at the first `{`, the `= {}` default parameter, so that body is
  **not really compared** (the two differ only by `&& isBrowser()`, checked
  by hand). `lib/featured-order.ts`, `lib/home-rails.ts` and
  `lib/product/merchandising-badge.ts` are pure, clock-free and verified
  under `shared-boundary.spec`; `featured-order` is compilable by the app as
  `@shared/featured-order` (nothing there imports it yet). **The DOM-global half of the ban is only scanned since
  2026-09-06, and it took a year** — the rule was written here from the
  start and nothing checked it, so `lib/gift/gift-intent.ts` shipped
  reading `window.sessionStorage` and **catching its own TypeError**. On
  Hermes `window` exists and `sessionStorage` does not, so every read
  answers empty and every write vanishes, in silence, from a module whose
  comments promise the opposite. It resolves, compiles and typechecks and
  is wrong only on a device, so it is **refused** — a throw in Metro and
  at import under jest — rather than aliased or stubbed; `docs/APP.md`
  §5d says when each of the three applies. The scan matches property
  reads, not bare words (`vendor.location` and `orderHistory` are not DOM
  globals), and it will not special-case a local shadowing one of the
  names: a shadowing heuristic fails open, which is what this rule
  already did for a year. Everything else about the app — Expo, EAS,
  Metro — lives in `docs/APP.md` and stays out of this file.
- **Five breakpoint rails, by convention (M29): 420 · 560 · 640 · 780 ·
  900.** Roughly: 420 small phone, 560 phone, 640 large phone (and where
  fixed CTA bars engage), 780 shell/sidebar collapse, 900 two-pane goes
  single-column. New code uses these. They live here and nowhere else,
  because a CSS custom property is not valid inside an `@media` condition
  and the things that fix that (`postcss-custom-media`, a preprocessor)
  are new dependencies. **1190 is not a rail** — it is the *measured*
  header collapse width, above. There are 27 distinct `max-width` values
  in the tree; that tail is untidy rather than wrong (each was picked
  where a component actually broke), so it is folded to the nearest rail
  **only when a file is already being touched for a real defect**. A
  standalone 193-file normalisation diff is unreviewable and buys nobody
  anything.
- **A text control is never under 16px on a phone, and one global rule
  enforces it.** iOS Safari zooms the page when a focused
  `input`/`select`/`textarea` is smaller than that, and it does not zoom
  back out. All 36 text controls in the tree were 12.5–14.5px until M29,
  so every form on an iPhone — login, checkout address, wallet top-up,
  the whole seller portal — shifted the layout under the visitor's thumb.
  The rule is in `styles/globals.css` and is `!important` because module
  *class* selectors beat any element selector that file can write; it
  raises values and never lowers them (verified: nothing sets a control
  above 16px). Two things not to do: don't "fix" this instead with
  `maximum-scale=1` on the viewport meta (that kills pinch-zoom for
  everybody), and don't add a module rule that re-shrinks a control on
  mobile. `e2e/sweep.mjs`'s **`inputzoom`** flag and a
  `presentation.spec.ts` case are the guards.

## Channel rules (see `lib/channel.ts` — read before building any module screen)

| Module | Browse web | Checkout web | Pre-order web | Live tracking |
|---|---|---|---|---|
| Marketplace | yes | full web checkout | yes | status only (no map/rider) |
| Snacks | yes (menu) | **no** — WhatsApp only (`wa.me`), no cart/checkout on site | yes | WhatsApp status text |
| Full meals | **no** — promo only, no menu/cart | app-only | yes (interest only) | app-only |
| ~~Laundry~~ | **withdrawn (M19; browse gone M37)** — `enabled: false`, `/laundry` 404s, the create routes return 410, and the four public browse reads are deleted. Owner reads + subscription change/cancel stay; booking payloads carry their own `serviceName`/slot labels so no screen needs the withdrawn catalogue | | | |

`hasPreOrderOnWeb` is deliberately separate from `hasCheckoutOnWeb`:
scheduling is information, not a transaction. Snacks/meals carry the
chosen slot into the **WhatsApp message**, never an order record on the
site — so pre-order never reopens the cart question.

`CHANNEL_RULES` in `lib/channel.ts` is the enforceable form of this table —
check `isChannelEnabled` first, then `hasMenuOnWeb` / `hasCartOnWeb` /
`hasCheckoutOnWeb` before rendering anything in a Snacks or full-meals
screen. If a component would need a flag that isn't there, add it to
`ChannelRule`, don't route around the module.

`enabled` (M19) is the odd one out: every other flag describes *how* a
live module behaves, this one says whether it is offered at all. A
withdrawn module keeps its rule so the types and the order history that
reference it still resolve — read it through `isChannelEnabled`, never by
reaching into `CHANNEL_RULES`, or the flag becomes decoration.

## Food is "coming soon" (2026-09-15) — browsable, not buyable

The launch is gifting-first (owner). `PlatformSettings.foodOrdersOpen`,
flipped on `/admin/settings` with no deploy, decides whether food can be
bought. Off: the food side stays browsable, a dismissible note sits on
`/shop`, `/meal-plans` and food product/checkout pages, and a "Coming
soon" pill rides on the landing food half and the Homemade Food tab.

- **The server is the gate** (`server/src/common/food-orders.ts`): add to
  cart, reorder, `POST /orders` from a basket filled before the switch,
  and meal-plan subscribe all refuse with **409 `FOOD_COMING_SOON`**. A
  button hidden on the web is not a closed door — the native app and
  anybody with a token reach the same routes.
- **Open unless explicitly `'false'`** — the reverse of
  `commissionEnabled`. An untouched database and every test fixture keep
  selling food; closing it is a decision somebody makes and the audit log
  records. **Production needs it switched off after deploy.**
- **The web reads it once per page load** (`components/food/
  useFoodOrdersOpen.ts`) and treats "don't know" as open — no banner, the
  ordinary button — because the server refuses either way.
- **Mock mode refuses identically**, closed unless
  `NEXT_PUBLIC_FOOD_ORDERS_OPEN=true` (the one-basket rule's reasoning).
- Snacks order over WhatsApp and are not gated; that is a separate call.

## Checkout is one page, and the area question is a pincode (2026-09-16)

- **`/cart` redirects to `/checkout`.** The basket is step 1 there,
  editable in place. The two pages listed the same lines and the cart's
  only unique job was a button to the other one. It is a **redirect, not
  a deletion**: `/cart` is in shared links and the header's basket icon,
  and a 404 on that path reads as a lost basket.
- **Nothing asks a buyer to pick from a list of sectors.** The location
  prompt and the checkout confirm both take a **pincode** (or a GPS fix).
  The twenty-one curated tricity areas were a constant in the client, so
  they could only answer for the launch city — somebody in Faridabad had
  no way to say where they were, which is M36's waitlist bug on the buyer
  side. `GET /pincodes/:pincode` returns the centroid for this, and that
  is the **only** thing it may be used for: M36 forbids writing it onto
  `Vendor.lat`/`lng`, where a 12 km error hides a real storefront from its
  own neighbourhood. A buyer's position only orders the grid.

## One basket, one maker (2026-09-14)

A cart holds one `Vendor`'s things. `POST /cart/items` answers **409
`CART_OTHER_MAKER`** otherwise, naming the maker already in the basket.

- **The whole site, not only food** (owner's call over a food-only
  version). The food argument is that the cook *is* the courier — their
  own radius, prep time and working days, so two kitchens in one basket is
  two deliveries presented as one order, and `reconcileOrderStatus`
  already refuses to drive such an order forward (M57). The cost on the
  gifting half is real and was accepted: three gifts from three makers is
  three orders.
- **The refusal names the maker, and the client offers a way out.** "You
  already have items from another maker" is not actionable. The code is
  what a screen branches on (`lib/cart/add-error.ts#isOtherMakerError`),
  never the sentence — the sentence differs every time because it carries
  a name. `ProductPurchasePanel` renders an inline two-step ("Empty basket
  & add this" / "View basket"), the portal rule against `window.confirm`
  applied to a shopper screen.
- **The hamper path is gated too.** `POST /cart/hamper-items` stores
  `hamperId` with a NULL `productId`, so the plain vendor query cannot see
  it — "add a hamper, then add anything" was the way round. A new hamper
  may not span two makers either, or one cart line quietly holds what the
  rule prevents.
- **Mock mode enforces it identically.** Local dev runs with
  `NEXT_PUBLIC_USE_MOCK=true`, so a rule the mock branch skips looks
  broken to the only people who can test it, and the replace-basket branch
  is unreachable. Same code, same sentence.
- **Never cache the maker on `Cart`.** It is one more column to keep in
  step on every remove; the cart is small and the join is free.

## Rider fleet (R1–R5, 2026-09-14 → 09-25) — own delivery partners

Plan, decisions and per-milestone briefs: **`docs/RIDER-APP.md`**.

| | Scope | State, 2026-09-25 |
|---|---|---|
| R1–R3 | riders, KYC, zones · deliveries, dispatch, proofs · cash, deposits, payouts | server built |
| R4 | SOS, rider support, DPDP deletion + export, gig-worker registry, `/rider*` legal pages, the admin fleet screens | server, web and app wiring built — **uncommitted, not deployed** |
| R5a–c | the rider app | committed (`7bfb4eb`); its R4 wiring is not |
| R7 | H3 zones — cell editor, cell-aware dispatch behind `RIDER_ZONES_H3` (off) | server + admin web built, committed 2026-09-26, **not deployed** |
| R6a | push for riders (FCM sender, device registry, three triggers, the app's channel), the honest-words pass a Play review forced, `/rider/delete-account`, `docs/RIDER-PLAY-LISTING.md` | built, committed 2026-09-26, **not deployed**; real FCM and a real phone never exercised |
| R6b · W1 | call masking, live UPI deposit, the Firebase project + device proof, Play submission · website quick delivery | not built |

R4's one migration, `20260925100000_rider_safety_support`, is additive
(`RiderSosEvent.lat/lng` nullable, `acknowledgedById/At`,
`SupportTicket.category`; nothing backfilled). It needs the owner's go-ahead
and a backup **in the turn it ships**, and runs before the API restarts.
R1–R3's are dated `20260914*`, sorting *before* the `20260919*` ones
production has: `migrate deploy` applies any unapplied migration whatever its
date, but the box's lineage check must confirm which rider tables it holds.

The app is a **second Expo project, `rider/`** (`in.homekrafted.rider`), not a
mode of `mobile/` (background location puts a listing under Play's
sensitive-permission review), and it compiles none of `client/lib`: its own API
client and theme, `en`/`hi` copy, `pa` where `i18n.spec.ts` requires it. Riders
cannot sign in on production: **no SMS provider is wired to the OTP**
(`TWILIO_*` is set and has never sent a message) — config, not code.

- **Enrolment flips `consumer` → `rider` and re-issues tokens**
  (`POST /rider-enrolment`); no `@Roles` on purpose, so a seller or admin gets
  the 409 sentence, not a bare 403. Every other `src/rider` controller is
  `@Roles('rider')` at the class (`rbac-structure.spec.ts`).
- **KYC photos never touch `/uploads`**: re-encoded, written to
  `RIDER_KYC_DIR` (not served by nginx), never a path in a response, read by
  admins through an audited `no-store` stream. **Only the last 4 digits of the
  *typed* Aadhaar number are stored; the card photographs are kept as taken and
  nothing masks them** — the policy and the app ask the rider to cover the
  first 8 digits, the reviewer's row says to reject a card that shows more.
  Never reword it as "masked".
- **A zone is a set of H3 hexagons, and circles still decide until
  `RIDER_ZONES_H3` is on (R7, built 2026-09-26, off).** Read `docs/RIDER-APP.md`
  §3a and "R7 — as built". D5's "zones are circles" is superseded but **true while
  the flag is off, which is the default**; the circle columns stay (the map's
  opening view, the starter set, and the deciding geometry until the flip).
  `DispatchService` **fails open** on an unzoned pickup either way, so a job in a
  gap is dispatched, not stuck — and the admin coverage panel lists it. Easy to
  undo: **`h3-js` has one import site, `src/rider/h3.ts`**, is server-only (banned in
  `client/lib` and absent from `client/`, `mobile/`, `rider/` manifests;
  `h3-import-boundary.spec.ts` and `shared-boundary.spec.ts`), and **never
  `gridRingUnsafe`**; **a cell id is a 15-character string, never a number, and no
  screen or sentence shows one** (the editor names a cell by the nearest landmark);
  **keep BOTH eligibility tests** — home zone **and** live cell — or a rider loses
  offers on a bad fix; **a cell belongs to one zone** (a second claim is a 409 naming
  the holder) **and a closed zone keeps its cells**; **adjacency is not an ETA** —
  spillover decides who may be offered (in-zone riders first), ranking stays
  haversine × `ROAD_FACTOR`; **hexagons order supply, never gate a buyer**. Cell
  columns are caches (readers compute from lat/lng when one is NULL) and are written
  whichever way the flag is set; shadow mode compares circles and cells every tick.
  The migration, the operator-run `prisma/backfill-zone-cells.ts` and the flip order
  are in `docs/DEPLOY.md` "R7 ships with".
- **D6's offer loop is `DispatchService`, off by default
  (`RIDER_DISPATCH_ENABLED`)**: one offer at a time to the nearest eligible
  online rider, 45 s to accept, then back to `unassigned`.
  `POST /admin/deliveries` (manual despatch) works regardless of the flag.
- **The buyer's delivery OTP never reaches the rider's app.** Minted at job
  creation, shown on the buyer's order page (a WhatsApp/SMS copy is unbuilt);
  the rider types what the buyer reads out. 5 wrong guesses lock the job to
  support (`otp-lock.ts`); the comparison is constant-time.
- **A rider's cash is a ledger, and a pending deposit is already paid (R3).**
  `RiderCashEntry` rows only (`cash-ledger.ts`), never a counter (M15).
  `deductionFor` subtracts **pending** deposits before a payout deducts
  anything, and the 7-day grace counts cash *collected* in the window, not the
  balance's age — both were wrong in review and charged a rider ₹500 twice.
- **A fleet job pushes its order forward only when it covers every line of
  it** (`DeliveryOrderReconcileService`, the M57 shape).
- **A rider sees the pickup address and the buyer's address/phone only for a
  job they hold in the right window** (`accepted`/`at_pickup`, then
  `picked_up`/`at_drop`) — the **third** surface for `VendorProfile.pickup*`.
  One function, `rider-jobs.mapper.ts#mapActiveJobForRider`;
  `rider-address-privacy.spec.ts` fails the build on a read anywhere else.

**R6a — rules that are easy to undo**

- **A lock screen is a public surface.** A push carries a job number, an id or a time — never an address, a name, a
  phone, an amount or a code (`rider-push.ts` is pure and a structural spec fails the build if it reads
  `pickup*`/`drop*`/`phone`/`address`/`vendor`/`recipient`/`deliveryOtp`/`codAmount`/`totalPay`). English only.
- **A push is `void`, after the commit, and swallows every failure.** It must never slow the dispatch tick or fail an
  assignment or a cancel; the 5-second poll is the fallback and is **never removed**. `FcmClient` is the seam tests
  replace; no `FCM_SERVICE_ACCOUNT_FILE` is a logged stub (a supported state), a broken one is one ERROR at boot.
- **A device row is deleted only on an FCM answer that names the token** (`UNREGISTERED`, or a 400 whose field violation
  is `message.token`). A bare 404 is also what a wrong project id looks like; treating it as a dead token wipes every
  registration on a misconfigured box.
- **A push token is a credential-shaped identifier:** never returned, exported, audited or logged in full.
  `deactivate` removes a rider's devices; a deletion *request* keeps them.
- **Rider push ignores `NotificationPreference`** (`docs/NOTIFICATIONS.md` §3, decision D22 — an operational alert, not a
  category). **Never add a rider push that carries PII "because it is useful".**
- **Android freezes a notification channel's sound and importance once it exists** — change either by creating
  `offers_v2`, never by editing `offers`. **Android raw-resource names allow only `a-z 0-9 _`**, so the channel's ring is
  `offer_ring.wav`, not `offer-ring.wav`. `google-services.json` enters the build only through the `GOOGLE_SERVICES_JSON`
  EAS file secret (`app.config.js`); a hardcoded path that is absent breaks `expo prebuild` for everyone.
- **No location runtime prompt may precede the disclosure, on any path** — `requestForegroundPermission` /
  `requestBackgroundPermission` refuse until an acceptance is recorded and a structural spec bans any other caller. The
  disclosure says only what the product does (**never "buyers can see your ETA"** — no buyer surface shows a position).
- **The words follow the product, not the other way round.** A Play review found the privacy draft claiming location
  "recorded with proof photos" (`DeliveryProof.lat/lng` exist and are never written), location used "to show buyers the
  status", and a consent-withdrawal control that does not exist. Both legal versions are `2026-09-26.1`. **Nothing erases
  anything yet** (`deactivate` deletes nothing; no runbook backs privacy §7 or agreement §12), and `/rider/delete-account`
  deliberately promises no timeline, retention period or identity check. Reviewer access for Play without SMS is an owner
  decision (`docs/RIDER-PLAY-LISTING.md` §7); do not leave `OTP_TEST_*` on for a rider number.

**R4 — rules that are easy to undo**

- **Consent versions are constants, and a stale one is a 400.**
  `server/src/rider/legal-versions.ts` is what `POST /rider/me/consents` checks
  and `GET /rider/legal` serves; the app hardcodes none (it once posted
  `draft-2026-09-14`). `client/lib/rider-legal/versions.ts` is mirrored by hand
  and `rider-legal-parity.spec.ts` fails if one side moves alone. The documents
  are **our drafts pending legal review**, not the client's sixteen.
- **The privacy text names a retention period only where a job deletes on that
  schedule.** Pings: 30 days, `RiderLocationRetentionService`, its own timer and
  **no dispatch flag** (it once rode the dispatcher's tick, off everywhere);
  `rider-legal.spec.ts` reads `PING_RETENTION_DAYS` from the server. Proof
  photos: no period — nothing purges them.
- **A safety route never refuses over an optional field and never checks
  `RiderStatus`.** `POST /rider/sos` is `@Roles('rider')` and nothing narrower
  (`rbac-structure.spec.ts`); `lat`/`lng`/`jobId` are `unknown` on the DTO and
  cleaned in `sos.ts` (0,0, out of range, half a pair → no position; a job not
  theirs → dropped); the row commits before anyone is told. A repeat inside ten
  minutes re-pages only if no in-app row shows the first press reached anybody.
  Recipients: admins holding `riders`, max 25; rider-typed text passes
  `notification-text.ts` first.
- **A per-caller throttle runs after auth.** `ThrottlerGuard` runs before
  `JwtAuthGuard`, so a `@Throttle` tracker keys on something unverified (a
  random bearer per request = a fresh bucket, unbounded limiter storage).
  `@UserThrottle` (`session-throttle.ts`) keys on the verified user id **on top
  of** the per-IP floor (`rider-throttle-ip-floor.spec.ts`). Never `@Throttle`
  the SOS, export or deletion routes.
- **A pending deletion request takes the rider out of work, and the server
  keeps them out.** Asking withdraws unanswered offers, forces offline, and is
  refused (409, with rupee amounts) unless the cash balance is ₹0 and nothing
  is in flight or pending. Going online, dispatch, accepting an offer and
  pings all refuse while `deletionRequestedAt` is set. **`deactivate` deletes
  and anonymises nothing** (retention is a lawyer's answer): it flips status,
  stamps `exitedAt`, withdraws offers, revokes refresh tokens, is refused
  mid-delivery — and is the only way to close a never-approved rider's request
  (`exitedAt` stays null: it is the registry's exit date).
- **The export is the rider's own data and nobody else's**
  (`rider-export-privacy.spec.ts`, a structural scan beside `vendor-privacy`
  and `rider-address-privacy`). The ping trail is summarised, never listed; the
  file's `notIncluded` says what it leaves out.
- **The gig-worker registry is a hand-off file** (`GET /admin/riders/export/
  gig-registry`, scope `riders`, IST range, audit row = range + count only).
  Its columns are **unverified against the portal's template**
  (`GIG_REGISTRY_COLUMNS_VERIFIED_AGAINST_PORTAL`): check before the first upload.
- **A payout is settled for the days worked.** `generate` cuts whole IST days,
  only once the last day is before today, for approved, suspended and
  deactivated riders; an identical period or a pending/paid overlap is skipped,
  so no day is paid twice. **A bare `YYYY-MM-DD` is an IST day everywhere**
  (`earnings-range.ts`, the rider's Earnings too): read as UTC, the week's last
  day fell out. `Rider.deliveredCount` is recomputed from delivered rows
  (`rider-stats.ts`), never incremented — and for a while never written.
- **Two contact settings need a second scope.** `rider.supportPhone`,
  `rider.emergencyPhone`, `rider.companyUpiId` are `PlatformSetting` rows edited
  on `/admin/settings` (blank = unset, never a placeholder to dial or pay).
  Changing the UPI id needs `finance`, the emergency number `riders`, on top of
  `settings`, read from the database, only when the value changes: a
  settings-only sub-admin could otherwise repoint every cash deposit or the SOS
  button (`rider-setting-access.spec.ts` holds the web's map to the server's).
- **Admin fleet screens** (Fleet nav group; `riders` scope, deposits and payouts
  `finance`). **A KYC photo is fetched on a click as a Blob**, revoked on hide,
  never auto-loaded, never an `href`; the bank number is masked until
  **Reveal**; both and a live delivery code are audit rows. **A money write
  mints its `Idempotency-Key` once per operation**, not per click
  (`kyc-privacy.spec.ts`). Counts come from the server's `summary`; a typed
  search treats `%`, `_`, `\` literally (`escapeLike`) — `HK20_2` found another
  live order.
- **A hand-marked delivery decides the cash, in the same transaction.**
  `POST /admin/deliveries/:id/override-deliver` takes `{ reason, cashCollected? }`:
  on a cash job with a rider the answer is required (400 naming the amount),
  `true` writes the `cod_collected` entry beside the status flip and `false`
  writes none. The rider's own `deliver` writes its entry in its flip's
  transaction too — both were separate statements once, so a failed insert left
  a delivered job that owed no cash. `payouts.generate` asks
  `IdempotencyService.run` for a 120 s transaction (`{ timeout, maxWait }`,
  forwarded only when a caller passes it).
- **The app follows the server's answer, not its last press.** `isOnDuty(me)`
  is the server's rule; Home re-reads `/rider/me` on foreground and every 60 s
  and stops the location service for a rider the server keeps no position for.
- **Two contract harnesses** run the clients' real `api` modules against the
  built server: `cd rider && npm run contract`, `cd client && npm run
  contract:admin` (see Tests).

**Known gaps — owner decisions or unbuilt, so nobody "fixes" them by
accident.** SOS pages admins holding `riders`, not `support` as the plan said.
A suspended rider mid-delivery keeps the buyer's address and phone until an
admin cancels or overrides. Vehicle, bank and zone changes after approval (plan
§2.5) have no flow. A failed, cancelled or returned job never gets a second
rider (unique `(order, vendor, address)`), and a rejected payout leaves its
exact period taken. Proof photos use the **public** upload pipeline and nothing
purges them; no erasure tooling; no server-side Aadhaar masking. A replayed
`Idempotency-Key` on deposit verify, payout pay or a cash adjustment
double-writes an audit row and re-notifies (pinned by a test).
`generate` holds every rider's row lock for its whole run (allowed 120 s), so a
rider action on a locked rider waits; chunking is the answer if that bites.

## Meal subscriptions (M19) — the recurring product, and its money rules

`MealPlan` (what a kitchen offers) → `MealSubscription` (one buyer's
prepaid run) → `MealDelivery` (one row per meal owed). Rules that are easy
to undo by accident:

- **A cycle is prepaid, in one wallet debit. Nothing charges in the
  background.** There is no saved card and no mandate; `creditTopupTx` is
  reachable only from the verified Razorpay webhook. Adding a daily
  auto-charge without a real UPI AutoPay/e-mandate would recreate the exact
  bug M19 opened by deleting. The prepaid model also avoids the worst
  failure on a daily-food product: "lunch didn't arrive because you were
  ₹20 short."
- **The money is posted last, inside the same transaction as the
  subscription and its deliveries.** An insufficient balance throws and
  takes all of it with it. There is no state where somebody holds a
  schedule they did not pay for — the e2e asserts exactly that.
- **`MealSubscription.pricePerMeal` is a snapshot, never re-read from the
  plan.** Reading the plan fresh would protect the kitchen and silently
  change what the buyer pays mid-cycle. A rise applies at renewal, where
  they can see it.
- **Every meal is a row.** Skip, pause and a kitchen blackout are recorded
  facts, not arithmetic on a counter — which is what makes "why do I have
  11 meals left when I paid for 14" answerable.
- **A skipped meal is owed, not lost.** The cycle grows a day at the far
  end. A buyer who paid for 24 meals gets 24 meals.
- **Cancel moves no money.** Same rule as M15 returns: auto-refund would
  make the most abusable path the most frictionless, and the loss lands on
  a home cook. An admin resolves it through `POST /wallet/adjust`.
- **A paused subscription keeps its seat** against `MealPlan.maxSubscribers`;
  a cancelled one gives it back. Somebody away for a week has not given up
  their tiffin. `maxSubscribers` is also the first place a home cook's
  stated ceiling is actually *enforced* — `VendorProfile.capacityPerDay`
  has existed since M16 and is checked nowhere.
- **`isActive` (the kitchen's switch) and `moderationStatus` (the admin's)
  stay separate**, same as `Product`. Both must pass. A hidden plan 404s
  rather than 403s, on read *and* on subscribe — hiding it in the list
  while leaving the write path open is the usual half-fix.
- **`meal-brackets.ts` never reads the clock.** Every function takes `now`
  or a start date, so a Server Component can compute a window once and ship
  it as text (the M12 React #418 lesson). `bracketStart` is a label
  (`"12:30"` = 12:30–13:00), not an instant.
- **Dated menus (M37): `MealPlanDayMenu` is the promise, `weeklyMenu` the
  rotation.** A date's menu — and the buyer's skip of it — locks at
  `PlatformSettings.menuLockTime` IST **the evening before**
  (`meals/menu-lock.ts`, pure, takes `now`; lock state is computed on
  read, never stored, no scheduler). Past the lock only the audited admin
  override (`PUT /admin/catalog/meal-plans/:id/menus/:date`) may change
  it, and it still notifies — the lock stops *silent* changes, not being
  told. A *change* to a set date messages the subscribers scheduled for
  it (`meals` category); a first-time set messages nobody. A 7-line
  `weeklyMenu` reads Monday→Sunday as the per-date fallback; any other
  count opts out — never invent weekday anchoring the data doesn't have.
  A pause leaves locked rows `scheduled` (the kitchen already planned
  them; they arrive). A blackout added after subscribe now cascades:
  affected deliveries go `unavailable` with the reason, the meal moves to
  the end of the cycle (owed, not lost), and the subscriber is told.
- **Absence is not closure**, carried over from M16: no stated
  `workingDays` means open every day, and no `prepTimeMins` means the
  90-minute default, never zero.

## Subcategories and multi-shelf listings (M58)

`Category.parentId` (one level, self-relation) + `ProductCategory` (a
listing sits on several shelves). Seeded trees: **Shop by recipient** on
the gifts side, **Shop by cuisine** and **Shop by meal** on the food side
(`prisma/seed-subcategories.ts` — additive, idempotent, never overwrites).
The client's own shelf lists for the two browse pages live in
`prisma/seed-client-categories.ts`, same contract — it creates only the
names that are not already in the tree anywhere (top-level *or* as
somebody's child), so a list that repeats a live shelf never mints a
second one. "Gifts Under ₹999" is deliberately absent: a price band is
the price filter's job, and a hand-tagged shelf goes stale the moment a
maker edits a price.

- **One level deep, enforced from both ends.** A category under a
  subcategory is refused, and a category that *has* children cannot become
  one. Arbitrary nesting reads as more general and produces a tree nobody
  can browse and a breadcrumb nobody can render.
- **A parent is browsable and matches its children.** "Shop by meal" with
  nothing filed directly under it would otherwise render empty for
  everybody who clicks it, which reads as a broken site.
- **`ProductCategory` carries the complete set, primary included.** That
  is what makes "everything in this category" one query instead of an `OR`
  across two places — the shape that eventually disagrees with itself.
  `Product.categoryId` stays required and *primary*: the breadcrumb, the
  canonical URL, and what every pre-M58 reader already uses. The two are
  kept in step by `SellerListingsService`, the one owner of product writes
  (M44). `mapProduct` is the single place the primary is taken back *out*,
  so the editor's "also show it under" box never offers it twice.
- **Adding a shelf re-queues the listing; re-saving the same set does
  not.** The M22 rule: re-queueing nothing makes approval a formality you
  pass by listing something innocuous, and getting approved under
  "Pickles" then quietly adding "For Kids" is exactly that move. Compared
  as sets, so a re-order is not an edit.
- **An admin is the only writer, and there is now a route for it** —
  `POST/PATCH /admin/collections/categories`, the panel's "+" button.
  `server/test/unit/category-admin-only.spec.ts` fails the build if a
  `prisma.category.create` appears outside `src/admin/`; it deliberately
  does not match `productCategory`, which is the seller-side join every
  listing writes. Same shape and same reasoning as occasions (M43).
- **A HomeKrafter asks, and the ask carries a parent.** `parentForSuggestion`
  reads it off the shelf they already picked — a sibling of the child they
  chose, or the group itself. A childless top-level shelf yields `null`
  rather than being promoted to a parent on a guess; that is a structural
  decision an admin makes on the approve form.
- **A rename never re-derives the slug.** It is in every browse URL
  anybody has shared and everything Google has indexed.
- **A subcategory always follows its parent's `group`.** "For Her" under a
  food shelf is not something anybody meant, and the header's food/gifts
  split would render it on the wrong side.
- **Uniqueness is scoped to the parent**, so "Sweets" under two different
  groups are two shelves — and a duplicate is a **409 naming the existing
  row**, never a silent hand-back (M43).

## What a shelf asks is data (G1, 2026-09-16)

`docs/GIFTING-REWORK.md` §3–§4, and `docs/DATA-MODEL.md` has the shapes.
Four tables — `AttributeDefinition` (the question) → `AttributeOption` (an
allowed answer) → `CategoryAttribute` (which shelf asks it, how strongly) →
`ProductAttributeValue` (one listing's answer) — plus five new `Category`
columns (`icon`, `description`, `synonyms`, `archivedAt`, `mergedIntoId`).

It replaces `client/lib/sell/listing-families.ts`, a hardcoded slug map that
had **already drifted from the database**: `handmade-jewellery`,
`candles-home`, `self-care`, `personalised-gifts` and `home-decor-2` were in
no family, so thirty live bangle listings were asked the generic question
set — and the server knew nothing of families at all, so it could not refuse
a wrong answer. Rules that are easy to undo by accident:

- **Rows, never a JSONB column.** A facet count is a `GROUP BY optionId`, a
  label can be renamed without rewriting every listing that chose it, and
  "did this edit change something material" is a set comparison — the shape
  `ProductCategory` already uses. M15's rule holds: counts are computed
  from rows, **never incremented**.
- **The server is the authority; the client mirrors it looser.** Same
  direction as the two identifier parsers. `validateAttributeValues`
  (pure, `catalog/attribute-values.ts`) refuses a missing `required` answer
  or an unknown option with one sentence per field, and an answer to a
  question the shelf does **not** ask is **dropped rather than refused** —
  moving a listing from Candles to Home Décor must not meet a wall of
  errors about burn time.
- **Absence is not an answer**, again. No row for "metal" matches *no*
  metal filter and never reads as "none of them". A facet is offered only
  once **half** the listings in view have answered it, and the sheet says
  how many have not — a buyer cannot otherwise tell "none match" from
  "nobody was asked".
- **`trustSensitive` is never prefilled by a machine** (§8.2) — allergens,
  nickel-free, vegan, age suitability, small parts, shelf life, 925 silver.
  A wrong guess there is the platform making a safety claim on a maker's
  behalf, not a tidy-up somebody corrects later. It rides on the schema
  response so the form can mark it; a flag the client cannot see is a rule
  the client cannot honour.
- **`material` is M22's material change**, per attribute: editing that
  answer re-queues a live listing, and a colour swatch must not.
- **A child inherits its parent's questions and may override them**
  (`inheritedSpecs`), so the global questions (recipient, craft, colour)
  hang off the department and dropping one drops it everywhere under it.
- **Admin-only**, pinned by `test/unit/attribute-admin-only.spec.ts` —
  the third of these scans after categories (M58) and occasions (M43), for
  the same reason one layer down: a seller who could add a question would
  be writing the form every other maker on that shelf fills in.
  `ProductAttributeValue` is deliberately exempt; that is the maker
  answering. The screens are `/admin/catalog/attributes` (the question set)
  and `/admin/catalog/categories` (a shelf's description, synonyms, icon,
  and its retire/merge decisions), and the point of them is that **adding a
  question needs no deploy**.
- **A shelf is archived or merged, never deleted.** `archivedAt` retires
  one while every link, breadcrumb and order pointing at it keeps
  resolving (this is how M58's recipient shelves stop being categories once
  recipient is a facet); `mergedIntoId` folds the live "Home Décor"/"Home
  Decor" pair into one and 301s the old slug. A merge **never re-queues**
  the listings it moves — an admin tidying our own duplicate must not take
  a live catalogue off sale (M44).
- **Nothing is re-filed automatically** (§3.5). `/admin/catalog/recategorise`
  proposes and a person approves each row — there is deliberately no "move
  them all" button. Every row carries **the words it matched**, and the
  listings the rule could not place get their own filter rather than being
  dropped. `src/admin/recategorise.ts` is the pure matcher, shared with
  `prisma/propose-recategorisation.ts` (read-only, prints the same set as a
  CSV) so the offline review and the screen cannot drift. The M36 rule: a
  guess written onto a real storefront looks authoritative, and "a script
  did it" is not something a maker can argue with.
- **The seeds adopt, they do not rename.** `seed-gift-taxonomy.ts` files
  the new subcategories under the live shelf a department replaces
  (`formerly`) rather than minting a twin beside it, and only ever fills a
  blank `description`/`synonyms`. The rename is the data pass's job.

## Icons (G3, 2026-09-16) — a committed catalogue, and a picked id

`lib/icons/registry.ts` is the vocabulary; `scripts/build-icons.mjs` writes
`lib/icons/icon-bodies.generated.ts`; `components/ui/Icon.tsx` draws it.

- **Nothing is fetched, at build time or at request time.** The bodies are
  committed (the `build-chef-avatars.mjs` stance) and the
  `@iconify-json/*` packages are devDependencies that never reach a
  browser. **Don't reach for `@iconify/react`** — it asks
  `api.iconify.design` for icon data at runtime, which is a third-party
  host on the request path, and it is a client component that renders an
  empty span until it mounts. `unplugin-icons` wants webpack; this app
  builds with Turbopack.
- **Two vocabularies, one per level, never in the same row.** `craft:*`
  are the hand-drawn two-tone marks in `CraftIcon.tsx` and are for
  **department tiles** — at 40px a UI-chrome line icon reads as a button
  rather than an offer, and they are the only marks that exist for Diwali
  and Rakhi. Everything else is monoline `lucide`/`lucide-lab`/`hugeicons`
  for **chips, filter rows and attribute options**.
- **`Category.icon` is a stored id an admin picked, never derived from a
  slug.** A slug→icon map in code covers only the shelves that existed the
  day somebody wrote it, which is how seventeen tiles ended up on one
  basket emoji. The picker is on `/admin/catalog/categories`, and it is a
  list rather than a text box because a mistyped id **falls back silently**
  and looks like a shelf nobody got round to.
- **An unknown or empty id draws the wrapped gift.** `Category.icon` is
  admin input; a typo is a normal state and an empty box is not an error.
- **`icon-registry.spec.ts` fails the build** when the registry and the
  generated file disagree *in either direction*, when a `craft:` id has no
  art, and on a body carrying `<script`, `href`, `xlink:`, an `on*=`
  handler or a hardcoded hex. `Icon` writes bodies through
  `dangerouslySetInnerHTML`, which is safe only while that input is a
  committed build-time constant — an upstream set that started shipping a
  remote reference would otherwise arrive on the next `npm update`.
- **Emoji are gone from the browse pages.** `lib/category-emoji.ts` is
  deleted. An emoji renders differently on every OS.
- **A category draws its mark, never a photograph** (owner, 2026-09-16 —
  this reverses G3 §5.1.3, which faced each department tile with a real
  listing's photo). One listing standing in for a whole shelf goes stale
  the moment it sells, and a shelf whose listings carry no picture fell
  through to a hatch beside neighbours that had one. `CategoryTile`,
  `QuickFilterChips` and `DepartmentTiles` all draw `<Icon>`.
- **`mapCategory` must return `icon`.** It did not until 2026-09-16, so
  every chip and tile fell back to the wrapped gift however carefully an
  admin had chosen one — a column with no reader, which is the same bug as
  a column with no writer (that mapper's own `group` field carries the
  identical note from M20). `prisma/seed-category-icons.ts` gives the
  known shelves a starting mark: additive, idempotent, only ever fills a
  NULL, never overwrites a choice — the `seed-avatars.ts` contract.

## A gift is not a kitchen (2026-09-16)

`lib/product/delivery-copy.ts` decides what the product page says about
getting something to somebody, and it **branches on `kind` before
`shippingScope`**.

- A crocheted soft toy was described as "Tricity delivery in 2–4 hours",
  "Fresh batch prepared daily" and "Kitchen delivers within 15 km",
  because the panel read `shippingScope` alone — and `local` is what
  **every craft listed before the 2026-09-15 "a gift is always national"
  rule still carries**. So this was most of the gifts catalogue.
- **A craft posts, full stop.** `isPosted` is `kind === 'craft' ||
  shippingScope === 'national'`; only food is ever bound to the tricity,
  and only food gets a kitchen's language.
- **A gift's `prepTimeMins` counts days, not minutes.** Rendering it as
  "(10080 mins notice)" was the other half of the same bug; the gift side
  reads `lib/gift/fact-line.ts` instead, which says nothing at all when
  the maker answered nothing.
- This is M51's rule met from the other side: there a `kind` branch
  invented a trust claim, here the *absence* of one invented a delivery
  claim. Both are the platform speaking for a maker.

**Both availability switches, on every buyer surface.** `GET
/vendors/:slug/products` filtered on `PUBLICLY_LISTED` only, so a listing
the HomeKrafter had paused disappeared from `/gifts` and `/shop` and
stayed on their own storefront, openable and addable to a basket. The
rule has always been that a buyer needs both `moderationStatus` **and**
`isAvailable` to pass; a new query answering a buyer owes both.

**Browse spreads the makers** (`lib/gift-sort.ts#spreadByMaker`). A
round-robin over the ranked list under the default sort, so no one
storefront owns the first screenful. Deliberately **not** a shuffle: that
would disagree between the server render and the browser (React #418),
repeat a listing across pages, and show a shared link something else.
Ranking still decides which of a maker's gifts leads.

**Featured leads, and is never spread (2026-09-19).** The default `/gifts`
order is the admin's featured listings first (`featuredRank` ascending,
unranked last — `lib/featured-order.ts`), **pinned before `spreadByMaker`**,
then the maker-spread remainder, then sold-out. **`spreadByMaker` must never
be handed the featured half**: a round-robin deals them out one per maker and
scatters the running order an admin chose. Explicit price/nearest sorts
ignore featured — that is the buyer's question, not the page's.

## Diet marks and the pre-order badge (2026-09-05)

Two owner asks, and both turned on the same rule: **absence is not an
answer.**

- **`DietaryTag` gained `non_vegetarian` and `contains_egg`, because
  absence of `vegetarian` never meant non-veg.** A candle carries no
  dietary tags; so does a curry whose cook left the question blank. Read
  the mark through **`client/lib/diet.ts#dietOf`** and nowhere else — it
  answers `undefined` for a listing nobody asked, so no mark is drawn and
  it matches **neither** browse filter. Never
  `!dietary.includes("vegetarian") → non-veg`, which is the shortcut that
  function exists to stop. The asymmetry is the design: a wrong green
  mark means somebody eats something they would not have, a wrong red one
  is merely unhelpful — so contradictory data resolves to **non-veg**.
  **Egg is not a third mark** (FSSAI's scheme has two, and whether egg is
  vegetarian is answered differently by different people); it is a
  filterable fact that leaves the mark where the maker left it. **Nothing
  is backfilled** — a pre-2026-09-05 row reads as "we never asked", and
  the listing form closes the gap one listing at a time (the M36 pincode
  shape). The veg/non-veg pair is **exclusive in the form and not on the
  column**: one `dietary` array, one server contract, one browse OR.
- **`Product.prepTimeMins` is per-listing, and the badge reads it and
  nothing else.** The owner's rule was "prep time over 30 minutes gives a
  Pre-order tag"; `VendorProfile.prepTimeMins` is the *kitchen's* default
  and falls back to the platform's 90 minutes when unstated, so reading
  the badge through it would have stamped it on essentially every food
  listing — a badge every card carries is decoration. A kitchen answering
  "90 minutes" is describing a thali; its celebration cake needs two days.
  So `lib/pre-order.ts#isPreOrder` reads the listing's own figure,
  **never falls back to the vendor**, and a listing nobody asked gets no
  badge. NULL/blank is "not stated", **never 0** — `parsePrepTime` returns
  `undefined` for both, the same lesson as `parseStock`, where a blank
  becoming 0 took sixteen live listings off sale. The threshold is one
  exported constant. Editing it **does not re-queue** a listing (M22: a
  material change is name, description, category or photo, not a
  schedule). The kitchen's own figure still drives the scheduler,
  untouched.

## Courier despatch (M57) — a rider, and what a webhook may not do

`Consignment` (one kitchen's lines of one order, to one address) +
`ConsignmentEvent`. Shadowfax's **marketplace seller-pickup** model: a
rider collects from the HomeKrafter's own kitchen. Booked when the
kitchen marks an order **packed** — that is when a parcel exists.

- **A courier carries gifts and never food (2026-09-06, owner), and since
  D10 not quite every gift.** `courier-eligibility.ts` is still the one
  place that decides. The base predicate is `Product.kind === 'craft'` —
  the same one `/gifts` browses on, so what a buyer sees under "Handcrafted
  Gifts" is very nearly exactly what a rider collects. **The exception is
  edible gifts (2026-09-16, owner D10):** chocolates stayed on the gifts
  side rather than moving to `food`, which would have taken fourteen live
  listings off sale while `foodOrdersOpen` is off — so a craft row can now
  be something that melts in a van. A listing filed under **Chocolates &
  Edible Gifts** (the department slug, matched through `ProductCategory` so
  a subcategory counts) travels **only when its maker has set
  `heatSafePacked`**; the default `false` keeps it on local delivery, which
  is the safe direction — the cost of being wrong the other way is a bag of
  liquid chocolate arriving as a gift and a refund a home maker pays.
  `NON_COURIER_LINE` gained the matching clause, so an order holding an
  unclaimed edible gift is one a courier callback may not drive forward
  (the mixed-basket rule, arriving by a second route). Pinned by
  `test/unit/courier-edible-gifts.spec.ts`. It is deliberately **not** `shippingScope`, which
  answers how far a listing may travel and would pull in a jar of pickle
  marked `national`; nor `Vendor.type` or `specialties`, which are
  discovery tags that must never decide anything (M12). The food half is
  bit-for-bit its pre-M57 self: no `Consignment`, the kitchen marks
  packed/shipped/delivered itself. Narrowing this to long deliveries only
  is `&& shippingScope === national` **in that file and nowhere else**.
- **A mixed basket is the case to hold in your head, and it is one rule
  read from both ends.** A candle and a curry from one kitchen books a
  parcel for the candle alone. So (a) `reconcileOrderStatus` refuses to
  drive `Order.status` while any line is uncarried — a rider delivering
  the candle must not stamp `deliveredAt`, start the buyer's seven-day
  return window and set every kitchen's payout basis on food still in an
  oven — and (b) `hasParcelInFlight` therefore returns **false** on such
  an order, so the HomeKrafter can still close it by hand. Change one
  without the other and a real order is stuck until an admin overrides.
  Pinned by `shipping-gifts-only.e2e-spec.ts`.
- **`SHADOWFAX_ENABLED` is off by default and the module is dormant
  without it.** Booking a rider costs money, and every kitchen that hands
  its own parcels over must keep working untouched.
  `server/scripts/verify-shadowfax.mjs` proves an account works — host,
  token, tricity `seller_pickup` coverage, and with `--book` a real
  create/track/cancel round trip — without finding out on a live order.
- **A carrier callback may move a parcel forward and nothing else.**
  Shadowfax does **not** sign callback bodies — there is no HMAC, unlike
  Razorpay, only an `Authorization` value we chose and gave them
  (constant-time compared; an unset secret refuses everything rather than
  accepting everything). So it is the weakest input the server takes, and
  it may drive only `shipped` and `delivered`. Cancelled, returned and
  lost are recorded on the consignment and left for an admin, because
  each of those moves money and the loss lands on a home cook (M15).
- **Two channels, one path.** The push callback and the `bulk_track` poll
  both feed `ShippingService.ingest`; whichever sees an event first
  records it and the other loses the unique insert. Push only fires once
  its URL is registered in **Shadowfax's client portal**, which no code
  here can do — so `SHADOWFAX_POLL_SECONDS` is the whole auto-update
  until somebody does that, and the safety net afterwards.
- **The weakest parcel decides the order**, and only on an order the
  courier carries all of (above). `shipped` when every parcel
  has left, `delivered` when every parcel has arrived — never the first.
  `delivered` stamps `deliveredAt`, which starts the return window and is
  every kitchen's payout basis (M15/M37).
- **Booking never blocks the order.** A carrier that is down, a missing
  pickup address or an unserviceable pincode records a `failed`
  consignment with the reason and the kitchen's "packed" still succeeds.
  The despatch queue (`/admin/shipping`) is where a person fixes it.
- **Never trust the callback body's `order_id`** — resolve on
  `awb_number` against our own row (the Razorpay lesson). And never
  `String()` a callback field: an object becomes `"[object Object]"`, a
  real-looking string an operator then reads as the carrier's own words.
- **A terminal parcel is frozen.** A carrier event stamped *after* a
  delivery is legitimately "newest" and rewrote the row to
  `status=delivered, courierStatus=ofd` until `ingest` started refusing
  it. Measured, not hypothetical.
- **Carrier timestamps are IST and zoneless on the callback, ISO-`Z` on
  the tracking API.** `new Date("…T16:20:00")` parses in the *server's*
  zone — this dev box is Asia/Kolkata, the VPS is Etc/UTC, a 5h30m skew
  on every `deliveredAt`. `parseCarrierTimestamp` pins +05:30 and honours
  an explicit zone.
- **Serviceability is advisory, never a booking gate.** Measured on
  staging: `customer_delivery` calls `999999` serviceable, and
  `seller_pickup` omits Chandigarh `160022` — reading absence as refusal
  (the documented contract) refuses every real booking we have. The
  carrier's own **booking** call is the authority, and it refuses with
  **HTTP 200** + `{"message":"Failure","errors":"…"}`, so the presence of
  an AWB is the check, not `res.ok`.
- **The pickup address never lands on `Consignment` and never leaves in a
  response.** It is read from `VendorProfile.pickup*` at booking time and
  put in the carrier request only — a home cook's home address (M36b).

## Location & availability (M12) — read before touching catalog or portal

- **Location is never a gate.** No coords → the API returns the *full*
  catalogue, and the UI says so. The browser prompt has a manual tricity
  area picker behind it and a first-class "skip". Most people decline a
  location prompt; a visitor who declines must still be able to shop.
- **Two copies of the area table** (`client/lib/geo.ts`,
  `server/src/common/geo.ts`) because client/ and server/ are separate
  packages. They MUST stay identical — a kitchen's coords come from the
  server's table at approval, a buyer's from the client's; drift silently
  mis-sorts distance. **Do not delete these in favour of pincodes (M36):**
  the 21 curated coordinates are hand-checked and beat the pincode table
  by 1–5 km inside the launch city, where almost every live kitchen is.

## Supply is national, delivery is not (M36) — read before touching location

`SellerApplication.area` was a closed list of 21 tricity areas plus the
literal `'other'`, and **`'other'` could not be approved**. A home cook in
Faridabad was accepted by the public form, filed as a waitlist entry, and
no screen in the product could move them off it — the endpoint to do it
(`PATCH /admin/sellers/applications/:id/area`, M19) existed and nothing in
the browser ever called it. The form now asks one question, a **pincode**,
and every valid Indian pincode is approvable.

- **A pincode is an identity, not a coordinate.** `server/src/common/
  pincodes.json` (19,238 rows, GeoNames) is authoritative for **district
  and state**. Its **centroid is trustworthy for only 44% of pincodes** —
  the median pincode's post offices are 12.4 km apart, 134109 lands ~11 km
  from Panchkula Sector 8, and 160055 spans Mohali *and* Rupnagar. Never
  write it straight onto `Vendor.lat`/`lng`: that column decides which
  buyers can see a kitchen at all, so a 12 km error hides a real storefront
  from its own neighbourhood. Approval seeds it and flags
  `placement` when it is approximate; an admin corrects it via
  `PATCH /admin/sellers/:id/coords`, **and since 2026-08-18 the kitchen
  can pin itself** — `PATCH /seller/profile/coords` takes a GPS fix from
  the person standing in the kitchen (a "Use my current location" button
  on `/seller/profile`). That reverses M36's "no seller-facing coords
  write" on the owner's decision; what it protected stays closed by
  three guardrails: the pin must land inside the kitchen's own pincode
  (centroid + `spreadKm` + 10 km; pre-M36 rows: 25 km of the curated
  area, anchored to the *stated* place so moves can't accumulate), it
  clears `addressVerified` (the M36c rule — admin re-verifies), and it
  is audited (`vendor.set_coords_self`). `Vendor.pinConfirmedAt` records
  that a person (kitchen or admin) vouched for the pin; NULL means
  "still the approval seed", and the profile completion meter names that
  as a gap. Buyers are untouched either way — `mapVendor` rounds every
  public payload to ~1.1 km whoever set the pin. `spreadKm` is the
  honesty field — ask it rather than assuming.
- **`servicedPincodePrefixes` gates buyers, never supply.** It selects
  **copy, not visibility** (the "location is never a gate" rule above still
  holds — an empty page can't be told apart from a broken site, by the
  visitor or by us). It must never gate an application, an approval, or a
  HomeKrafter's portal; the moment it does, the waitlist is back under a
  new name. It **fails open**: an empty or missing value means no gate.
- **The pincode table is server-only.** 1.8 MB, never shipped to the
  browser — that is also what stops it becoming a third mirrored copy of
  the `geo.ts` hazard. `client/lib/pincode.ts` checks **shape only** and is
  deliberately **looser** than the server, same direction and same reason
  as the two identifier parsers (M17).
- **GeoNames is CC-BY 4.0.** The footer credit linking to geonames.org is
  a **licence condition**, not a courtesy. Remove the table and remove the
  credit together; keep the table and the credit is not optional.
- **A HomeKrafter edits their own profile, tags and address (M36c).**
  Three separate write paths, and they must stay separate: `PATCH
  /seller/profile` (story, hours, policies, **and the pickup address**),
  `PATCH /seller/specialties` (the M33 tag replacement), and nothing at
  all for verification — that is still admin-only. **Changing any pickup
  line clears `addressVerified`**, exactly as changing `fssaiNumber`
  clears `fssaiVerified`: a badge that survives an edit to the thing it
  verifies is a badge the seller set themselves. It clears *only* that
  flag, not the shared `verifiedAt`/`verificationNote`, which belong to
  the identity and licence checks too. Pinned by
  `server/test/unit/seller-profile-address.spec.ts`.
- **A HomeKrafter renames their own storefront (M60), and a rename is not
  a re-registration.** `name` on `PATCH /seller/storefront` writes
  `Vendor.name` **and** `Seller.displayName` in one transaction and
  **never re-derives `slug`** — it is in every shared and indexed
  storefront URL (the M58 category rule). **Duplicate names are allowed
  on purpose**: two real kitchens can be "Home Bakes", and the accounts
  are told apart by phone and email, which are unique — don't add a
  uniqueness check. The shape is still `checkBusinessName`, the `/sell`
  function, because production already holds a storefront named after
  somebody's email address (M32). **There are no branches**: one
  HomeKrafter is one storefront with one pickup address, since a second
  location would be a second `Vendor` and split one kitchen's reviews,
  followers and payouts in two (the M33 rule). Pinned by
  `server/test/unit/seller-storefront-name.spec.ts`.
- **The pickup address is private, and that promise is enforced (M36b;
  a third surface since R2).** `/sell` asks for the address a rider
  collects from — a home cook's **home address** — and says on the form
  that buyers never see it. `VendorProfile.pickup*` is readable on
  exactly **three** surfaces: the admin verification panel (which owns
  `addressVerified`, so it has to show the address it is verifying), the
  HomeKrafter's own `/seller/profile`, and — since R2, and narrower than
  either — **Homekrafted's own fleet rider, only for a job they hold
  `accepted`/`at_pickup`** (`docs/RIDER-APP.md`'s Rider fleet section;
  `rider-jobs.mapper.ts#mapActiveJobForRider`, gated by the job's own
  `status`, pinned by `server/test/unit/rider-address-privacy.spec.ts`).
  The buyer gets `Vendor.location`, a coarse area label, and nothing
  more. `server/test/unit/vendor-privacy.spec.ts`
  fails the build if `src/catalog`'s public region reads those columns —
  it scans `vendor-profile.service.ts` **by region**, because that file
  holds both `publicProfile` and the seller-only `ownProfile`. Never
  merge the address into `Vendor.location`, and never add it to
  `PublicVendorProfile`. This is the same exposure M25's EXIF strip
  exists to prevent, except typed in directly rather than hidden in a
  photo.
- **An address is also a pair of coordinates, so `mapVendor` rounds them
  (M36).** Withholding the address columns is only half the promise: the
  public vendor payload carries `lat`/`lng`, and at four decimals that is
  the front door to ~11 m. It was harmless while every vendor sat on one
  of 21 curated *area* centroids; M36 seeds the column from a pincode and
  adds `PATCH /admin/sellers/:id/coords`, whose approval banner tells the
  operator to "set the exact spot" — so the leak arrives the first time an
  admin does what the product asks. `mapVendor` now rounds to
  `PUBLIC_COORD_DP` (2dp, ~1.1 km — the granularity of "Sector 35,
  Chandigarh") **by default**, and the exact pin needs an explicit
  `{ preciseLocation: true }`. Two callers pass it: the admin approve
  response (which has to correct the pin) and `/seller/storefront` (a
  HomeKrafter reading their own record). **The default is the safe one on
  purpose** — a new call site added by somebody who never read this gets
  the rounded value. The column keeps full precision; distance filtering
  runs server-side against it, and nothing on the client computes a
  distance from the response.
- **Nothing is backfilled.** Pre-M36 rows keep their `area` and approve
  exactly as before; their `pincode` is NULL, which correctly reads as
  "they signed up before we asked". Guessing a pincode from a curated area
  would write a wrong one onto a real storefront and look authoritative.
- **Server Components can't read `localStorage`.** `/shop` and `/snacks`
  read the `hk_loc` cookie via `getBuyerCoords()`. Any new server-rendered
  listing page must do the same or it will silently ignore the filter.
- **Anything keyed on the current time must be client-only.** The schedule
  derives from `new Date()`; computing it during SSR caused React #418
  (server and browser disagree on "Today"). Build in an effect after mount
  behind a stable placeholder.
- **Two different "is this visible" switches, don't merge them:**
  `Product.isAvailable`/`Snack.available` is the HomeKrafter's "am I making
  this today"; `moderationStatus` is the admin's. Buyers need both to pass.

## Catalogue review gate (M22) — a listing is checked before it is public

`ProductModerationStatus` is `pending | active | rejected | hidden |
flagged`, and **`pending` is the default** on `Product`, `MealPlan` and
`Snack`. Pre-M22 rows stay `active`: an approval gate applied retroactively
would delist a live catalogue and take every kitchen's income with it.

- **An admin can list a product, and it does not go in the queue (M44).**
  `POST /admin/catalog/products` defaults to the platform's own
  **Homekrafted** vendor (`vd8`, resolved by slug) and takes a
  HomeKrafter's `vendorId` to list *on their behalf* — their storefront,
  their reviews, their payout. That second case is the point: Swiggy does
  not make restaurants type their menus, and a home cook who cannot face
  the form is the normal case here. Two rules ride on
  `ListingWriteOptions` in `SellerListingsService`, which stays the one
  owner of every product write: an admin-created listing goes straight to
  `active` with that admin in `moderatedById` (queueing it would queue a
  listing for its own author), and an **admin edit never re-queues** (an
  operator fixing a typo must not take a live listing off sale). Neither
  applies to `actor: 'seller'`, which is the default and must stay it.
- **Filter on `PUBLICLY_LISTED` (`server/src/catalog/moderation.ts`), never
  on `{ not: 'hidden' }`.** Every public query was a denylist before M22,
  which was equivalent only while `hidden` was the one bad state. A
  denylist now *publishes unreviewed listings* — and looks like it works
  while doing it. Same rule client-side: `=== "active"`, not `!== "hidden"`.
- **Three different questions, three helpers.** `isPubliclyListed` (browse),
  `isDirectlyResolvable` (a direct link — `hidden`/`flagged` still resolve
  because carts and orders already reference them; `pending`/`rejected`
  404, or knowing a slug is a preview), `isPurchasable` (strictest —
  an existing order renders, nothing new may be bought).
- **A refusal requires a reason.** `reject`/`hide`/`takedown`/`flag` 400
  without one, it is stored on `moderationNote`, and it reaches the
  HomeKrafter **verbatim** on every channel their `account` preferences
  allow. Never paraphrase it in the notification layer — that sentence is
  the only thing telling them what to change. Category is `account`, not
  `promo` (see M18: a promo block is per-sender and costs every future
  order update).
- **An edit re-queues only on a material change** — name, description,
  category, photo (and `weeklyMenu` on a plan). Not price, stock or tags.
  Re-queueing everything makes editing something a kitchen avoids;
  re-queueing nothing makes approval a one-time formality you list
  something innocuous to pass. A `rejected` listing re-queues on **any**
  edit — that is the route back. A `pending` one keeps its `submittedAt`,
  so saving repeatedly is not a way to jump the queue.
- **`feature`/`unfeature` are merchandising, not moderation** — they must
  not touch `moderationNote`/`moderatedAt`, or the reason a listing was
  flagged is erased by putting it on the home page.
- **Merchandising is an admin's call (2026-09-19)** — the badges and the
  featured order, and both are easy to hand back to a maker by accident.
  **Badges (`Product.tags`)** are written only when `actor === 'admin'`
  (`server/src/seller/listing-tags.ts`); a HomeKrafter's `tags` is **ignored,
  not refused** — the DTO keeps the field (`forbidNonWhitelisted` would 400
  every shipped client), a create stores `[]`, and an update leaves an
  admin's badge untouched so a price edit cannot wipe it. Pinned by
  `test/unit/product-tags-admin-only.spec.ts` and
  `featured-merchandising.e2e-spec.ts`. **`featured` + `featuredRank`** are
  admin merchandising and **never a seller DTO field** (that spec asserts
  nothing under `src/seller/` names either). `PUT /admin/catalog/featured` is
  a **full replacement** — array order is the rank, anything unlisted is
  unfeatured with its rank cleared, audited `catalog.featured_set`;
  `unfeature` clears the rank and `feature` leaves it (NULL = featured but
  unranked, after every ranked one).
- **Whoever touches browse ordering:** the default order lives in
  `server/src/catalog/browse-order.ts` (`DEFAULT_BROWSE_ORDER` +
  `compareDefaultBrowse`) — `featured DESC, featuredRank ASC NULLS LAST,
  rating DESC, reviewCount DESC, id` — and **must change together with
  `Product_default_browse_featured_idx` and `products-browse.e2e-spec.ts`**.
  The SQL fast path, the phase-one candidate read and the in-memory
  comparator are that one constant; an index whose scan is by rating cannot
  serve an order that leads with `featured`, and losing it puts the default
  browse back on the sequential scan the k6 run measured at p95 2.06 s.
- **Seeds must set `moderationStatus: 'active'` explicitly.** They relied
  on the old default; without it the whole demo catalogue seeds invisible
  and every browse page, screenshot and fixture comes up empty with nothing
  obviously broken.

## Docs upkeep — do this as part of the work, not after

Features pile up and these rot fast. When a change lands, update in the
same commit:

| Changed | Update |
|---|---|
| Domain model / roles / channel rules | `CLAUDE.md` (this file) + `docs/DATA-MODEL.md` |
| Any endpoint added/changed/removed | `docs/API.md` |
| Anything a tester can see or click | `docs/TESTING.md` |
| Env vars, services, deploy steps, rate limits | `docs/DEPLOY.md` |
| A gap you fixed that the audit listed | mark it ✅ in `docs/PRODUCTION-AUDIT.md` |
| A milestone's worth of work | `CHANGELOG.md` (one entry per milestone) |

Rules of thumb: if a doc now says something **untrue**, that's a bug —
fix it in the same change, don't leave a contradiction next to the new
text. If you removed a concept (a role, a flag, an endpoint), grep for its
name across `docs/` and `CLAUDE.md` before you finish. Keep this file
compact: it is loaded into every session, so prefer replacing stale
paragraphs over appending new ones.

## The portal kit (2026-09-04) — every `/seller/*` and `/admin/*` screen

`components/portal/` is the one set of form and list primitives for both
portals, and `lib/portal/dirty.ts` the one dirty check. It exists
because thirteen screens each carried a private input recipe (11px mono
uppercase labels — mono is receipt type for counts and eyebrows, never a
form label; see `DESIGN.md`), chip rows claimed `role="tablist"` (an axe
critical: a tablist may only contain tabs), and forty-one places said
"Loading…". Rules that are easy to undo by accident:

- **A new portal screen composes the kit; it does not write an input.**
  `Field` wires `id`/`aria-describedby`/`aria-invalid` to the `Input`/
  `Select`/`TextArea` inside it by context; a bare `<input className=…>`
  in a portal component is the drift starting again.
- **A form is `FormSection`s with ids inside a `FormPage`, saved from a
  `SaveBar`.** Save is enabled by `isDirty(initial, current)` and the
  baseline is **reset after a successful save** (`setInitial(toForm(
  updated))`), or the bar stays lit for ever. `alwaysEnabled` is for
  create screens only. Section ids are what the nav scrolls to and what a
  validation error focuses, so they are stable strings, not indexes.
- **A list is `Toolbar` + `SegmentedFilter` + `Pager`.** `SegmentedFilter`
  is a `role="group"` of `aria-pressed` buttons — never `role="tablist"`
  on chips, and never `<Chip>` as a pager. A sub-nav of *links* is a
  `<nav>` with `aria-current="page"` (`CatalogTabs`, `CollectionsTabs`).
- **The default filter is the one with work in it** — Waiting, Pending,
  Needs a hand, Not booked — and **counts come from the server's
  summary**, never re-derived from the page in hand (that is the
  "increment a denormalised aggregate" pattern, and it read "0 waiting"
  the moment anybody filtered).
- **Outcomes are a `Notice`; waiting is `LoadingRows`.** Seller-side
  loading copy comes from `kitchenLoading("surface", MAKER_LOADING)`;
  the admin panel stays plain (M28). Danger notices are `role="alert"`,
  success ones `live`.
- **A failed read renders a `Notice` with Try again — never the empty
  state, and never a rethrow.** `if (!isForbidden(error)) throw error`
  inside a data-loading effect reaches no error boundary (an effect's
  rejection is not a render error), so the screen falls through to
  "nothing here yet" over real data. Keep `loadError` next to
  `unavailable`, bump a `reloadToken` to retry, and keep the two apart:
  `unavailable` is a 403 and means "not your module", `loadError` means
  "we could not tell".
- **No `window.prompt`/`window.confirm` in either portal.** A decision
  that needs a reason or a confirmation is an inline two-step in our own
  type, with the sentence saying what the button does *before* it —
  despatch call-off, category rename, quote-link withdrawal, order
  refund, status override are the shape to copy.
- **The admin sidebar's queue badges** (`AdminShell#queueCounts`) read the
  dashboard snapshot once and refresh on window focus **at most once a
  minute — true since 2026-09-19**; before it every focus fetched, because
  the last-poll time was `useState` read from a handler registered once and
  closed over `0`. It is now a **ref stamped when the poll starts** (a
  failing poll is not retried on every focus), the rule is
  `lib/portal/queue-poll.ts#shouldRefetchQueues`, and a hidden tab skips it.
  They are a courtesy, not the gate (M47), and they require `analytics`
  scope or no scopes; a sub-admin without it sees the groups and no numbers.
- **An ordered-list screen composes `lib/portal/reorder.ts`** (pure
  `moveItem`/`removeItem`/`appendItem`/`canAppend`, never mutating).
  `FeaturedClient` (`/admin/catalog/featured`) is the reference: buttons,
  not drag (operable from a keyboard and a screen reader as they stand),
  focus follows the row that moved, a polite live region says where it
  went, Save is `isDirty`-enabled and the baseline reset from the response.
- **Nav `aria-label`s stay `"HomeKrafter"` and `"Admin"`** —
  `e2e/tests/portal-nav.spec.ts` finds the strips by them.
- **User-facing labels changed with it:** Listings → **Products**, Menu →
  **Snacks menu**, Profile → **About you** (was "About your kitchen" until 2026-09-15 — the screen is for every maker), Storefront → **Shop
  page**, Payouts → **Earnings & payouts**. Routes and code names are
  unchanged (`/seller/listings`, `ListingsClient`), same reasoning as the
  HomeKrafter/seller split.

## How to add things

- **New domain field/entity:** edit the right file under `lib/types/`
  (`shared` / `wallet` / `marketplace` / `laundry` / `food`), export it
  from `lib/types/index.ts` (barrel already does `export *`), then add/
  update the corresponding mock data in `lib/data/` and a getter in
  `lib/api/`. This is the same shape that becomes the Prisma schema in M8
  — model it like a real column, not a UI convenience field.
- **New mock data:** add it in `lib/data/<area>.ts`, export from
  `lib/data/index.ts`, then expose it through an `async` function in
  `lib/api/<area>.ts` — components should only ever import from
  `@/lib/api`, never reach into `@/lib/data` directly (keeps the M8
  mock→real swap to one layer).
- **New component:** CSS Modules co-located with the `.tsx`
  (`Thing.tsx` + `Thing.module.css`), named export (not default), styles
  reference `var(--hk-...)` tokens. If it needs client interactivity
  (state, event handlers), split a server wrapper (data fetching via
  `lib/api`) from a `"use client"` component (interaction) the way
  `Header.tsx` → `HeaderClient.tsx` does — don't make an entire
  data-fetching tree client-side just because one button needs state.
- **A failed request is never an answer, and a credential is deleted only
  on one (2026-09-06).** `lib/auth/session-answer.ts` is the single place
  that decides: **401/403 are the server saying the session is over**;
  status 0 (no response at all), any 5xx, a timeout and anything that is
  not an `ApiError` are **not**, and the session survives them.
  `AuthContext`'s restore used a bare `catch` that ran `clearSession()`,
  so a browser smoke test measured a valid 874-byte token pair **deleted
  by one page load with the API unreachable** — every account screen said
  "You're signed out" to somebody who was not, and the network coming
  back could not heal it because the credential was gone. That is M39's
  rule one layer down and destructive rather than confusing. It fails
  toward keeping somebody signed in on purpose: that costs one retry, the
  other direction costs them their account, and for a HomeKrafter the
  door back needs SMS that is not wired. `sessionUnverified` is kept
  apart from `isSignedIn`, and a screen offers `retrySession`, never a
  sign-in form.
- **A failed read is a Notice with Try again — never the empty state, on
  the consumer side too.** The portal kit has said this since 2026-09-04;
  the shopper screens learned it one context at a time, and the count is
  now six (`CartContext`, `WishlistContext`, `WalletContext`, both order
  screens, the subscriptions list). The shape is always the same: a
  `.then()` with no rejection handler and `setReady(true)` inside it, so
  the screen either waits for ever or renders "your cart is empty" over a
  filled basket. Every store keeps `loadFailed` apart from empty, settles
  in a `.finally`, and never writes the zero value on failure — zero is a
  real balance and an empty cart is a real cart. **`e2e/smoke-a5.mjs` is
  what checks it**: it blocks the API at the browser and asserts each
  screen settles, names the right party, and does not show its empty
  state.
- **Anything that can fail:** read `docs/ERROR-HANDLING.md` — it is the
  project standard and it exists because a misconfigured nginx vhost
  locked real users out of their accounts while every dashboard stayed
  green. Four rules in short: the app is served from **one origin**
  (`www` 301s to the apex, guarded by `scripts/healthcheck.sh`); a
  rejected `fetch` is **classified, not guessed** at
  (`lib/api/unreachable.ts` asks whether our own origin still answers, so
  "you are offline" and "we are broken" stop being the same message);
  error copy **names the right party** — never tell somebody to check a
  connection that is working; and a browser-side failure is **beaconed to
  `/client-errors`**, a Next route on the page's own origin, because a
  report posted to the API would be blocked by the very fault it reports.
  Every 5xx also carries an 8-hex `reference`, in the body, the
  `X-Request-Id` header and the log line.
- **A `lib/api` mutation must never swallow its own refusal (M36).**
  Sixteen wrappers ended `catch { return undefined }`, which turns a
  rejected promise into a resolved one and makes every `catch` built on
  top of it unreachable. `approveSellerApplication` was one: the server
  refuses an approval on purpose in three cases, each carrying the
  sentence saying what to do next, and the admin screen's error banner,
  `aria-live` region and correct `catch` **never fired once** — Approve
  looked like a dead button for months. Two of the sixteen were
  `issueRefund` and `adjustWallet`. Reads may answer `undefined` for "no
  such thing"; a **write** that reports nothing has discarded the only
  explanation anybody was going to get. A wrapper that must absorb one
  specific outcome narrows the catch and rethrows the rest — see
  `adjustWallet`, which keeps its documented "insufficient balance is not
  an exception" contract by testing for a 402. Pinned by
  `client/lib/silent-failure.spec.ts`, which now covers `lib/api` itself.
- **`addItem` rejects, and "Added ✓" waits for it (2026-09-03).** The
  cart store was the one `lib/api`-shaped swallower the M36 rule above
  missed: `void addCartItem(...).then(...)`, no `catch`, so a refusal
  (signed-out, delisted, over stock) vanished while the button said
  "Added ✓" — and sixteen live listings sat at `stock: 0` because the
  long listing form turned a blank stock into 0 (now `parseStock`,
  blank = `DEFAULT_STOCK`, a typed 0 stays 0). Every add-to-cart surface
  awaits `addItem`, maps the rejection through `lib/cart/add-error.ts`,
  and says sold out up front (`lib/cart/purchasable-sku.ts` for a card's
  one-press "+"). While the cart holds anything, `components/cart/CartBar`
  (rendered by `ConsumerChrome`, hidden on `/cart` and `/checkout`) keeps
  it one press away on every shopper page; a page with its own docked
  bottom bar publishes its height as `--hk-dock-h` on the root so the
  two stack instead of overlap — `ProductPurchasePanel` is the one that
  does today.
- **New loading state or buyer-facing status label:** take the words from
  `lib/kitchen-copy.ts` (M28), don't write "Loading…". Three rules live
  there and each is a trap: **never pick a line randomly** (server and
  browser then disagree — React #418, the M12 lesson; `kitchenLoading()`
  hashes a stable surface key instead), **every order-stage label must be
  true of a candle as well as a curry** (one pipeline carries food and
  craft since M20, so "on the stove now" is wrong for half the
  catalogue), and **the admin panel stays plain** — an operator is there
  because something needs deciding, and whimsy over a queue holding
  somebody's income reads as not taking the job seriously. Both the
  determinism and the craft-safety are pinned in `kitchen-copy.spec.ts`.
- **New screen/route:** follow the route tree in the plan
  (`app/{shop,hamper,laundry,snacks,wallet,account/...}`). Reuse
  `ImageSlot` for every image, check `lib/channel.ts` before adding
  cart/checkout UI, use `formatCurrency`/`formatDate` from `lib/format`
  rather than ad hoc formatting.
- **A listing page's filters, sort and page number belong in the URL**
  (`lib/browse-params.ts`, used by `/shop` and `/gifts`). State that is
  only in React is lost the moment somebody opens a listing and presses
  Back, and a narrowed view that cannot be sent to anybody is half a
  browse page. Write it with **`router.replace`, debounced** — `push`
  makes every checkbox a history entry, and
  `window.history.replaceState` does not survive Back (the App Router
  restores its own `renderedSearch` and the query is gone before
  `popstate` fires). Parse defensively: it is a URL, so it comes from
  anybody. **Category is the one single-select scope; every other facet
  stays multi.** The codec keeps `BrowseParams.categories: string[]` because
  `mobile/` still writes `?category=a,b`; the web reads the first slug that
  resolves (`category-sections.ts#resolveCategorySelection`) and writes at
  most one (`categorySlugsForUrl`). A legacy `a,b` link opens on `a` and the
  first-run guard rewrites the URL; an unknown slug means All.
- **Browse machinery is shared (M56, rebuilt M59/M59b): `components/browse/`**
  — the two listing pages are **sidebarless**: a hero band (tinted
  full-bleed, italic terracotta accent word — gold never carries text;
  since M59c it also carries a `HeroBanner` — one committed photograph
  behind the copy under a wash that stays solid tint over the text
  column. **The M59c rotating featured row is gone (owner, 2026-09-05:
  "this area looks messy… reduce the number of elements").**
  `FeaturedKitchens`, `FeaturedPicks` and `useFeaturedRotation` were
  deleted, not parked: on `/shop` the strip sat directly above the
  kitchen grid it was a sample of, and on `/gifts` above the product
  grid. The hero now holds the breadcrumb, the title with its tagline on
  one baseline, one mono line of counts and the location control — and
  the copy column caps at 780px so the photograph is seen, not just
  present. The `KitchenCrossLinks` rail also left `/shop` (Meal plans
  is a nav tab; Snacks stays in the home strip and the drawer); it
  remains on `/snacks` and `/meal-plans`. Don't put a "featured" strip
  back on a page whose grid already shows the same objects.),
  then one floating control card holding `QuickFilterChips` (the category
  rail: a **single-select `radiogroup`** of icon tiles — `<Icon>` from
  `Category.icon`, never an emoji; `lib/category-emoji.ts` is deleted — with
  an **All** tile first. Selected is a **solid pine face with a `Check`
  badge**. There is **no dimmed+disabled zero-count tile**: an empty shelf is
  simply not rendered, and a selected empty one stays, so a shared link still
  shows where you are. **`/gifts` is the same contract over a two-level
  tree** (`DepartmentTiles`, single-select too): pressing a department
  *selects* it and reveals its subcategory row, and that row is **derived
  from the selection** — no `openDepartment` state — so a shared
  `/gifts?category=earrings` link reopens the right row; pressing a child
  *replaces* the department; the row's first chip "All {Dept}" is the parent
  selection and "All gifts" leaves the shelf. **A parent shelf matches its
  children** (`lib/category-sections.ts#expandShelfSelection`; D2/D3 in
  `docs/GIFTING-REWORK.md`), on `/shop` as well since 2026-09-19.
  `components/browse/radio-group-keys.ts` is the shared arrow-key layer:
  arrows move focus *and* select, and the group is one tab stop) over
  `FilterPillBar` (Airbnb-shaped dropdown pills for
  the 2–3 most-used facets + an "All filters" button; popovers, not
  dialogs — Esc/outside-press close, no trap owed). The full checkbox
  set lives in `MobileFilterSheet` at **every** width (real dialog:
  shared focus trap, Esc, scroll lock, live "Show N results") — **with no
  Category group**, since the shelf is chosen in exactly one place.
  `FilterGroup` (collapsible; zero-count dimmed and partitioned after
  usable rows; M58 parent trees as labelled sections via
  `lib/category-sections.ts`) + `FilterOptionList` feed both sheet and
  popovers from **one** set of option arrays, so the two cannot drift.
  `ActiveFilterBar` (removable chips + Clear all at ≥2 — filters only, never
  the category), `SortSelect`
  (pill around a native select — don't swap in a custom listbox),
  `BrowsePagination`, and the `useBrowseFilters` hook holding the URL
  machinery. Both listing pages
  compose these; a new listing page should too, not re-derive them. The
  facet predicates are pure in `lib/browse-facets.ts` (`isOnSale` is
  presence of the server-computed discount, never arithmetic — M46).
  Filtering stays a client-side `useMemo` over a **500-listing** fetch
  (`getFoodProducts`/`getCraftProducts`; 500 is the server's own `@Max`, and
  it was 100 until the catalogue outgrew it — M49: instant, no spinners);
  revisit only when the catalogue outgrows one page.
- **A category is a scope, not a filter (2026-09-19, owner: "pressing on a
  category should change the category, not add them").** It is not an
  `ActiveFilterBar` chip and not in the All-filters sheet; the "All filters"
  badge and "Clear all" count refinements only, and `clearFilters` **leaves
  the shelf** — `clearCategory` and `showAll` are the ways out. Empty states
  name the shelf (`lib/browse-empty.ts`) and offer **Clear filters** (keeps
  it; only when there are some) and **Show all** (leaves it) separately,
  because a sentence built from chips alone blamed "Pure veg" for an empty
  shelf. `resetCategoryScopedFacets()` in `useBrowseFilters` is the one place
  facets that belong to one shelf (the G1 attributes) will reset when the
  shelf changes; there are none yet. `/shop`'s shortcut row is labelled
  **Quick filters** (hairline above, label hidden under 640px) and its
  selected state is a **tinted pill with a check** — deliberately unlike the
  rail's solid pine, so a refinement never reads as a shelf; don't give a
  second control the solid-pine state.
- **`shippingScope` is the fresh-vs-shippable split, and it is a
  filter now (M56).** The owner's framing: some food *is* a craft in
  shipping terms — a jar of pickle or a tin of cookies posts anywhere
  (`national`), a thali or warm brownies are eaten fresh nearby
  (`local`). The "Delivery" facet on both listing pages reads it
  (labels in `lib/browse-facets.ts#SHIPPING_LABELS`); absent means
  `local` (pre-M20 rows). Demo food rows were backfilled by
  `seed-catalogue.ts`; a real kitchen's own choice is never touched.
  **A gift is always `national` (2026-09-15, owner)** — both forms stop
  asking for a craft, and `SellerListingsService` forces it on create and
  edit, so "I deliver it nearby" is a food-only question.
- **The three nav tabs carry dropdown panels (M56)**, built server-side
  in `components/layout/Header.tsx` from the live category/occasion
  tables (never a second hand-kept list) and revealed by CSS
  `:hover`/`:focus-within` in `HeaderClient` — absolutely positioned, so
  the row-capacity arithmetic is untouched (1092px then, 1352px since the
  header went two-row and both rows moved to `container-wide`);
  `visibility: hidden`
  keeps closed panels out of the tab order; hover reveal is wrapped in
  `(hover: hover)` so a touch tap just follows the tab's own link.
- **New milestone:** read the plan's milestone table + this file, build
  exactly to the brief's scope (resist finishing later milestones early),
  self-check the Definition-of-Done, update `CHANGELOG.md` and any
  affected `docs/*.md`, then report back with what changed and any
  decisions that need Opus's confirmation.

## Loading feedback (M49) — and why the slow notice is CSS

`RouteSkeleton` carries a line that appears after **four seconds**:
"Still going — this one is taking longer than usual."

- **It is a delayed CSS animation, never a `setTimeout`.** The first
  version was a client component with a timer, and throttled to 8 kb/s —
  the case it exists for — it never appeared, because its own JS chunk
  was queued behind everything else on the same slow connection. A
  slow-connection notice that needs JavaScript to arrive cannot fire when
  the connection is what is slow.
- **`aria-hidden`**: the skeleton already has one polite live region
  announcing the wait, and a second announcement of the same fact is
  noise.
- **Never blame the visitor's connection.** We cannot tell from here
  whether it is their network, our box or a slow query — same rule as
  `docs/ERROR-HANDLING.md`'s "name the right party".
- **It reserves its space either way**, so nothing shifts when it lands.
- **Don't add spinners to `/shop`'s filters.** They are a client-side
  `useMemo` over an already-loaded list — instant, so feedback there
  would be theatre.

## Sub-admins (M47) — sections, not permissions

`User.adminScopes: AdminScope[]` — `catalog · sellers · orders · support ·
finance · users · settings · analytics`, enforced by `AdminScopeGuard`
(global, after `RolesGuard`) and declared with `@RequireAdminScope(...)`
on every admin controller.

- **A scope is a section of the panel**, because a section is what an
  operator is actually handed. Per-endpoint permissions read as more
  rigorous and end with everybody holding every checkbox. If a route
  belongs to two sections it belongs to neither and needs its own.
- **Empty means nothing, not everything.** The M47 migration backfilled
  every existing admin with the full set so that could be the safe
  direction — "empty is everything" hands the panel to any sub-admin whose
  scopes somebody forgot to tick. The cost is that **anything minting a
  full admin outside the sub-admin screen must say so**, reading
  `ALL_ADMIN_SCOPES` (`src/common/admin-scopes.ts`, derived from the
  Prisma enum). The seed and the e2e harness did not, and a bare
  `role: 'admin'` promotion produces an account that signs in, renders an
  empty panel and 403s everywhere — which reads as a broken deploy.
  Pinned by `test/unit/admin-scopes.spec.ts`.
- **Read from the database, never the token.** Revocation has to bite
  immediately; a JWT claim would leave a pulled `finance` scope working
  for the rest of an access token's life.
- **Fail-closed on `/api/v1/admin`, same as `@Roles`** — a route with no
  scope is refused, and `rbac-structure.spec.ts` fails the build on one.
  The guard *also* fires on a handler-level `@Roles('admin')`, which is
  what covers the three privileged routes hanging off consumer
  controllers (two of them move money).
- **Hiding a nav item is a courtesy, not the gate.** A drift between
  `AdminShell`'s map and the server costs a visible link that 403s with a
  sentence, never access.
- **Granting has four guardrails** (`AdminUsersService.setAdminAccess`):
  no self-change, the last `users` holder cannot lose it, an admin with no
  sections is refused, and removing access clears the scopes. Each is a
  400 with the sentence saying what to do instead.
- **`users` is the scope that grants scopes** — hand it out last, and the
  admin screen says so.

## A HomeKrafter's own sale (M46) — whose money it is

`Vendor.discountPct` + `Vendor.discountEndsAt`, set through
`PUT /seller/discount` (its own route — `PATCH /seller/storefront` is bio,
location and artwork; this changes the price of every listing at once).

- **The kitchen funds it.** The percentage comes off the HomeKrafter's own
  base price, before the markup commission fee is added on top — so the
  discount reaches the payout 1:1 (`product.mapper.ts`: "discount first,
  then the fee", 2026-09-16) and the HomeKrafter absorbs all of it. A
  side effect worth knowing: since the fee is a percentage of the
  discounted base, Homekrafted's own commission on that line shrinks
  during a sale too — never charged on the pre-discount figure. The
  seller screen states the discount in rupees before the input. A
  platform-funded discount is a different feature with a budget attached —
  don't quietly turn this into one.
- **`catalog/vendor-discount.ts` never reads the clock.** Every function
  takes `now` (the M12 React #418 rule), nothing expires a row, and there
  is no scheduler: a lapsed sale stops the instant the date passes.
- **`discountEndsAt` is exclusive**, the seller field says "last day", and
  the client converts both ways. Don't "simplify" that by relabelling the
  field.
- **50% ceiling, refused not clamped.** It reaches every listing at once
  and it is somebody's income.
- **Three prices, two shown.** `salePrice` (paid) struck against `price`;
  `mrp` is dropped while a storefront sale runs. Two crossed-out numbers
  beside one real one reads as a trick.
- **No client computes a discounted price.** `resolveCartLine` for the
  cart, `mapProduct` for the card — one sum, server-side, so a card and a
  checkout cannot disagree.
- **`Product.cashbackPct` is not money, and now not anything.** It was
  quoted on the product page as wallet cashback while checkout credited a
  flat platform rate on the subtotal, so a 20% listing advertised four
  times what was paid; then order cashback itself was removed
  (2026-09-19, rate 0 — see "Order cashback is off"). **The flat 5% credit
  no longer exists.** The column and the DTO/type field are **inert**, kept
  only so existing values round-trip through the forms and the API; nothing
  computes or renders from it and the form has no input. Don't re-add one
  without wiring it to a real credit.

## Listing a product (M45) — two forms, one set of values

`/seller/listings/new` opens the **guided flow**
(`components/seller/GuidedListingForm.tsx`): four questions, one screen
each, photo first. `ListingForm` — the twenty-field long form — is one
link away from every step, and an **edit** opens it by default.

- **Both write the same `ListingFormValues`.** Switching either way loses
  nothing, and that is what makes the guided flow safe: it hides
  questions, never capability. Don't fork the state shape.
- **Photo first is a finding, not a preference.** Swiggy and Zomato do
  not make partners type menus — the restaurant sends photographs and
  somebody transcribes them (M44's admin listing screen is our backstop
  for that). The transferable part is the ordering: a photo is the one
  thing somebody in their kitchen can produce immediately.
- **The photo step must not block.** Refusing to continue without one
  strands somebody whose camera is in the other room, and the honest cost
  is a listing never written.
- **Nothing the guided flow skips may reach the server as a zero.**
  `mrp` = price unless "on offer" is ticked (0 renders a strikethrough
  against nothing; inflating it invents a discount), stock defaults from
  a plain-words question, the size label falls back to `"One"`.
- **Submit is handed the finished values**, not read from the parent's
  state — the last step fills those defaults in and React has not
  committed the `onChange` when submit runs.
- **What the long form asks is decided by a family, not by `kind`
  (2026-09-14).** `lib/sell/listing-families.ts` resolves one of seven
  (`cooked · baked · jarred · worn · room · skin · general`) and
  `FAMILY_FIELDS` names which questions each gets and how strongly. The
  category on **this** listing beats the account's specialties (one kitchen
  sells a thali and a jar of pickle); `kind` is the floor; a **recipient**
  shelf ("For her") resolves to `general` rather than being read as a
  product type, and the form says why. It fixes the old `kind === "food"`
  binary at both ends: a thali was asked for a shelf life it does not have,
  and a bar of soap — filed as `craft` — was asked for no ingredients at
  all. No schema change; it decides which existing columns are asked for.
- **The long form no longer asks for Tags (2026-09-19).** Bestseller / New /
  Festive / Curated are merchandising, so the admin editors carry an
  admin-only **Merchandising** section (`components/admin/MerchandisingSection.tsx`,
  four badge chips; the edit screen also shows the listing's featured place,
  read-only) **beside** the shared `ListingForm`, not behind a prop on it — a
  flag on a form both portals compose is one wrong call site from showing a
  HomeKrafter a control that does nothing.
- **`validateListingForm(values, family)` takes the family as a required
  argument**, deliberately not defaulted: all three editors pass it, and a
  caller that had not been updated would otherwise validate a jar of pickle
  against the rules for a thali. **Anything a family declares `required`
  must be refusable and reachable** — `dietary` was required by three
  families, checked by nothing, and labelled "Optional" on the form, which
  is the unfindable-refusal bug one layer down. `listing-families.spec.ts`
  fails the build on a required field the validator does not enforce or
  `LISTING_FIELD_ORDER` cannot jump to.
- **A failed save jumps to the first missing field and says how many.**
  `firstListingErrorId` + `countListingFormErrors` (pure, in `lib/sell`)
  and `components/portal/focus-first-error.ts` (touches `document`, so it
  is not in `lib/`). "It is marked on the form" is only true if somebody
  can find the mark, and the fields that fail sit two thirds of the way
  down a twenty-field page.
- **Colours are swatches in BOTH forms** (`components/seller/ColourSwatches`
  over `lib/sell/listing-colours.ts`). The long form — the one an edit
  opens by default — had a bare text box until 2026-09-14, so a maker had
  to type colour names, match whatever spelling the guided flow had
  written, and meet the 40-character label cap by being refused. The
  palette, the overflow guard and the tick-contrast rule live in the
  shared module; a swatch that would overflow is **disabled and says why**,
  never hidden. `isLightSwatch` derives the tick colour from luminance at
  the 0.179 crossover rather than a hand-kept list of names, which had
  drifted and was drawing a white tick on Blush at 2.0:1.
- **`Product.allergens` is asked on every food and skin listing, and never
  blocks.** An empty array is both "no allergens" and "we never asked", so
  the form stores an explicit **"None of these"** and `splitAllergens` is
  the one place it is taken back out — it must never reach a "Contains ___"
  line. A contradiction resolves toward the allergen. See
  `docs/DATA-MODEL.md`.

## Known token gaps — centralized in `styles/tokens.extend.css` (M1)

The prototype uses a few recurring colors for text/dividers sitting on
solid or tinted brand backgrounds that aren't in `tokens.css` today.
Flagged locally-hardcoded-with-comments during M0; as of M1 they're
centralized as real CSS custom properties in `client/styles/tokens.extend.css`
(imported once, right after `globals.css`, in `app/layout.tsx`) so every
`components/ui/*.module.css` file can reference `var(--hk-...)` instead of
repeating the raw hex. `tokens.css` itself stays untouched and remains law —
`tokens.extend.css` is **almost** purely additive and NOT part of the
`handoff/` design system. It overrides `tokens.css` in exactly **three**
places, each documented at its own name in the file: the corrected
`--hk-muted`/`--hk-muted-2` (contrast), `--hk-dur`
(M28 — motion slowed from `.28s` to `.36s`; `--hk-ease` was left alone,
it is already a decelerating curve), and `--hk-font-body`
(2026-09-16 — Hanken Grotesk replaces IBM Plex Sans, below). Everything
else adds.

- `--hk-on-pine: #eadfc9` — copy on solid `--hk-pine` (announcement bar,
  tag chips, badges on dark cards, PromoBand's dark variant,
  WalletBalanceCard).
- `--hk-gold-text-sm: #886815` — **all** gold-family text, not only small
  text: `--hk-gold` fails AA everywhere it carries words (wallet chip,
  `ghost-gold` label, and since the 2026-08-08 audit the
  section eyebrows, "view all" links, shop filter headings and every
  product card's maker line). Darkened from the prototype's `#8a6a16`,
  which measured 4.49:1 on the gold tint — one hundredth short.
- A light-on-`--hk-pine-deep` ramp, used on the footer and any other solid
  dark-pine surface: `--hk-footer-ink: #c7d3c5` (body), `--hk-footer-ink-2:
  #a9bcae` (link list), `--hk-footer-muted: #9fb3a5` (brand blurb),
  `--hk-footer-mono: #869c90` (mono legal row — darker `#7e9488` was
  4.18:1, and that row is the legal notice), `--hk-footer-border:
  #2c473a` (divider above the legal row).
- `--hk-scrollbar: #d9cdb4` — the `.hk-scroll` scrollbar-thumb tint
  (decorative, low stakes; see `styles/globals.css`).
- `--hk-page-title: clamp(30px, 3.4vw, 40px)` — the inner-page `<h1>`
  size (2026-09-05 design review). Nine consumer pages hand-rolled a
  `clamp()` with five different vw slopes — 26/28/34/36/40/42/56px at
  1440 for the same role — and the handoff's `--hk-h1` (34–58px) is the
  landing hero's size, used by none of them. Set it with `font-size` only;
  family and weight stay per-module. A page that genuinely needs to
  differ says so in one line next to this name.
- `--hk-terracotta-text: #a04d2e` — terracotta *on the terracotta tint*
  (#f6e7e0), where `--hk-terracotta` is 3.77:1: the "Cancelled" and
  "Returned" pills in both order queues. On white it is 4.55:1, so a
  price stays on the base token.
- `--hk-whatsapp-text: #10803a` — WhatsApp green *as text*, and as a fill
  under white text. `--hk-whatsapp` (#1FA855) and `--hk-whatsapp-deep`
  (#128C3E) are brand fills and both fail as copy (3.1–4.0:1). Same shape
  as `--hk-gold-text-sm`: the brand colour is left alone.
- **`--hk-muted: #766c5d` and `--hk-muted-2: #6f6a5e` are the one
  override.** `tokens.css` documents `--hk-muted` as "meta, captions" —
  body text — and ships it at `#8A8070`, which is 3.50:1 on the canvas
  and 3.88:1 on a card. It is used 306 times across 135 files: every
  product card's maker line, every filter heading, the shop's breadcrumb
  and subtitle. Correcting the value beats re-pointing 306 call sites at
  a new name, which would leave the failing token in place for the 307th.
  Same hue, minimum darkening that clears AA on the hardest background.
  `tokens.css` is still untouched and still law; reverting is deleting
  two lines from `tokens.extend.css`.

**The native app generates its theme from BOTH files** (`mobile/npm run
theme`), which is why the two overrides above matter beyond the web: a
port of `lib/tokens.ts` — which mirrors `tokens.css` alone, by hand —
ships `--hk-muted` at the failing `#8A8070` and `--hk-dur` at the old
`.28s`, and carries none of the added names below. Add a token here and
it reaches the app on the next `npm run theme`; a spec fails the build if
one has no theme key. See `docs/APP.md` §5a.

A few narrower one-off gaps (each used in exactly one component) stayed as
local hardcoded-plus-comment values rather than joining `tokens.extend.css`,
since centralizing a single-use color doesn't pay for itself: ProductCard's
`.added` border (`#b7d0bd`), SnackCard's `.added` border (`#b7e0c4`),
TransactionRow's debit icon tint (`#f6e7e0`), StoreBadges' on-dark border
(`#56493a`). See each component's `.module.css` for the inline rationale.

## Reels, gifting and the taxonomy queue (M50)

**Reels are real footage now (M52), served from `public/videos/reels/`.**
Four owner-supplied clips replaced the one Instagram embed (it was the
same creator's clip); `Reel.instagramUrl` + `lib/instagram.ts` stay as the
route for a reel we cannot host, with the M50 rules still holding —
**never mirror an Instagram poster frame** (signed, expiring URLs, and a
separate permission from embedding), **never print a zero count** beside
a real clip (`viewCount: 0` means "not published to us"), and **credit
the creator** (`Reel.authorLabel`, so somebody else's clip about us is
not rendered under our name). For a hosted reel:

- **Two renditions and a still, all real.** `videoSrc` (H.264, ≤720px,
  `+faststart`) is the viewer's; `previewSrc` (an 8-second silent 360px
  cut, ~300 KB) is the rail card's; `posterSrc` under `public/images/reels/`
  is a frame of the clip. Encode recipe in `docs/DEPLOY.md` § Reel
  footage. **A source that is already H.264 is remuxed, never
  re-encoded** — CRF on a 0.9 Mbps phone clip *inflated* it (7.7 → 12.9 MB).
- **Strip every byte of metadata** (`-map_metadata -1`). A phone clip
  carries the GPS of the kitchen it was shot in — the M25 photo rule, one
  directory over.
- **The card is the poster; the video is a courtesy on top of it.** The
  still is `next/image` sized for a 208px card; the `<video>` is
  `preload="none"`, has no poster of its own, and fetches nothing until
  `play()`. It never plays under `prefers-reduced-motion` or Save-Data
  (`lib/network.ts`), and it stays in the DOM either way: deciding after
  mount whether to render it is a hydration mismatch.

  **It autoplays in view on every device** (owner, 2026-08-29) — a
  0.75-in-view observer, with hover and focus as a second immediate
  trigger where a pointer exists and **no matching leave handler**: the
  observer owns stopping a preview, and pausing on pointer-leave blanks
  the rail the moment the mouse moves. This reverses M52's "two triggers,
  never both", and what that rule was protecting survives it.
  `previewBudget()` in `ReelCard.tsx` is the ceiling — four (what a wide
  rail actually shows) on a pointer device 900px and up, **one** on a
  phone, where decoders are dearer and the connection likelier metered.
  Two rules ride on it: **a card outside the budget is never handed a
  `src`** (setting one starts the fetch, and pausing afterwards saves
  nothing — the real M50 defect was unbudgeted fetching, not the
  observer), and the budget evicts **by live distance from the viewport
  centre**, never by arrival order, because the whole rail crosses the
  threshold in the same frame.
- `/videos/` gets a week of `Cache-Control` from `next.config.ts` and
  answers Range requests through Next. The filenames are not
  content-hashed, so a re-shot clip keeps its name and is stale for at
  most a week — don't make it `immutable`.
- **The five M2-era seed reels are gone.** They were poster-only with
  invented counts, and beside a real clip that prints no count the
  invented "1.2k · 18.4k views" became the louder number. The viewer's
  "Clip coming soon" branch stays for a reel filed ahead of its footage.
- **The rail is the second screenful, framed as proof** ("From real
  orders · See what arrives"), not the seventh section: the audit
  measured it 2.2–3.7 screens down, past every decision it could have
  supported, and no incumbent food or gifting site carries landing-page
  video at all. Don't push it back under the catalogue sections.

**The "Make it a gift" block is three real controls now, and gift wrap had
no control anywhere.** `CartItem.giftWrap`/`OrderItem.giftWrap` are real
columns, both order screens have always printed "· gift wrapped", and
**nothing ever set them** — the product page advertised wrap "at checkout"
and checkout never asked. The block writes `lib/gift/gift-intent.ts`
(sessionStorage, per-tab, cleared once checkout consumes it) and checkout
pre-arms from it. `OrdersService` now separates **`shipsToRecipient`**
(where the parcel goes) from **`isGift`** (that gifting was asked for at
all): collapsing them meant a message card could only ride on a parcel
posted to somebody else, which is not the commonest gift. The maker sees
the message on their order detail — before this it was stored and
displayed nowhere, so nobody could write the card.

**A HomeKrafter can ask for a shelf or an occasion that isn't there.**
`TaxonomySuggestion` (`kind: category|occasion`), asked at
`POST /seller/taxonomy-suggestions`, decided at `/admin/catalog/suggestions`.
The design is the point and it is easy to "simplify" away:

- **The ask is not the write.** Approving is what mints the
  `Category`/`Occasion`, and that code lives in `src/admin/` so
  `occasion-admin-only.spec.ts`'s directory scan still covers it. Letting
  a seller create one outright ends the shared vocabulary — "Pickles",
  "Pickle" and "Achaar" as three half-empty shelves nothing can merge.
- **An admin renames on the way in.** That is what a human step buys: the
  person who can see the whole list turns "achaar" into "Pickles &
  Preserves" instead of refusing somebody who used their own words.
- **A duplicate is a 409 naming the existing row**, checked again at
  approval against the *final* name — never a silent de-duplication (the
  M43 rule).
- **A decline needs a reason and it is sent verbatim** (M22), category
  `account`, not `promo`.
- **`<Combobox>` closes its list on a refusal.** The listbox is absolutely
  positioned over everything under the input and the message renders below
  the field, so a refusal used to draw the explanation *behind* the open
  list — pressing the row looked like it did nothing. Found in the
  browser, not in review.

**A listing's category picker is a `<Combobox>`, not a `<select>`** —
because a `<select>` has no way to say "none of these is what I make".
`lib/taxonomy-actions.ts` is the one place deciding who may create and who
may only ask; it is exempt from `silent-failure.spec.ts` by a registry
entry, because its whole job is to hand the refusal up to the combobox
that displays it.

**The admin catalogue row previews the buyer-facing card.** A 48px
thumbnail is enough to *find* a listing and not to *judge* one, and the
question being answered is "would this look right in the grid". It
renders `<ProductCard>` itself — a mock-up would drift and start approving
listings against a rendering buyers never see — inside an `inert`
wrapper, since the card draws a wishlist heart and an add button that
nothing here should honour.

## Browsing food is browsing cooks (M51)

**`/shop` opens on kitchens, `/gifts` stays a product grid, and that
asymmetry is the point.** Ordering cooked food is a decision about *who
made it* — five identical jars from five kitchens are five hygiene
standards and five delivery radii. Buying a candle is not that decision.
Don't "unify" the two browse models; that trade throws away the only
thing making the food half honest.

- **`lib/kitchens.ts` derives, it does not fetch.** `buildKitchens`
  groups the listings the page already loaded, so a kitchen appears
  exactly when it has something live that reaches this buyer — the
  delivery-radius filtering is already done by `GET /products?lat&lng`,
  and a `GET /kitchens` would duplicate it in a second place. Pure and
  clock-free: it runs in the Server Component (the header count) and
  again in the browser (the grid), and those two must agree or hydration
  throws.
- **The dish grid is a `?view=dishes` toggle, not a deletion.** "Who has
  ragi cookies" is a real question. The view rides in `BrowseParams` with
  the filters and the sort, so switching keeps everything; `kitchens` is
  the default and is omitted from the URL.
- **A card previews the *filtered* dishes.** Tick "Pickles" and the four
  thumbnails are that kitchen's pickles — a preview reading the whole
  catalogue sends people into storefronts that don't sell what they
  ticked.
- **Never claim what the data doesn't say.** "Pure veg" only when *every*
  listing is vegetarian; `reviewCount: 0` renders "New kitchen", never
  0.0 out of five; a missing `distanceKm` prints nothing and sorts
  **last** under `nearest` — absent means "we weren't told where you
  are", the M12 rule again.

  **This binds every surface, and a 2026-09-14 sweep found four that
  broke it** (owner: "remove claims like these"). A claim is ours to make
  only if a column backs it and we read that column:

  - `ProductCard`'s badge chain ended in `shippingScope === "local"` →
    **"Fresh Today"** (that column is how far it travels, not when it was
    cooked — a six-month pickle wore it), `kind === "craft"` →
    "Handcrafted", and `kind === "food"` → **"Verified Kitchen"**, which
    claimed the M16 badge for every food listing without reading
    `fssaiVerified` at all. There is **no derived fallback** now, most cards
    carry no badge, and that is right — a badge every card carries is
    decoration, the same argument that keeps Pre-order off every listing.
    The chain lives in `lib/product/merchandising-badge.ts` (pure, tested)
    and ends in **one honest fallback, "Featured"**, read from the real
    admin-set `Product.featured` column: lowest priority after
    Bestseller/Festive/Curated/fresh-New, never shown on a sold-out card,
    never derived from `kind` or `shippingScope`. The rule against derived
    badges stands.
  - The product page asserted "FSSAI registered home kitchen" and "100%
    handmade by verified artisan" from `kind`, in a component that never
    fetches `VendorProfile` and so **cannot** see either flag — plus
    "hygienic", "premium materials" and "no commercial preservatives",
    none of which anything records. The honest version already exists on
    the storefront, with its working shown; a fabricated copy devalues it.
  - `FaqSection` described "our thorough home verification process
    covering clean prep areas, personal hygiene standards" — **no such
    inspection exists** — and a blanket "HomeKrafted Guarantee" of a
    prompt "full replacement or refund", which is the reverse of the M15
    rule that a return moves no money and a person decides.
  - A maker's **own** description saying "no preservatives" is their claim
    about their own product and stays. The rule is about the platform's
    voice.

  Two shapes to watch for, because both read as harmless: **a `kind`
  branch that produces a trust claim** (it is `kind`, not verification),
  and **a filter chip labelled as a property** — "⚡ Fresh Today" filtered
  `local`, and "🌱 Pure Veg / Jain" filtered `vegetarian`, which would
  hand somebody keeping Jain a dish with onion and garlic in it.
- **The default sort leads with featured (2026-09-19).** The dishes view uses
  `compareFeatured` as its first key; in the kitchens view a kitchen with a
  featured dish among the **filtered** dishes sorts first, by its best
  featured dish's rank, and `buildKitchens` pins featured dishes first in
  `Kitchen.dishes` (the card's four-dish preview). `Kitchen.makes` is
  deliberately still derived from the rating order — a featured dish must
  not change what a kitchen is said to make. The deliverable-first partition
  is still applied last, explicit price/nearest sorts are unaffected, and
  the "derives, does not fetch" rule above still holds.
- **`MakerPortrait`, never `avatarSrc`** (M38b) — this is a grid, and the
  pre-M28 rows would render several kitchens under one stock face.
- No stretched link on the card: the dish thumbnails are links, and an
  overlay would swallow every one of them.

## The landing page is a split screen (M51, rebuilt M53)

`components/home/SplitPanels.tsx` — homemade food and handcrafted gifts,
half a screen each, the brand lockup centred over the seam, and the half
you lean toward opening to ~74%.

- **Hover is read on the container, with a dead middle third.** The
  pointer's x has to be inside the outer 34% of the width before a half
  opens (`LEAN` in `SplitPanels.tsx`); anywhere in the middle both halves
  stay level and the lockup between them stays up. The per-panel
  `onPointerEnter` version opened a half the instant the pointer crossed
  the centre line on its way anywhere — including to the header — and
  the lockup flickered out with it.
- **The two halves are inset from the viewport edge and separated by a
  diagonal gutter** (`--gutter`, half-width each side of the seam). They
  are two cards on the canvas, not one photograph with a line drawn on
  it, and the hero's top inset is what the floating header sits in — the
  bar is over `--hk-bg`, which is why no control in it needs on-dark ink.
- **Each photograph is bounded to its own slice**, `inset: 0 calc(100% -
  var(--seam) - var(--skew)) 0 0` and its mirror. The panels are
  full-width elements that clip themselves, so a photo at `inset: 0` is
  laid out across the whole screen and the panel shows a vertical strip
  of it — a picture of a whole table rendered as one blurred pot at 3×
  zoom. `.photo` also has to override `ImageSlot`'s inline
  `aspect-ratio` and its `width: 100%` (`aspect-ratio: auto !important;
  width: auto; height: auto`), or the four insets cannot size the box.
- **Portrait source photographs only.** A panel is a tall, narrow window;
  a landscape frame is cropped to whatever happens to be in the middle of
  it.
- **The seam is a diagonal, and it is one number.** Both panels sit in
  the same grid cell and clip themselves with `clip-path` against
  `--seam` (a percentage, registered with `@property` so it animates) and
  `--skew`. M51/M52 grew the panels with `flex-grow`, which re-lays-out
  each panel's own contents every frame — the copy inside crept as the
  split moved. Clipping changes what you see of a frame that never
  resizes, so the photographs cannot stretch and the type cannot creep.
  A straight vertical rule down the middle of two photographs is the
  template version of this layout; the diagonal is the screen's identity.
- **The copy column is computed from `--seam`, never guessed.** `.body`
  is `width: calc(var(--seam) - var(--skew))` (the mirror for the gifts
  half), so a panel's text is always inside its own slice and widens with
  it. Hardcoding a `max-width` is what put "Handcrafted gifts" through
  the diagonal at 26%.
- **A shut half keeps its title, its disc and its edge rail, and drops
  its blurb and label.** It is still an offer, not a photograph. The
  title drops to `clamp(19px, 2.1vw, 28px)` because a quarter-screen
  column cannot hold 46px type without becoming a ribbon.
- **The panel is an `<a>`, so it states its own colour on hover.** The
  global link-hover recolour turned the opening half's title and CTA to
  brand gold over a photograph — 3.2:1, and the M34 rule says gold never
  carries words.
- **Pointer and focus expand; a touch screen stays level (M52).** M51
  had an `IntersectionObserver` open whichever stacked half was showing
  more of itself. Measured at 390×844 it opened the food half at load —
  the gifts panel started at y=790, so the page's question was half
  asked — and the hand-off on scroll was the page's **entire CLS**
  (0.067; scrolling is not "recent input"). Don't bring the observer
  back to make the phone "match".
- **The whole expansion is inside `(hover: hover) and
  (prefers-reduced-motion: no-preference)`.** The global floor strips the
  transition, which would leave a panel *jumping* 50%→74%; under reduced
  motion both halves simply stay level.
- Dark photograph, so the split sets `--hk-focus-ring:
  var(--hk-gold-bright)` once and lets it inherit (the M34 rule).
- The **promise strip sits below the split** so both halves are in the
  first screenful. The comp's headline, eyebrow, heart, script line and
  plane are untouched — the two gold CTA cards became the panels.
- **The lockup is the `<h1>`, and the landing page's header is a
  different object (owner, 2026-08-27, M52).** `<hgroup id="hk-hero-brand">
  <h1><img alt="Homekrafted"></h1><p>slogan</p></hgroup>` — the alt is the
  heading's name (Google reads alt inside an h1 as the h1; axe passes it);
  the slogan is a `<p>`, never an h2. On `/` `HeaderClient` renders **no
  search and no wallet** — the profile icons and centred tabs, floating
  over the hero in a `position: fixed`, transparent bar — and turns solid
  once an `IntersectionObserver` sees `#hk-hero-brand` leave the top
  64px. **The tabs are visible from the first paint** (owner,
  2026-08-29); what the observer changes is the wash behind them, not
  whether the site has a menu. **The logo is in the row from first paint
  too, but invisible until that same flip (M56, owner 2026-08-31)** —
  `data-revealed` fades it in as the bar turns solid, so the wordmark
  reads as the hero's mark moving into the bar. It occupies its flex slot
  always (nothing reflows), `visibility: hidden` keeps it out of the tab
  order while unseen, and the handoff is deliberately **scroll-only**:
  hovering a split panel fades the hero lockup too, but that is a
  momentary hover state — don't couple SplitPanels to the fixed bar
  through a root attribute to cover it. No FLIP morph — rejected as
  machinery for no legible gain. Pinned in `presentation.spec.ts`
  ("landing logo hands over"). Every other route keeps the ordinary
  static row, which is why `e2e/tests/header-capacity.spec.ts` measures
  **`/shop`**, not `/`.
  **Revealed, it is `--hk-surface`, not a wash** (2026-08-29). At
  `rgba(255,255,255,.86)` a 36px display heading scrolling under the bar
  stayed legible straight across the nav, which reads as a rendering
  fault rather than a translucent surface; 0.96 only made the ghost
  fainter. Translucency buys the landing header nothing once it has
  turned solid — the point of the reveal is that the bar stops being part
  of the hero.

  `html { scroll-padding-top: 72px }` keeps a focused control from
  landing under the bar (WCAG 2.4.11). z-index 50, under the prompt (60)
  and the drawer (90).
- **The lockup is centred over the seam, high in the frame, and inert
  (M53).** It sits in `.brand`, `position: absolute; inset: 0` over the
  split with `pointer-events: none` — hovering "through" it opens the half
  underneath, which is what somebody moving diagonally toward a panel
  expects; without that the middle of the screen is a dead zone between
  the two things the page is asking about.

  **The glow is on the `<hgroup>`, not on the stage** (owner,
  2026-08-29). The panels' own scrim is deep at the bottom and light in
  the middle, which is exactly where the wordmark is, so the lockup and
  the slogan need a light plate under them — the mark keeps its own green
  and gold and is never recoloured to survive a photograph. It was a
  520px plate spanning the whole stage and read as fog over both halves;
  `.brandGroup::before` sizes itself to the heading box instead, so it
  tracks what it is lighting at every breakpoint with no second number to
  keep in step. Bright core, masked falloff, `backdrop-filter` — and the
  parent must not take `isolation: isolate`, `filter` or a static
  `opacity`, each of which makes a backdrop root and leaves the blur
  nothing to work on. It is disabled under 900px, where the block is on
  the canvas. The mark and the slogan carry a short white `drop-shadow`
  halo of their own on top of it: the plate is a broad, soft light and a
  wordmark's counters are small, so the halo is what puts the separation
  right at the letterforms. Light behind the mark is not a change to the
  mark — the green and the gold are still its own.

  **The comp's eyebrow and heart are gone** (owner, 2026-08-29) — a mono
  line naming the three cities, set over the seam so it had to be read
  against either photograph. The cities are in the food half's own copy
  and in the footer.
- **It steps aside on `:has()`, not on a second piece of state.**
  `.stage:has([data-active="food"]) .brand` (and the gifts mirror) fades
  and scales it out, reading the split's own attribute — so "a half is
  open" has exactly one source of truth. Same two guards as the
  expansion. The entrance stagger (`hkRise`, `backwards` fill) sits
  inside `no-preference` for the opposite reason: the floor shortens
  durations but not delays, and a held `from { opacity: 0 }` on a page
  that never animates is an invisible hero.
- **Stacked under 900px the diagonal goes, the rail goes, the width
  arithmetic goes, and the brand block moves above the panels with
  `order: -1`** (the panels are its DOM sibling and come first, which is
  the right source order for a screen reader). The split is
  `min-height: 640px` there — two cards with room to be read rather than
  two 300px letterboxes — so the phone hero deliberately runs past one
  screen.

## The rest of the landing page (M53)

The page under the hero is an argument in order, not a catalogue index:
ticker → quick entries → who is cooking → what arrives (reels) → most
loved → categories → occasions → how this works → promo bands → sell
with us → app. Three things in it are new and easy to get wrong:

- **`Ticker` and `HeroCollage`-style marquees are CSS and server
  components.** A duplicated run, `aria-hidden` on the copy, one
  `translate3d` keyframe, and the whole thing inside
  `prefers-reduced-motion: no-preference`. No timer, no client bundle.
- **Every phrase in the ticker is a rule the product enforces**, and
  every number on the page is derived from the catalogue the page
  already fetched. There is still no "200+ home chefs" strip.
- **"Ordered again and again" filters on `reviewCount > 0`.** An
  unreviewed listing carries `rating: 0`, so sorting the raw catalogue by
  rating ranks new listings last and a tie of zeros first. A rail called
  "most loved" has to be listings somebody loved. **One scoped exception
  (2026-09-19):** when the curated collection is missing or empty, the four
  Bestsellers/Trending rails and the "By HomeKrafted" shelf lead with the
  listings an admin **featured**, in rank order (`lib/home-rails.ts#uncuratedRail`,
  `compareTopRated`); a featured listing is in the pool even with zero
  reviews, while every other listing still needs a review once any listing
  has one.
- **`HowItWorks` copy is written from the rules** — the fail-open
  delivery filter, cooked-after-you-order plus pre-order, and the two
  buyer windows (cancel until packed, seven days from delivery). If a
  rule changes, that copy is wrong and changes with it.
- **"How this works" is the one section on its own ground**
  (`.explainerBand`, 2026-08-29). Everything above it is a rail of things
  to look at on the page's canvas, and eight of those in a row read as
  one long list however clear the headings are; this is the section that
  stops and explains, so the page stops with it — `--hk-surface`,
  hairlines top and bottom, a full-bleed ground with the `container` still
  on the `<section>` inside, so the copy keeps every other section's
  measure. Don't give a second section a band: two stops is no rhythm.
- **`SellCta` may not promise "zero commission"** (`commissionEnabled` is
  a business switch that is off) or an approval time (a person works the
  M22 queue).

## Vendor avatars — one component, a picker, and a guard (M38b)

**Nothing reads `Vendor.avatarSrc` directly. Render
`components/vendor/MakerPortrait`.** Ten seeded storefronts once pointed
at one file, `/images/vendors/avatar.jpg`, so two different kitchens
rendered under the same stock photograph of the same woman — on a
platform whose whole pitch is that a real person made this. M28 stopped
the seeds writing it; **the rows written before that day still hold it**
and nothing has cleared the column. `lib/maker-portrait.ts#ownAvatarSrc`
filters those rows back to "no picture".

**A HomeKrafter chooses their own character now, and the assigned
caricature is gone (owner, 2026-08-29).** M38b drew one of ten line-art
faces from a hash of the slug, so a kitchen that had never opened the
portal still had a portrait — one nobody chose. `/seller/storefront`
offers **sixteen characters** under the photo upload
(`lib/avatars/chef-characters.ts`, `components/seller/CharacterPicker`),
and against a real choice an assigned face is the wrong trade twice
over: it is an invention on a page claiming a real person made this, and
it hid the gap from the only people who can close it. A kitchen with
neither a photo nor a character shows the **labelled hatch
placeholder** — which looks like a missing asset because it is one.

**A shopper picks a picture the same two ways (2026-09-04).**
`User.avatarSrc` mirrors `Vendor.avatarSrc` — an upload
(`POST /uploads?purpose=profile`, its own purpose because the folder is
`sellerId ?? userId`) or a chef character, a path either way — and
`/account/profile` offers both, upload first. **Nothing is ever
assigned**: no picture means the initial-letter disc, for the same reason
a kitchen with neither shows the hatch. `CharacterPicker` lives in
`components/ui/` and takes `legend`/`lead`/`name`. `ImageUpload`'s
`previewSrc` shows a chosen character in the photo slot **without it
counting as a value** — picking one used to leave the slot on the empty
hatch, so the control the choice was about said nothing had happened.

**The seeded DEMO storefronts carry assigned characters (M56, owner
2026-08-31), and that does not reopen the rule above.** A demo fixture is
not a person; each demo kitchen gets a *distinct* character (never one
file shared — the M28 failure), set in `client/lib/data/vendors.ts`,
`seed.ts`/`seed-crafts.ts`, and on production by
**`server/prisma/seed-avatars.ts`** — additive, slug-allowlisted, updates
only rows whose `avatarSrc` is NULL or still the pre-M28 stock path (so
it also finally clears those rows), and never overwrites a photo or a
picker choice. The allowlist must never grow an entry for an onboarded
seller. vd8 (the platform, not a person) and vd9 (withdrawn laundry)
stay faceless on purpose.

- **A photo still wins, and the screen says so.** The upload is above the
  picker, the picker says "or", and choosing a character never hides the
  upload. This is the second-best answer to "who cooked this", not a
  substitute.
- **The characters are Open Peeps by Pablo Stanley, CC0 1.0** — public
  domain, no attribution owed. `scripts/build-chef-avatars.mjs` composes
  them through DiceBear (code MIT) with **every parameter named**, and
  the output is **committed**: nothing fetches dicebear.com at build time
  or at request time, and `images.remotePatterns` stays empty. Re-run the
  script only to change the cast, and keep its `CAST` in step with
  `CHEF_CHARACTERS`.
- **A character is stored in `avatarSrc` like an upload**, as a `.webp`
  path. That is why it needs no column and no mapper change — and it has
  to stay raster, because `next/image` refuses SVG without
  `dangerouslyAllowSVG` and the storefront's OpenGraph card and
  `LocalBusiness` JSON-LD both point at that same string.
- **The cast is ordered so the head coverings and the grey hair are not
  at the bottom.** A grid whose first row is six young women with long
  hair has already told most of the people looking at it that it is not
  for them. Labels describe the **drawing** and name no community on
  somebody's behalf — "Turban and beard", not a religion.
- **Two kitchens may pick the same character.** That is the M28 shape
  again *only* in appearance: a face somebody chose is not a face
  somebody was given. Don't "fix" it by assigning one back.
- **`client/lib/vendor-avatar.spec.ts` fails the build** on any read of
  `avatarSrc` outside its allowlist, and separately asserts the
  storefront route launders *both* its images. Four files are
  allowlisted, each with its reason in the spec — a fifth entry is a
  claim you should have to write down.
- **Clearing the column on those pre-M28 rows is the real fix**, and
  `ownAvatarSrc` can go the day it happens. Until then it is the
  difference between the grid being wrong and the grid being right.

## Image uploads (M14) — read before adding another photo field

Never add a text input for an image path; that was the pre-M14 pattern and
it asked a home cook to type a server path. Use `<ImageUpload>` for a
single image or `<PhotoUpload>` for a list — both drag/click/paste, upload
to `POST /uploads?purpose=…`, and hand back a URL to store.

- **Store the `url`, not the `key`.** It's relative today (`/uploads/...`)
  and absolute behind a CDN driver; storing the URL is what makes swapping
  `StorageDriver` a config change rather than a data migration.
- **`purpose` is a closed set** (`listing|menu|storefront|application|
  laundry`) shared between `lib/api/uploads.ts` and
  `server/src/uploads/uploads.service.ts`. Adding a field means adding a
  purpose in both — it decides the folder, so it can never be free-form.
- **The server decides the file type from the bytes**, not the filename or
  `Content-Type`. Don't add a type to the allowlist without checking it's
  inert when served from our own origin (this is why SVG is excluded).
- **Nothing deletes old files yet.** Replacing a photo orphans the previous
  one. See `docs/DEPLOY.md`.
- **Nothing is stored as it arrived (M25).** Every accepted upload is
  re-encoded by `server/src/uploads/image-pipeline.ts` — metadata
  stripped, orientation baked in, longest edge capped at 2000px, output
  **always WebP q82**. Storage stays local disk on the VPS
  (`/var/lib/homekrafted/uploads`, nginx serves it; `STORAGE_DRIVER=local`).
  Three rules if you touch it:
  - **The metadata strip is a privacy control, not an optimisation.** A
    phone photo of a home kitchen carries EXIF GPS; publishing it
    published a home cook's address. Never add `.withMetadata()` to "fix"
    orientation — `.rotate()` already bakes it in, which is why the strip
    is safe.
  - **`.rotate()` must stay ahead of the strip.** Drop the orientation tag
    without applying it and every portrait phone photo is stored sideways.
  - **WebP, not AVIF, is a CPU decision.** AVIF encodes in seconds on a
    1 vCPU box and this runs inline on the request. Revisit only if the
    box grows; nothing stored has to move, because the extension is
    derived rather than echoed.

## Hampers, auth and notifications (M18) — three rules that bite

- **A hamper is a `Product`, marked `isHamper`. There is no builder.**
  The buyer-assembled wizard (box tier → fill from the catalogue) is gone;
  a HomeKrafter lists a hamper they assemble and price themselves, and
  `/hamper` is the catalogue filtered on the flag. The flag must stay
  *only* a filter — the moment it decides visibility, pricing or
  eligibility, "a hamper is an ordinary listing" stops being true and the
  duplication comes back. A hamper still appears in `/shop`, search and its
  category; hiding it there would cost the kitchen sales for ticking a box.
  The `Hamper`/`HamperItem`/`HamperBox` tables and `POST /cart/hamper-items`
  survive **only** so pre-M18 orders still render — don't build on them.
- **`OTP_TEST_CODE` is scoped to `OTP_TEST_PHONES` and never applies to an
  admin.** `otp/verify` creates an account for a number it doesn't
  recognise, so a fixed code that worked for any number would be a
  complete authentication bypass — sign in as anyone, including a
  HomeKrafter whose payout details you could then change. Both env vars
  must be set or the bypass doesn't exist. Delete `OTP_TEST_CODE` the day
  real SMS works.
- **Every path that writes `Order.status` owes the buyer a message.**
  Three modules do (`OrdersService`, `SellerOrdersService`,
  `AdminOrdersService`) and all three go through
  `OrderNotificationsService`, never a bare `notify()`. Use `void` — a
  paid order must not roll back because a message failed. Transactional
  notification categories default to **WhatsApp on**; `promo` never does,
  because a WhatsApp block is per-sender and one promo would cost every
  future order update to that person.

## Deliver to ISB (2026-09-17) — the one delivery we do ourselves

`server/src/common/delivery/isb-campus.ts` is the only place that decides
what campus delivery means. `Order.deliveryMode` is `standard` |
`isb_campus` (wire value **`isb-campus`**), default `standard`, and
nothing is backfilled — no order placed before this was hand-carried
anywhere.

The owner's brief: a buyer at ISB picks "Deliver to ISB", pays no
delivery cost, and we carry it onto campus as soon as the maker has
packed it. Everything else is a courier job, and the Shadowfax
production keys are still not live — so this is the one delivery path
that works end to end today without a carrier account.

- **The server writes the destination; the request never does.** A
  campus order ships to `ISB_CAMPUS_ADDRESS`, ignoring `defaultAddressId`
  and every per-item address — including a gift recipient's. Otherwise
  free hand-delivery is claimable for an address in another state: no
  fee charged, no courier booked, and the order simply never moves.
- **The fee is zero whatever the platform charges.** `deliveryFee` is an
  admin setting that happens to be 0 today; the offer has to survive
  somebody setting it to 40, so `campusAwareShippingFee` forces it.
- **No courier is ever booked, and nothing is recorded.**
  `ShippingService.bookForOrder` returns early — not a `failed`
  consignment, because nothing failed. The kitchen marks it packed, we
  collect, the order closes by hand, exactly like the food half (M57).
- **`deliveryModeFromWire` exists because the wire value is hyphenated
  and the Prisma member is not** (`isb_campus` via `@map`). Comparing a
  request value against the enum directly compiles, typechecks and is
  never true — every campus order would quietly become a standard one
  with a fee and a courier. Parse once, there.
- **One address row per buyer, not one per order.** It carries
  `ISB_ADDRESS_LABEL` and is updated with the drop detail of the order
  being placed, so a weekly buyer keeps one "ISB campus" entry.
- **It is filtered out of every picker**
  (`client/lib/checkout/campus-delivery.ts`). It has to exist as a real
  `Address` so orders, labels and old receipts render a destination — but
  picking it under "Deliver to me" would place a *standard* order to
  campus, with a fee and a courier for a parcel we were going to walk
  over. That is the same inconsistency arriving by a second door. It
  stays visible in the address book, which displays rather than chooses.
- **Both order screens say it** — "Hand-delivered on the ISB campus" for
  the buyer, "We collect this one" for the kitchen, whose part still ends
  at packed but whose screen otherwise implies a rider is coming.
- **The buyer is not asked where on campus** (owner, 2026-09-17, reverses
  the first version of this). The spot depends on who is carrying the
  parcel and what is open, neither of which is knowable while somebody is
  paying. Checkout promises a message instead
  (`CAMPUS_PICKUP_PROMISE`), an operator names it on the live order —
  `Order.pickupSpot`, via `PATCH /admin/orders/marketplace/:id/pickup-spot`
  (scope `orders`, audited, campus orders only) — and **writing it emails
  the buyer**, through the ordinary `order` category where email is on by
  default. `campusDrop` is still accepted so a client already shipped is
  not refused; the only thing still asked for is a phone, which falls
  back to the account's and is refused if there is neither.
- **Nothing invents a spot.** NULL means nobody has said yet, and every
  surface says exactly that. The packed message names the spot if one is
  set and otherwise repeats the promise — in `CAMPUS_PICKUP_FOLLOWUP`,
  not `CAMPUS_PICKUP_PROMISE`, because "once the maker has packed it" is
  right at checkout and reads as a mistake in the message announcing that
  it has just been packed.
- **The spot reaches the buyer verbatim**, the way a moderation reason
  does (M22): those words are the only thing telling somebody where to
  walk, and a notification layer paraphrasing them sends them to the
  wrong gate. Re-sending is allowed and notifies again — a gate closes, a
  rider is rerouted, and a silent correction is worse than a second
  message.
- **ISB is the only destination checkout offers (2026-09-20, owner).**
  `client/lib/checkout/destinations.ts` holds `DESTINATION_OPEN`: "Deliver
  to me" and "Send as a gift" render **disabled with a "Coming soon"
  pill**, and ISB is what a buyer arrives on. `resolveDestination` reads
  the stored pick through the layout and the flags, so a stale `me`/`gift`
  (the initial state, or the product page's gift intent) lands on ISB, and
  the **food layout, which has no campus control, reads `isb` as `me`** — a
  food basket must never be placed as a free campus order the screen never
  offered. Reopening one is a flip in that map; all open is the old
  screen. **It is the web's gate only:** `POST /orders` still takes a
  standard order and the native app has no ISB option, so refuse it
  server-side (the `foodOrdersOpen` shape) only once both offer ISB.
  **Known gap:** step 3's gift wrap and message card travel only with
  "Send as a gift" (`giftWrap: isGift ? …` and `gift` in
  `handlePlaceOrder`), so on an ISB order they are shown and not saved.

## A listing's photos are a list (2026-09-17)

`Product.images` has been `ProductImage[]` since M2 and `ProductGallery`
always drew a main image plus a thumbnail row — but every write path took
a single `imagePath`, deleted every row and created exactly one, and the
thumbnails were not controls (no state, no swap, no viewer). Measured: 34
of 34 dev-database products held exactly one image, so the row had never
rendered for anybody. Both halves were fixed together; either alone is
still nothing a buyer can use.

- **`server/src/seller/listing-photos.ts` decides everything.**
  `imagePaths: string[]` (cap `MAX_LISTING_PHOTOS` = 6, matching
  `PhotoUpload`'s own default) with **index 0 the primary** — the product
  card, the OpenGraph image and the JSON-LD image, so its identity
  matters beyond the gallery. The single `imagePath` is **still
  accepted** (the native app ships its own compiled client, and
  narrowing a request value breaks clients already in people's hands);
  a request carrying both is answered by the list.
- **An empty list is an answer, absence is not** — `[]` means "remove
  the photos", omitting the field leaves the rows alone. The
  `parseStock` distinction, one column over.
- **The primary or the set re-queues; a reorder below it does not**
  (`photosChangedMaterially`). New imagery is something nobody approved;
  reordering four approved pictures is tidying, and re-queueing that
  teaches a kitchen not to touch its own gallery (M22).
- **Both forms and the admin one use `PhotoUpload`**, the same grid the
  storefront gallery uses — not a second upload recipe. Both write the
  same `ListingFormValues.imagePaths`, so switching between the guided
  and long forms still loses nothing (M45).
- **The gallery's thumbnails are `<button>`s** — a div with `onClick`
  does not fire on Enter or Space (M22's product-grid bug) — and ←/→
  move selection *and* focus. The full-screen viewer owes the whole M16
  dialog contract and honours it: focus in, shared `trapTab`, Escape,
  focus back to the opener, scroll lock. One photo renders no thumbnail
  row, no expand button and no counter: a gallery's furniture around a
  single picture reads as something that failed to load the rest.

## A dashboard figure is not a row count (2026-09-17)

**Every order is written at `pending_payment` before it is paid**, and
the cart is emptied in the same transaction — so every buyer who opens
the payment sheet and closes it leaves a row behind carrying a full
basket total nobody paid. Four figures summed those rows: a kitchen's
"Today's revenue" and "Today's orders", platform GMV and its daily
series, and the seller analytics revenue series. Measured with one paid
₹640 order and one abandoned checkout for the same item, the kitchen's
dashboard read **₹1,280**, and dev-DB GMV overstated by ₹4,084 (35%).

`server/src/common/orders/order-money.ts` is the one place that decides,
in both a Prisma `where` and a `$queryRaw` fragment. **Never inline the
status list at a call site** — the defect was four call sites each
deciding for themselves and three deciding nothing.

- **`COUNTED_ORDER_STATUSES` answers "did an order happen?"** —
  everything a buyer actually placed, cancellations included.
- **`REVENUE_ORDER_STATUSES` answers "is this money?"** — the same set
  less `cancelled`, because a cancellation refunds the buyer. `returned`
  stays in: a return moves no money on its own, an admin resolves it, so
  dropping it would understate what a kitchen is owed.
- **Neither is the payout rule.** `SellerPayoutsService` still pays on
  `delivered` alone and remains the authority on money actually earned;
  these two say what a *dashboard* may claim, which is looser and more
  immediate ("nothing delivered yet today" is not "you sold nothing").
- A cancelled order also leaves `topItems`/`unitsSold` alone — a refunded
  order must not make a listing look like a bestseller.

## Trust & money loops (M15) — don't quietly reopen these

Phase 1 of `docs/PRODUCTION-AUDIT.md` closed five loops that had been
built from one end only. Each carries a rule that is easy to undo by
accident:

- **A review needs a delivered order.** `POST /reviews` refuses anything
  else. Don't relax it to "any signed-in user" for testing convenience —
  an open review endpoint on a platform built on trusting a stranger's
  kitchen is a review-bombing surface. Seed a delivered order instead.
- **Denormalised aggregates are recomputed from rows, never
  incremented** — `Vendor`/`Product`/`Seller` `rating`+`reviewCount`
  (`ReviewAggregatesService`) and `Vendor.followerCount`. Any new path
  that hides, un-hides or deletes a review **must** call the recompute,
  or a moderator's action silently doesn't apply.
- **Cancellation closes at `packed`; returns close 7 days after
  `deliveredAt`.** Both are enforced server-side; the UI only decides
  what to *offer*. `deliveredAt` is stamped wherever an order reaches
  `delivered` (seller advance, admin override) — a new transition path
  has to stamp it too or the return window silently falls back to
  `placedAt`.
- **A return request moves no money.** An admin resolves it. Auto-refund
  would make the most abusable path the most frictionless, and the loss
  lands on a home cook.
- **Order cashback is off (2026-09-19, owner: "remove cashback from
  wallet").** `CASHBACK_RATE = 0` in `server/src/common/pricing/pricing.util.ts`
  is the switch, **kept at 0 rather than deleted**: `Order.cashbackEarned` is
  a checkout *snapshot*, and both the credit (`payWithWallet`,
  `markPaidByRazorpayTx`) and the reversal (`cancelOrder`, `refundOrder`)
  read the snapshot, never the constant. Deleting one half while a
  non-zero-snapshot `pending_payment` order exists pays or claws back money
  the other half never moved — so an order quoted a cashback before the
  removal is credited if paid and reversed if cancelled, symmetrically. The
  client and mobile shared pricing no longer export
  `CASHBACK_RATE`/`computeCashback` (pinned by a spec); no screen computes
  or promises a figure and the loyalty perks promise none. The enum value
  `WalletTransactionCategory.cashback` stays (legacy rows, and the 3%
  top-up bonus is filed under it). `cashbackEstimate`, `cashbackEarned`,
  `pendingCashback`, `lifetimeSaved` and `walletCashback` still return
  (0 or legacy) because installed native builds read them. **`lifetimeSaved`
  is a frozen running total of cashback** — no server code writes
  `LoyaltyAccount` from it, so it never drove a loyalty tier.
  `WalletBalanceCard` is the balance and nothing else.
- **A cancellation *does* refund — and must reverse any cashback the order
  was promised (legacy-only since 2026-09-19).** Cashback landed at
  `placed`; refunding the total while leaving it meant place-then-cancel
  paid the buyer, repeatably (M22). New orders snapshot `0`, so the reversal
  only fires for an order placed before 2026-09-19 or one pending payment at
  the deploy — keep it. Any new path that gives money back owes the same
  question: what else did placement hand over?
- **An order is refunded through the order's own endpoint, never by
  crediting the wallet (M26).** `POST /admin/orders/:type/:id/refund`
  flips `Order.refundStatus`, takes an `Idempotency-Key`, refuses an
  unpaid order and is audited. `POST /admin/wallet/:userId/refund` does
  none of that — the admin order screen used it for months, so the same
  order could be refunded again the next day and three clicks credited
  three times (measured: ₹2,749 → ₹7,246 on a ₹1,499 order). The wallet
  endpoint is for an adjustment that is genuinely not an order refund.
  **Any new money button owes an idempotency key minted once per
  operation, not per click** — a per-click key does nothing for the retry
  that a timeout provokes.
- **`POST /admin/payouts/:id/pay` records a settlement, it does not
  perform one.** There is no payout provider. The `reference` is the only
  link to a real transfer. Both payout decisions are one-way.
- **A customer replying to a `resolved` ticket reopens it** — the admin
  queue's "waiting on us" count depends on that being true.

## HomeKrafter profiles & verification (M16) — the badge is the product

`VendorProfile` (1:1 with `Vendor`) and `VendorPhoto` hold everything a
buyer reads before trusting a stranger's kitchen. Rules that are easy to
undo by accident:

- **A seller can never set their own verification.** `fssaiVerified` /
  `identityVerified` / `addressVerified` are absent from
  `UpdateSellerProfileDto`; `forbidNonWhitelisted` turns an attempt into
  a 400. The only write path is
  `PATCH /admin/sellers/:id/verification`, which audits before/after.
  Adding these to the seller DTO "for convenience" destroys the only
  thing making the badge worth anything.
- **Submitting a changed `fssaiNumber` clears the verification.**
  Otherwise editing the thing being verified preserves the badge that
  verified it.
- **`fssaiNumber` never enters the public payload.** The buyer needs the
  verified fact, not the licence identifier.
- **Trust score, achievements and completion are computed on read**
  (`VendorProfileService`), never stored — same rule as M15's rating
  aggregates. `cancellationRate` is `null`, not `0`, before anything has
  closed.
- **Never render the trust score as a bare number to a buyer.** The
  storefront shows the tier plus every signal, met and unmet. A score
  with no working shown is a platform-invented metric nobody can act on.
- **Keep `/seller/storefront` and `/seller/profile` separate.** The
  first is the four catalogue fields that ride on every product card;
  the second is the story/hours/policies nothing else reads. Merging
  them puts a return policy on every listing query.
- **An empty profile renders as a shorter page, not an empty one.**
  Every section is conditional. A kitchen approved this morning is the
  normal case, and the completion meter — in the portal, aimed at the
  person who can fix it — is where gaps get named.

## Occasions & guides (M16) — dates are set by a person

- **A HomeKrafter can now *ask* for one (M50), and that is not the same
  thing.** The picker used to say "ask an admin to add it" with no way to;
  `POST /seller/taxonomy-suggestions` files a `TaxonomySuggestion` and an
  admin approving it on `/admin/catalog/suggestions` mints the row. Two
  rules: **the ask must never become the write** — the approve code lives
  in `src/admin/` for exactly the scan below, and
  `occasion-admin-only.spec.ts` now pins the seller controller as
  create-free — and **a refusal carries a reason, verbatim** (the M22
  rule), because a decline with no sentence is how people stop asking.
  Same machinery covers categories, which had the identical dead end.
- **Only an admin creates an occasion (M43), and the route is the gate.**
  `POST /admin/collections/occasions` is the single writer; there is
  deliberately no `/seller/*` equivalent, and
  `server/test/unit/occasion-admin-only.spec.ts` fails the build if one
  appears. A HomeKrafter *tags* a listing with an occasion — they do not
  mint one. This is not permissions hygiene: occasions are a shared
  vocabulary the whole catalogue browses by, and one anybody can add to
  stops being one ("Diwali", "diwali " and "Deepavali" as three hub pages
  splitting a festival's traffic, unmergeable). The **create row on
  `<Combobox>` is a prop, not a permission** — withholding it hides a row
  in a menu and nothing more. A duplicate name is a **409 naming the
  existing occasion**, never a silent de-duplication: handing back the
  existing row makes the admin believe the date and tagline they typed
  were saved onto it.
- **`components/ui/Combobox` is the searchable picker** (M43) — WAI-ARIA
  editable combobox, list autocomplete, single or multi, no dependency.
  Reach for it instead of a `<select>` or a chip wall wherever the list
  grows over time. Focus stays on the input and the active row rides on
  `aria-activedescendant`; don't reimplement that with a focusable list,
  which is the version that breaks Enter and Space.
- **`Occasion.celebratedOn` is an absolute date, not a recurrence rule.**
  Diwali, Raksha Bandhan and Karwa Chauth are lunisolar and land on a
  different Gregorian date every year. Never add a "repeats yearly" flag
  or an `MM-DD` column — it would be wrong for exactly the occasions the
  hub exists for. An admin rolls them forward on
  `/admin/collections/occasions`.
- **`null` is evergreen, not missing.** Birthdays and thank-yous have no
  season; `/collections` lists them separately rather than giving them a
  countdown.
- **`lib/occasions.ts` never reads the clock** — every function takes
  `now`. That is what lets a Server Component compute a countdown once
  and ship it as text without re-deriving "today" during hydration
  (the M12 React #418 lesson). Any page rendering a countdown needs
  `revalidate` too, or a static prerender freezes it at build time.
- **A `Collection` is a gift guide with its own page** (`/guides/[slug]`),
  not only the curated ordering behind an occasion. `occasionId` stays
  optional — a standalone guide is normal. Don't merge the two routes:
  that would cap an occasion at one guide forever.

## Pre-order availability (M16) — absence is never a closure

Three switches, kept apart on purpose: `VendorProfile.workingDays` (the
weekly pattern), `VendorBlackoutDate` (specific exceptions),
`VendorProfile.prepTimeMins` (how much notice). Merging any two makes one
silently override another — the same reason `Product.isAvailable` and
`moderationStatus` stay separate.

- **No working days stated = open every day.** No prep time stated = the
  platform's 90-minute default, never zero. A HomeKrafter who has filled
  in nothing must not silently stop taking orders.
- **`getScheduleDays` was extended, not replaced.** Passing no
  `availability` reproduces the pre-M16 behaviour exactly. Keep it that
  way — every caller that doesn't know a vendor still needs a working
  scheduler.
- **Closed days render struck through, not dropped**, with the reason in
  the button's accessible name. A date that just isn't there reads as a
  bug.
- **Blackouts are specific dates, never a recurrence rule.** The weekly
  pattern already exists; this is the exception to it.

## Accessibility floor (M16) — what every new surface owes

- **`.hk-sr-only`** (`styles/globals.css`) is the screen-reader-only
  class. Don't copy a local one into a module — three had already been
  duplicated, and a recipe that gets one property wrong (`display: none`
  hides it from assistive tech too) fails invisibly.
- **A focus ring on a dark surface reads `--hk-focus-ring` (M34).** The
  global floor was a flat `--hk-pine`, which is **1.23:1 on
  `--hk-pine-deep`** — so on the footer, which is on every consumer page,
  a keyboard user lost the ring entirely for the last fifteen links of
  every page on the site, and the same held on both portal topbars, the
  dark PromoBand, the wallet card and the reel viewer. Every container
  painted pine-deep or the pine gradient now sets `--hk-focus-ring:
  var(--hk-gold-bright)` in its own rule, next to the background that
  causes it; the variable inherits, so one line covers everything inside.
  Two rules: **write the ring as `var(--hk-focus-ring, var(--hk-pine))`**,
  never the bare token, so a component that later lands on a dark surface
  stays visible — all 42 that hardcoded it were converted — and **a dark
  button on a light page needs none of this**, because `outline-offset`
  puts its ring on the page behind it. (`DepartmentTiles`' `.chipOn`
  gold-bright override was removed on 2026-09-19 for exactly that reason: it
  set the ring on a chip whose ring is drawn on the white page, ~1.6:1, under
  the 3:1 a focus indicator needs.)
- **`prefers-reduced-motion` is honoured globally (M34), so a component
  writes its own rule only to do something other than stop.** Six modules
  had opted in individually and about seventy had not, including the
  drawer slide and every hover transform. The CSS floor is in
  `globals.css`; the JS half is **`lib/motion.ts`**, and it is not
  optional — `element.scrollTo({ behavior: "smooth" })` is a script
  instruction and ignores the media query completely, so any scripted
  scroll takes `scrollBehavior()` rather than a literal.
- **A dialog owes three things**, not one: move focus in on open, trap
  Tab at both ends, restore focus to whatever opened it. `aria-modal`
  without them is a claim the page doesn't honour. **Use
  `lib/focus-trap.ts`** (`FOCUSABLE` + `trapTab`) — never write the
  selector or the wrap arithmetic again. `MobileDrawer` and
  `LocationPrompt` honoured all three from M16 but each held a private
  copy of the recipe, and `ReelViewer` — a full-screen player claiming
  `aria-modal` — honoured only the scroll lock from the day it shipped
  until M29. It survived review because the markup is right and a mouse
  never notices; only pressing Tab finds it. `lib/focus-trap.spec.ts`
  now fails the build on a private copy or on an `aria-modal` component
  that doesn't import the shared module, and
  `e2e/tests/focus-traps.spec.ts` presses the keys for all three.
- **Anything hidden off-screen must leave the tab order.** A
  `transform: translateX(100%)` panel is still focusable; use
  `visibility: hidden` (delay the transition so the animation survives).
  `aria-hidden` over focusable elements is itself a violation.
- **Icon-only buttons need `aria-label`.** `<Button variant="icon">`
  exists precisely so this is not forgotten.
- **A card that navigates is a link, not a `role="button"` div.** React's
  `onClick` on a div does *not* fire for Enter or Space, so a
  `role="button" tabIndex={0}` card is focusable and un-openable — which
  is exactly what every product grid shipped until M22. Use the stretched
  link (`ProductCard`'s `.nameLink::after` covering the card, buttons
  lifted above it with `z-index: 1`); it also buys open-in-new-tab, which
  a div never had. If a div genuinely must be the button, it owes an
  `onKeyDown` for both keys — `client/lib/keyboard-activation.spec.ts`
  fails the build otherwise.
- **`ImageSlot` needs a real `alt`** — see its section above.

## Auth & identity (M17) — three ways this broke at once

All three shipped, were reviewed, and were manually tested. None of them
had a test, and none was visible from reading the happy path.

- **An approved HomeKrafter's password is issued *to* them, and dies on
  first use (M32 — this reverses the rule below; show-once since M37).**
  Approval mints the account (`authProviders: ['phone']`) **and** a
  temporary password, returned once in the approve/issue response and
  stored only as a hash, because no provider key is set and the invite
  link reaches nobody. The old rule — "an admin never sets a credential,
  and must never be able to" — was protecting a principle by leaving
  every real kitchen with an account and no door. What preserves its
  substance: `mustChangePassword` is enforced in `JwtAuthGuard` (403
  `PASSWORD_CHANGE_REQUIRED` on every route but the change screen), the
  plaintext is never stored (a lost one is re-issued, not re-read), and
  the act is audited. **Restore the original rule once SendGrid/Twilio
  exist.**

  **Onboarding state is three-valued, and `mustChangePassword` alone
  cannot express it.** That flag is `false` both for a kitchen that
  arrived and chose a password *and* for one that was never given a
  credential, so the two-state version reported all thirteen existing
  production HomeKrafters as "onboarded" with zero sign-ins between them.
  `mapSignInState` reads `passwordHash` too: `awaiting` (issued, unused) ·
  `onboarded` (has a password of their own) · `no_credentials` (none at
  all — pre-M32, and the list with the most work attached). Any new
  surface answering "has this kitchen actually got online" owes the same
  three-way split.
  Everything below still holds: A one-time code therefore remains a first-class sign-in and
  **any surface offering to sign a HomeKrafter in must offer it**:
  removing it gives every real kitchen "Incorrect email or password" for a
  password that never existed.

  **M25 collapsed the form to one field and kept that door open, by
  status.** `POST /auth/continue` answers **409** (not 401) when the
  account exists with `passwordHash: null`, and the form turns that into
  the code route automatically. If you ever change that branch to a 401
  "for consistency", you have re-broken supply-side onboarding — the
  end-to-end path is pinned in `test/e2e/auth-continue.e2e-spec.ts`
  ("the approved HomeKrafter case"). "Use a code instead" is also always
  visible on the form, deliberately, not only after a failure.

  **M21 added the second door.** Approval sends a single-use, 7-day
  set-password link by email and SMS (`SellerInviteService`), which is
  why `resetPassword` adds `email` to `authProviders` — the account stops
  being phone-only the moment they use it. The link is minted through the
  same `PasswordResetToken` machinery as a reset, deliberately: it is
  single-use, expiring and session-revoking, and **a plaintext password
  must never be emailed**. That credential would sit readable in an inbox
  forever, could not be rotated, and on this platform is the one that can
  change payout details.
- **A failed refresh is never an answer, and a session ends only on one
  (2026-09-19).** `http.ts`'s refresh resolves `ok | rejected | unavailable`:
  only a 401/403 with **no newer token in storage** ends the session
  (`clearSession()` + redirect); a 429, 5xx, network failure, timeout or
  non-JSON body keeps it and throws the status-0 `ApiError` — the
  `session-answer.ts` rule applied to the refresh, which had never asked it
  (a 429 from the throttler was signing admins out). The refresh token is
  **re-read from `localStorage` under a Web Lock** (`navigator.locks`,
  `hk-auth-refresh`) before it is posted, and a tab adopts a sibling's
  rotation instead of replaying a spent token; `session.ts`'s memory is a
  **cache** of `localStorage` that follows the `storage` event, **not a
  second source of truth**. **`AuthContext` restore and uploads go through
  `refreshSessionNow()` from `http.ts` — never post a token themselves.**
  `lib/api/auth.ts#refreshSession` is the raw endpoint (no lock, no
  re-read) and is documented as such. Server side, a replay beyond the 10 s
  grace revokes **its own chain** (`RefreshToken.replacedByTokenId`), never
  the user's other sessions — the old revoke-everything blast radius was the
  "admin keeps getting logged out" report. `docs/ERROR-HANDLING.md` §6.
- **A failed request is never an answer, and `/seller/me` is where that
  bit (M39).** `getMySeller`/`getSellerVendor` ended `catch { return
  undefined }`. `/seller/me` is **not** in `PASSWORD_CHANGE_EXEMPT`, so
  an admin-issued temporary password makes it answer **403
  PASSWORD_CHANGE_REQUIRED** — on purpose, pinned by
  `server/test/e2e/temp-password.e2e-spec.ts`. Swallowed, that 403 became
  "this account has no kitchen", `SellerShell` rendered **"Sign in as a
  HomeKrafter"** at somebody who had just typed the right password, and
  its button returned to `/login`, whose "You're all set" card sent them
  straight back. A closed loop with no sign-in form in it, and the same
  swallow did it for a 500 or a dropped connection — which is why it
  looked intermittent. Now: **404 alone returns `undefined`**, everything
  else throws (`lib/api/seller-me-contract.spec.ts`); `AuthContext` keeps
  `failed` apart from `answered` and exposes `sellerLoadFailed` +
  `retrySellerRecord`; `SellerShell` has **four** states, and a failure
  gets a retry, never a rejection. `http.ts` routes the code to
  `/set-password` from wherever it lands — before M39 the client had
  **zero** references to a code the server invents so a client can act on
  it. Don't "fix" a future version of this by exempting `/seller/me`:
  that disables the control instead of handling it.
- **`/set-password` needs a way out for somebody who was never given
  one.** It asks for "the password you were given"; a HomeKrafter who
  signed in with a **one-time code** — the door that exists because the
  invite reaches nobody — has none, and met an unfillable form with no
  link off it. `resetPassword` already sets a password without the old
  one and clears `mustChangePassword` (its own comment says the forced
  gate must let them through), so the screen links to `/forgot-password`.
  A route, not a new endpoint and not a weaker guard.
- **One box decides its own type, and the two parsers are NOT twins.**
  `server/src/auth/identifier.util.ts` (libphonenumber-js, region `IN`) is
  the authority; `client/lib/auth/identifier.ts` only enables the button
  and picks the label. Unlike `lib/geo.ts` and its server copy, these are
  *allowed* to disagree — but only in one direction. The client must stay
  **looser**: a false positive costs one request and a clear 400, while a
  false negative strands somebody at a dead button with a valid number
  typed in and nothing to fix. Never "tighten" the client to match.
- **Never resolve the signed-in seller from `lib/data`.** Use
  `GET /seller/me` (`getMySeller()`). The mock list contains only seeded
  kitchens, so a lookup for a real one misses — and falling back to a
  demo record shows one HomeKrafter another's name and `vendorId`.
  Anything derived from a session must fail empty, never fall back to a
  fixture.
- **A login form must use what was typed.** `/admin/login` called a
  hardcoded-credential helper and threw its inputs away — full admin to
  anyone who opened a publicly routable page. Check the role the *server*
  returns; don't trust which form was used.
- **No credential belongs in a client module.** `AuthContext` is
  `"use client"`, so its constants ship in the public bundle: the seeded
  admin's email and password were readable with view-source. Demo
  accounts are documented in `docs/TESTING.md` and typed into the normal
  form — there are no "continue as demo ___" buttons, and adding one back
  reintroduces this.
- **`@BooleanField()` is the only correct way to declare a boolean
  request field.** The global pipe's `enableImplicitConversion` turns
  every non-empty string into `true`, so a bare `@IsBoolean()` read
  `"false"` as `true` — on the verification badge, wallet auto-top-up and
  more. See `server/src/common/decorators/boolean-field.decorator.ts`.
- **argon2 parameters live in `server/src/auth/hashing.ts`, and nowhere
  else (M31).** Never call `argon2.hash` bare — that is how all seven
  call sites ended up on the library's defaults (`m=65536, t=3, p=4`),
  which nobody chose and which put four lanes on the production box's one
  core. Passwords use the OWASP argon2id reference config
  (`m=19456, t=2, p=1`); one-time codes are cheaper on reasoning written
  out in that file. `argon2.verify` stays parameterless — it reads the
  cost from the stored digest, which is what lets old hashes keep working
  while `AuthService.maybeRehash` upgrades each one in the background on
  its owner's next sign-in. Both sets are pinned by
  `server/test/unit/hashing.spec.ts`.

## Tests (M17) — `docs/TESTS.md`

`cd client && npm test` · `cd server && npm test` · `cd server && npm run
test:e2e` (needs `TEST_DATABASE_URL` — see `docs/TESTS.md`). CI runs all
of it plus typecheck, lint and both builds.

**Structural specs are a layer of their own, and they exist because each
one caught a silent failure.** `vendor-privacy.spec.ts` (no public read of
a pickup address), `rbac-structure.spec.ts` (every portal controller
role-gated), `focus-trap.spec.ts`, `keyboard-activation.spec.ts`,
`silent-failure.spec.ts`, `vendor-avatar.spec.ts`,
`shared-boundary.spec.ts` (nothing in `client/lib` reaches for something
only the web has), and since R4 `rider-export-privacy.spec.ts` (the data
export reads nothing of anyone else's), `rider-legal-parity.spec.ts` (the
consent version the server checks and the page prints is one string),
`rider-throttle-ip-floor.spec.ts` (the safety routes keep the per-IP limit),
`location-retention.spec.ts` (the purge owns its timer and reads no dispatch
flag), `h3-import-boundary.spec.ts` (`h3-js` has one import site), `rider-push.spec.ts`
(a lock-screen push reads no address, name, phone or amount) and rider/'s
`locationPromptGuard.spec.ts` (nothing else may reach an OS location prompt),
`lib/admin-riders/kyc-privacy.spec.ts` and rider/'s
`testReferences.spec.ts` (a comment that cites a test cites one that
exists). They scan source text,
so two rules: **strip comments before scanning** — this repo quotes
decorators in prose constantly, and a scan that counts a comment as code
fails *open*, which is how `rbac-structure.spec.ts` reported three
ungated controllers as gated — and **keep the allowlist a registry with a
stated reason per entry**, so a rename fails the build instead of
silently widening it.

**And strip them with `lib/testing/strip-comments.ts`, never a regex
(2026-09-06).** Every one of these specs carried the same one-liner, and
it failed open in the *other* direction: this file writes route patterns
in prose constantly — `/seller/*`, `/admin/*`, `POST /auth/*` — and each
contains the two characters that open a block comment, so the regex read
one as an opener and deleted every line to the next closer. Measured:
**27 files under `client/` and 10 under `server/src`** carry unmatched
openers; `AuthContext.tsx` was 58% visible, `ConsumerChrome.tsx` 21%, and
`seller/seller.controller.ts` **54% visible to the RBAC scan that fails
the build on an ungated portal controller**. The replacement is a state
machine (inside a block comment nothing opens a second one, and strings
are tracked); `server/` keeps a pinned twin because it is a separate
package, held in step by `strip-comments-parity.spec.ts` the way
`geo-parity` holds `geo.ts`. The rule underneath both directions: **a
structural scan that fails open is worse than no scan, because it reports
success.**

**`RolesGuard`'s fail-closed rule only covers `/api/v1/admin`.** Three
admin-privileged routes hang off controllers most of whose routes belong
to the signed-in customer — `POST /orders/:id/refund`,
`POST /wallet/adjust`, `GET /users/:id` — so they carry a *method-level*
`@Roles('admin')` that neither the path rule nor a class-level scan sees.
They are pinned by name in `rbac-structure.spec.ts`'s
`ADMIN_ROUTES_OUTSIDE_ADMIN`. **Adding a privileged route to a mixed
controller means adding it there too**; two of the three move money, and
without the decorator every signed-in shopper can call them.

**Two contract harnesses run the clients' real `api` modules against the real
server (R4).** `cd rider && npm run contract` and `cd client && npm run
contract:admin` boot the built `server/dist/main.js` on a scratch Postgres
(every migration applied from zero; a minimal environment and a temp working
directory, so no `.env` and no provider key reaches it) and walk one story
through `rider/src/api/**` and `client/lib/api/admin-{riders,sos,zones,
deliveries,rider-money}.ts`, checking each response against the shape the
client's types promise with `null`, absent and missing kept apart. They fail
if a route the client can call was never reached (the admin one also checks
exported functions) and if the run leaves a row behind, so **a new route in
those modules needs a story step**. What they found, and no unit test had:
`Rider.deliveredCount` had three readers and no writer, a bare `to=YYYY-MM-DD`
dropped the last day of the week, an SOS rider's `phone` arrives `null`. Their
shape and route specs also run under each package's plain jest. Not a browser
and not a device: no screen is rendered. `client/test-contract/README.md` and
`rider/README.md` ("Contract test") have the flags; the server boot logic is
`server/scripts/contract-server.mjs`, and `rider/scripts/contract-run.mjs`
still carries an older copy of it — change both.

Three layers: pure functions in `client/lib/**/*.spec.ts`, services with a
stub Prisma in `server/test/unit/`, and **a real Nest app against a real
Postgres** in `server/test/e2e/`. Prisma is never mocked in the e2e layer
— every rule worth guarding here is enforced by a query, and a mocked one
would test the mock. Compute expected values by hand; a number recorded
from a run locks in the bug.

## SEO — every new public route owes three things (M15)

`lib/seo.ts` is the seam: `pageMetadata()` for title/description/
canonical/OG in one call, `jsonLdProps()` for structured data,
`SITE_URL` from `NEXT_PUBLIC_SITE_URL`.

1. **Metadata** — `export const metadata = pageMetadata({...})`, or
   `generateMetadata` for a dynamic route. Never hand-roll a `Metadata`
   object; that's how a page ships a title and no canonical.
2. **`app/sitemap.ts`** — add it if it's public and indexable.
3. **`app/robots.ts`** — add it to `disallow` if it's behind a login,
   per-visitor, or a dev surface.

A `"use client"` route file **cannot export `metadata`** — split a server
wrapper the way `app/cart/page.tsx` → `components/cart/CartPageClient.tsx`
does. Only claim `aggregateRating` in JSON-LD where reviews actually
exist.

**Never put a `loading.tsx` over a route that can `notFound()`.** A
`loading.tsx` is a Suspense boundary; a dynamic route behind one starts
streaming — status line included — before the page body runs, so a later
`notFound()` can't set 404 and the visitor gets a **soft 404** (right
page, 200 status). Measured during M15: a root `app/loading.tsx` made
`/product/nope` and `/storefront/nope` return 200; deleting it restored
404. Boundaries therefore live only on `/shop`, `/search` and `/snacks`
— never app-wide.

**And a boundary costs ~285ms of the wait it covers, so it must be
earning that (M31).** Once React commits a Suspense fallback it throttles
replacing it, so a boundary whose content resolves in 20ms still holds
the skeleton for about three hundred milliseconds. Measured on the
production build, client-side navigation to a painted `h1`: `/seller`
385–401ms with a `loading.tsx` versus 80–100ms without; `/shop` 361ms
with, against 46–90ms for `/gifts`, `/hamper` and `/collections`, which
never had one. The two **dashboard groups' boundaries were deleted** for
this reason and the seller sign-in got 4× faster.

The line to hold: a `loading.tsx` is worth it only where the page is an
`async` server component that genuinely `await`s data — `/shop`,
`/search` and `/snacks` do, and there the skeleton covers real server
work that a slow response would otherwise turn into a dead click.
**Never add one over a route whose page is a thin wrapper around a client
component** (every `/seller/*` and `/admin/*` page is): the RSC payload
is static, so the boundary covers nothing but its own throttle. If you
add a boundary anywhere, measure the navigation before and after — `node
e2e/login-timing-dom.mjs` for the portal, and see M31 in `CHANGELOG.md`.

## Policy pages are the client's wording, held as data (2026-09-21)

`lib/policies/` holds the **sixteen client-reviewed documents** (consumer /
sellers / compliance) as typed data; `components/legal/PolicyDocument`
lays them out in `LegalPage`; each route is a five-line
`app/<slug>/page.tsx`. They replaced M18's hand-written `/terms`,
`/privacy` and `/refunds` (URLs kept; `/cancellation-returns` is new, so
"Cancellation & Returns" and "Refund Policy" are two pages, as the client
sent them). The footer's four columns and the `/sitemap` page are built
from the same list; `/sitemap.xml` (`app/sitemap.ts`) is separate and reads
it too.

- **The sentences are the client's — never paraphrase, merge or "align"
  one to the product.** M18's rule ("written from what the code actually
  enforces") is superseded. Where policy and product differ (a seven-day
  return window and cancel-until-`packed` in the server vs "preferably 48
  hours" and "before accepted" in the text; Seller Terms §10 "may deduct
  platform commissions" vs the markup model; cookie/analytics wording vs no
  analytics in use) it is **raised with the owner, not edited over**.
- **Two tokens only** — `{{supportEmail}}`, `{{grievanceEmail}}` — resolved
  from `lib/legal.ts`. An unset detail renders "not published yet", never
  the client's `[INSERT …]`. `legalName` is Tics Foodworks Pvt. Ltd. (from
  the client's text); `address`, `supportPhone` and `grievanceOfficer` are
  still `TO BE FILLED`. The "not published yet" banner is shown only where
  `showsBusinessDetails` (grievance, `/contact`), and names what is
  missing. `POLICY_LAST_UPDATED` is bumped by hand.
- **A policy path may not start with `/seller`, `/admin` or anything
  `robots.ts` disallows.** `/seller-terms` rendered with no header or footer
  (`ConsumerChrome` and `LocationPrompt` match `startsWith("/seller")`) and
  was unindexable (robots disallows by prefix) — hence `/entrepreneur-terms`
  and `/content-ip-policy`. Pinned by `lib/policies/policies.spec.ts`.
- **Not built, because no content was supplied:** Seller Guidelines, Seller
  Support, Offers, Events, a "Consumer Policy" page. They are absent from
  the footer and `/sitemap`, not stubbed; adding one is an entry in
  `lib/policies/index.ts` and a page.
- **The rider documents are the exception (2026-09-25).** `/rider/terms` and
  `/rider/privacy` are *our* drafts, not the client's wording: they live in
  `lib/rider-legal/` with their own renderer (`components/rider-legal/`), print
  a version and an effective date instead of `POLICY_LAST_UPDATED`, take one
  extra token (`{{legalName}}`), stay out of `lib/policies/` and the footer
  (`rider-legal.spec.ts` fails the build if the registry reaches for that
  folder) and carry "Draft — requires legal review" in source. `/sitemap`
  appends them as a group of their own, `/sitemap.xml` lists them, and
  `LocationPrompt` is suppressed under `/rider`. The verbatim rule above does
  not bind them; the rule against promising what no job enforces does (see
  "Rider fleet").

## `ImageSlot` — how every image renders, uploaded or not

`components/placeholder/ImageSlot.tsx`:

```tsx
<ImageSlot
  ratio="1/1"              // any CSS aspect-ratio value: "1/1", "1.5/1", "16/5", "4/5"...
  label="mango_pickle_hero.jpg — front"
  size="1200×1200"          // optional export-size caption
  shape="rect"              // "rect" | "square" | "circle" (avatars/category tiles)
  compact                   // optional — smaller label chip, for dense thumbnail grids
/>
```

With a `src` it renders that image through **`next/image`** (M16, `fill`
over the wrapper's aspect ratio); without one it renders the
diagonal-hatch placeholder from the prototype. The `src` may be a bundled
asset (`/images/...`) or an upload (`/uploads/...`) — `ImageSlot` doesn't
care, which is why upload wiring needed no changes here.

Three props matter and are easy to forget:

- **`alt`** — the real description. Defaults to `label`, which is a
  *filename*, so any caller that knows the product/vendor name should
  pass it. `alt=""` is correct only when the name is already the next
  thing in the DOM (storefront banner, category tile, guide cover).
- **`sizes`** — defaults to a grid card. A 88px avatar or a 64px
  thumbnail must say so, or the browser downloads a viewport-wide image
  to fill it.
- **`priority`** — one or two per page, on the actual LCP element only.
  Marking everything priority is the same as marking nothing.

`images.remotePatterns` in `next.config.ts` is **empty on purpose**:
uploads are same-origin (nginx serves `/uploads/` — see `docs/DEPLOY.md`),
so nothing needs allowlisting. Don't widen it to `**` to make a CDN work.

**An upload goes through the optimiser (2026-08-30); until then it was
served `unoptimized`, and that was not a shortcut (M25).** `next/image`
resolves a local `src` against its *own* server on `127.0.0.1:3000`.
Bundled art under `public/` is served by Next, so the optimiser works.
`/uploads/` is served **only by nginx**, from
`/var/lib/homekrafted/uploads` — the Next process had no such route, so
the optimiser fetched its own 404 page and answered `400 "The requested
resource isn't a valid image"`. Every HomeKrafter-uploaded photo rendered
broken on the live site from M16 until M25 found it by uploading a real
photo to production; M25 answered with `unoptimized`, honest because
`image-pipeline.ts` had already capped and re-encoded the file, at the
open cost that one stored size served every slot. Now the `/uploads/`
rewrite in `next.config.ts` applies in **production too**, pointed at
the public origin: the optimiser's in-process fetch is answered by nginx
from disk, and a 260px card gets a 260px AVIF. Three things to know
before touching it:

- **A `public/uploads` symlink does not fix it** — tried on the box; Next
  does not pick up `public/` changes at runtime.
- **Public requests never hit the rewrite.** nginx matches `/uploads/`
  before it proxies to Next; the rewrite exists for the optimiser's
  loopback fetch and dev alone. Don't "tidy" it back to dev-only — that
  puts the 400 back on every uploaded photo.
- **`images.minimumCacheTTL` is a week, `qualities` is `[50, 75]`.** The
  four-hour default had every returning visitor re-fetching every image
  and the 1-vCPU box re-encoding evicted ones; a week matches `/videos/`
  and is not `immutable` for the same reason. Quality 50 exists for the
  landing hero's two grainy photographs (measured: half the bytes); a
  product photo stays on 75.

## Fonts & tokens wiring (established in M0 — don't re-derive this)

`app/layout.tsx` loads the families via `next/font/google` and exposes
each as a CSS variable on `<html>`: `--font-fraunces`, `--font-hanken`,
`--font-plex-mono`, `--font-kalam`, `--font-script`. `styles/tokens.css`
is imported first (verbatim copy, ships literal `'Fraunces', Georgia,
serif` etc. font stacks) and `styles/globals.css` imports second,
re-declaring `--hk-font-display` / `--hk-font-mono` to point at the loaded
font vars with the same fallbacks — later import wins the cascade, so
tokens.css never needs editing. Components should keep using
`var(--hk-font-display)` etc.; they'll resolve to the real loaded fonts
automatically.

**The body face is Hanken Grotesk since 2026-09-16** (DESIGN.md typography
phase 1; it was IBM Plex Sans, whose corporate-UI voice the refinement
direction is moving away from). Same three weights — 400/500/600 — so the
type ramp did not move. Three things about the swap:

- **`--hk-font-body` is declared in `tokens.extend.css`, not in the
  `globals.css` bridge**, and that is the whole reason it is an override
  of `tokens.css` rather than an addition. `mobile/ npm run theme`
  generates the native type scale from `tokens.css` + `tokens.extend.css`
  and **never sees `globals.css`** — declaring the swap there would have
  left the web on Hanken Grotesk and both apps on Plex Sans.
- **Its value carries the family name twice on purpose:**
  `var(--font-hanken), 'Hanken Grotesk', system-ui, sans-serif`. The
  browser resolves the var (next/font registers a hashed family name,
  never the literal); the theme generator reads the first *quoted* name to
  build `HankenGrotesk_400Regular` and friends, which is what
  `@expo-google-fonts/hanken-grotesk` exports. Changing either half means
  changing `mobile/scripts/generate-theme.mjs`'s `FAMILIES` map and
  `mobile/src/theme/fonts.ts` with it.
- **Fraunces is loaded as the variable face** (`axes: ['SOFT', 'WONK']`,
  no `weight`), because `font-variation-settings` does nothing to a static
  instance. `.hk-wonk` in `globals.css` is the display treatment DESIGN.md
  asks for — **display sizes only**; at body size the wonk reads as a
  rendering fault. It is on `/gifts`'s `<h1>` and nothing else so far
  (G3); a heading taking it should tighten tracking to about -0.02em with
  it, because Fraunces reads loose at display size. `.hk-annotation` is the Kalam mark: **max two per
  screen**, always `aria-hidden`, never the only place a fact is stated.
  Kalam is deliberately **not** in `tokens.extend.css` — no app screen
  draws an annotation, and a token there owes a font in the binary.

## Naming conventions established in M0

- Named exports for components (`export function Thing()`), not default
  exports — except page/layout files, which Next.js requires as default.
- `Thing.tsx` + `Thing.module.css`, same directory, same base name.
- Server components fetch via `lib/api` and stay `async function`; client
  components get a `"use client"` file suffix-free but directive-marked,
  usually named `ThingClient.tsx` when a server/client split is needed.
- Mock data ids are short area-prefixed strings (`pr1`../`vd1`../`ct1`..,
  see `lib/data/*.ts`), not slugs — `slug` is a separate field, faithful
  to how these will exist as real DB rows + URL-friendly slugs later.

## Standing decisions (carried from M0)

- ~~**`About` nav** points at `/`~~ — superseded: `/about` is a real route
  and the nav points at it.
- **Wishlist is in `<MobileDrawer>`** — otherwise unreachable below 1190px.
- **`LoyaltyTier`** = `bronze|silver|gold|platinum` (naming pending brand input).
- **Laundry `pricingModel`** uses all three union values: Wash & Fold
  `per-kg`, Dry Clean + Steam Ironing `per-item`, Home Cleaning `per-hour`
  (prototype says "per room", which doesn't map to the union).
- **Every vendor is seeded** (one per seed product incl. "Homekrafted"
  itself) so no `Product.vendorId` dangles.

Superseded: the hardcoded laundry day-picker dates (server now generates
rolling days from today — see `lib/schedule.ts`).

## Design System

Read `DESIGN.md` before making any visual or UI decision — it is the
approved "Maker's Table" refinement direction (2026-09-02): same brand,
warmer paper canvas, Fraunces pushed harder, Hanken Grotesk body, receipt
provenance, rationed Kalam annotations. It layers over `handoff/` via
`tokens.extend.css` and never edits `tokens.css`. Do not deviate without
explicit owner approval; in QA, flag code that doesn't match it.

## Skill routing

When the user's request matches an available skill, invoke it via the Skill tool. When in doubt, invoke the skill.

Key routing rules:
- Product ideas/brainstorming → invoke /office-hours
- Strategy/scope → invoke /plan-ceo-review
- Architecture → invoke /plan-eng-review
- Design system/plan review → invoke /design-consultation or /plan-design-review
- Full review pipeline → invoke /autoplan
- Bugs/errors → invoke /investigate
- QA/testing site behavior → invoke /qa or /qa-only
- Code review/diff check → invoke /review
- Visual polish → invoke /design-review
- Ship/deploy/PR → invoke /ship or /land-and-deploy
- Save progress → invoke /context-save
- Resume context → invoke /context-restore
- Author a backlog-ready spec/issue → invoke /spec
