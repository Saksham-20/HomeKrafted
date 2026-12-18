# Tests

M17. Before this there was no test of any kind in either package: every
rule shipped in M15/M16 had been *verified by measurement* against a
running API, and none of it was guarded against being undone.

```
cd client && npm test          # no setup
cd server && npm test          # no setup
cd server && npm run test:e2e  # needs a database (below)
cd e2e    && npm test          # needs the app running (below)
cd rider  && npm test          # the delivery-partner app, no setup
cd rider  && npm run contract  # that app against the real server (below)
cd client && npm run contract:admin  # the admin panel's rider screens, same idea (below)
```

CI runs all four plus typecheck, lint and both builds — see
`.github/workflows/ci.yml`. The browser suite is its own job, because it
needs the app running against a seeded database.

CI also runs a **schema drift check** (M23), which is not a test file:

```
cd server && SHADOW_DATABASE_URL=postgresql://.../scratch npm run prisma:check-drift
```

It fails when `prisma/schema.prisma` says something the migrations do not.
That gap is invisible to every layer below, because `prisma generate` reads
the *schema* — so a model edit with no migration behind it gives you correct
types, a correct client and a fully passing suite, and then simply never
reaches production, where a deploy runs `migrate deploy`. It needs an empty
database to build the comparison in and drops the schema there, so point
`SHADOW_DATABASE_URL` at a scratch database and never at a real one.

---

## The four layers, and why each one exists

**1. `client/lib/**/*.spec.ts` — pure functions (no DOM, no network).**
The modules that decide what the app is allowed to do: the schedule
generator, the channel matrix, occasion grouping, geo, currency and date
formatting, SEO metadata. `testEnvironment: node`; nothing renders React.

**2. `server/test/unit/` — pure functions and services with a stub Prisma.**
CSV escaping, the trust/achievements/completion model, availability
defaulting, settings parsing and validation. Prisma is stubbed only where
the logic under test doesn't touch it.

**3. `server/test/e2e/` — a real Nest app, a real Postgres, real HTTP.**
Every rule worth guarding on this server is enforced *by a query* — a
review needs a delivered order, a seller sees only their own rows, a
return window counts from `deliveredAt`. A mocked Prisma would let those
tests pass while the query said something else entirely, so there are no
mocks here at all.

**4. `e2e/` — Playwright, a real browser, the running app (M23).**
The layer that opens a page. Added because the 2026-08-07 audit found a
whole class of defect that passed all three layers above: a Save button
that did nothing and said nothing on fifteen screens, Place order charging
three times for three clicks, product cards focusable and un-openable from
a keyboard, and two dialogs announcing `aria-modal` while trapping no
focus. None of that is visible without a rendered DOM, a real click or a
status line. See `e2e/README.md`.

### What is deliberately not tested

**Component rendering in isolation.** jsdom plus Testing Library plus a
Next mock surface, mostly asserting that markup still looks like markup.
Where DOM behaviour genuinely matters, the browser layer is the honest
tool and it is now there.

---

## Running the e2e suite locally

It needs an **empty database of its own**. The suite truncates between
specs and never creates the database, which is what stops it being
pointed at working data by accident.

```bash
createdb homekrafted_test
cd server
export TEST_DATABASE_URL="postgresql://$USER@localhost:5432/homekrafted_test"
npm run test:e2e:setup     # prisma migrate deploy
npm run test:e2e
```

`TEST_DATABASE_URL` is read by `test/e2e/env.ts`, which also raises the
rate-limit budgets and pins every outbound provider to its stub, so a run
can never send a real WhatsApp message or charge a real card.

> The repo's own `homekrafted` database is on a divergent migration
> lineage and will not accept `migrate deploy` cleanly. Never point
> `TEST_DATABASE_URL` at it — use a separate database, as above.

`npm run test:e2e:setup` doubles as a check that the migration lineage
still applies cleanly to an empty database, which is otherwise something
that only breaks during a deploy.

### Nothing else may be connected to the test database

`resetDatabase` truncates every table in one statement, which needs an
ACCESS EXCLUSIVE lock on all of them at once. Any other session reading
any table holds that off — so a dev server left pointing at
`TEST_DATABASE_URL` does not merely slow the suite down, it blocks the
reset and the failure surfaces as `Exceeded timeout of 30000 ms for a
hook` on whichever test ran next.

That is a real diagnosis, not a hypothetical: a stray
`ts-node src/main.ts` left running for two days against the test database
stalled one reset for 151 seconds and was reported as a failure in an
unrelated RBAC assertion. The reset now sets `lock_timeout = '5s'` and
names the cause instead of hanging, but the fix is still to stop the other
process. Find it with:

```sql
SELECT pid, state, query FROM pg_stat_activity WHERE datname = current_database();
```

Match a `pid` back to its owner with `lsof -nP -p <node-pid> -iTCP | grep 5432`.

---

## Running the browser suite locally

It drives the **running app**, so both servers have to be up against a
seeded database that can be thrown away. One of the specs writes an
address to the demo shopper's account (and deletes it again), so never
point this at anything real.

```bash
# 1. A seeded database and the API
cd server
export DATABASE_URL="postgresql://$USER@localhost:5432/hk_browser"
createdb hk_browser
npx prisma migrate deploy
# All four. The first three are the demo catalogue; without `seed-crafts`
# and `seed-meal-plans`, `/gifts` and `/meal-plans` render empty and read
# as product defects. `seed-browser-orders` exists only for this stack —
# see below.
npx ts-node prisma/seed.ts
npx ts-node prisma/seed-crafts.ts
npx ts-node prisma/seed-meal-plans.ts
npx ts-node prisma/seed-browser-orders.ts
PORT=4100 CLIENT_ORIGIN=http://localhost:3100 SITE_URL=http://localhost:3100 \
  THROTTLE_LIMIT=100000 THROTTLE_AUTH_LIMIT=100000 npm run start:dev

# 2. The web app, pointed at it
cd client
# NEXT_PUBLIC_SITE_URL matters: unset, `lib/seo.ts` falls back to
# https://homekrafted.in and every canonical on this local build points at
# production.
NEXT_PUBLIC_API_URL=http://localhost:4100/api/v1 \
  NEXT_PUBLIC_SITE_URL=http://localhost:3100 PORT=3100 npm run dev

# 3. The tests
cd e2e
npm install && npx playwright install --with-deps chromium
npm test
```

**Raise the throttle, or the sweep measures nothing.** `server/.env` ships
`THROTTLE_LIMIT=20` (the code default is 120), and `node e2e/sweep.mjs` is
174 page-visits back to back — it trips the limiter within seconds and the
API starts answering "Too many requests" to the *server-side* fetches, so
routes render their error boundary instead of the page. This cost two
whole sweep runs on 2026-08-10 before it was diagnosed, and the second one
was thrown away silently: a Next error boundary can render on a **200**,
so those rows printed `ok`. The sweep now flags that as `ERRBOUNDARY`
(M28-004), but the limit still has to be raised or the run is not
coverage. The limiter itself is tested separately and does not need
exercising here.

**`seed-browser-orders.ts` is for this stack only, and is not part of the
demo dataset.** `seed.ts` plus the laundry bookings and snack orders come to
21 rows; `DEFAULT_ORDER_PAGE_SIZE` is 25. So `/admin/orders` reads "Page 1
of 1", and the spec that searches for an order deliberately buried on page
2 waits forever for a "Next" button that is correctly absent. It adds 20
`HKB*` orders, removes only its own rows on a re-run, and stays out of
`seed.ts` because those rows would otherwise appear in every tester's
order history and every screenshot.

**A green run is not proof the suite ran.** `auth.setup.ts` is a setup
project both viewport projects declare in `dependencies` — when it fails,
they **skip**, and the reporter prints "0 failed". That is how the whole
browser layer sat dead from M25 (which deleted the two-tab login form the
fixture was driving) until 2026-08-08. Check the test *count*, not just the
absence of failures. The form's selectors now live in one place,
`e2e/fixtures/sign-in.ts`, which throws a diagnosis rather than timing out.

`e2e/README.md` covers the layout and the two mistakes that cost the most
time writing it — `isVisible()` not waiting (a skipped test looks exactly
like a passing one), and every consumer page rendering two `aria-modal`
dialogs.

---

## The sweep — `e2e/sweep.mjs` (M26)

Not a test suite; a **measuring instrument**, and it fails nothing. It
opens every route in `docs/route-inventory.tsv` in every role that can
reach it, at 1280 and 390 — 172 page-visits — and records per visit: axe
violations, horizontal overflow, dead links (`href="#"`), heading-order
jumps, `h1` count, broken images, unlabelled inputs, undersized pointer
targets, console errors and — mobile only — **text controls under 16px**
(`inputzoom`, M29: the size at which iOS Safari zooms on focus and does not
zoom back), with a screenshot each.

```bash
./scripts/qa-up.sh                      # same stack the browser suite uses
cd e2e && node sweep.mjs                # → .qa-shots/{desktop,mobile}/*.png + sweep.json
node sweep.mjs --only=/shop             # while iterating on one screen
node sweep.mjs --viewport=mobile
```

**Use it before calling a visual change done.** `a11y.spec.ts` guards the
eight routes in `e2e/tests/public-routes.ts` (seven until M27, when that
list and `presentation.spec.ts`'s were merged — they had quietly
disagreed); this one covers all 87, which is how M26 found 114 contrast
failures on the other eighty. It complements the browser suite
rather than replacing it: Playwright asserts *behaviour* and fails the
build, this measures *presentation* across everything and produces a
shortlist for a person to look at.

Three things in it are load-bearing and easy to break:

- **It seeds `hk_location_v1` in localStorage *and* the `hk_loc` cookie.**
  The cookie alone leaves the location modal over every screenshot — the
  first run photographed the same dialog 172 times.
- **It scrolls each page before measuring**, or every below-fold lazy
  image reads as broken.
- **It models WCAG 2.5.8's inline and spacing exceptions.** Without them
  every `mailto:` in a paragraph and every well-spaced checkbox is
  reported, and one false positive per page buries the real findings.

## Login timing — `e2e/login-timing-dom.mjs` (M30, extended M31)

The other instrument, and the one to reach for before claiming a sign-in
got faster. It signs a shopper and a HomeKrafter in twice each and reports
four numbers per run, measured **in the page** rather than through a
Playwright locator — the harness's selector resolution added ~470ms to
M30's first figures and sent that investigation down the wrong road.

```bash
node e2e/login-timing-dom.mjs                                   # local QA stack
LOGIN_TIMING_BASE=https://homekrafted.in node e2e/login-timing-dom.mjs   # production
```

- `destination-h1` — the heading naming the kitchen; needs `GET /seller/me`.
- `stats` — the first StatCard (`data-testid="stat-card"`); needs
  `GET /seller/dashboard`. **These are different requests**, and reporting
  only the heading made it impossible to say which one was slow. It is
  also what proved the paint gate on `/seller/me` costs nothing: the
  record lands ~30ms before the figures do.
- `sign-in-wall-flash` — `none`, or the ms at which the wall appeared.
  Anything but `none` is the M30 regression.
- The `seller/me landed` / `seller/dashboard landed` line — response
  times, so a slow *request* and a late *issue* are distinguishable.

Reference figures on the local production build after M31: shopper ~64ms,
HomeKrafter ~90ms (it was ~385ms before, nearly all of it a `loading.tsx`
Suspense throttle — see M31 in `CHANGELOG.md`). The argon2 change does not
show locally, where the machine has cores to spare; measure it on the
1 vCPU box.

## What the suite actually guards

Grouped by the rule, not by the file, because the rules are the point.

| Rule | Where |
|---|---|
| The OTP test code only works for allowlisted numbers, and never for an admin | `e2e/otp-bypass.e2e-spec.ts` |
| Suspension bites on the next request, not the next login; the OTP guess budget is per phone, not per issued code; an unexpected error doesn't describe itself to the client | `e2e/auth-hardening.e2e-spec.ts` |
| A reset link is single-use, expiring, session-revoking, and not an account-existence oracle | `e2e/password-reset.e2e-spec.ts` |
| Approval hands the HomeKrafter a working way in: a single-use 7-day set-password link sent out of band, the link never in the audit log, a duplicate application refused rather than 500ing, and re-sending kills the older link | `e2e/seller-invite.e2e-spec.ts` |
| No route file writes the brand into its own title — the root layout's `title.template` already appends it | `client/lib/seo-titles.spec.ts` |
| A new listing is `pending` and reachable from **nowhere** — not the shop, storefront, search, a direct link, a cart, a wishlist, a reorder, the snacks menu or a meal-plan list. Each door is its own spec, because a gate that closes six of seven is not a gate | `e2e/catalog-moderation.e2e-spec.ts` |
| A place-then-cancel round trip leaves the wallet exactly where it started — for an order that carries a **legacy** cashback snapshot (order cashback was removed 2026-09-19; a new order snapshots 0), cancelling reverses it instead of paying the buyer to cancel | `e2e/orders-lifecycle.e2e-spec.ts` |
| Nothing claims `role="button"` without handling Enter and Space — the defect that made every product card focusable and unopenable from a keyboard | `client/lib/keyboard-activation.spec.ts` |
| Nothing opens Razorpay Checkout without reading the response's `mock` flag; the public config endpoint reports honestly and leaks no key — the defect that made "Top up wallet" do nothing at all and left the page scroll-locked. **The allowed callers are exactly `components/account/useCompletePayment.ts`, `components/checkout/CheckoutClient.tsx` and `lib/wallet/WalletContext.tsx`** (2026-09-19: `CompletePaymentPanel` left the list — the panel, the orders-list dialog and checkout's recovery panel cannot open the SDK, only the hook can, so the `.mock` gate has one place to be forgotten in the account flow) | `client/lib/payments-guard.spec.ts`, `e2e/money-races.e2e-spec.ts` |
| One question — what do you make — derives the application category and the vendor type; a craft-only applicant resolves to `artist` instead of the old `other`, and every accepted specialty maps to a real `VendorType` (an unmapped one is a 500 inside the approval transaction) | `unit/specialty-taxonomy.spec.ts` |
| A refusal without a reason is a 400 and changes nothing; the reason is stored, audited with before/after, and delivered to the HomeKrafter word for word | `e2e/catalog-moderation.e2e-spec.ts` |
| An edit re-queues on a material change and not on a price change; a rejected listing resubmits on any edit; a pending one cannot restamp its way to the front of the queue | `e2e/catalog-moderation.e2e-spec.ts` |
| Money writes survive being made twice at once: one payout per request, one admin decision per payout, one payable Razorpay order per order, one `SnackOrder` per WhatsApp message, and two same-named signups both succeed | `e2e/money-races.e2e-spec.ts` |
| A friend signing up with a code creates a real referral; the ₹250 lands only once their first order is **delivered**, exactly once, and never for somebody else's referral or your own code | `e2e/referrals.e2e-spec.ts` |
| A delivery address must carry a phone somebody can ring and a pincode somebody can route to — every real Indian phone format accepted, `not-a-phone` and `ABCDEF` refused with nothing stored, on create and on edit | `e2e/addresses.e2e-spec.ts` |
| No component awaits inside `try`/`finally` without somewhere to put the failure, **and no component mutates server state without a `catch`** — between them, the shape that made fifteen screens' Save button do nothing (and, with no `try` at all, sit on "Saving…" forever) | `client/lib/silent-failure.spec.ts` |
| Nothing under `client/lib` imports `react`, `next`, `@/components/*` or a non-`@/lib` alias — the native app compiles those exact files, and a shared file reaching for something only the web has fails as a Metro resolution error or two Reacts | `client/lib/shared-boundary.spec.ts` |
| A listing's `name` and `description` are bounded at both ends — a 5,000-character product name is refused and stored nowhere | `e2e/catalog-moderation.e2e-spec.ts` |
| One checkout creates one order — concurrently and on a sequential replay — decrements stock once and debits the wallet once, while two genuinely separate purchases still make two orders | `e2e/money-races.e2e-spec.ts` |
| `isHamper` is a filter and nothing else — a hamper still obeys availability, moderation and ownership | `e2e/hamper-listings.e2e-spec.ts` |
| Every path that writes `Order.status` messages the buyer; a new order messages each kitchen once | `e2e/order-notifications.e2e-spec.ts` |
| Two deliveries racing for one recipient both arrive — neither is lost to the preference row's unique constraint | `e2e/order-notifications.e2e-spec.ts` |
| A quote token is a bearer credential: stored only as a hash, never logged, rotated on re-send, and not-found is indistinguishable from revoked | `e2e/corporate-quotes.e2e-spec.ts` |
| Acceptance is single-use under concurrent requests, records who accepted by name, and **creates no orders** | `e2e/corporate-quotes.e2e-spec.ts` |
| Withdrawing an accepted quote's link kills the link but never rewrites the deal back to a re-pricable draft | `e2e/corporate-quotes.e2e-spec.ts` |
| A quote line must name a kitchen that exists and owns it; the token payload never exposes which kitchen supplies which line | `e2e/corporate-quotes.e2e-spec.ts` |
| A cycle is prepaid in one debit, rolled back whole if the wallet cannot cover it; the price is a snapshot; a skipped meal is owed, not lost; cancelling moves no money | `e2e/meal-subscriptions.e2e-spec.ts` |
| A capability flag is only a filter — a craft reaches `/gifts` without leaving the shop, a snack joins the menu without leaving it, and absence defaults rather than hides | `e2e/section-flags.e2e-spec.ts` |
| `GET /categories` tells a client which vertical each category is on, ordered by `sortOrder` before name | `e2e/section-flags.e2e-spec.ts` |
| A review needs a **delivered** order; aggregates are recomputed from rows, never incremented | `reviews.e2e-spec.ts` |
| A seller **cannot verify themselves** (400, not a silent strip); a changed FSSAI number clears the badge; the licence number is never published | `verification.e2e-spec.ts` |
| Cancellation closes at `packed`; returns close 7 days after `deliveredAt`; a return request **moves no money** | `orders-lifecycle.e2e-spec.ts` |
| A payout **records** a settlement rather than performing one; both decisions are one-way | `payouts.e2e-spec.ts` |
| Seller revenue is their **line-item share**, not the order total; ratios are `null`, not `0` | `seller-analytics.e2e-spec.ts` |
| Role gating across all three surfaces, and row scoping between two HomeKrafters | `rbac.e2e-spec.ts` |
| The wallet ledger comes back one capped page at a time, walks the whole history exactly once across pages, and never returns another wallet's row whatever cursor is passed — the `id` tiebreaker is what stops 60 same-millisecond rows from duplicating and skipping | `e2e/wallet-pagination.e2e-spec.ts` |
| The admin order list is a page with a real total, pages without repeating or dropping a row, and **finds by search an order that is not on the first page** — the thing a client-side filter over a page silently cannot do | `e2e/admin-orders-pagination.e2e-spec.ts` |
| Dashboard and analytics figures are aggregates computed from the rows, and the oldest day of the GMV window keeps an order placed in its small hours — the timezone shift that dropped everything before 05:30 UTC from exactly one column | `e2e/admin-analytics.e2e-spec.ts` |
| The admin user list is a page whose role, status and search all apply in SQL — a search finds an account that is not on the first page, and a filter narrows the *total* rather than only the rows | `e2e/admin-users-pagination.e2e-spec.ts` |
| The eleventh person with a given first name can still register: the code space stops being ten wide, and the overflow suffix contains nothing that can be misread aloud | `unit/referral-code.spec.ts`, and the 30-account seed in `e2e/admin-users-pagination.e2e-spec.ts` |
| What a HomeKrafter is owed multiplies by quantity, counts only delivered orders, counts only their own products, keeps paise, is ₹0 rather than NaN for an empty kitchen, and never goes negative | `e2e/seller-earnings.e2e-spec.ts` |
| A queue's badge counts the queue, not the page: filtering the catalogue to "active" or the support list to "resolved" leaves "waiting for review" and "waiting on us" where they were | `e2e/admin-queues-pagination.e2e-spec.ts` |
| A dialog claiming `aria-modal` actually moves focus in, traps Tab **and** Shift+Tab, and gives focus back to whatever opened it — and leaves the tab order entirely when closed. **All three dialogs**, including the reel viewer, which claimed it and honoured only the scroll lock until M29; and moving between reels must not run the focus-restore cleanup. **A fourth since 2026-09-19, the complete-payment dialog on `/account/orders`** (four cases: it names what is being paid and that nothing has been charged; focus in / Tab and Shift+Tab trapped / Escape closes / focus back to the opener; focus stays inside when the two-step swaps "Return items to cart" for its confirmation; "Not now" closes without touching the order). They serve one `pending-payment` order by intercepting `GET /api/v1/orders?pageSize=100` instead of creating one, so they need the consumer `storageState` and **no Razorpay key**. *Listed by Playwright but not yet run* | `e2e/tests/focus-traps.spec.ts` |
| No dialog rolls its own focus trap — one `FOCUSABLE`, one `trapTab`, in `client/lib/focus-trap.ts`. The M16 selector's `:not([tabindex="-1"])` qualified only its last clause, so a `tabindex="-1"` *button* counted as a trap boundary and Shift+Tab escaped past it | `client/lib/focus-trap.spec.ts` |
| No visible text control is under 16px on a phone — the size at which iOS Safari zooms the page on focus and does not zoom back. All 36 of them were, until M29 | `e2e/tests/presentation.spec.ts` (8 routes, fast gate) + `e2e/sweep.mjs`'s `inputzoom` flag (all 87) |
| The portal nav strip scrolls the active item into view on a phone, in **all three** shells, and it stays there. The seller shell mounts its nav late (an async HomeKrafter resolve), so a fix verified only on account/admin passes while the surface a home cook actually uses sits at scrollLeft 0 | `e2e/tests/portal-nav.spec.ts` |
| The location prompt never opens over a staff surface or an auth form, where it used to trap focus while somebody typed a password | `e2e/tests/focus-traps.spec.ts` |
| The **"All filters" sheet** honours the dialog contract — and the test now actually runs. It looked for a button named `/^Filters/`, which matches nothing in the app (the opener is "All filters"; "Filters" is the dialog's label), and `count() === 0` then **skipped the test**, so the sheet's focus contract went unchecked while the suite stayed green. The category cases in `audit-regressions.spec.ts` had the same locator and now drive `getByRole('radio')` inside the radiogroup named "Category" | `e2e/tests/focus-traps.spec.ts`, `e2e/tests/audit-regressions.spec.ts` |
| `/admin/login` signs in as **what was typed**, not a hardcoded account | `e2e/tests/auth.setup.ts` |
| A product card opens on Enter from the keyboard; an unknown slug answers **404 in the status line**, not a soft 404 | `e2e/tests/audit-regressions.spec.ts` |
| A name has to contain something readable — spaces, tabs and newlines are refused across signup, addresses and support — and the **trimmed** value is what gets stored | `e2e/blank-names.e2e-spec.ts` |
| Platform-wide wallet liability is the same number on page two as on page one — the totals are aggregates, not a sum of the rows on screen | `e2e/admin-queues-pagination.e2e-spec.ts` |
| Filtering the payout queue to "paid" leaves ₹10,000 still showing as owed, and the corporate queue keeps its untouched count — the two remaining places a summary followed the page | `e2e/admin-queues-pagination.e2e-spec.ts` |
| `GET /products` orders a page identically whether the SQL fast path or the general path serves it — a split that would otherwise diverge invisibly, since both return plausible pages | `e2e/products-browse.e2e-spec.ts` |
| Signing in returns you to the page the gate turned you away from — and refuses a `?next=` that leaves the site or that the role cannot reach | `client/lib/auth/return-to.spec.ts`, `e2e/tests/error-paths.spec.ts` |
| Every tab stop on a page shows a focus ring — on the control or on the wrapper that reads as the field, which is where three modules deliberately put it | `e2e/tests/presentation.spec.ts` |
| Every public route passes axe's `color-contrast` and the structural WCAG rules (control names, `aria-hidden` over focusable elements, heading order, one `main`) at both viewports | `e2e/tests/a11y.spec.ts` |
| An unreachable API says "Something on our end isn't responding… us, not you" — never "check your connection", which is the incident sentence `c11b56e` deleted — while a genuinely offline browser gets "You appear to be offline"; a 429 says to wait, not `ThrottlerException`; and a browse page still renders its shell when the API is gone | `e2e/tests/error-paths.spec.ts` |
| The desktop header stays inside its 1092px budget for every role — the collapsed search slot holds ≥38px, the field expands to a typable 420px on focus and closes on Escape, and no control (the cart was 59px offscreen) leaves the container | `e2e/tests/header-capacity.spec.ts` |
| A HomeKrafter who just signed in is never shown the sign-in wall while `GET /seller/me` is in flight — the spec holds that response for 600ms to force the race — and the topbar skeleton never says "undefined" or another kitchen's name (the M17 fixture trap) | `e2e/tests/login-transition.spec.ts` |
| `GET /seller/dashboard` is requested **exactly once** during a sign-in, and lands while `/seller/me` is still held — the coupling that made it fire twice and serially, undoing M30's fix, was invisible except as latency | `e2e/tests/login-transition.spec.ts` |
| An admin-issued password is never stored in the clear once claimed, never reaches the audit log, refuses every route but the change screen until rotated, stops working the moment its owner picks their own, and takes any session an admin opened with it down too | `server/test/e2e/temp-password.e2e-spec.ts` |
| Onboarding state separates "never issued" from "issued, unused" from "chose their own", and the three admin filters are disjoint — `mustChangePassword` alone reads `false` for two of the three | `server/test/e2e/temp-password.e2e-spec.ts` |
| A duplicate application (same email as an existing HomeKrafter) is marked in the queue, and exactly the marked row is the one approval refuses | `server/test/e2e/duplicate-applications.e2e-spec.ts` |
| One HomeKrafter's detail answers with contact, storefront, listings by switch, and their **line-item share** of a shared order — never the order total — and refuses a non-admin | `server/test/e2e/admin-seller-detail.e2e-spec.ts` |
| A storefront name cannot be an email address or a phone number, a mobile normalises to E.164, an Instagram handle survives every shape people write it in, and a short real name like "Abc" is still accepted | `server/test/unit/application-fields.spec.ts`, `client/lib/sell/application-fields.spec.ts` |
| What an applicant typed reaches `VendorProfile` at approval — unverified — and an applicant who said none of it gets no empty profile row | `server/test/e2e/seller-application-fields.e2e-spec.ts` |
| Passwords hash at the OWASP argon2id reference cost and one-time codes cheaper, read back out of a real digest; a pre-M31 digest still verifies and still reports `needsRehash`, so no account is locked out and none stays on the old cost | `server/test/unit/hashing.spec.ts` |
| A HomeKrafter's token carries `sellerId` — after sign-in **and after a refresh**, where losing it would 403 the whole portal fifteen minutes into a session — `/seller/me` still names the storefront from its single collapsed query, a legacy password is upgraded on use, and verifying a code twice does not write the second time (proved with Postgres `xmin`, since `User` has no `updatedAt`) | `server/test/e2e/auth-performance.e2e-spec.ts` |
| `GET /seller/dashboard` reports today's orders and revenue for this vendor only, listing/live/low-stock counts, snack earnings from delivered orders, pickups and deliveries by **UTC** day, and zeroes rather than an error for a kitchen with nothing yet — every figure computed by hand, and the spec verified against the pre-rewrite service so it is a parity check, not a recording | `server/test/e2e/seller-dashboard.e2e-spec.ts` |
| Browse state survives Back: `/shop`'s filters, sort and page are in the URL, a filtered URL opens filtered for somebody else, nonsense params show the catalogue rather than an empty grid, and a `utm_` param survives a filter click | `client/lib/browse-params.spec.ts`, `e2e/tests/audit-regressions.spec.ts` |
| A refresh while an order is being placed leaves one order and an empty cart, on a page that says where to check | `e2e/tests/error-paths.spec.ts` |
| Order cashback stays off: `CASHBACK_RATE` is `0`, `computeCashback` earns nothing on any basket, the delivery rule beside it is untouched | `server/test/unit/pricing-cashback-off.spec.ts` |
| A **new** order snapshots `cashbackEarned = 0` and writes no `cashback` ledger row on either payment path (wallet, verified Razorpay settlement) — asserted by ledger `category`, not title — while a **legacy** order (`cashbackEarned > 0`) is still credited on both, so a clean-up cannot cost somebody a promised credit | `server/test/e2e/order-cashback-removed.e2e-spec.ts` |
| The client and mobile shared pricing module exports nothing named for cashback (deleted, not zeroed — an import that no longer resolves is a build error), and the loyalty tiers promise no cashback | `client/lib/cart/pricing.spec.ts`, `client/lib/referrals/loyalty-copy.spec.ts`, `mobile/test/checkout-screen.spec.tsx` |
| A failed refresh is not an answer: a 429, a 5xx, a dropped connection, a timeout or a non-JSON body keeps the session and rejects the one request with the status-0 error; only a 401/403 **with no newer token in storage** ends it. Two isolated module copies stand in for two tabs over one storage, one serialising `navigator.locks` and one rotating fake API — a tab adopts a sibling's rotation instead of replaying a spent token (31 tests) | `client/lib/auth/refresh-outcome.spec.ts` |
| A sign-out in another tab signs this one out, a different account signing in re-restores it, a token rotation for the same account does nothing, and a signed-out tab ignores a sign-in elsewhere | `client/lib/auth/cross-tab.spec.ts` |
| The admin queue-badge poll really is throttled to 60 s from when the last poll **started**, and a hidden tab never polls — the handler used to close over `0`, so every window focus fetched `/admin/dashboard` | `client/lib/portal/queue-poll.spec.ts` |
| Refresh reuse detection over an in-memory token table: a replay inside 10 s is refused alone, one beyond it revokes **only its own descendant chain** and never the user's other sessions, a row rotated before `replacedByTokenId` existed revokes nothing beyond itself, and the walk is bounded (19 tests) | `server/test/unit/refresh-token-reuse.spec.ts` |
| Against a real database, rotation writes `replacedByTokenId`, the walk follows real rows, and a stale replay kills one chain while the same user's second device keeps working (`revokedAt` is backdated rather than sleeping through the grace window) | `server/test/e2e/refresh-chain.e2e-spec.ts` |
| A HomeKrafter cannot badge their own work: `tags` sent by a seller is **ignored, not refused** (a create stores `[]`, an update leaves an admin's badge alone), only the admin routes persist it, and no file outside the listing service writes `tags` onto a product — nor does anything under `src/seller/` name `featured`/`featuredRank` | `server/test/unit/listing-tags.spec.ts`, `server/test/unit/product-tags-admin-only.spec.ts`, `server/test/e2e/featured-merchandising.e2e-spec.ts` |
| `PUT /admin/catalog/featured` is a full replacement in one transaction — index + 1 is the rank, anything omitted is unfeatured with its rank cleared, an unknown id is a 400 that writes nothing, and it never touches a listing's moderation note; `unfeature` clears the rank and `feature` leaves it | `server/test/e2e/featured-merchandising.e2e-spec.ts` |
| The default browse leads with featured listings in rank order on **every** path — the SQL fast path, the candidate read and the in-memory comparator agree across a page boundary — and price sorts ignore it, and a featured listing that is not live never surfaces | `server/test/e2e/products-browse.e2e-spec.ts`, `server/test/unit/browse-order.spec.ts` |
| The buyer-side half of featured-first: `compareFeatured` returns 0 on a tie so the caller's own keys decide, `/gifts` pins featured **before** `spreadByMaker` (never handed the featured half), a kitchen is placed by its best featured dish, and the home fallback rails lead with featured even at zero reviews | `client/lib/featured-order.spec.ts`, `client/lib/gift-sort.spec.ts`, `client/lib/kitchens.spec.ts`, `client/lib/home-rails.spec.ts` |
| The card badge chain reads only what an admin set, ends in one honest "Featured" fallback that never shows on a sold-out card, and takes only `tags` and `featured` as input — so it cannot derive a claim from `kind` or `shippingScope` | `client/lib/product/merchandising-badge.spec.ts` |
| The featured screen's pure edits (move, remove, append, cap) never mutate their input and refuse a move off the ends without throwing; the admin client mirrors the server's list order and refusals in mock mode | `client/lib/portal/reorder.spec.ts`, `client/lib/api/admin-featured.spec.ts` |
| A category is one shelf, not a filter: `?category=a,b` opens on the first slug that resolves, an unknown slug is All, the URL carries at most one, an empty browse names its shelf and offers Clear filters and Show all separately | `client/lib/category-sections.spec.ts`, `client/lib/browse-empty.spec.ts`, `e2e/tests/audit-regressions.spec.ts` |
| No public page scrolls sideways at 360/768/1180, every one has exactly one `<h1>`, the header collapses to the hamburger below the measured breakpoint, and the first Tab lands on a skip link that names a target that exists | `e2e/tests/presentation.spec.ts` |
| An indexable route builds its metadata through `pageMetadata()` or says not to index it — the shape that let `/about` inherit the home page's canonical and declare itself a duplicate | `client/lib/canonical-metadata.spec.ts` |
| CSV formula injection is neutralised on the way out of a real export | `admin-exports.e2e-spec.ts` |
| Absence is never a closure: no working days = open every day, no prep time = 90 minutes | `availability.e2e-spec.ts` |
| `GET /settings/public` is an **allowlist** — the commission rate is never published | `settings.e2e-spec.ts` |
| `"false"` never means `true` on any boolean field | `boolean-coercion.e2e-spec.ts` |
| An approved HomeKrafter can actually sign in, and `GET /seller/me` returns **their** kitchen | `seller-onboarding.e2e-spec.ts` |
| An area that cannot be resolved is **unapprovable** — including legacy rows and typos, not just the literal `"other"`; nothing is created on refusal | `seller-application-area.e2e-spec.ts` |
| Auto top-up **credits nothing** — an enabled rule plus a qualifying debit produces no `topup` row; the API refuses `enabled: true` and caps both amounts | `wallet-auto-topup.e2e-spec.ts` |
| The two copies of the tricity area table are **identical** | `test/unit/geo-parity.spec.ts` |
| The channel matrix — snacks have no cart, full meals have no menu | `client/lib/channel.spec.ts` |
| The scheduler's lead time, closed days and blackouts | `client/lib/schedule.spec.ts` |
| **Return to cart (2026-09-19).** An unpaid order goes back into the basket in one transaction — locked, restocked by sku, its open Razorpay orders marked `failed`, `cancelledAt` and `abandonedAt` stamped together, the basket rebuilt faithfully (gift wrap, the address it still has, a hamper as the same `Hamper`) — and reports every line it could not restore instead of throwing. Refuses `404` (a stranger's or a missing order, before Razorpay is asked), `409 ORDER_NOT_PENDING` (paid, cancelled, returned), `400 RETURN_TO_CART_UNSUPPORTED` (COD) and `409 PAYMENT_IN_FLIGHT`. A replayed key answers before any check and messages the kitchen once; the kitchen is told to stop work and **the buyer is told nothing** | `server/test/unit/return-to-cart.spec.ts` (17), `server/test/e2e/return-to-cart.e2e-spec.ts` (43) |
| `restockOrderLines` and `restoreOrderLinesToCart` — the two loops `cancelOrder`, `reorder` and `returnToCart` share. Plain mode (reorder) writes a bare line and refuses a hamper; faithful mode carries wrap and address, checks each distinct address once, drops an archived one, merges into an existing line keeping its own wrap, skips with the stock left rather than clamping, and restores the rest when one line is skipped | `server/test/unit/order-lines.spec.ts`, `server/test/unit/reorder-one-maker.spec.ts` |
| A payment landing after its order was cancelled is **credited to the wallet, once, at what Razorpay captured** (`category: refund`, `refundStatus: refunded`), never dropped and never cashback; an already-refunded cancelled order is not credited again; an already-placed order is left alone and does not throw (a webhook must not 500-loop). `payWithWallet` and `markPaidByRazorpayTx` lock the row and flip with a compare-and-set, and a lost compare-and-set rolls the debit back. `settleCapture` reports `orderApplied` and messages the buyer only after the commit | `server/test/unit/late-capture.spec.ts` (13) |
| `POST /payments/razorpay/verify` answers `orderApplied`: `false` when the capture found the order cancelled, read from the order when `settleCapture` lost the dedup race to the webhook or diverted nothing, always `true` for a top-up. End to end, a verify before the webhook, after it, and both fired together credit the wallet once | `server/test/unit/razorpay-checkout-verify.spec.ts`, `server/test/e2e/return-to-cart.e2e-spec.ts` |
| **The payment-in-flight guard fails closed**: a Razorpay lookup that throws is answered as in flight, one payment in flight among several open Razorpay orders is enough, only `created` rows are asked about, and nothing is asked for a wallet order, on placeholder keys, or for a locally minted mock id | `server/test/unit/payment-in-flight.spec.ts` |
| `POST /payments/razorpay/order` re-checks the order's status inside the row lock (an order cancelled between the read and the lock gets no Razorpay order), checks the lines are still sellable only when about to open a **new** Razorpay order — never when one is already open, and never for a top-up | `server/test/unit/payments-create-order-race.spec.ts` |
| **The abandoned predicate** — `countedOrderWhere` and `revenueOrderWhere` carry `abandonedAt: null` beside their status sets (`cancelled` is still in the counted set), and the SQL twins (`notAbandonedSql`, `revenueOrderSql`, `countedOrderSql`) qualify with the query's alias, refuse an alias that is not a plain identifier, and build the whole rule as one condition. An abandoned order is out of the buyer's list and history yet opens by id, out of the kitchen's queue yet its link opens, does not lower a public `cancellationRate`, is not in either dashboard, the analytics first-order lookup or the seller detail, and is refused by the admin refund and status override | `server/test/unit/order-money.spec.ts`, `server/test/unit/admin-orders-abandoned.spec.ts`, `server/test/e2e/return-to-cart.e2e-spec.ts` |
| Paying for an order whose items are no longer sold is refused (`409 ORDER_ITEMS_UNAVAILABLE` for a paused or taken-down listing, `FOOD_COMING_SOON` while food is closed) on both the wallet and the new-Razorpay-order paths, does **not** refuse a buyer who already has a Razorpay order open, and a capture is applied whatever has happened to the listing since | `server/test/e2e/return-to-cart.e2e-spec.ts` |
| The client half of unpaid orders: `needsPayment` excludes cash on delivery; `nothingChargedYet` reads the status and never `walletApplied` (on a wallet order it is the whole total from creation — it records intent); `wasPaidFor` and the payment-line label claim money only when it moved; `isAwaitingConfirmation` is true only for `confirming`/`unconfirmed`; a 402 is typed so the screen can offer Add money; `orderApplied: false` says the money is in the wallet and an **absent** flag reads as applied; refusals are branched on `code`, never the sentence. Mock mode refuses like the server (404 / `ORDER_NOT_PENDING` / `RETURN_TO_CART_UNSUPPORTED`), a returned mock order leaves the buyer's list but still resolves by id, and the fixture is built lazily | `client/lib/orders/pending-payment.spec.ts` (27), `client/lib/payments/complete-payment.spec.ts` (17), `client/lib/api/orders-mock.spec.ts` (12) |
| The app's `returnOrderToCart` posts to the route keyed `return-to-cart-<orderId>`, hands back the server's answer, and surfaces a refusal with its `code` intact so the shared `classifyReturnFailure` sorts it as the screen expects | `mobile/test/return-to-cart-api.spec.ts` |

### Two worth calling out

**`geo-parity.spec.ts`** is the only test that spans both packages.
`client/lib/geo.ts` and `server/src/common/geo.ts` each carry a copy of
the tricity area table because the two packages have no shared build;
CLAUDE.md has always said they must stay identical, and nothing checked.
A kitchen's coordinates are stamped from the server's copy, a buyer's
from the client's, so a drift of a few metres silently mis-sorts the
catalogue with no error anywhere. The client copy is read as text and
parsed — importing across the package boundary would need a build step
and a tsconfig reaching outside `server/`.

**`boolean-coercion.e2e-spec.ts`** exists because of a bug this suite
found. See `BooleanField` in
`server/src/common/decorators/boolean-field.decorator.ts`.

---

## The rider fleet — two contract harnesses and the R4 specs (R4, 2026-09-25)

The plan is `docs/RIDER-APP.md`; this is how it is proved. `.github/workflows/ci.yml`
names neither contract harness nor `rider/`'s jest yet, so **run them by hand
before saying a rider or fleet change is done.**

### The contract harnesses — the real client code at the real server

```bash
cd rider  && npm run contract          # the rider app's src/api/** against the built API
cd client && npm run contract:admin    # the admin panel's rider-fleet lib/api against it
```

**Why they exist.** Every unit test in the app or the panel hands a module a
fixture its own author typed, so a server that names a field differently,
nests it differently, sends `null` where the type says "absent", answers an
empty 200 where an object was promised, or has no such route passes all of
them and fails on a phone or in the panel. Each harness runs that package's
**real** API modules — real `http.ts`, real single-flight refresh, real
session — in a Node jest project, at the **real** Nest server
(`server/dist/main.js`, the production bootstrap) on a scratch Postgres.
Nothing about the server is stubbed. `mobile/`'s `http-parity.spec.ts` is a
different thing and is not either of these.

**What a run does** (managed mode, the default): creates the scratch database
if it is missing, applies **every** migration with `prisma migrate deploy` (so
a migration that does not apply is found here), rebuilds `server/dist` only if
it is older than `server/src`, starts the API on a free port with a **minimal
environment** — no `...process.env`, a temp working directory so no
`server/.env` is read, no provider keys, every SMS/WhatsApp/email a logged stub
— runs one sequential story, stops the server and removes the temp directory.
It needs Postgres on localhost, `psql`/`createdb` on `PATH` and
`server/node_modules`.

| | `cd rider && npm run contract` | `cd client && npm run contract:admin` |
|---|---|---|
| Drives | `rider/src/api/**`, the app's real session shim | `client/lib/api/admin-{riders,sos,zones,deliveries,rider-money}.ts`, the real `http.ts` and `session.ts` |
| Default database | `hk_r4_contract` | `hk_r4_c2` |
| Signs in as | a new rider phone each run, through the scoped OTP bypass (`OTP_TEST_PHONES`) | an admin, by email and password |
| Dispatch loop | on (`RIDER_DISPATCH_ENABLED=true` — offers come from it) | off, on purpose — a dispatched job would race the story that reassigns and cancels it |
| Throttles | sign-in traffic raised; the SOS, export and deletion limits left at their real defaults, because the story asserts the 429s | `THROTTLE_LIMIT`, `THROTTLE_AUTH_LIMIT`, `THROTTLE_REVIEWS_LIMIT` raised |
| Stubbed | `expo-secure-store` (a Map), NetInfo, `react-native` (`Linking`/`Share`), `XMLHttpRequest` and `FormData` over `fetch` | `window`, `localStorage`, `navigator.locks`, `document.cookie`, `window.location` (recorded, so a test can say the browser would have been sent to `/login`) |

Flags, both: `--fresh-db` (a uniquely named database, **dropped afterwards** —
a database the run did not create is never dropped, and the default one is left
in place and reused), `--skip-build` (trust the existing `server/dist`),
`--keep-server-log` (print the server's error and warning lines even on a
pass), `--help`, and anything after `--` goes to jest
(`npm run contract -- -t "deletion"`). Environment: `CONTRACT_PG_BASE` (Postgres
URL without a database name, default `postgresql://<you>@localhost:5432`) and
`CONTRACT_DB_NAME`.

**External mode** points a run at a server you already run. Use a scratch
database — the run seeds users, a kitchen, orders and deliveries into it and
removes them again.

| Variable | Meaning |
|---|---|
| `CONTRACT_API_URL` | the API base, e.g. `http://127.0.0.1:4000/api/v1`. Setting it switches to external mode |
| `CONTRACT_DATABASE_URL` | the database **that server uses**. Required with the URL |
| `CONTRACT_RIDER_PHONE` | rider run only, required: ten digits, never signed up, in that server's `OTP_TEST_PHONES` with `OTP_TEST_CODE` set (`CONTRACT_OTP_CODE` if it is not `123456`) |
| `CONTRACT_SELLER_PHONE` | rider run only, optional: a second whitelisted number, for the "a seller is refused enrolment" step |
| `CONTRACT_EXPECT_THROTTLES=false` | rider run only: that server raised `THROTTLE_SOS_LIMIT` / `THROTTLE_RIDER_EXPORT_LIMIT` / `THROTTLE_RIDER_DELETION_LIMIT`, so skip the three 429 checks |

The rider run also wants the server's `RIDER_DISPATCH_ENABLED=true` and an
https `SITE_URL`; the admin run wants dispatch **off** and needs no OTP bypass.
Both want the auth throttle raised and no provider keys. Files a run uploads to
the server's own `RIDER_KYC_DIR` / `UPLOAD_DIR` are named by rider id and are
**not** removed. Without `CONTRACT_API_URL` the rider app's API URL is forced
to a discard port, so an unconfigured run cannot reach production.

**What each response is checked against.** (1) *Shape*: a checker per response,
typed `Check<TheAppType>`, so a type that moves stops the checker compiling and
a payload that moves fails it at run time. `t.optional` means the key may be
**missing** and a `null` is a disagreement; `t.nullable` means present and
possibly `null` — that distinction is the whole reason the instrument exists.
(2) *Effect*, read independently: an SQL count or the raw HTTP response, never
the module's own answer to "did it work". (3) *Refusal*: the status and the
sentence, for every guard a screen branches on. Expected figures are worked out
by hand beside the assertion.

**Nothing is missed.** Each harness derives from source every route its modules
can call (comments stripped with `lib/testing/strip-comments`; a path written a
way the scanner does not understand **throws** rather than being skipped) and
fails the run for one the story never reached — the admin run requires a **2xx**,
since a refusal proves an error path and not the payload a screen renders. The
admin run also wraps its modules in a `Proxy` and requires every exported
function to have been called, and fails on any 5xx. **Add a route or a function
and the run fails until a step reaches it.**

**Left as it was found.** Cleanup walks the foreign keys from the few rows the
run created on purpose (no hand-kept table list), then compares every table's
row count with the count taken before the run; a row it did not know about
**fails the run**. The admin run also restores the three `rider.*` settings it
edits.

**Known defects are pinned, not hidden.** `pinnedDefect(what, actual, today,
correct)` passes while the server does the wrong thing it does today and
**throws the moment it does the right one**, asking for the pin to be deleted
and the assertion made strict. One is pinned in the admin run: a replayed
`Idempotency-Key` on deposit verify, payout pay and cash adjustment returns the
stored result but still writes its audit row and still notifies.

**What they do not prove.** That the client's API layer and the server agree —
nothing more. No screen is rendered, no browser opened, nothing runs on a
device: not background location, the camera, notifications or the native
modules, not a real SMS or a provider key, and not the mock-mode (`NEXT_PUBLIC_USE_MOCK`)
branch of the panel, which by design is switched off for the run.

**Pieces that run under plain jest.** The harnesses' own instruments —
`shape.spec.ts` (the shape checker, including "`optional` rejects `null`") and
`routes.spec.ts` (the scanner: it must find the routes that really exist, expand
the one module that picks its path from a table, and refuse to count a call to a
different route) — need no server, no database and no browser shim. They are in
`rider/test/contract/` and `client/test-contract/`, and `npm test` in each
package picks them up; the client's `jest.config.js` lists the directory in
`roots`. The story is `*.contract.ts`, which the ordinary glob does not match.

**Rules for changing them.**
- **A change to an `api` function needs a story step** (the route scanner
  enforces it); add a case to `routes.spec.ts` rather than teaching the scanner
  to skip a shape it does not read.
- **Shapes are typed against the app's own types** (`Check<RiderMe>` and the
  client's `rider-{admin,fleet,money}` types). Fix a one-sided mismatch on the
  smaller side — a wrong client type or a mapper that disagrees with the type is
  fixed where it is; a defect in shared server behaviour is pinned and written up.
- **A client validator is looser than the server's, never stricter** (the rule
  the two identifier parsers already follow). The rider run probes every form of a
  phone number against the server, and its `KNOWN_STRICTER` registry is empty, so
  a new case where the app blocks what the server accepts fails the run.
- **Never edit `http.ts`, `session.ts` or `unreachable.ts` to make a run pass**;
  stub a browser global in `support/browser.ts`.
- **The two harnesses share code by copying**, because `rider/` compiles no
  `client/lib` and `client/` must not import from `rider/`. `server/scripts/
  contract-server.mjs` is the boot logic factored out for the admin run;
  `rider/scripts/contract-run.mjs` still carries the copy it was written with. A fix
  to one belongs in the other.
- **Time.** Payout periods are whole IST days counted back from today, so the
  admin story cuts periods that ended 7 to 30 days ago; a run straddling IST
  midnight can see "today" move and a rerun clears it.

### The structural specs R4 added

All read source as text with `stripComments` (never a regex — a scan that counts a
comment as code fails open), and each names what it protects.

| Rule | Where |
|---|---|
| **The rider's data export carries the rider's own data and nobody else's.** The mapper and the service read no `storageKey`, `deliveryOtp`, `pickup*`, `line1`/`line2`, `recipientName`, `instructions` and never the bare word `phone`; every query is narrowed with `select` (never `include`) and scoped to the caller; the ping trail is an aggregate, never the points; a proof photo is a fact, never its file. Behaviourally, a mapper handed hostile extra fields does not copy them, and it has exactly the sections its contract lists | `server/test/unit/rider-export-privacy.spec.ts` |
| **The version of a rider's legal documents is stated once per package and they agree** — `server/src/rider/legal-versions.ts` and `client/lib/rider-legal/versions.ts` are read as text (a constant inside a comment is not a constant, a wrapped or twice-declared one is refused). The rider app carries **no** version literal and no `draft-` placeholder: it reads both from `GET /rider/legal` | `server/test/unit/rider-legal-parity.spec.ts` |
| **The rider documents say only what the product does**: no fill-in tag, no invented figure, no promise of earnings, approval time or insurance; the cash, delivery-code, four-gate closing and Chandigarh-courts clauses match the product; **exactly one retention period is named, 30 days, and it is the location trail's, read off `PING_RETENTION_DAYS` rather than restated**; delivery-proof photos are said to be kept as long as needed; Aadhaar is kept as last four digits and the photo is not claimed to be masked; the sections the downloadable copy holds and the exclusions it lists match the mapper's; the pages stay out of the client's sixteen-policy registry, robots does not disallow them, the shopper chrome and middleware do not treat `/rider` as a portal, and both sitemaps list them | `client/lib/rider-legal/rider-legal.spec.ts` |
| **`LocationPrompt` stays quiet on `/rider`** and the pages under it — a first-time visitor to `/rider/terms` must not meet a "where are you?" modal over a legal text | `client/lib/location/prompt-suppression.spec.ts` |
| **The admin rider screens handle KYC as rules, not habits**: a document photo is fetched only by the `Show photo` click (nothing calls `show()` from an effect), the bytes are an object URL in an `<img>` revoked on hide and unmount and never in an `href`, the full bank number is asked for only by `Reveal`, a cash adjustment's `Idempotency-Key` is minted when the confirm step opens and not per click, no `window.confirm`/`prompt`/`alert`, and the panel never claims an Aadhaar photograph is masked | `client/lib/admin-riders/kyc-privacy.spec.ts` |
| **RBAC, R4 registry.** Every `src/rider` controller is `@Roles('rider')` at the class except the enrolment door; the five R4 rider routes (`GET /rider/legal`, `POST /rider/sos`, the two deletion-request routes, `GET /rider/me/export`) exist under their registered handler names with no method-level role or scope override; **the SOS controller and service never check a rider's status** (an SOS that answered "you are not approved yet" is the harm); `/admin/sos` and `/admin/riders/export/gig-registry` are `@RequireAdminScope('riders')`, the deposits and payouts controllers stay `finance`; deactivate and gov-registered inherit `riders`; the gig-registry controller is declared before the one that owns `GET /admin/riders/:id`, or the static route loses to the parameter | `server/test/unit/rbac-structure.spec.ts` |
| **The per-IP limit stays in force on the safety routes.** The per-rider limit rides on top of the platform's per-IP one, never in place of it: an unauthenticated caller putting a different random bearer on every request must still be refused, because `ThrottlerGuard` runs before `JwtAuthGuard` has verified anything. Driven through the real guard against the real controllers' metadata | `server/test/unit/rider-throttle-ip-floor.spec.ts` |
| The per-rider limit (`UserThrottleGuard`) is keyed on the **verified** user, runs after `JwtAuthGuard`, and a refreshed access token cannot reset it | `server/test/unit/session-throttle.spec.ts` |
| **The 30-day location purge owns its timer.** It deletes pings strictly before now − 30 days (a ping exactly 30 days old stays), arms itself ten minutes after boot and then hourly with no configuration, survives a failed run, and **reads no dispatch flag** — it once rode on the dispatcher's tick, so with `RIDER_DISPATCH_ENABLED` off (every box, until riders are live) pings were kept for ever against a written promise | `server/test/unit/location-retention.spec.ts` |

R4's other unit specs are ordinary behaviour tests: `sos.spec.ts`,
`sos-notifier-log.spec.ts`, `whatsapp-sos-template.spec.ts`, `deletion-request.spec.ts`,
`gig-registry.spec.ts`, `rider-legal-versions.spec.ts`, `rider-contact-settings.spec.ts`
and `admin-riders-list-order.spec.ts` under `server/test/unit/`; `lib/admin-riders/`,
`lib/fleet/` and `lib/admin-rider-money/` under `client/`; and the app's own
(`rider/test/`: SOS, phone fields, consents, Your data, closed account,
support, the API wrappers).

### The R7 specs (H3 zones, 2026-09-26)

| Rule | Where |
|---|---|
| **`h3-js` has exactly one import site** (`src/rider/h3.ts`) across `src`, `prisma`, `scripts` and `test` — a scan of comment-stripped source, so a second import fails the build. The **client** half — `h3-js` banned from `client/lib`, and absent from the client, rider and mobile manifests — is `client/lib/shared-boundary.spec.ts` | `server/test/unit/h3-import-boundary.spec.ts` |
| Cell geometry, hand-derived: res 7 in and res 9 out, `cellToParent(res 9) = res 7`, `neighbourCells(x,1)` is six and excludes `x`, `(x,0)` is empty, `cellsForCircle` for a 6 km circle is between the 19 cells of `gridDisk(centre,2)` and the 37 of `gridDisk(centre,3)`, `null` on NaN or out-of-range input | `server/test/unit/rider-h3.spec.ts` |
| `zoneForCell` (hit, hole, inactive zone), the in-zone-first sort key with a hand-computed case (a 0.5 km out-of-zone rider **after** a 5 km in-zone one), both eligibility tests, spillover `rings: 0` = today, the settings clamp, the backfill planner, the grid and the PUT validation | `rider-zones`, `rider-dispatch`, `rider-zone-eligibility`, `rider-settings-spillover`, `rider-zone-backfill`, `admin-zone-cells` `.spec.ts` |
| `rbac-structure.spec.ts` R7 block: the zones controller's scope and role on the class, no method-level override on `grid`/`coverage`/`setCells`, `PUT` not `PATCH`, static routes declared before the `:id` routes, the zones controller before the one that owns `GET /admin/riders/:id` | `server/test/unit/rbac-structure.spec.ts` |
| The **cell editor's structure**: listbox/option semantics, one tab stop (roving tabindex), no cell id in any text, label, title or data attribute, no `window.confirm`, a 409 rendered verbatim in a danger `Notice`, the coverage panel prints no address; **state is never colour alone** and the tightest token contrast (the gold ring, 3.20:1) is checked from the real tokens | `client/lib/fleet/zone-editor-structure.spec.ts`, `zone-cell-contrast.spec.ts` |
| Pure helpers: projection, working-set diff, roving-focus neighbour, held-by-other, landmark naming, every sentence | `client/lib/fleet/zone-plot.spec.ts`, `zone-cells.spec.ts`, `zone-cell-copy.spec.ts`, `zone-copy.spec.ts` |

`server/test/e2e/rider-zones-h3.e2e-spec.ts` is the behaviour on a real Postgres: two zones
sharing a border, a rider one cell outside offered the job **only when nobody inside is
available**; a pickup in an unclaimed cell still dispatching **and** listed by `/coverage`;
a second zone claiming a held cell a 409 naming the first with **nothing changed**; PUT
replacement removing and adding; starter cells on create; a closed zone's cells no longer
matching; both eligibility tests (home zone and live cell) with the flag on; the flag off
being the circles. The e2e harness now honours a `RIDER_KYC_DIR` already in the environment
(`test/e2e/env.ts`), so a clean checkout without `server/.env` can run it with temp directories
— **set `UPLOAD_DIR` and `RIDER_KYC_DIR` when running the rider e2e from a checkout that has no
`.env`**, or a proof-photo test 500s writing to `/var/lib/...`.

**The admin contract harness** gained the zone-cell story: the starter cells a create writes
(the answer's count against `DeliveryZoneCell` in SQL), the grid (an opaque 15-hex id, six
corners, every holder against the table, every held cell present), a full-replacement PUT (the
database holds exactly the set, a repeated id is one cell, the audit row counts), a 409 naming
the holding zone with **nothing** moved, five kinds of 400 and a 404, the coverage counts
recomputed in SQL (active zones, held cells, unzoned open jobs) with no address or coordinate in
the response, and close-and-reopen keeping the cells. Its counts, at the R7 commit: 127 tests.

### The R6a specs (push for riders, the honest words — 2026-09-26)

| Rule | Where |
|---|---|
| **The FCM client** against a local fake Google with a **real generated RSA key** — the JWT's claims, algorithm and expiry verified with `jose`, never a mock of it; the access token cached and refreshed 60 s early; one retry on a 401 and no more; a `UNREGISTERED`/token-naming 400 as a dead token and **a bare 404 as not**; 429/5xx/abort mapped; the stub and a broken file (loud once, still a stub); nothing sensitive in any log line | `server/test/unit/fcm.client.spec.ts` |
| **The message builders**: exact title/body/data strings, `ttl` arithmetic by hand, every data value a string — and a **structural scan** that fails the build if `rider-push.ts` reads `pickup*`, `drop*`, `phone`, `address`, `vendor`, `recipient`, `deliveryOtp`, `codAmount` or `totalPay` | `server/test/unit/rider-push.spec.ts` |
| The device DTOs and the per-rider throttle through the real guard and real route metadata; `rbac-structure` (class-level `@Roles('rider')`, both routes, no method override); the per-IP floor on both routes; the export never selects or copies a token | `rider-device.spec.ts`, `rbac-structure.spec.ts`, `rider-throttle-ip-floor.spec.ts`, `rider-export-privacy.spec.ts` |
| **The behaviour on a real Postgres with a fake `FcmClient` at the module seam**: register/refresh/unregister over HTTP; a token moving between riders; the five-device cap evicting the oldest; caller-scoped unregister; `offerNext` pushes exactly once to the chosen rider's devices; reassign → `job_assigned`; cancel → `job_cancelled` only for a held job; an `unregistered` reply deletes only that device; a failing transport never fails the tick, the reassign or the cancel; `deactivate` removes devices and a deletion request keeps them; the export lists devices without tokens; the rider-row lock (a competing transaction holds it) | `server/test/e2e/rider-push.e2e-spec.ts` |
| **The app's push half**: the payload router (malformed `data` does nothing), registration (no permission → no call; a token rejection is silent; the 24 h de-dupe with an injected clock; rotation; sign-out unregisters *before* clearing), the channel arguments, the foreground handler per type, `app.config.js` with and without `GOOGLE_SERVICES_JSON`, the plugin's real `setNotificationSounds` on both ring names, and **`pushServerParity.spec.ts`, which transpiles the server's real `rider-push.ts` and feeds its output to the app's parser** | `rider/test/push*.spec.ts` |
| **The disclosure comes first, on every path**: go-online and the Permissions "Fix" button open the disclosure; Continue asks foreground then background; "Not now" and the back gesture ask nothing; the two request functions refuse until an acceptance is recorded; a structural spec fails if any other file names them, calls `Location.request*` or uses `PermissionsAndroid`; the notification ask happens once, only when undetermined, and never blocks going online | `rider/test/goOnlineDisclosure`, `disclosureScreen`, `permissionsScreen`, `locationPromptGuard`, `locationDisclosure`, `notificationAsk` `.spec` |
| **The rider's words say only what the product does**: no "buyers can see your ETA", no approval-time promise, no "where each photo was taken", the retention number read from the server (`PING_RETENTION_DAYS`); `WRITE_EXTERNAL_STORAGE` stays unblocked because a dependency requires it (the spec reads that Kotlin source) | `rider/test/disclosureCopy`, `yourData`, `manifestPermissions`, `loginPrivacyLink` `.spec` |
| **The legal drafts and the deletion page**: each removed claim asserted absent; every claim about the product tied to the code it rests on (no proof photo is created with a position, buyer/kitchen mappers carry none, nothing identifying reaches a notification, the token is never returned or exported); `/rider/delete-account` registered everywhere the two documents are, states no timeline or retention period, uses only tokens that resolve | `client/lib/rider-legal/rider-legal.spec.ts` |

**Both contract harnesses now cover R6a:** the rider run registers a syntactically valid fake token, re-registers,
unregisters it, unregisters an unknown token (`{ removed: false }`) and sends four bad bodies (400, each a sentence that
never contains the input), and its export and deactivation steps check `devices` and that no token appears anywhere. The
run's counts, at the R6a commit: 85 tests (rider), 127 tests (admin, unchanged by R6a). **The push itself is not covered by
either** — it needs Google.

### The R4 server e2e specs

`test/e2e/rider-safety.e2e-spec.ts` — the rider's side: `GET /rider/legal` and
consent versions (a stale version refused with a sentence that says what to do,
nothing recorded); `POST /rider/sos` (never refused for a rider who is not
approved; a position that is unusable is dropped, never refused; the newest
ping of the last fifteen minutes is the fallback; a repeat press inside ten
minutes is the same alert and pages nobody twice, one that reached nobody is
retried; only `riders`-scope admins are alerted, on every channel they have;
throttled to five a minute **per verified user id, on top of the per-IP limit**); the admin SOS queue
(counts that do not move with the filter, open first, one of two simultaneous
acknowledgements wins, resolve needs a note); rider support tickets and their
category; the deletion request (refused with the amount and the open item while
cash is owed, a job is in flight, a deposit awaits or a payout is pending;
takes the rider out of dispatch and keeps them out; withdraws unanswered offers;
throttled six an hour across asking and cancelling; cannot be cancelled once an
admin has closed the account); the data export (own data only, `no-store`,
throttled three an hour); deactivation (sessions revoked, nothing deleted or
anonymised, refused with the job named while a delivery is in flight); the
gov-registered stamp; the gig-registry CSV (header first, IST day boundaries,
formula-neutralised, audited with a count and never a name); and that going
online is guarded on the row, not a snapshot.

`test/e2e/rider-admin-console.e2e-spec.ts` — the panel's side: what a rider owes
summed from the ledger; the riders list summary, search and "no status"; who
the deposit and payout lists are for; payout generation (finished IST days
only, no day paid twice, an overlap skipped with its reason); the deliveries
tabs, `needsHand` and create-by-order-number for live orders only; reassign
(vet the target first, move the job and its offer together); `delivery.otp_view`
audited on reading a live job; the three `rider.*` settings; `Cache-Control:
no-store` on the reads that carry personal details; the 30-day ping purge; a hand-marked
delivery on a cash job (the answer required, `true` writes exactly one `cod_collected` row that the
rider's own Cash screen and the deletion blocker both see, `false` and prepaid write none, two
concurrent overrides write one).

Run just these on a scratch database (setup as under "Running the e2e suite
locally" — an empty database of its own, nothing else connected to it):

```bash
createdb homekrafted_test
cd server
export TEST_DATABASE_URL="postgresql://$USER@localhost:5432/homekrafted_test"
npm run test:e2e:setup                                   # prisma migrate deploy
npm run test:e2e -- rider-safety rider-admin-console     # jest path patterns
```

`test:e2e:setup` applies every migration to the empty database, including
`20260925100000_rider_safety_support`, so it is also the check that R4's
migration applies cleanly.

---

## Writing a new test

- **Compute the expected value by hand, then assert it.** A number
  recorded from a run locks in whatever the code did, including the bug.
  Every expectation in `schedule.spec.ts` was arithmetic on paper first.
- **Prefer an e2e test for anything expressed as a query.** Scoping,
  eligibility and windows are all query-shaped.
- **Assert the refusals too.** Half of what these specs cover is a 400,
  403, 404 or 409 — a feature that works and cannot be misused are two
  separate claims.
- **No snapshots for rules.** A snapshot goes green under `-u`, which is
  exactly the reflex someone has while changing the thing it guards.
- Fixtures live in `server/test/e2e/harness.ts`. Add the smallest row
  that makes a rule reachable, not a realistic one.
