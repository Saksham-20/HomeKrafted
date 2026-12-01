# Launch readiness

What stands between the current build and taking real money from real
people in the tricity. Written 2026-08-02, after M17.

`docs/PRODUCTION-AUDIT.md` is the *product* backlog — what to build next.
This is the *launch* checklist — what must be true before the first real
customer, most of which is configuration and operations rather than code.

Ordered by what blocks what.

---

## 0. Do this first — the site is live and these are open now

### 0.0 Audit production for uncollected auto-top-up credits ✅

**Fixed in code (M19); production audited 2026-08-05 and clean.** All
three result sets were empty: no uncollected credits, no affected wallets,
and no `AutoTopupRule` left enabled. Nothing to claw back — the bug was
found before anybody exercised it.

Re-run the query if the credit path is ever re-enabled. The rest of this
section is kept because it is the reasoning behind the query, and a future
reader needs it to trust the result.

`WalletService#maybeFireAutoTopupTx` used to post a `credit`/`topup` ledger
entry for `AutoTopupRule.topupAmount` whenever a debit dropped a wallet
below its threshold — with **no Razorpay charge and no captured payment
behind it**. `PUT /wallet/auto-topup` is owner-scoped and its DTO capped
nothing, so any signed-in shopper could set a large `topupAmount`, spend
once, and mint real spendable balance. That balance buys real food from
real home kitchens, who then draw real payouts against it.

The credit is disabled now and `setAutoTopup` refuses `enabled: true`.
What remains is finding what it already created:

```
psql "$DATABASE_URL" -f scripts/audit-uncollected-topups.sql
```

The query is exact: the legitimate path (`creditTopupTx`, reachable only
from the HMAC-verified Razorpay webhook) always sets `refId`, and the
auto-top-up path never did — so `category = 'topup' AND refId IS NULL` is
precisely the uncollected set.

Decide **per row**. Writing off a legitimate top-up would be its own trust
incident. To claw one back, post a compensating debit through
`POST /wallet/adjust` with a reason — never delete the ledger row, which
would make the balance unauditable.

### 0.1 Rotate the seeded admin password on production ⛔

`docs/DEPLOY.md` seeds production on first deploy, which creates
`admin@homekrafted.example` with the shared demo password. Until M17 that
email **and that password** were compiled into the public JavaScript
bundle (`AuthContext` is a client module), so anyone who viewed source on
homekrafted.in could read them. The account is a full admin.

Assume it is compromised. The bundle was fixed by the M17 deploy
(2026-08-02); the account itself has not been. On the box:

```bash
ssh -i ~/.ssh/homekrafted_vps root@187.127.171.48
bash /var/www/homekrafted/HomeKrafted/scripts/rotate-admin.sh
```

It prompts for a new password, hashes it with the same argon2 settings
the API uses, and refuses the leaked one. Then check `AdminAuditLog` for
anything you did not do — as of 2026-08-02 it held a single legitimate
entry (a seller-application approval on 2026-07-30).

**The mechanism that creates this is closed; the live account still is
not.** Two fixes landed on 2026-08-15, and neither one reaches the
running database:

- `prisma/seed.ts` now **refuses to run** outside development unless
  `SEED_ADMIN_PASSWORD` is set to something other than the demo
  password, so a fresh deploy can no longer mint this account. It fails
  loudly rather than substituting a random password, which would leave
  an admin nobody can sign into.
- `scripts/rotate-admin.sh` was hashing with `argon2.hash` bare — the
  library's defaults (`m=65536, t=3, p=4`), four lanes on a one-core
  box — instead of `src/auth/hashing.ts`'s parameters. Sign-in still
  worked, because `argon2.verify` reads the cost out of the digest, so
  it was slow rather than broken.

**This section stays ⛔ until somebody runs the rotation on the box.**
Nothing in the repository can close it: the compromised credential is a
row in the production database, not a line of code.

### 0.4 Social sign-in — the takeover class is closed ✅ (keys still needed to turn it on)

**Fixed in code (M27), 2026-08-09.** `POST /auth/social/:provider` now
verifies a real Google/Apple id-token against the provider's published
keys before anything is looked up, and identity comes only from the
verified payload. The old body is a **structural 400**, not an ignored
field:

```
POST /api/v1/auth/social/google
{"providerAccountId":"anything","email":"admin@homekrafted.example"}
→ 400 VALIDATION_ERROR   (was: 200 + an admin session)
```

Verified against a running server on 2026-08-09.

**A second takeover was found in review and closed with it.** `register`
never sets `emailVerified`, so an attacker could pre-register a victim's
address with their own password and inherit the victim's first real Google
sign-in. Joining an unproven self-signup now needs that account's password
once (until 2026-11-21 the sign-in seized it instead — password cleared,
sessions revoked). Admin accounts cannot use social sign-in at all.

**Google is configured and live since 2026-11-21.** Google Cloud project
`homekrafted-515407` (owned by the company's Play Console account), consent
screen *In production*, one **Web** client "Homekrafted Web" with origins
`https://homekrafted.in` and `http://localhost:3000`. Its id is set as
`GOOGLE_CLIENT_IDS` in production `server/.env`; the client secret is not
used by anything here and is not stored. The Android/iOS ids, when the apps
need them, are created in the **same project** and appended to that list —
the web id stays first, because `GET /auth/social/config` hands the browser
the first entry. Unset, the provider is off: the endpoint answers 503 and no
button renders. An Apple Services ID ($99/yr) is still optional.

**Same email, same account — never a clash (2026-11-21).** A Google
sign-in whose verified address matches an existing account joins it and
keeps its password and sessions: straight away when the account's email is
verified or it is an approved HomeKrafter (78 production sellers have an
unverified email, typed on an application an admin approved); after typing
that account's password once when it is a self-signup that never proved
its email (4 on production) — the pre-registration takeover stays closed.
A phone-only account, or one under a different address, gets a **new**
account from a cold sign-in — so an existing customer connects Google from
**/account/profile → Sign-in methods** first (`POST /auth/social/google/link`,
session + Google token; a Google identity already on another account is
refused, never moved).

Files: `server/src/auth/social-token-verifier.ts`,
`server/src/auth/auth.service.ts` (`socialLogin`),
`server/src/auth/dto/social-login.dto.ts`,
`client/components/auth/SocialSignIn.tsx`.
Pinned by `server/test/e2e/social-login.e2e-spec.ts` (22 cases).

<details>
<summary>The original finding, kept for the reasoning</summary>

### 0.4 (historical) Social sign-in verifies nothing — account takeover

**Found by the production audit 2026-08-06. Confirmed exploitable against
a running server, not a code-reading guess.**

`POST /api/v1/auth/social/:provider` is `@Public()`, takes a
client-supplied `providerAccountId` and `email`, and **never verifies a
Google or Apple id-token**. If a `User` with that email exists it links a
`SocialAccount` and issues a full session:

```
POST /api/v1/auth/social/google
{"providerAccountId":"anything","email":"admin@homekrafted.example"}
→ 200, accessToken with {"sub":"user-admin-demo","role":"admin"}
```

Any account whose email can be guessed is takeable — the admin, and any
HomeKrafter whose payout details the attacker could then change. It
defeats every other control in the auth layer: the argon2 OTP, the
deliberate refusal to issue an admin session from a bypassed OTP
(§0.2/M18), and the rotating refresh tokens.

**The owner's decision (2026-08-06) is to keep the endpoint and the
buttons, and add the verification layer before launch** rather than remove
social sign-in and rebuild the UI later. That is defensible only while
there are no real accounts to take over — which is true today and stops
being true at the first real signup.

**This is therefore a hard launch gate, not backlog.** Closing it means
verifying a real id-token against Google's/Apple's JWKS in
`AuthService#socialLogin`, which needs a Google OAuth client ID and an
Apple service ID — neither of which exists yet. Until then, treat
`admin@homekrafted.example` as reachable by anyone, and note that §0.1's
password rotation does **not** help: this path never checks a password.

Files: `server/src/auth/auth.service.ts` (`socialLogin`),
`server/src/auth/dto/social-login.dto.ts`,
`client/components/auth/SocialSignIn.tsx`.

</details>

### 0.2 Demo accounts: kept, deliberately, for now

> **Done 2026-09-03.** Every seeded user and kitchen was purged from
> production (admin and the platform storefront `vd8` kept), and
> `OTP_TEST_PHONES` is empty on the box. `OTP_TEST_CODE` is still set but
> matches nothing. The paragraphs below describe the state before that.

The seed creates demo shoppers and three demo HomeKrafters sharing one
password. **Decision (2026-08-03): they stay** while the site is being
tested, and their phone numbers are the `OTP_TEST_PHONES` allowlist.

That is a real exposure, so it is worth being exact about its size: anyone
who reads `docs/TESTING.md` can sign in as a demo shopper or a demo
kitchen and act as them. They cannot reach the admin panel — the test OTP
code is refused for admin accounts, and the admin password is not in the
bundle any more (§0.1).

**Delete them the day real customers arrive**, along with `OTP_TEST_CODE`.
Both are one action: they are the same accounts.

### 0.3 SMS, or approved HomeKrafters still cannot log in

> **Partly mitigated in M18.** `OTP_TEST_CODE`/`OTP_TEST_PHONES` make the
> phone-login flow testable without Twilio — but only for the listed demo
> numbers, so this is a testing affordance, not a fix. A *real* HomeKrafter
> you approve still cannot sign in. Delete `OTP_TEST_CODE` once Twilio is
> live.

M17 fixed the lockout in the product: a newly approved HomeKrafter signs
in with **phone OTP**, because approval never sets a password. That path
only works if OTP codes are actually delivered. `TWILIO_*` **is set on
the box as of 2026-09-17 and has not been proved** — no real SMS has been
sent through it, and a revoked key is indistinguishable from a working one
from here. Until somebody sends one, assume the code may still be going
only to the server log.

**M21 added a second door, and it needs a different key.** Approval now
also sends a single-use, 7-day set-password link by **email and SMS**
(`SellerInviteService`), so onboarding no longer depends on OTP alone —
`SENDGRID_API_KEY` on its own is now enough to get a real HomeKrafter in.
Two things follow:

- The admin screen **tells you when nobody was reached** ("Approved — but
  we could not reach them") and shows the link so it can be passed on by
  hand. Approving somebody no longer looks successful when it wasn't.
- `POST /admin/sellers/:id/resend-invite` re-sends and burns the older
  link, which is what you will want the first time an email bounces.

**Email is live on production and verified (2026-09-17)**, so an approved
HomeKrafter *is* now contacted: Resend accepted a real send from
`no-reply@homekrafted.in` with a 200 and a message id, which it does not
do for an unverified domain (`server/scripts/send-test-email.mjs`). That
retires this as the hard blocker on onboarding — it was satisfiable by
*either* channel, and email is the one that works. SMS keys are set but
unproven (above), so keep reading the admin screen's "we could not reach
them" notice rather than assuming both channels fired.

### 0.5 The rider fleet — nothing left here is code ⛔

R1–R4 of `docs/RIDER-APP.md` are built: onboarding and KYC, dispatch, cash and
payouts, SOS, support, the data copy and deletion request, the gig-worker file,
the rider legal pages and the admin Fleet screens. **R4 is not deployed, and
none of it can take a real rider until the items below are true.** Every one is
an account, a decision, a document or a setting; the migration and env
checklist is `docs/DEPLOY.md`, "R4 ships with". They are one group because a
rider hits all of them in the same first week.

| What | Why it blocks | Whose |
|---|---|---|
| **An SMS / OTP provider** | Riders sign in by phone OTP and the app has no other door. `TWILIO_*` is set on the box and has not been proved to send (§0.3), and India's SMS rules want a DLT-registered sender and template (`docs/RIDER-APP.md` §9). Until then a tester goes on `OTP_TEST_PHONES` for the length of the test only — never permanently (CLAUDE.md M18: that list is an auth bypass) | Owner: provider + DLT registration |
| **A lawyer's review of the Rider Agreement and the Rider Privacy Policy** | They are **our drafts** (`client/lib/rider-legal/`), not the client's reviewed policies. A spec pins that they say only what the product does (one retention period, no earnings figure, no insurance claim, Aadhaar photo not claimed masked); it cannot say whether they are lawful. The §7 list in the plan (independent-contractor status, cash held in trust, deductions, TDS, accident cover, deactivation and appeal, grievance, Chandigarh courts) is what counsel is checking them against. If the wording changes, bump `RIDER_AGREEMENT_VERSION` / `RIDER_PRIVACY_VERSION` in `server/src/rider/legal-versions.ts` and `client/lib/rider-legal/versions.ts` together — a spec fails when they disagree, and both are still `2026-09-25.1` although the wording moved after they were set | Owner: counsel |
| **`client/lib/legal.ts` placeholders** | The registered office address, the support phone and the grievance officer are `TO BE FILLED`. The rider pages print "not published yet" and a banner naming what is missing — an honest page, not a finished one. A DPDP privacy policy with no named grievance officer is the part that matters most here (same item as §4) | Owner |
| **A Google Play developer account, and its listing** | An organisation account needs a D-U-N-S number (`docs/RIDER-APP.md` §8 Q8: who owns it?). Play wants a **public privacy-policy URL** — `/rider/privacy` exists and is indexable, but its text needs the review above first — a data-safety form, a background-location declaration with a short video and, the plan notes, 12 testers for 14 days on a new personal account. The recruitment page says the listing is coming and carries no store URL; that stays until there is one. Firebase/FCM for a ringing offer, call masking and a live UPI deposit are **R6** and are not built: an offer only reaches a rider whose app is open | Owner |
| **The gig-worker registry template** | `GET /admin/riders/export/gig-registry` writes the columns the government portal is *known* to ask for (`GIG_REGISTRY_COLUMNS`). Nobody has held the portal's upload template; `GIG_REGISTRY_COLUMNS_VERIFIED_AGAINST_PORTAL` is `false`. Check the header row against the real template before the first upload | Ops |
| **A company UPI ID and a business bank account** | `rider.companyUpiId` is unset, so the app hides the pay button and says "Ask support how to deposit" — deliberately no fallback address. Deposits are verified by hand against a UPI statement; payouts are a recorded transfer made elsewhere, there is no payout provider | Owner |
| **`rider.supportPhone` and `rider.emergencyPhone`** | Both are edited on `/admin/settings` → "Rider fleet". Unset, the app **hides "Call support"** and SOS dials **112**. Changing the emergency number needs the `riders` scope and the UPI id needs `finance` (`docs/DEPLOY.md`) | Ops |
| **Somebody who can be paged** | An SOS alerts admins holding the `riders` scope (the brief said `support`) by inbox, email, SMS and WhatsApp wherever they have the detail. With no such admin the alert is stored and tells nobody, and the rider is still told it was sent. **WhatsApp reaches an admin reliably only through an approved template** (`WHATSAPP_SOS_TEMPLATE`); until one exists, email and SMS are what arrive. Give at least one `riders` admin a working email and phone, and send a test alert | Ops |
| **An erasure procedure** | The app takes a deletion **request**; an admin can deactivate. **Nothing deletes or anonymises a rider's rows** — the privacy text says a person handles it. What must be kept, for how long, and what is removed is a lawyer's retention schedule plus a runbook; the first real request arrives with the first real rider | Owner: counsel, then a runbook |
| **Whether to collect an Aadhaar photograph at all** | Only the last four digits of the number are stored, but the **image is kept as taken** — nothing masks it server-side. The app tells the rider to cover the first 8 digits and the privacy text says the image is not masked, so a whole number that shows is kept as it shows. Counsel decides whether the image is collected; DigiLocker verification is the longer answer (D12) | Owner: counsel |
| **Delivery proof photos are publicly reachable and never purged** | They go through the public upload pipeline: served from `/uploads/` with no login (an unguessable URL is the only guard) and showing a kitchen and a buyer's home. The plan's 180-day retention is **not enforced** and the privacy text names no period for them; the only automatic deletion in the fleet is location pings at 30 days. Decide: a private directory and a retention job, or tell riders and buyers | Owner |
| **The deploy itself** | One additive migration (`20260925100000_rider_safety_support`) on top of R1–R3's `20260914*` ones, which sort *before* the `20260919*` migrations production already has — confirm which of them production carries before assuming; `seed-rider-zones` before turning dispatch on; `RIDER_KYC_DIR` outside the git clone. Backup and the owner's go-ahead in the turn it ships | Owner |

---

## 1. Keys and accounts still needed

Every one of these degrades to a logged stub when left as the
`.env.example` placeholder, so nothing crashes — it just silently does
not happen. That is the dangerous shape: it looks fine.

| What | Env | Without it | Blocks |
|---|---|---|---|
| **Twilio** (SMS/OTP) | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | OTP codes only appear in the server log | **HomeKrafter onboarding**, phone sign-in for everyone |
| **Razorpay live** | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | No money moves. Since 2026-08-07 the UI **says so** rather than pretending: `GET /payments/razorpay/config` reports the truth, the wallet's Add money card reads "not available yet", and checkout disables the Card / UPI tile. Before that fix the buttons were live and opened a Checkout widget that hung silently (see `docs/API.md`) | **Taking payment** — a shopper whose wallet balance can't cover an order currently cannot check out at all |
| **WhatsApp (MSG91)** | `MSG91_AUTHKEY`, `MSG91_WHATSAPP_NUMBER` (outbound), `MSG91_WEBHOOK_TOKEN` (inbound snack orders — adapter built 2026-12-01; the MSG91 webhook is created disabled until tested) | Status updates, notices, SOS and phone OTP are logged, never sent; inbound snack orders do not arrive | **The entire snacks module**, whose only ordering channel is WhatsApp |
| ~~**Email**~~ ✅ **live, verified 2026-09-17** | `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM` | No transactional email at all | ~~Order confirmations, receipts~~ — sending now works; a new `EMAIL_FROM` domain needs its DKIM/SPF records again |
| **Google sign-in** | `GOOGLE_CLIENT_IDS` (comma-separated; web id first) | The Google button does not render and the endpoint answers 503. **Not a security hole any more** (M27) — just a feature that is off | Social sign-in only |
| **Sentry** | `SENTRY_DSN` | 500s are visible only in pm2 logs. The boot line says `Sentry: OFF` so this cannot be mistaken for "no errors" | Knowing when checkout breaks |
| **Off-box backups** | a private GCS bucket + credentials | `pg_dump`s and **every HomeKrafter photo** exist only on the VPS. Losing the box loses both | Surviving the box |
| **`NEXT_PUBLIC_SITE_URL`** | client env | Canonicals and OG tags point at the wrong host | SEO, link previews |

Razorpay also needs the **webhook** registered against
`POST /api/v1/payments/webhook` with the matching secret; the signature is
verified against the raw bytes, so the secret must match exactly. Same for
the WhatsApp webhook and `WHATSAPP_VERIFY_TOKEN`.

---

## 2. Missing workflows a real user will hit

Ranked by how soon someone hits it.

1. ~~**No password reset, anywhere.**~~ ✅ **Shipped M18.**
   `/forgot-password` + `/reset-password`, single-use one-hour tokens,
   every session revoked on reset, and no account-existence oracle. The
   link **now leaves the box** (email verified on production
   2026-09-17), so the flow is usable by a real customer.
2. **No refund execution.** A buyer can request a return and an admin can
   resolve it, but settlement is a wallet credit — money never returns to
   the card it came from. Razorpay refunds are not wired.
3. **No payout execution.** `POST /admin/payouts/:id/pay` records a
   settlement someone performed by hand in a banking app. Fine at ten
   HomeKrafters, not at a hundred.
4. **Commission is modelled, never collected.** Payouts are gross. The
   rate on `/admin/settings` drives a projection and deducts nothing.
5. ~~**No order-confirmation email or SMS.**~~ ✅ **Wired M18**, still
   gated on §1. Every order status change now messages the buyer, and a
   new order or cancellation messages each HomeKrafter — WhatsApp, email
   and in-app by default. **Email delivery is verified as of
   2026-09-17**; `WHATSAPP_*` is set but unproven, and until somebody
   sends one that half may still be a logged stub.
6. **No live delivery tracking** — deliberate (it is app-only, per the
   channel matrix), but buyers will ask.
7. **Support tickets are one-way-ish.** A customer can reply and it
   reopens, but there is no notification to either side that it happened.
   M18 wired orders, not tickets — this one is still owed.

---

## 3. Operations — currently absent

None of this is code, and all of it is what "production ready" mostly
means.

- ~~**No database backups.**~~ ✅ **M18** — `scripts/backup-db.sh`.
  Nightly verified `pg_dump`, 14 kept, plus a `--restore-drill` that
  actually restores into a throwaway database and prints row counts.
  **Still owed: getting the dumps off the box.** Local backups cover a
  bad migration and a dropped table; they do not cover losing the VPS.
- ~~**No uptime monitoring.**~~ ✅ **M18** — `scripts/healthcheck.sh`
  watches both health endpoints, the web process and the public HTTPS
  URL every five minutes, restarting a pm2 process after three
  consecutive failures. **Still owed: an external check**, since this one
  runs on the box it watches. UptimeRobot pointed at
  `https://homekrafted.in/health` closes it in five minutes.
- ~~**No log rotation policy.**~~ ✅ **M18** — `pm2-logrotate` setup
  documented in `docs/DEPLOY.md`. pm2 logs growing until the disk fills
  looks exactly like an application failure.
- **No error monitoring.** No Sentry or equivalent. A 500 on checkout is
  still invisible unless someone reads pm2 logs. This is the largest
  remaining ops gap.
- **No staging environment.** Deploys go from a laptop to production.
- **CI does not deploy.** `.github/workflows/ci.yml` tests; `deploy.sh` is
  run by hand. Reasonable for now, but nothing prevents deploying a red
  build.

---

### 3a. Deployed 2026-09-19, and what is still waiting on a go-ahead

Not code work — decisions and a backup, in the turn they happen.

- **Migration `20260919120000_product_featured_rank`** (an admin-ranked
  featured list; `docs/DEPLOY.md`) — **done**, applied 2026-09-19 after a
  backup. Still open: an admin should rank the six featured crochet listings
  and decide the 20 badges makers set before tags became admin-only.
- **Optional data pass, order cashback removal:** `UPDATE "Order" SET
  "cashbackEarned" = 0 WHERE status = 'pending-payment'`. Not required for
  correctness — an order pending at the deploy is credited if paid and
  reversed if cancelled, symmetrically — so it waits for a go-ahead and a
  backup like any production data write, and is fine never run.
- **After deploy, a check rather than a task:** an admin who used to be
  signed out unexpectedly should no longer be, and the reuse-detection log line
  now reads "revoked N descendant token(s) in its chain" (`docs/DEPLOY.md`,
  "An admin says they keep getting signed out").

## 3b. Take rate — collecting is one audited toggle, not a build ⚠️

**Production has `commissionEnabled` on** — 20%, 18% GST, live since
2026-09-05 — so this is no longer the "switch is off" question this
section used to describe; it is a running commercial decision, auditable
on `/admin/settings`.

**2026-09-16 (local, not yet deployed): the whole model reversed from a
seller-side deduction to a buyer-side markup**, on the owner's decision
— a HomeKrafter types what they want to receive, and the buyer is
charged that plus the fee plus GST on it, computed fresh on every read
(`server/src/common/pricing/commission.ts`). This is not a bug fix to
this section, it is a different feature: under the old model `amount` on
a `Payout` row was net-of-deduction while the flag was on; under the new
one a **marketplace** payout is never deducted at all — the fee was
already collected from the buyer at checkout, recorded on the
`OrderItem` — and only the legacy streams the model didn't reach
(laundry, withdrawn; WhatsApp snack orders) still deduct at payout time
the way every stream used to. `PlatformSettings.commissionEnabled`
remains the single switch either way: off means a buyer pays exactly the
catalogue's stored base and nothing is ever deducted anywhere.

**Before this can deploy, `prisma/migrate-to-markup-prices.ts` has to run
against production, at the moment of cutover.** Every stored price on
the live site is still a *buyer-facing* sticker under the old model —
deploying the new read path against untouched rows would mark every
listing up by the live factor (~23.6% at today's rate) with no line of
code touching a price. The script is a one-time, operator-run, dry-run-
by-default pass that divides every stored price by the current markup
factor first, so a buyer sees the identical number immediately after the
switch. Read its own header before running it; it refuses to run twice.

The commercial decision the take rate represents is unchanged by any of
this: with the flag off, the platform earns nothing on an order and
the unit economics on a low-value item are thin, and a daily subscription
multiplies that per cycle. (The 5% order cashback this sentence used to
count against the take was removed on 2026-09-19, which took that cost
away — it did not make the take rate any less of a decision.) (The ₹49 flat shipping subsidy below ₹999 this section
used to cite is itself gone — `deliveryFee`/`freeDeliveryThreshold` are
now `/admin/settings` fields, defaulting to ₹0/₹999 while live payments
are being tested; see `docs/API.md`'s `GET /admin/settings`.)

1. **Decide the take rate before recurring revenue ships** — then flip
   `commissionEnabled` on `/admin/settings` (audited), or decide
   deliberately not to and write down why.
2. **Nobody should settle a payout believing a cut was taken when it
   wasn't.** A row without a split (or with `commissionAmount: 0`) is
   gross — the queue says so on-screen.

## 4. Legal and commercial

Not code, and genuinely blocking for a marketplace handling food and
money in India.

- ~~**Terms of service, privacy policy, refund/cancellation policy**~~
  ✅ **Replaced 2026-09-21 by the client's own reviewed documents** — sixteen
  of them (terms, privacy, cancellation & returns, refunds, shipping,
  security, payment, cookies, seller terms, seller content, grievance, food
  safety, EPR, website disclaimer, promotional offers, customer reviews),
  live from the footer of every page and in `/sitemap.xml`. The M18 pages
  they replaced were written from what the code enforces; these are not, so
  **the text and the product disagree in places** (return window, the
  cancellation cut-off, Seller Terms §10 on commissions) — see the
  2026-09-21 `CHANGELOG.md` entry, and decide which side moves.

  **Still blocking.** `client/lib/legal.ts` holds `TO BE FILLED` for the
  **grievance officer's name, the registered office address and the phone
  number**. The pages say "not published yet" rather than invent them, with
  a notice on `/contact` and `/grievance-redressal`. A *named* grievance
  officer is a requirement of the Consumer Protection (E-Commerce) Rules,
  and Razorpay's KYC reads the address; fill all three. The legal name
  (Tics Foodworks Pvt. Ltd.) came from the client's text — check it matches
  the registration exactly.
- **FSSAI**: the platform verifies HomeKrafters' licences, and the
  platform's own obligations as an aggregator need checking.
- **GST**: registration, invoicing, and whether the platform collects TCS
  on marketplace sales.
- **Razorpay KYC** for the settlement account.
- A real **support contact** — the site currently points at internal
  tickets only.

---

## 5. Smaller things worth closing

- `/gallery` is a dev-only component gallery, unlinked but publicly
  routable in production. `robots.txt` disallows it; that is not the same
  as removing it. *(L3)*
- No pagination on several admin lists — fine now, slow at volume.
- No image CDN. Uploads are served from the app box by nginx.
- `WalletContext` still holds some client-side balance state alongside
  the authoritative server ledger. *(L2)*
- ✅ Browser-level tests exist (M23) — `e2e/`, Playwright, including the
  two dialog focus traps this line had named as owed since M17.
- ✅ Load testing exists (M23) — `load/`, k6, the 50 → 200 → 500 → 1000
  ramp. **Local only.** This box is 1 vCPU / 4 GB running the Next
  server, the API and Postgres together; 500–1000 VUs against it would
  take the site down rather than stress it, and pm2 restart-loops under
  memory pressure, so it can stay down after the load stops. Measuring
  this box's real ceiling needs a same-spec throwaway VPS — see
  `load/README.md`. Local numbers bound the *code*, not the server.
- Search, price sort and price filter still read the whole matching set
  (~28 ms against 2,000 listings, against 4 ms for the default browse).
  Improving them needs full-text search and a denormalised price column.

---

## What is genuinely ready

Worth stating, because the list above is long and the build is not thin:

- Auth, RBAC and row scoping, now with 240 end-to-end tests against a
  real database including the refusals.
- The wallet ledger is server-authoritative and idempotent.
- The trust model: verification only an admin can grant, reviews only a
  delivered order earns, aggregates recomputed rather than incremented.
- Cancellation and return windows enforced server-side.
- Admin audit logging on every mutation, with before/after state.
- CSV exports with formula injection neutralised.
- Location filtering that is never a gate.
- SEO: metadata, sitemap, robots, structured data, no soft 404s.
- Accessibility floor: skip link, focus management, real alt text.
- Images through `next/image` — 78% smaller on the home hero.
- CI running typecheck, lint, 416 tests and both builds on every push.

The gap is not the product. It is keys, backups, monitoring, and the
paperwork that lets you take money.
