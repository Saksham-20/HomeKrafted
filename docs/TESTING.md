# Homekrafted — Tester Guide

**Test site:** https://homekrafted.in

This is a staging build with demo data. Nothing here is real — no real
money moves, no real orders ship. Break things freely.

> **Note:** the site is on its real domain with HTTPS now, so you'll see a
> padlock. It's still a staging build with demo data — don't enter any real
> password, card, or personal detail. Use the demo accounts below.

**A note on names:** people who sell on Homekrafted are called
**HomeKrafters**. You'll see that word throughout the site and in this
guide. (Some web addresses still contain `/seller` — that's internal
plumbing, not a mistake.)

**Buying is Chandigarh tricity; selling is national (M36).** Every live
kitchen sits in a real tricity area — Chandigarh sectors, Mohali,
Panchkula, Zirakpur — and you only see food from kitchens that deliver
to *you*. The site asks for your area on your first visit (skipping is
fine — you still see everything, sorted rather than hidden). Applying to
**sell**, though, works from any Indian pincode — see the `/sell`
section further down; the two are different on purpose.

> **Accounts were reset.** If you tested before 30 July, your old account,
> orders and wallet balance are gone. Sign in again with the demo accounts
> below.

---

## How to log in

Go to **https://homekrafted.in/login**.

**There is one field now (M25).** Type an email address *or* a mobile
number into the first box — the form works out which it is and relabels
itself as you type — then the password, then **Continue**. The same screen
signs you in and creates an account; `/signup` is the same page. There are
no Shopper/HomeKrafter tabs and no Phone/Email tabs any more, and where
you land afterwards is decided by the account, not by anything you picked.

A bare Indian mobile number works: `9845012345` is understood as
`+919845012345`, and both reach the same account.

All demo accounts share the same password:

```
Passw0rd!123
```

**There are no longer any "continue as demo ___" buttons.** They were
removed in M17: those buttons carried the seeded emails *and the shared
password* inside the public JavaScript bundle, so anyone could read the
admin credentials with view-source. The accounts below are unchanged —
type the email and password into the ordinary form like a real user
would, which is also what makes this a real test of sign-in.

### Testing the one-time code

> **Production has no demo accounts since 2026-09-03.** Every seeded
> user and kitchen was purged from the live database that day (only the
> admin account remains), and `OTP_TEST_PHONES` on the box is empty, so
> the fixed code below matches nothing there. Everything in this section
> and in "Demo accounts" describes a **locally seeded** environment
> (`npx prisma db seed`). To test as a shopper on production, sign up
> with your own email through the normal form.

Codes now go to **either** channel — SMS for a number, email for an
address — but neither provider is connected, so a real code is written to
the server log and nowhere else. To make that path testable there is a
**fixed test code**:

| Field | Value |
|---|---|
| Code | `123456` |
| Works for | only the demo phone numbers below |

| Account | Phone |
|---|---|
| Shopper (Ananya) | `+919845012345` |
| HomeKrafter (Anjali) | `+919876543210` |
| HomeKrafter (Ravi) | `+919822011223` |
| HomeKrafter (Meera) | `+919008033445` |

Type the number, click **Use a code instead**, then enter `123456`.

Three things it deliberately will **not** do, and all are worth trying:

- **Any other number is refused.** `123456` on a number not in that list
  gets "Incorrect code" — it is not a master key, because code sign-in
  creates an account for a number it doesn't recognise.
- **It never signs in an admin.** The admin account uses email and
  password only.
- **It never works for an email address**, whatever is in the allowlist —
  that list is checked against phone numbers only.

This matters beyond convenience: a one-time code is genuinely the *only*
way a newly-approved HomeKrafter signs in (see "A brand-new HomeKrafter"
below), because approval never sets a password. Worth testing directly:
enter an approved HomeKrafter's number **with any password at all** and
the form should tell you the account has no password yet and switch to the
code step by itself — not say "incorrect password".

### Forgot password

`/forgot-password` is live. Email delivery isn't connected, so the reset
link is written to the server log rather than sent — the flow itself
(single-use token, one-hour expiry, all sessions signed out afterwards) is
real and testable from there. The page says "if an account exists" for
every address, including ones that don't: that's deliberate, not a bug.

You should arrive **logged out**. If you land already signed in as someone,
that's a bug — report it.

---

## Demo accounts

> **Local seed only** — see the note under "Testing the one-time code".
> On production these accounts do not exist; only the admin does.

| Role | What they see | Email |
|---|---|---|
| **Shopper** | The normal customer site — browse, cart, checkout, wallet, orders | `ananya.iyer@example.com` |
| **HomeKrafter — maker** | Seller dashboard for a food/craft maker | `anjali@anjaliskitchen.example` |
| **HomeKrafter — ex-laundry** | Same seller dashboard. Kept because this account has historical pickups, and its past orders must still render now that laundry is withdrawn | `ravi@freshfoldlaundry.example` |
| **HomeKrafter — snacks** | Seller dashboard for a snack seller | `meera@meerassnackbox.example` |
| **HomeKrafter — crafts** | A gift maker rather than a kitchen. Their listings are on `/gifts`, and most post nationally | `studio@theslowstudio.example` |
| **HomeKrafter — crafts** | The second gift maker — jewellery, art and personalised pieces | `hello@maatiandthread.example` |
| **Admin** | Full admin panel — all users, HomeKrafters, orders, wallets | `admin@homekrafted.example` |

Password for every one of them: `Passw0rd!123`

Each role should land in the right place after signing in:

- Shopper → `/account`
- HomeKrafter → `/seller` (the dashboard)
- Admin → `/admin` (the admin panel)

If any of them drops you on the ordinary shopper pages instead, that's a
bug worth reporting.

A HomeKrafter account can also shop as a normal customer in the same
session — look for "Switch to shopping" in the dashboard top bar. Worth
testing both directions.

An admin can do the same round trip: "View site" in the admin top bar
goes to the shop, and the shop header shows a shield icon ("Switch to
admin panel" on hover; a labelled row in the phone drawer) to come back.

**Check the dashboard greets you as the right kitchen.** Signing in as
`meera@meerassnackbox.example` must say *Meera's Snack Box*, not
Anjali's. Until M17 every real (non-seeded) HomeKrafter was shown a
seeded demo kitchen's name and storefront link, because the portal
resolved the seller record from mock data.

### Emails

With `RESEND_API_KEY` set (and the sending domain verified — see
`docs/DEPLOY.md`), these arrive as real, branded email:

- **Welcome**, on signing up with an email address.
- **Set your password**, when an admin approves a HomeKrafter. This is
  the one that matters most: it is how a kitchen gets in. The link works
  once and expires in seven days.
- **Reset your password**, from "Forgot your password?".
- **Order updates** — placed, accepted, packed, on the way, delivered —
  each with a button through to that order.
- **Despatch details**, when a courier booking succeeds: carrier,
  waybill number and the carrier's tracking link.
- **A new review**, to the HomeKrafter it is about.

Two things to check on any of them: the message renders with images
turned **off** (there are none by design), and the button's URL is also
printed underneath as plain text.

With no key, nothing is sent and the message is written to the API log
prefixed `[EMAIL STUB]` — that is the expected state on a box with no
provider configured, and the admin approve screen says "we could not
reach them" rather than claiming success.

### A picture on your own account

**Account → Profile → Edit** now offers a picture: upload one, or pick
one of the same sixteen drawn characters HomeKrafters get. Save, and it
replaces the initial-letter disc on the profile row.

- **Nobody is assigned a face.** An account that picks neither keeps the
  letter disc — that is deliberate, not a missing feature.
- **Picking a character updates the photo slot straight away**, with the
  hint changing to say a real photo can replace it. The same is true on
  a HomeKrafter's **Shop page**.
- **"Use no picture" clears it**, and the letter disc comes back.

### An order that was never paid

**Every order is created before it is paid, and creating it empties your
cart** — so closing the Razorpay window leaves you with a saved order at
"Payment pending" and an empty basket, by design (the order holds the
items). There are two ways out, and **neither happens by itself**: pay it,
or take the items back into the basket. Closing the payment window never
cancels anything — that window also closes after a declined card and on a
stray click, so calling the order off there would destroy work somebody
only meant to pause.

**From Account → Orders.** Place an order with **Card / UPI** and close the
Razorpay window. (With `NEXT_PUBLIC_USE_MOCK=true` there is no payment
sheet; the mock keeps one unpaid wallet order, **HK2042 for ₹678**, for
exactly this.) Open **Account → Orders**:

- A calm banner reads **"1 order is waiting for payment"**. The row says
  **"Finish paying"**, with a **Complete payment** button under it (the row
  itself is still a link to the order).
- The popup shows the order number, the first three items and **"and N
  more"**, the total, how it was going to be paid, and **"Nothing has been
  charged yet."** It offers **Pay ₹… now** (or **Pay ₹… from wallet**),
  **Return items to cart** and **Not now**.
- **Pay** completes it: the row becomes **Placed**, a "Payment received —
  #… is now with the maker" line appears, and the maker sees the order. A
  wallet order the balance can't cover says so and shows **Add money**
  beside the pay button — **Return items to cart** is the other way out.
- **Return items to cart** is a two-step. The first press shows "Your
  items go back to your basket and this order is cancelled. You have not
  been charged." and moves focus to the confirming button; **Keep this
  order** backs out. Confirm, and you land on `/checkout` with the basket
  rebuilt (gift wrap intact) and the order gone from the list. If anything
  couldn't come back — a maker paused it, food is closed, another maker is
  already in your basket, stock ran out — you get a **report naming each
  item and the reason** and a **Go to basket** button instead; the order is
  cancelled either way.
- **Escape**, clicking the dim area and **Not now** close the popup and give
  focus back to the button that opened it — but do nothing while a payment
  or a return is in flight. Closing changes nothing: the order is still
  there.
- **A paid order shows no such controls**, and neither does a
  **cash-on-delivery** order (it sits at "Payment pending" by design, the
  server refuses to take it online or to abandon it). If you paid it in
  another tab first, "Return items to cart" says the order was already
  handled and refreshes to what it is now, rather than failing.

**From checkout.** Choose **Card / UPI**, place the order and close the
Razorpay window. Expect **"Your order is saved, but it isn't paid yet"**
instead of the form, with **Try payment again**, **Return items to cart**
(the same two-step) and a link to Account → Orders — and nothing cancelled
by the close itself. **Try payment again** pays the *same* order; it never
places a second one. **Return items to cart** rebuilds the basket (the cart
badge updates), and a fresh **Place order** then creates a **new** order —
it must not hand back the cancelled one. A refresh mid-payment lands on the
empty-cart page, whose hint now says an unpaid order can be finished or its
items put back from Account → Orders.

**On the order itself.** The unpaid card carries the same **Pay** and
**Return items to cart** controls (**Complete payment** / **Pay from
wallet** keep their old labels there). The **Payment** line reads
**"Wallet — not paid yet"** or **"Card / UPI — not paid yet"**, and **"Paid
from wallet"** only appears once money has actually moved. Cancelling an
unpaid order says nothing was charged and there is nothing to refund. A
cancelled order with no refund reads "If anything was charged for it,
you'll see it returned to your wallet." A checkout confirmation for an order
the bank hasn't confirmed yet reads **"Almost there — payment pending"** with
a clock, not "Order placed!".

While a payment is waiting for the bank's confirmation, nothing may say
"nothing has been charged", offer to pay again or offer to return the items —
money may have moved. Not manually reproducible on demand: a payment that
lands **after** the order was returned is credited to the wallet (and the
buyer told), covered by `server/test/e2e/return-to-cart.e2e-spec.ts`.

**On the app.** (1) Dismiss the Razorpay sheet at checkout: expect the
**"Payment not finished"** panel, an empty cart bar, and **Pay** / **Return
items to cart**. (2) Return with an item the maker has since paused: expect
the skipped list with its reason and a **Continue** button (from checkout) or
**Go to your cart** (from an order). (3) **Orders → Pay now** opens the order
(paying happens on its detail screen, because the payment method is fixed
when the order is created); **Return items to cart** there lands on `/cart`
and the order leaves the list. (4) A wallet order the balance can't cover:
**Return items to cart** is the way out.

### The HomeKrafter menu

The portal nav is four groups now — **Overview** (Today, Sales & trends,
Orders), **What you sell** (Products, Snacks menu, Meal plans), **Your
shop** (Shop page, About you, Reviews) and **Money** (Earnings
& payouts). The URLs did not change, so old bookmarks still work.

**Gift-only makers (2026-12-18):** sign in as a HomeKrafter whose
specialties are all handmade (no food). The sidebar should have no Snacks
menu or Meal plans, the dashboard should say "Shop hours & capacity" and
"Your products", and approval should have sent **one** email ("Your shop
is approved"). A food maker still sees all three food items.

**Inbox and order emails (2026-12-18):** place an order with email and
WhatsApp on — the maker's inbox shows **one** "New order" entry, not one
per channel, and marking it read keeps it read. The maker's order email
button says **Open the order** and opens `/seller/orders/…`, not the
shopper's order page.

**Food vs gifts on every screen (2026-12-18):** buy a gift (or hamper) and
a food item in separate orders. The gift order should say gifts / made /
packed / shipped in the cart, checkout, confirmation, order page and its
messages; the food order should say dishes / cooked / delivered. A mixed
cart stays neutral. On the maker side, a new listing on a gift shelf asks
for materials, size and care; on a food shelf it asks for ingredients,
allergens and shelf life.

**On a phone (2026-12-04)** the sidebar is replaced by a bar along the
bottom: **Today · Orders · Products · Earnings · More**. Check:
- the tab for the page you are on is lit; on a page the bar lacks (About
  you, Reviews, Shop page…) **More** is lit instead;
- **More** opens a sheet from the bottom with the other pages, **Switch to
  shopping** and **Sign out** — all visible without scrolling. Tapping
  outside it, the ✕, or Escape closes it;
- the bar disappears while you type in a box (so it never sits on the
  keyboard) and comes back after;
- on About you or a product form, the Save bar sits above the bottom bar,
  not behind it;
- the dashboard's four numbers show two to a row, and so do Sales & trends;
- **Products** rows: the photo sits beside the full name (up to two lines)
  and the "category · units available" line; price and the stock/paused
  badges under them; edit, duplicate and delete on their own line. Swipe
  the status filters (All, Live, Waiting for approval…) — a soft shadow at
  the edge says there are more.

### Renaming a kitchen

`/seller/storefront` has a **Shop name** field above Location. Change it,
save, and the new name is on the storefront header, every product card,
search and the admin queues at once — `Vendor.name` and
`Seller.displayName` move together.

Three things worth testing:

- **The storefront URL does not change.** The field says which address it
  stays on; open the "View live storefront" link before and after a
  rename and it is the same `/storefront/<slug>`. Any link shared before
  the rename must still work.
- **Two kitchens may share a name.** Rename a second kitchen to the same
  thing and it saves. Accounts are told apart by phone and email.
- **A name that is really an email address or a phone number is
  refused**, with a sentence next to Save saying which box it belongs in
  — the same check the `/sell` form applies.

There is **no branches / second pickup address** feature, deliberately: a
second location would be a second storefront, splitting one kitchen's
reviews, followers and payouts.

### Picking a character for the storefront

`/seller/storefront` has a **shop photo** upload and, under it, a grid of
sixteen drawn characters — turban and beard, hijab, grey bun, grey
moustache, and so on. Pick one and it becomes the round picture buyers
see next to the kitchen's name, everywhere: the home page maker rail,
`/shop`'s kitchen cards, search results, the storefront header. Save,
then open the live storefront from the link at the top of the page to
check.

Three things worth testing:

- **A photo beats a character.** Upload one and it replaces the
  character; the picker keeps showing which character was chosen, and
  "Use no picture" clears both.
- **A kitchen that has picked neither shows a labelled placeholder**, not
  a face. That is deliberate as of 2026-08-29 — an assigned drawing was
  a portrait nobody had chosen. Most seeded kitchens are in that state,
  so the home rail will show placeholders until somebody picks.
- **Keyboard**: the grid is a radio group, so arrow keys move between
  characters and Space selects. A screen reader should say "Turban and
  beard, 1 of 16".

### A brand-new HomeKrafter

The demo accounts above are seeded *with* passwords. A kitchen that comes
through the real application flow is not:

1. Apply at `/sell`. The form confirms on the page and the application
   lands in the admin queue.
2. An admin approves it at `/admin/sellers` → **Approval queue**.
3. Approval mints a **single-use set-password link, valid 7 days**, and
   sends it by email and SMS. Opening it gives "Set your password"; after
   saving, they sign in and land in `/seller` under their own name.
4. **On a server with no email or SMS keys, nothing is sent — and the
   admin screen says so**: "Approved — but we could not reach them",
   with the link shown so it can be handed over by hand. That is the
   expected state today, not a bug. `POST /admin/sellers/:id/resend-invite`
   re-sends and burns the previous link.
5. **M32 — approval also issues a username and a short temporary
   password**, shown on the approval banner so an admin can read them
   out. **M37 — it is shown exactly once.** Nothing stores the plaintext,
   so note it down before leaving the page; afterwards the row says
   "Issued ‹date›, not yet used" and offers **Re-issue**, which mints a
   fresh password (killing the previous one and any open sessions) and
   shows the new one — once. Do the onboarding call with the panel open,
   or re-issue at the start of it. The moment that kitchen signs in and
   chooses their own password, the row flips to "Signed in" and the
   control disappears for good. If such a HomeKrafter is genuinely locked
   out, use **Resend invite** — that sends a set-password link to them,
   rather than giving whoever is at the admin screen a working password.
6. **The filter above the list has three states**, and they are worth
   knowing apart. **No sign-in yet** — no password exists at all, so
   there is nothing to read out; every HomeKrafter approved before M32 is
   here, and their row offers "Create sign-in details". **Details
   issued** — a credential exists and has not been used; the password
   itself is not re-readable (M37 — re-issue if it was lost). **Signed
   in** — they chose their own, and we hold nothing that opens the
   account.

**The `/sell` form asks more, and refuses less usefully (M32).** It now
checks as you go: an email address typed into "Business / maker name"
says so under the box, and so does a phone number — that field becomes
the storefront name on every product card, and two live storefronts are
named after somebody's email because it used to accept anything. The city
question is gone; it is derived from where you say you are, which is the
field that actually decides where buyers see you. New optional questions:
Instagram, website, years making, orders a day, and — only if you say you
make food — an FSSAI number. Everything optional can be left blank; the
licence is recorded, never verified (a verified badge is still an admin
decision).

**You can now apply from anywhere in India (M36).** The form asks for a
**pincode** instead of picking from a list of twenty-one Chandigarh,
Mohali, Panchkula and Zirakpur areas. Type six digits and it echoes back
the district and state — "134109" should show *Panchkula, Haryana* — which
is the only way to catch a transposed pair on a form with no address
lookup. A pincode we don't recognise says so and names it; a valid one we
simply couldn't check (our API being down) still lets you submit, because
the server checks it again.

**What changed underneath, and why it matters for testing.** Before M36,
anyone outside those 21 areas picked "Somewhere else", which filed the
application as **waitlisted** — and waitlisted applications could not be
approved by anybody, from any screen. If you tested this before and found
Approve did nothing on such a row, that was the bug, not your session.
Those older rows still exist and still show the out-of-area warning, and
they now carry an **area picker on the row itself** so you can resolve and
then approve them.

**The form now asks where a rider should collect from (M36b), and
promises buyers never see it.** Under the pincode there is an address
block — house/street, area, landmark, and an optional second phone —
closed by a note saying shoppers see only your area, never your street.
Worth checking that the promise holds: open any storefront while signed
out and you will find the area label ("Sector 35, Chandigarh") and no
address anywhere. The address appears in exactly two places, both behind
a login: the admin verification panel and the HomeKrafter's own
**/seller/profile → "Where we collect from"**. A HomeKrafter approved
before this shipped has none on file, and both screens say so rather
than showing an empty box.

**A HomeKrafter can change their own address (M36c).** `/seller/profile`
→ **Where we collect from** is editable. Worth testing the consequence:
if their **Kitchen address** shows as verified, saving a changed address
clears that badge, and the hint under the fields says so before you save.
That is deliberate — we verified the old address, so the new one has to
be checked again. Editing anything else on the page (a return policy,
hours) leaves the badge alone.

**A HomeKrafter can pin their kitchen's exact spot (2026-08-18).**
`/seller/profile` → **Your kitchen's exact spot** has a "Use my current
location" button: the browser asks for location, and the fix becomes the
kitchen's coordinates — the ones behind delivery-distance sorting. Things
to test: the pin is **private** (open the storefront signed out; the page
and its API payload only ever carry a ~1 km rounded point); saving a pin
clears the **Kitchen address** verification, and the status line says so;
a pin far from the kitchen's registered pincode is refused with the
distance in the message (simulate with browser dev-tools sensor override
— set a location in another city); denying the browser prompt shows an
instruction, not a dead button; and until someone pins (or an admin sets
coords), the profile completion meter lists "Pin your kitchen's exact
spot" as missing.

**Applying is national; delivering is not.** Approving a HomeKrafter in
Jaipur works and is meant to. Whether buyers there can order is a separate
setting (`Serviced areas` under `/admin/settings`, currently the tricity),
and a buyer outside it still sees the whole catalogue — we tell them we
don't deliver there yet rather than showing an empty page.

**Approving someone outside the tricity may ask you to check the map.**
For a pincode covering a wide area, approval says *"Check where we put
them on the map"* and links to their record. This is not an error — the
kitchen is live — but a pincode's centre can be ten kilometres or more
from a specific kitchen, and that distance decides which buyers see them
at all. Open the record and set the exact spot.

**The approval queue flags people who already have an account (M32).**
Somebody who does not hear back and applies again leaves a second row in
the queue. Approving it has always failed — one account per person — but
the failure only arrived after the click. The row now says *Already a
HomeKrafter*, names the storefront they have, and the Approve button is
disabled. Reject the duplicate, or help them into the account they have.

**Click a HomeKrafter's name for their whole record (M32).**
`/admin/sellers/[id]` — contact details, storefront, listings (on vs
total vs awaiting review), orders, their share of sales, payouts waiting,
verification, sign-in details while they are still pending, and the
application they were approved on. Sales there are the kitchen's
**line-item share**, not the order total: one order can span several
kitchens.

**What to check on the forced change (M32).** Sign in with an issued
password: you should land on `/set-password`, not the dashboard, and
every other page should refuse you (the API answers `403
PASSWORD_CHANGE_REQUIRED` — that is the gate working, not a bug). After
saving a new password you continue straight into `/seller` without
signing in again, the old password stops working, and the admin panel no
longer shows one.

Approval used to leave the account with **no** password at all, on the
rule that an admin must never set one. M32 reversed that, because with no
provider keys the link reaches nobody and the rule was leaving every real
kitchen with an account and no door. The substance is preserved by the
forced rotation above: the admin's copy stops working the moment its
owner arrives. Restore the old behaviour once SendGrid/Twilio are set.

A one-time code also remains a valid way in: the sign-in form is one
field, and `/auth/continue` answers **409** for an account with no
password, which the form turns into the code route automatically. "Use a
code instead" is visible before any failure, deliberately.

Two ways this has actually broken, both worth re-checking if a newly
approved kitchen cannot reach `/seller`: before M17 the form offered only
email and password, so a real kitchen was told "Incorrect email or
password" for a password that had never existed; and until this was walked
end to end on 2026-08-10, `/sell` itself told every applicant *"your
storefront opens once HomeKrafter onboarding launches"* — the flow worked,
the page said it did not.

---

## What to test

### 0. Location — do this first
Open the site in a **fresh browser window** (or clear site data).

- You should be asked **"Where should we deliver?"** on the first visit
- Try **Use my current location** (allow it), and separately try **picking
  an area** from the list
- Also try **Skip for now** — you must still be able to browse everything.
  Nothing should be locked behind sharing your location.
- Once an area is set, **/shop** and **/snacks** should only show food from
  kitchens that deliver there
- Pick an area far from most kitchens (say Kharar) and confirm the list
  gets shorter, not broken
- At **checkout**, there's a "Delivering to …" band — check it matches, and
  that you can change it

### 1. Shopper — browse
Sign in as **Ananya**.

**New on 2026-09-19 — a category is one shelf, not a filter (`/shop` and
`/gifts`):**

- **Pick a shelf and it replaces the last one.** On `/shop` the category rail
  is a single choice with an **All** tile first; on `/gifts` the department
  row works the same way with **All gifts** first. Press a second category
  and the first lets go — the address bar should carry exactly one
  `?category=…`. Pressing the shelf you are already on does nothing.
- **The chosen shelf is loud.** A solid dark-green tile with a small tick on
  its corner, its label bold and underlined. Check it is legible without
  colour (the tick is the point) and that it keeps a visible outline when
  you Tab to it.
- **Arrow keys work.** Tab into the rail — it is one tab stop — then
  ←/→ (or ↑/↓) move *and* choose; Home/End jump to the ends.
- **On `/gifts`, pressing a department selects it and opens its
  subcategory chips.** Pressing a chip replaces the department; **All
  {department}** steps back up to the whole department; **All gifts** leaves
  the shelf. Open `/gifts?category=earrings` cold — Jewellery should be
  highlighted and its chips already showing (they used to appear only after
  you pressed the department).
- **The shelf is not a filter chip.** It never appears in the removable
  chips under the controls, and **All filters** has no Category group. The
  count on the **All filters** button and **Clear all** are about the other
  filters only — **Clear all leaves your shelf alone**. To leave the shelf,
  press **All**.
- **Empty views say which half is to blame.** Pick a shelf, then filters
  that match nothing: the message names the shelf ("Nothing in Pickles
  matches …") and offers **Clear filters** (keeps the shelf) and **Show all**
  (leaves it and drops the filters). With no filters on, an empty shelf
  offers only **Show all**. On `/gifts`, **Clear all** also resets Dispatch
  and Personalisable, which it used to leave on.
- **Old and odd links.** `/gifts?category=a,b` (what the old multi-select
  wrote) opens on `a` and the address bar rewrites itself to `?category=a`;
  a slug that does not exist opens on **All**, never an empty grid.
- **`/shop` parent shelves match their children now**, as `/gifts` already
  did — "Shop by cuisine" from the header menu should list everything under
  its cuisines instead of an empty shelf.
- **`/shop` "Quick filters".** The row of shortcut pills under the category
  rail is now labelled **Quick filters** (label hidden on a phone, hairline
  kept). A pill you switch on is a **pale green pill with a tick** — a
  different look from the category tile on purpose, so a refinement never
  reads as a shelf.
- **Pages fetch 500 listings**, not 100 — a shelf near the end of a large
  catalogue should not be missing listings that exist.
- **Featured first.** In **Admin → Catalog → Featured** pick and order a few
  listings (see the admin section). Then `/gifts` (default **Recommended**
  sort), `/shop` **Dishes** and `/shop` **Kitchens** should lead with them,
  **in the order you set**; a kitchen with a featured dish sorts first, by
  its best-placed dish. The card shows a **Featured** pill unless an admin
  badge (Bestseller, Festive, Curated, a fresh New) takes precedence, and
  never on a sold-out card. **Price** and **Nearest** sorts ignore it. On
  the home page, a Bestsellers/Trending rail that has no curated collection
  behind it, and the "By HomeKrafted" shelf, lead with featured listings
  too — even one nobody has reviewed yet.
- **No cashback anywhere.** Product page, cart, checkout, order screens, the
  wallet card and the app-promo/referral copy promise none (2026-09-19).

**New on 2026-09-16 — the body typeface changed, site-wide:**

- Everything that is not a heading, a price or a small-caps meta line is
  now set in **Hanken Grotesk** instead of IBM Plex Sans. Nothing moved:
  same sizes, same weights, same spacing. What to look for is anything
  that looks *wrong* rather than different — a label spilling out of its
  button, a line of text overlapping another, a word cut off. On a phone,
  check the header, the filter sheet and the checkout form especially.
- Headings (Fraunces) and the uppercase mono lines are unchanged.

**New on 2026-09-16 — Handcrafted Gifts clean-up (`/gifts`, G0 of
`docs/GIFTING-REWORK.md`):**

- **Open `/gifts` in a private window.** No "Where should we deliver?"
  popup should appear on this page (it still appears on the home page and
  the food shop). Gifts post anywhere, so it had nothing to ask.
- **Parent shelves are clickable.** In the category row, "Handmade
  Jewellery" and "Candles & Home" are tiles of their own; tapping one shows
  everything on it, including its subcategories, and opens its subcategory
  chips underneath, led by an "All Handmade Jewellery" chip. **Superseded
  2026-09-19:** a shelf is chosen from the rail or the department row, **one
  at a time** (see the 2026-09-19 block below) — **All filters** has no
  Category group any more, so there is no "All …" row to tick there.
- **No greyed-out tiles.** A category with nothing on it is not shown at all
  on `/gifts`. (This line used to add "the food shop still greys them out" —
  it no longer does: `/shop`'s rail does not draw a shelf with nothing on
  it either, unless it is the one you were sent to by a link.)
- **Sold out goes last.** In every sort, sold-out gifts sit at the end of
  the grid. The default sort is now called **Recommended**.
- **Cards say less.** The grey line under a gift's name no longer says
  "Authentic", and a gift with a single size no longer says "One". A card
  with no reviews and no real size simply has no grey line.

**New on 2026-09-05 — check these first on a wide screen (1440px+):**

- **The header has two rows.** Top: the logo, a wide search box, then
  wallet, wishlist, account and cart. Underneath: **Food · Gifts · Winter
  Edit · Occasions · Meal Plans · Bulk Orders · About Us**. Click into the
  search box without clicking anything else first — it must be typable
  where it stands and must not change size when you focus it. Hovering
  Food, Gifts and Occasions still opens their dropdown panels. On the
  **home page only** the bar is compact — logo at left, then "Delivering
  to …", a **search icon** that opens into a field when you click it (or
  Tab to it; Escape or clicking away closes it, unless you typed
  something), and the icons, with the tab strip under it (below 1190px
  "Delivering to …" is centred on its own line); it sticks to the top as you scroll and
  gains a soft shadow once the hero has gone under it. There is no
  announcement strip above the header. **Snow:** small flakes drift down
  inside the home page's photograph and along the top of the footer on
  every shopper page (the footer's top edge also has a snow cap). They
  must never cross the headline, buttons or footer links. **Pause snow**
  (bottom-right of the hero; also in the footer's last line) stops it
  everywhere, turns into **Let it snow**, and should stay paused on the
  next page and after a reload. With "Reduce motion" on in your OS there
  is no snow and no button. With something in the cart, scroll to the
  very bottom on a laptop: the floating cart pill must not cover the
  footer's last line.
  Narrow the window below ~1190px and the whole tab strip should
  disappear into the hamburger — and inside the drawer, nothing should be
  listed twice.
- **Pages are wider.** Content should run to about 1440px instead of
  1180px, so there is much less empty margin at the sides. Running
  copy — "How this works" on the home page, the policy pages — stays
  narrow, which is deliberate.
- **More cards per row.** `/shop` on **Kitchens** should show three
  kitchen cards a row (it was two); Dishes and `/gifts` should show six
  (they were five). No page should end on a lonely half-row.
- **A leaner browse hero.** `/shop` and `/gifts` open with the
  breadcrumb, the title and its one-line tagline, a single line of counts
  ("8 home kitchens · 18 small-batch dishes") and the area control — the
  featured-kitchens / featured-picks strip and the "Also from home
  kitchens" links are gone on purpose. The photograph on the right of
  the band should be clearly visible, not a faint tint.
- **Bigger people.** On the home page's "Who is cooking", the chef
  portraits and their top-rated dish photo should both be noticeably
  larger than before.
- **The veg mark.** Every food card should carry the small green square
  beside the product name. A listing whose maker has **not** answered the
  question shows **no mark at all** — that is correct, not a missing
  icon. The demo catalogue is entirely vegetarian, so you will not see a
  red non-veg mark until a real maker tags something; you can prove the
  filter by opening **Dietary** and ticking **Non-veg**, which should
  correctly return nothing.
- **The Pre-order badge.** Open **Gift hampers**. The Festive Assorted
  Hamper should carry a dark "Pre-order · 2 days" chip on its photograph;
  Walnut Jaggery Brownies should say "Pre-order · 4 hours". Nothing else
  should carry one — the badge only appears when the maker stated a
  notice time over 30 minutes for **that listing**, so most cards
  correctly have none.

- Home page — see **"The seasonal home page (2026-11-24)"** below. The
  older notes after it, "The landing page (2026-09-23)", describe the page
  it replaced and no longer apply.
- **Shop (Homemade Food)** — this now opens on **kitchens**, not dishes:
  one card per home kitchen, with how far away they are, what they mostly
  make, whether it is all vegetarian, how many dishes they have and four
  of them you can open directly. "See their full menu" goes to their
  storefront. Switch to **Dishes** with the toggle above the grid for the
  old flat product grid — the sort, the filters and the URL should follow
  you across, and Back should return you to the view you left. Pick
  a shelf on the category rail and check the kitchen cards show *that*
  category's dishes.
- **Handcrafted Gifts (`/gifts`) has real filters now (M56)** — Delivery
  (Ships pan-India / Fresh, delivered nearby), occasion, Picks
  (Bestseller/New/Festive + On sale), price and sort, same as the food
  shop but with no kitchens toggle (that asymmetry is deliberate). The
  category is **not** one of the filters (2026-09-19): it is the shelf you
  are in, chosen from the department row, and the filters refine it. Every
  craft listing should show a real photograph, not the hatch placeholder.
  Narrow something, copy the URL into a fresh tab — the same narrowed
  view should load.
- **The Delivery filter** on both pages is the fresh-vs-shippable split:
  pickles, cookies and dry snacks say they post pan-India; ladoos,
  brownies and cooked food stay local. Check a pan-India food item is
  visible even with a far-away area set.
- **Filters on a phone** open as a bottom sheet with a live "Show N
  results" button; Escape and the ✕ both close it, and the count should
  change as you tick boxes.
- **The nav tabs drop menus** (desktop): hover or keyboard-Tab onto
  Homemade Food / Handcrafted Gifts / Occasions and a panel of shortcuts
  should appear; every row should land on a sensibly narrowed page.
- **Demo maker faces** — each seeded kitchen/maker shows its own drawn
  character (never the same drawing twice); the Homekrafted house
  storefront shows a placeholder, which is correct.
- **Shop** — filter and sort products, open a product page
- Open a **HomeKrafter storefront** from a product, and **Follow** it —
  the follower count should move, the button should still say "Following"
  after a reload, and the shop should be listed under
  `Account → Following` (unfollow from either place)
- **Occasion collections** (e.g. from the home page)
- **Wishlist** — add/remove, check it survives a page reload
- **Search** — the box in the header (and inside the mobile menu below
  ~840px). Try a product word ("pickle"), a HomeKrafter's name, and an
  area ("Sector 35"); results split into Products / HomeKrafters /
  Snacks. Two words should narrow, not widen. Search for nonsense and
  check the empty state offers a way back to browsing.
- **Broken links** — try a URL that doesn't exist (e.g. `/product/nope`,
  `/storefront/nope`, or any nonsense path) and check you get a
  Homekrafted 404 with a way out, not a blank page

### 2. Shopper — buy something
- Add items to **cart**, change quantities, remove a line
- As soon as the cart holds anything, a pine **"N items · ₹… · View
  cart"** strip appears — docked to the bottom on a phone, a floating pill
  in the bottom-right corner on a laptop — on every shopper page except
  the cart and checkout themselves. On a product page on a phone it sits
  *above* the page's own sticky Add bar, never on top of it. It goes
  away when the cart is emptied.
- Find a listing whose size is **sold out** (an admin can set a size's
  stock to 0 from the catalogue editor): the product page's button reads
  "Sold out" and is greyed, the size chip says so, and the grid card
  shows "Sold out" instead of a "+". Pressing Add on anything the server
  refuses (signed out, more than the stock left counting what is already
  in your cart) must show a sentence saying why — the button must
  **never** say "Added ✓" over a cart that did not change.
- Go through **checkout**: pick an address, pick a delivery date, place the order
- **Checkout changes shape with the basket.** A basket with any food in it
  gets the kitchen layout: one column, "Your order from {kitchen}", veg
  marks, one delivery address, "When should it arrive?", a bill, and a pay
  bar pinned to the bottom. A basket of gifts only gets the step layout:
  1 Your items, 2 Delivery address, 3 Gift options, 4 Payment method,
  5 Delivery date, with Place order at the top of the summary box. In
  step 2 only **Deliver to ISB** is open for now — see "Deliver to ISB"
  below. Report a food basket that shows the steps, or a gift basket that
  shows the bill column.
- Gift wrap is **free** — if any screen quotes a price for it, that's a bug.
- **Delivery fee is set in `/admin/settings → Delivery`** and is ₹0 for now.
  Cart and checkout should show "Free" delivery. Set a fee (say ₹49 with
  free delivery over ₹999) and a basket under ₹999 should show ₹49 on both
  the cart and checkout, the total should include it, and the order you
  place should be charged exactly that.
- **Homemade food is "coming soon"** while `/admin/settings → Homemade food`
  is off. Food pages still open and browse normally, with a small note at
  the top and a "Coming soon" tag on the Homemade Food tab and the food
  half of the home page. Every food "Add to cart", "+", meal-plan "Start
  plan" and food checkout button reads **Coming soon** and can't be
  pressed. Gifts must work exactly as before. Switch it on in admin and
  food should be orderable again straight away.
- Pay with **wallet balance**, and separately try **Card / UPI** — the card
  route is test mode, no real charge and no real card details needed
- Check the order appears under **Account → Orders**
- Open the order and check the status/timeline reads correctly
- On a **delivered** order, use **Order this again** — it should put the
  same items back in your cart and take you there. If something has sold
  out or the HomeKrafter has paused it, the page should *say so by name*
  rather than quietly leaving it out. (Ask an admin to pause an item on
  a delivered order if you want to see that case.)

**Cancelling and returning**
- Open an order that is still **placed** or **confirmed** and use
  **Cancel this order**. Check the money comes back to your wallet, the
  status reads Cancelled, and the reason you typed is shown back to you.
- Try the same on an order that's already **shipped** — it should refuse
  and tell you to request a return instead.
- On a **delivered** order, use **Request a return** and write what went
  wrong. It should say someone is looking at it — **it should not refund
  you on the spot**, that's deliberate. Ask an admin to check the request
  appears on the order in the admin panel.
- Seeded delivered orders are old, so the 7-day return window may have
  closed on them — that refusal is correct. Place and complete a fresh
  order to see the window open.

### 3. Shopper — wallet
- **Wallet** page — balance, transaction history
- Pay for an order using wallet balance, then confirm the balance dropped
  (there is **no cashback** any more — order cashback was removed 2026-09-19;
  the wallet card shows the balance and nothing else, and no screen should
  promise an "earn ₹N back"). One deliberate exception: an order that was
  already awaiting payment when cashback was removed still carries the
  amount it was quoted, so paying it credits that amount and cancelling it
  takes it back — every newer order shows and credits nothing. (An optional
  one-off data pass can zero those; see `docs/DEPLOY.md`. It is not needed
  for the wallet to be right.)
- Try to overspend (pay for something costlier than your balance) — it should
  refuse cleanly, not crash

### 4. Shopper — account
- **On a phone (2026-12-04)** there is no row of tabs across the top any
  more. **Account** (overview) shows the four tiles and, under them, **More
  in your account** — Meal plans, Reviews, Following, Referrals,
  Notifications. Every account page starts with **‹ Account**, which goes
  back to that list. The menu drawer's **Account** tile opens the overview.
  Check **Sign out** on Profile is plain red text, not a grey box
- Profile — edit name, phone
- Addresses — add, edit, set default, delete
- Notifications
- Referrals — referral code and sharing. **The shared link (2026-12-13):**
  open `/join?ref=<code>` signed out — it lands on the sign-in form with the
  same `?ref=`. Create a new account there with a password; the referrer's
  Referrals page should list the invite
- Support page — raise a ticket, then check it appears under **Your
  tickets** on that same page with the message you sent
- **Reviews** (`Account → Reviews`) — Ananya has two delivered orders, so
  a few items should be listed under "Waiting for your review". Write
  one: pick stars, add a headline and a couple of sentences, post it.
  Then check
  - the item leaves the waiting list and appears under "Written by you"
  - the review shows on that product's page with a **Verified purchase**
    badge, and the product's rating has moved
  - reviewing the same item twice is refused with "You have already
    reviewed this"
  - "Write a review" on a product you have *not* had delivered is refused
    with a message telling you to wait for delivery — that refusal is
    correct behaviour, not a bug

### 5. Laundry — withdrawn, and worth checking it stayed withdrawn
Laundry, Cleaning & Ironing is **no longer offered** (M19). There is
nothing to book. What to confirm instead:

- There is no **Laundry** link in the header, the mobile drawer or the
  footer
- Typing `/laundry` straight into the address bar gives a **404 page**,
  not a blank screen and not a redirect to home
- A demo account with an **old booking still sees it** in
  `/account/orders`. Hiding a service must never erase what somebody
  already paid for — if a past booking has vanished, report it. The
  booking detail names its services and slots without the old catalogue
  (M37 — those labels now ride on the booking itself).
- The support bot's greeting no longer offers laundry, but asking it
  about a laundry pickup gets an honest "no longer offered" answer that
  points at `/account/orders` (M37).

### 6. Snacks — including pre-order
- **Snacks** page — browse the menu
- Add a few things, then use the **delivery window** picker to choose a day
  and time
- Send the list on WhatsApp and check the message includes a
  `Requested for: …` line matching what you picked
- Ordering is **WhatsApp only** by design. There should be **no cart and no
  checkout** on the snacks pages — it should hand you to WhatsApp instead.
  If you find an add-to-cart or checkout button anywhere in Snacks, **that's
  a bug — report it.** (The delivery-window picker is not a checkout — it
  just tells the kitchen when you want it.)

**Worth poking at:** the picker should never offer a time that's already
gone. If it's 3pm, you shouldn't be able to pick 9am today. If it's late
evening, today may disappear entirely and it should start at Tomorrow.

### 6b. Full meals — pre-order
- Open **/app-promo** (Food Delivery)
- Full meals are still app-only, so there's no menu here — but you can
  **pre-order**: pick a time and send it on WhatsApp
- Check the message carries your preferred time

### 6c. Meal plans — the subscription (M19/M20)

This is the one that moves real money, so be thorough. Open **/meal-plans**
(also linked from the home page band, "Ghar Ka Khana, Every Day").

- Pick a plan → check the price says **per meal** for a breakfast/lunch/
  dinner plan and **per delivery** for anything else (a monthly box)
- Choose your meals, your days and a 30-minute window
- **The total must be visible before you press the button.** If you can
  commit money without seeing what it costs, that's a bug — report it
- Pay → you should land on **/account/subscriptions** with the new plan on it

Then, from **/account/subscriptions**:

- **Expand "See every meal".** Each upcoming meal should say **what food
  arrives** (M37) when the kitchen has set that day's menu, or the
  weekday line of a 7-line rotation. If the kitchen set tomorrow's menu,
  it should be here — verbatim
- **Skip a meal.** The meal should come back at the far end — your end date
  moves out by a day. You paid for N meals, you get N meals. If skipping
  loses you a meal, **that's a bug**
- **Try to skip tomorrow's meal after the lock** (default: after 8pm the
  evening before). The Skip button should read **"Being planned"** and
  refuse — the kitchen is already cooking against that list. Being told
  no with the reason is correct; a silent dead button is a bug
- **Pause**, then **resume**. Your wallet balance must not move either way.
  If tomorrow's meal was already locked when you paused, it **still
  arrives** — the confirmation message says so
- **Cancel.** This also moves no money — a refund is something we do by
  hand, on purpose. The screen should say so rather than implying a refund
  is coming

Worth trying to break:

- Subscribe with **not enough balance** — it should refuse cleanly and you
  should end up with **no** half-made subscription sitting in your account
- **Double-tap the subscribe button** — you must not be charged twice
- Pick a **window the kitchen doesn't offer** (if you can get the app to
  send one) — it should refuse
- Subscribe to a plan that is **full** — it should say so, not fail oddly

### 7. HomeKrafter dashboard
Sign in as any of the three HomeKrafter accounts.

**Order messages (2026-11-21, payment rule 2026-11-22).** "New order"
arrives **only once the buyer has paid** (card/UPI/wallet) — at checkout
only for cash on delivery. Press Place order and close the payment sheet:
the HomeKrafter must get nothing, and the order must not appear in their
Orders list. Besides "New order" and "was cancelled", a HomeKrafter gets a
notification (bell, email, and WhatsApp once it is live) when a
rider or courier picks it up or delivers it, when an admin changes its
status, when a return closes, and — on an order shared with another
HomeKrafter — when the other one accepts or packs it. Moving an order yourself sends you
nothing. Report a status change on one of your orders that you were
not told about.

Every HomeKrafter now sees **one dashboard with the same full menu**:
Dashboard, Analytics, Products, Snacks menu, Meal plans, Orders, Shop
page, About you, Earnings & payouts, Reviews. (Pickups is off
the nav — laundry is withdrawn — but the screen still exists and the
dashboard links to it if you have a booking still in flight.)

**The portal was rebuilt on 2026-09-04 — things to look for on every
screen.** Long forms (About you, the product form, meal plans,
Shop page) are split into titled sections with a **jump list** on the
right (it becomes a chip strip on a phone); a section that still needs
filling shows "N to fill" and the dot turns gold. At the bottom is a
**save bar** whose Save button only lights up once you have changed
something, with **Discard** beside it; after a save it says "Saved".
Errors appear under the field they belong to, the moment you leave it.
Lists (Products, Orders, Snack orders) open on a row of **filter pills
with counts** — Orders opens on *Needs a hand*, the orders you have to
act on. Report a filter pill whose count disagrees with what the list
shows, a section the jump list scrolls to the wrong place for, a save
bar that stays lit after a save, or an error message that appears
nowhere near its field.

**All three accounts have the same modules working.** There is one role,
so any HomeKrafter can add food. Pickups is the exception now: laundry is
withdrawn, so that screen only ever shows history.
The "isn't set up" card should no longer appear for any of the three demo
accounts — if you see it, report it.

**The big one to test: adding your own items.**

- Open **Listings** (or **Menu**) → add an item, with a price and a photo
- It should appear on **/shop** (or the Snacks menu) for shoppers in range
- On the **Dashboard**, the "Today's menu" panel lists everything you sell
  with an on/off switch. Above the stat cards, a work strip (M37) shows
  "N meals to cook today" and "N orders waiting to be confirmed" when
  either is non-zero, each linking to the screen that clears it; if the
  profile states a daily capacity, a line compares today's load against
  it. If loading your items fails, the panel now says so with a Retry —
  it must never claim "you haven't added anything yet" over a hiccup.
- Switch something **off** → it should vanish from the shopper side
  immediately. Switch it back on → it returns.
- This is the thing a cook does every day, so be rough with it

**Photos are real uploads now.** Anywhere you see a photo box you can
**drag an image onto it**, click it to browse, or paste one from the
clipboard. It should show a progress bar, then the picture itself.

Worth trying to break:

- Drag a **PDF, a .txt, or a Word doc** in — it should refuse, politely
- Drag a **very large photo** (over 5MB — most phone photos are under it,
  a DSLR shot won't be) — it should say it's too large, not fail silently
- Upload, then hit **Remove**, then upload a different one
- Do it on your **phone** — tapping the box should open your camera roll
- Upload, save, then open the item as a shopper — the photo should be there
- **Dry-clean booking** takes several photos at once — try dropping 3-4
  together

**Listing a handcrafted gift (M20).** Open **Listings → Add listing**.

- The first question is now **"What are you listing?"** — Homemade food or
  Handcrafted gift
- Pick **Handcrafted gift**. The dietary chips and the snacks-menu tick
  should **disappear** — a candle has no dietary tags. If you're still
  asked whether your earrings are gluten-free, report it
- The **category** dropdown should now only offer gift categories (Candles
  & Home, Handmade Jewellery, Art & Prints, Personalised Gifts). Switch
  back to food and it should offer the food ones instead
- **"How does it reach the buyer?"** — pick *I post it anywhere in India*.
  That listing should then be visible to shoppers **outside** your delivery
  distance, unlike your food. This is the difference the Gifts page is
  built on, so it's worth confirming
- Save → it should appear on **/gifts**, not in the food shop

**Meal plans — the other big one (M20).** Open **Meal plans**.

- **Add plan** → note the "What kind of plan is this?" row. Breakfast,
  lunch and dinner are three of the four choices; the fourth is
  **Something else**, and it's a peer, not a footnote. A monthly pickle box
  is an ordinary thing for a kitchen to sell
- Pick **Something else**, name it ("Monthly pickle box"), set a price →
  save. On **/meal-plans** it should read **₹N / delivery**, not "/ meal"
- Now edit it. The page should tell you **how many delivery windows** the
  plan offers. A meal plan gets its mealtime window (about 6); a
  "something else" plan gets your whole opening hours (about 24)
- **If it says no delivery windows, that's the thing to check.** It means
  your opening hours (on **Profile**) don't overlap the meal — and nobody
  can subscribe until they do. It should say that in as many words
- **Day-by-day menus (M37).** Edit a plan → below the form is
  **"Day-by-day menus"**: the next 14 dates, each editable until it locks
  at the platform's lock time the evening before (default 8pm; Admin →
  Settings changes it). Set tomorrow's dishes and save — if anyone is
  subscribed and scheduled for that date, the panel names how many, and
  a *change* to an already-set day messages them ("Menu changed for…").
  A locked day renders read-only saying so. Buyers see the set menus on
  the plan page ("This week, dated") and against each meal on
  /account/subscriptions
- Set a **subscriber limit**, then have somebody subscribe up to it — the
  plan should show as full and stop taking people
- Press the **power icon** on a plan. It should tell you plainly that the
  people already on it keep their meals — closing stops *new* subscribers
  and nothing else. If it reads like "delete", report the wording

**Coming up** is the queue of meals you owe, newest day first, with the
customer, their address and a call button.

- **Mark one delivered.** That is the only thing that spends a meal from
  somebody's cycle — a skipped meal is still owed
- Mark the same one twice (two tabs) — the second should say it's already
  done, not silently double-count
- **All N meals →** opens the full fortnight

**A module must never sit on "Loading…" forever.** A permanent spinner is a
bug — report it with the account and module name.

Then exercise the rest:

- Dashboard summary numbers
- **Products / Snacks menu** — create a new one, edit an existing one
- **Orders** — open an order, move it through its statuses
- **Pickups** — open a pickup, update it
- **Earnings & payouts** — earnings and payout history. While a request
  is still waiting to be settled, **Request payout** is greyed out and the
  card says why; it comes back once that payout is paid.
- **Reviews** — customer reviews, and replying to one. A product review's
  tag names the product ("Review of Mango Thokku Pickle"). If a reply
  fails to post, the box stays open with your words in it and a sentence
  saying what went wrong.
- **Shop page** — edit your public shop page, then view it as a shopper

**Important:** a HomeKrafter must only ever see their **own** data. If you
can see another HomeKrafter's orders, listings, or payouts, **stop and
report it immediately** — that's the most serious kind of bug on this list.

### 7b. Becoming a HomeKrafter
- **The home page on a phone (2026-12-04):** the top bar slides away while
  you scroll down and comes back as soon as you scroll up; the three
  winter banners (Secret Santa, the team, hampers) are a sideways swipe;
  the achievement cards are two to a row. The heart and **+** on product
  cards, **Pause snow** and **Delivering to…** should be easy to hit with
  a thumb
- **On a phone (2026-12-04):** a **Start your application** button under
  the heading jumps to the form; the four benefits are a sideways swipe;
  name, email and mobile offer your phone's autofill
- Open **/sell** and fill in the application. It asks which **area** your
  kitchen is in and **what you'll offer**. Delivery distance is now
  **optional** — behind "Set a delivery distance"
- The category list now starts with **Home chef (food)**, and there are no
  laundry or cleaning options
- Submit it, then sign in as **admin** → **HomeKrafters** → review queue
- Approve it, and check a new kitchen appears with the right area
- The new HomeKrafter should get a welcome notification

**Leave the delivery distance alone on one application.** After approving
it, the kitchen should still have a sensible delivery radius — the platform
fills one in. If it ends up with no radius, or everyone gets exactly 10 km
regardless of the setting in **Admin → Settings**, report it.

**Then try an out-of-area application.** Pick **"Somewhere else"** as the
area and type a city we don't serve (e.g. "Model Town, Ludhiana"):

- The confirmation should say **you're on the list**, not "we'll email you
  once a decision is made". Being told to expect a decision that cannot
  come is the bug here
- In the admin review queue the row should be flagged as outside the
  tricity, showing what they typed
- **Pressing Approve should refuse**, with a message naming the place. If
  it approves, report it immediately: that kitchen would then show up as
  being right in the middle of Chandigarh for every buyer
- An admin should be able to assign a real area to it, after which
  approving works normally

**Break the forms on purpose.** Turn off your wifi and submit **/sell** and
**/corporate**. Both should tell you the submission failed. Previously they
said nothing at all and the button just became clickable again — if you see
that, report it.

### 7c. Corporate &amp; bulk enquiries (M20)

Two sides. Start on **/corporate** as a shopper (no login needed).

- Note the new **"What kind of order is this?"** row — Corporate gifting or
  Bulk order. They're different conversations, and the admin queue shows
  which is which
- Submit it. Then sign in as **admin** — you should have a **notification**
  about it. Until M20 the form wrote a row and told nobody, and nothing
  read the table
- **/admin/corporate** should list it, with a count of how many nobody has
  worked yet
- Submit the form six times quickly. It should start **refusing** — that's
  a deliberate rate limit on an unauthenticated form

Then open the enquiry as an admin and **build a quote**:

- Add a line. Every line needs a **HomeKrafter**, even a fully custom one
  ("Custom Diwali hamper"). Try saving without one — it should refuse, and
  say why
- Set a delivery fee and tax. The **total updates before you save** — you
  shouldn't have to create a quote to find out what it says
- Create the draft, then **Send**. That emails the customer a link
- Try to **edit a sent quote** — it should refuse. Somebody is looking at
  the old number; withdraw and raise a new one

Now the customer's side — **open the link in a logged-out browser** (or a
private window). This is the highest-stakes screen in the build:

- There should be **no login wall and no sign-up prompt**. Procurement will
  not make an account to accept a quote
- It should say who it's from, who it's for, the lines, and a **Total
  payable** — not a subtotal dressed up as a total
- **Accept** takes two steps: a typed name and an "I'm authorised" tick.
  One tap on a phone is too easy to do by accident for five figures
- Open the same link again. It should show **"Accepted by …"** as a normal
  state, not an error
- **Read it on a phone.** The line table should stack, not scroll the page
  sideways

Worth trying to break:

- **Change one character of the token** in the URL — it should 404, and
  look exactly like a link that was withdrawn
- Have an admin **Withdraw link**, then reload the customer's page — same
  404, identical wording
- **Re-send** a quote, then try the *old* link — it should be dead
- Accept, then check **/admin/orders**. There should be **no new orders**.
  That's deliberate: accepting agrees a price, it doesn't start
  fulfilment. An admin places the orders once there's an address and
  payment terms, and the admin screen says so

### 8. Admin panel
Sign in as **admin** at https://homekrafted.in/admin/login

**Rebuilt on 2026-09-04.** The sidebar is grouped (Overview, People,
Orders & money, Catalogue, Inbox, System) and the queues carry a **count
badge** — applications, listings waiting, support tickets waiting on us,
payout requests, new enquiries. Every list opens on the filter that has
work in it (Waiting, Pending, Not booked) with the same row of filter
pills and a pager at the bottom; a filter pill's count comes from the
server, so it should agree with the badge in the sidebar. Detail screens
have a "← back" link above the title. Nothing uses a browser pop-up any
more: calling off a parcel, renaming a category, withdrawing a quote
link and refunding an order each ask inline, with a sentence saying what
the button does. Report a badge that disagrees with its queue, a pill
count that disagrees with the rows, or a Save button that stays lit after
saving.

**Search and filters on every queue (2026-12-04).** Payouts, Support,
Wallet, Corporate & bulk, Waitlists and HomeKrafters each have a search
box now (email and phone work, not only names). Orders has a status
dropdown (one status, or Live); picking a status switches the module to
Marketplace. Catalog has Handmade / Food. Reviews has a star rating, and
Flagged / Hidden now find a review on any page, not only the 50 on
screen. Corporate has Corporate only / Bulk only. Try: search, then
change a filter — the counts in the header and the stat cards must not
change, only the list. A search that matches nothing says so and keeps
the filters.

- **Dashboard** — the top card is the needs-attention queue (M37): one
  row per thing waiting on an admin (applications, listings to approve,
  support tickets waiting on us, payout requests, new corporate
  enquiries, flagged listings), each with an Open button; "Queue clear"
  when nothing is. Also on `/shop` as a shopper: filter yourself into
  zero results — the empty state names the filters and offers **Clear
  filters**; and on a phone, a product page's Add to cart follows you in
  a sticky bottom bar once the in-page button scrolls away.
- **Users** — list, open a user, see their detail
- **HomeKrafters** — review applications, approve/reject
- **Orders** — every order across all HomeKrafters and all modules
- **Catalog** — hide/unhide, flag, feature a product
- **Reviews** — moderate reviews
- **Collections** — create and edit collections, promo slots
- **Wallet** — view and adjust a user's wallet
- **Support** — the dispute queue. As a shopper, raise a ticket from
  `/support` first. Then here: it should appear under "Waiting on us",
  open it, read the thread, write a reply, and mark it resolved. Back as
  the shopper, `/support` → **Your tickets** should show your reply
  thread with a "Reply" badge, and you should be able to write back —
  which reopens a resolved ticket, by design.
- **Payouts** — the HomeKrafter earnings queue. Sign in as a HomeKrafter
  first and request a payout from their **Payouts** screen, then come
  back here: the request should appear under Pending. Try both
  **Mark paid** (add a made-up bank reference) and **Decline** (you have
  to give a reason). Then check the HomeKrafter's own Payouts screen —
  paid should show the reference, declined should show your reason.
  Trying to decide the same payout twice should be refused.
  > "Mark paid" **does not send money** — the platform has no bank
  > integration. It records a transfer someone made by hand. That's
  > deliberate, not a missing feature.
- **Verification (M16)** — on **HomeKrafters**, press **Verify** on any
  row. The panel shows the FSSAI number they submitted, how complete
  their profile is, and a link to their live storefront. Tick a check,
  write a note, save. Then look at that HomeKrafter's storefront: the
  badge should appear next to their name and in "What we know about…".
  Sign in as them and their Profile screen should show your note.
  Untick it again and the badge should come straight off.
- **Analytics** — dashboard charts

### Keyboard and screen readers (M16)

- Press **Tab** on any page. The first thing to appear should be a
  **"Skip to content"** link — press Enter and focus should jump past the
  header into the page body.
- Open the **mobile menu** (below ~840px) and press Tab repeatedly:
  focus should stay inside the menu and wrap round. **Escape** closes it,
  and focus should return to the hamburger button — not to the top of
  the page.
- The same applies to the **"Where should we deliver?"** prompt on a
  first visit. Escape there counts as "skip", so you won't be asked
  again.
- With the menu **closed**, tabbing through a page should never walk
  through the menu's links. (It used to.)

### Home page words, ranking and the product page's legal lines (2026-12-13)

- **Admin → Collections → Home page words.** Change the hero headline and a
  promo banner's title, save, then reload the home page: both show. Clear
  them and save: the season's wording is back. Put `https://example.com` or
  `//example.com` in a banner's link: the form refuses it, and so does the
  server.
- **Home page rows.** "Bestsellers this week" never shows more than two
  listings from one maker, and never two of theirs side by side (unless
  there are too few makers to fill it). A maker on a break is not in it.
  "Just added by our makers" appears under it once there are four or more
  new listings not already shown above.
- **Product page.** Under the price: "Inclusive of all taxes". In the
  details: "Sold by" (maker, area), and — where the maker filled them in —
  product name, net quantity, country of origin.
- **Sign-in** (web and app) has the Terms / Privacy line under the form.

### Admin reports, exports and settings (M16)

- **Analytics** has range chips (14 / 30 / 90 days). Every figure and the
  chart follow the range.
- **Export CSV** gives you real file downloads for orders, HomeKrafters
  and payouts, covering the selected range. Open one in Excel or Sheets —
  names with commas, quotes and accents should come through intact, and a
  phone number like `+91…` appears with a leading apostrophe. That is
  deliberate: a cell starting with `+` or `=` is treated as a formula by
  every spreadsheet, and the apostrophe is what stops one running.
- **Settings** holds the commission rate (plus its on/off switch — M37,
  below), the default delivery radius, the serviced-area prefixes and the
  meal-menu lock time. Every change is written to the audit log with its
  before and after.

> While the commission switch is **off** (the shipped default), a buyer
> pays exactly the price a HomeKrafter typed and nothing is ever
> deducted from anyone. Feature flags are deliberately *not* on the
> settings screen; the page explains why.

### Commission engine — the markup model (2026-09-16)

**The platform's fee is something the buyer pays on top, not something
taken out of the seller** — the reverse of how this used to work. A
HomeKrafter types what they want to receive; the fee (and GST on the
fee) is added to make the price a customer sees. To walk the whole loop:

1. As a HomeKrafter, open the listing editor and type a price under
   "Your payout" — with the switch on, the earnings box shows the
   arithmetic live: *"You receive ₹100 → commission (+20%) +₹20 → GST on
   commission +₹3.60 → customer pays ₹123.60"*. With the switch off, the
   box doesn't appear at all — nothing is added, full stop.
2. As a shopper, that listing's price on `/gifts`/`/shop`/its product
   page **is** ₹123.60 — the same figure, computed server-side on every
   read, never something the browser adds.
3. Buy it and let the order reach **delivered**. As the HomeKrafter, open
   **Payouts**: your pending balance is **₹100**, in full — a
   marketplace sale is never deducted at payout, because the fee was
   already collected from the buyer when they checked out. This is true
   whether the switch is on or off *at the time you request the
   payout* — what mattered was whether it was on when the order was
   placed.
4. To see an actual deduction happen, it has to be on the **snack**
   (WhatsApp) or **laundry** side — those never moved to the markup
   model, so a delivered snack order's payout still shows *gross −
   commission (rate) − GST on that* the old way, and only while the
   switch is on. Request one: the row shows its own split, and the
   amount to settle is the net. A row requested while the switch was off
   keeps its gross figure untouched: nothing recalculates a request
   already made.

### Pre-order and days off (M16)

The delivery-time picker used to offer every kitchen the same slots with
the same 90 minutes' notice. Now it follows the kitchen.

As a HomeKrafter, on **Profile → How you work**:

- **Days you cook** sets the weekly pattern. Leave every day off and you
  are treated as open every day — never as closed. A kitchen that has
  filled in nothing must not silently stop taking orders.
- **Preparation time** is how much notice you need. Set it to 2880
  (48 hours) and the next two days should stop being offerable.
- **Days off** takes specific dates with an optional reason. Adding the
  same date twice updates the reason rather than erroring.

Then look at that kitchen's storefront:

- **"Next available"** in the facts strip skips days you are closed.
- A **"Days … is closed"** panel lists the dates ahead, with your reasons.
- On the delivery picker, a closed day is **struck through and cannot be
  picked**, and its reason is in the tooltip and read out by a screen
  reader. It is deliberately still shown — a date that simply isn't there
  reads as a bug.

> Past days off stay on your own list but are not published. The horizon
> is 14 days, up from 7 — a kitchen needing 48 hours' notice and taking
> Sundays off had barely three pickable days in a week.

### HomeKrafter analytics (M16)

New **Analytics** tab in the HomeKrafter portal, right after Dashboard.
It answers the two things the portal never did: which item earns, and
which days are busy.

- Range chips switch between 7 / 30 / 90 days. The chart stays on screen
  while a new range loads rather than blanking.
- **"You earned" is your share of each order, not the whole basket.** If a
  shopper's order contained items from two kitchens, each of you sees only
  your own lines. That is the figure payouts are worked out from, so it
  should match what you are actually paid.
- "no earlier period" instead of a percentage means there was nothing in
  the previous window to compare against — not that nothing changed.
- A dash on "Ordered again" means there aren't enough orders yet to
  work out a rate.
- With no orders in the window, you get a short explanation rather than
  empty charts.

### Occasions and gift guides (M16)

- **[Occasions](https://homekrafted.in/collections)** is new — the
  home page's occasion grid's "View all" used to dump you on `/shop`.
  Since M35 it also holds the third desktop nav slot (it swapped with
  Gift Hampers, which moved to the home quick-entry strip).
  It has three parts: **Coming up** (dated occasions, soonest first, with
  a countdown), **Gift guides**, and **Any time of year** (birthdays,
  thank-yous — no date, so no countdown).
- Dated occasions on staging are Raksha Bandhan, Karwa Chauth and Diwali.
  A countdown inside two weeks turns terracotta.
- **Gift guides** now have their own pages, e.g.
  [/guides/first-time-gifting](https://homekrafted.in/guides/first-time-gifting).
  Guides do not have to belong to an occasion — that one deliberately
  doesn't.
- The **home page's** occasions list marks the nearest dated occasion in
  red, with a dot and its countdown, when it is within six weeks. If
  nothing is close, no row is red — that is correct, not a missing
  element. Every dated row still shows its countdown; undated ones say
  "Any day".

Admin: **Collections → Occasions** is where dates get set. Worth trying:

- Set a date, save, and check the hub countdown moves.
- Clear a date and the occasion drops out of "Coming up" into "Any time of
  year".
- Push a date more than six weeks out and its home-page row stops being red.

> Festival dates are set by hand, on purpose. Diwali and Raksha Bandhan
> are lunisolar — they land on a different date every year — so there is
> no "repeats yearly" setting to tick. Somebody rolls them forward.

### Sub-admins (M47)

Until now every admin held the whole panel — the user list, the money, the
settings, the commission switch. An admin can now cover just part of it.

**Admin → Users → open somebody → Admin access.** Tick *This person is an
admin*, tick the sections they cover, save. Worth trying:

- Give somebody **Catalog & collections** and **Support** only. Sign in as
  them: the sidebar has three items, not thirteen, and they land on
  Catalog rather than a dashboard they cannot read.
- As that person, go to `/admin/payouts` directly. You get a card naming
  the section and telling you who to ask — not a blank screen whose
  requests all fail.
- Try to give **yourself** a section. Refused: nobody edits their own
  admin access, which is both the self-elevation guard and the
  self-lockout guard.
- Try to remove admin from the **only** account holding **Users & audit**.
  Refused: that is the section that hands out sections, and losing the
  last one leaves nobody who can grant it back.
- Tick *is an admin* with no sections. Refused, with a sentence — an admin
  with no sections can reach nothing.

> **Hiding a menu item is not the security.** Every admin request is
> checked on the server against the sections that account holds *right
> now*, read fresh from the database — so removing somebody's Wallet &
> payouts section takes effect on their very next click, not whenever
> their session happens to expire.

### A HomeKrafter can run their own sale (M46)

**HomeKrafter → Storefront → Run a sale.** Put in a percentage and,
optionally, a last day. Worth trying:

- Set 10% and look at the shop, the storefront and a product page. Every
  one of that kitchen's listings shows the new price with the old one
  crossed out and a "10% off" tag.
- Put the same product in a cart. The line reads "₹224 each ~~₹249~~
  maker's 10% sale" and the **subtotal is the discounted one** — the sale
  is charged, not just displayed.
- Try 80%. Refused: 50% is the ceiling.
- Try a last day in the past. Refused, with a sentence saying what to do.
- Set it back to 0. Everything returns to full price immediately.
- With no sale running and the box at 0, the button reads **Start the
  sale** and can't be pressed. **Turn the sale off** only appears while a
  sale is live.

> **The sale comes out of the HomeKrafter's earnings, not our fee**, and
> the card says so in rupees before the field. That is the honest
> arrangement, and it is why there is a ceiling.

Also: the product page's "earn ₹N wallet cashback" line used to be
computed from a per-listing percentage that the checkout never honoured —
a listing set to 20% advertised four times the cashback actually credited.
The line is gone altogether now: order cashback was removed on 2026-09-19,
so the product page, cart, checkout and order screens print no cashback
figure at all. Report any that does.

### Adding a product is four questions now (M45)

**HomeKrafter → Listings → Add listing.** It no longer opens the twenty-field
page. Four screens, one question each, photo first:

- **Show us what you made** — the photo step. Press **Next** without one:
  it lets you through, and says why you should go and get it anyway.
- **What is it?** — press Next with nothing filled in. The message is a
  sentence ("Give it a name — whatever you call it when somebody asks"),
  not a validation string.
- **What does it cost?** — one price, "how many can you make right now",
  and an optional size. Leave the size empty and it is called "One". Tick
  *it is on offer* to add a crossed-out higher price; leave it and there
  is no fake discount.
- **A few words about it** — description, plus optional dietary tags,
  delivery, occasions, and a **preview of the card a shopper will see**.
  Since 2026-09-05 the diet question is asked as its own pair first —
  **Is it veg or non-veg?** — and the two chips are exclusive: picking
  one clears the other, and pressing the picked one again clears both.
  Leaving both unpicked is a legitimate answer and the listing then shows
  **no mark** to shoppers. "Anything else a buyer should know?" carries
  the rest, now including **Has egg in it**.

Then **Put it on my storefront**. It lands in Listings marked *Waiting for
approval*, exactly as before — the review gate has not moved.

> **The long form has not gone.** "Use the full form instead" is at the
> bottom of every step and everything typed carries over; the way back is
> under the long form. Editing an existing listing still opens the long
> form first, because an edit usually means one specific field.

The long form has one more food-only question since 2026-09-05: **Notice
you need for this dish**, in minutes. Put 2880 in it, save, and the
listing's card should carry a "Pre-order · 2 days" chip on its
photograph. Clear the box and the chip goes; a **0** typed in is treated
the same as blank, because "0 minutes of notice" is not something anybody
means to say. Changing it must **not** send the listing back to *Waiting
for approval* — a schedule is not a material change to what is being
sold.

The **/sell** application also got shorter: Instagram, website, years
making and daily capacity are folded behind one optional trigger. The
FSSAI question still shows for anyone who says they make food.

### Bring a maker, Maker of the week, the Monday email (2026-12-13)

- **HomeKrafter portal → Invite a maker** (`/seller/invite`): your link, a
  **Share on WhatsApp** button with a ready message, how it works, and the
  makers you brought with "n of 5 products on sale".
- Open the link signed out: `/sell` says "A HomeKrafter invited you". Apply;
  in **Admin → HomeKrafters** the application shows "Invited with code …".
  Approve it, then give the new shop 5 live products. Within an hour both
  shops get a 7-day featured placement (Admin → Catalog → Paid placements,
  ₹0) and a notification. Three such friends → "Community maker" on the
  inviter's shop page.
- **Admin → Collections → Maker of the week**: choose a maker, write a line,
  Save. The home page shows "Maker of the week" above Bestsellers with up to
  four of their products. The **Social post** card gives a caption to copy.
  **Clear** removes it.
- **Monday email:** every Monday from 10 am each HomeKrafter gets "Your week
  on Homekrafted" (also in their notifications), once.

### More like this, Picked for you, back-in-stock alerts (2026-12-13)

- **Product page → "More like this"** at the bottom: other makers' products
  on the same shelf, best rated first, never this maker's own (those sit
  beside the price), no sold-out ones. Hidden with fewer than two.
- **Home → "Picked for you"**, under "You looked at these": after opening
  products on a shelf or two, more from those shelves that you have not
  opened yet. Needs four to show. **Clear** under "You looked at these"
  forgets the list and hides both.
- **Back in stock:** save a sold-out product to your wishlist (or save one
  and have an admin set its stock to 0). Within 15 minutes of it being back
  in stock you get "… is back" by email and in Notifications, once. Nothing
  while the maker has paused it or their shop is on a break.
- **Phone app:** the home tab shows "You looked at these" (with Clear) and
  "Picked for you"; a product screen ends with "More like this".

### Admin What's new, and "You looked at these" (2026-12-13)

**Admin → What's new** (`/admin/whats-new`, under Overview; every admin
sees it, whatever their sections) lists each feature newest first: date,
who it is for, whether HomeKrafters can see it ("Hidden from HomeKrafters"
is marked), and "On the live site" or "Waiting for release".

**Home page, "You looked at these":** open two or three products, go back
to the home page. They appear newest first, after Bestsellers. With only
one product opened, nothing shows. A product that sells out or is hidden
drops out. Kept in this browser only: a private window or another device
starts empty.

### Paid featured placements (2026-12-13)

**Admin → Catalog → Paid placements** (`/admin/catalog/placements`) records a
HomeKrafter paying to be featured. HomeKrafters see none of this.

- Find a live listing, choose it, enter days (1–90) and the amount received,
  press **Record and feature**. It appears under **Sales** as *Running* and on
  the **Featured** tab with "Paid placement until …" (at the end of the list
  until you move it up).
- A hidden or pending listing is refused with a sentence.
- Take it out on the Featured tab and save: the sale now reads *Taken off
  early*. After the paid days run out it drops off the front by itself
  (within 5 minutes) and reads *Ended*.
- A listing you had already featured with no end stays featured after its
  paid days end.
- Sign in as that HomeKrafter: nothing about the placement shows anywhere.

### Featured listings and badges (2026-09-19)

**Admin → Catalog → Featured** (a new tab beside Products, at
`/admin/catalog/featured`) is where you choose which listings lead the shop
and the gifts page, and in what order. Worth trying:

- **Add a listing** from the search box (it offers live listings only), then
  use the **up / down buttons** on each row to order them — there is no
  dragging. After you press one, keyboard focus should stay on the listing
  that moved so a run of presses keeps moving the same one, and the screen
  reader announces where it ended up.
- **Save replaces the whole list.** The save bar says how many listings are
  in it. Anything featured that is not in the list becomes un-featured —
  removing a row is a real decision, not a tidy-up.
- A listing that is featured but no longer live (hidden, flagged, paused by
  its maker) **stays in the list with its reason shown**, so you can take it
  out. Buyers only ever see a featured listing that also passes review.
- **The list is capped at 100.** Add stops being offered at the cap.
- Featuring a listing must **not** change its review status or erase the
  reason it was flagged.
- On **Products**, a featured listing shows a star and its position (`#3`);
  **Feature** adds it *unranked* (after every listing you have placed) and
  **Unfeature** also clears its place. Ordering is done on the Featured tab,
  not on Products.
- **Then check the buyer side** — `/gifts` (Recommended sort), `/shop`
  Dishes and Kitchens, and the home page rails (see the browse section above).

**Badges are an admin's to give.** **Admin → Catalog → open a listing** (and
**Add listing**) now ends with a **Merchandising** section holding four chips
— Bestseller, New, Festive, Curated. The edit page also shows whether the
listing is featured and its place. A **HomeKrafter's** listing form no longer
has a Tags row at all, and if a HomeKrafter's app sends a tag anyway, the
server **silently ignores it** — check that editing a price as a HomeKrafter
does not wipe a badge an admin set.

### Staying signed in (2026-09-19)

An admin with several tabs open used to be signed out "for no reason". It
should no longer happen:

- **Leave two or three admin tabs open for more than fifteen minutes** (the
  sign-in lifetime), then click around in each. Nobody should be sent to the
  sign-in page.
- **Sign out in one tab** — the others should sign out too, without you
  touching them. (Signing out is per browser, not per device: another device
  stays signed in.)
- **Sign in as a different account in one tab** — the other signed-in tabs
  should re-check who is signed in and show that account, rather than one
  person's data over another person's sign-in.
- **Upload a photo after being on a listing form for 15+ minutes** — it
  should succeed. It used to fail with "Invalid or expired access token",
  which looked exactly like being signed out.
- **A blip is not a sign-out.** Stop the API (or go offline) mid-session and
  click around: you should see the usual "we couldn't reach the server"
  message, and once it is back you are still signed in.
- **Switching back to the admin tab** should not hit the dashboard more than
  once a minute (the sidebar count badges refresh on focus, at most that
  often, and never from a hidden tab).

### An admin can list a product now (M44)

Until this milestone the only way a product reached the catalogue was a
HomeKrafter typing it into their own portal — so **Homekrafted could not
sell anything under its own name**, and nobody could help a kitchen that
could not face the form.

**Admin → Catalog → "New listing".** Worth trying:

- Leave the storefront as **Homekrafted** and create something. It appears
  in the shop **immediately** — an admin listing is not queued for review,
  because the reviewer is the person who wrote it.
- Change the storefront to a HomeKrafter and create another. It lands on
  *their* storefront page, under their name, and counts towards their
  payout. This is the "type it up for them" path.
- Open any listing from the catalogue, change its name or description, and
  save. **It stays live** — an admin edit does not send a listing back to
  the queue. Make the same edit as the HomeKrafter in their own portal and
  it *does* go back to "Waiting", which is the behaviour that should not
  have changed.

> **Admin edits used to be thrown away.** The edit screen has existed
> since M11b, and it never saved: the page returned to the catalogue as
> though it had worked and the change was gone on the next load, with no
> error, because no request was ever made. If you tested this before and
> concluded the form was broken, it was.

### Personalisation, gift wrap, shop breaks, deleting an account (2026-12-13)

Needs migration `20261213120000` on the server.

- **Personalisation.** As a HomeKrafter, tick "Can be personalised" on a gift
  listing, write a prompt ("Name to engrave"), a limit and a fee. As a shopper,
  that product page shows the prompt, a character count and "Adds ₹X per
  item". Type a name, add to cart: the line says *Personalised: "Asha"* and
  costs more by the fee (plus our commission on it). Add the same product with
  another name — it is a second line. The maker's order screen shows the words
  in a box, "put this on it". Leave the box blank — the product is bought plain
  at its normal price.
- **Gift wrap ₹40.** Product page chip reads "Gift wrap (+₹40 each)". At
  checkout tick "Gift wrap this order (+₹40 per item)": a **Gift wrap** row
  appears and the total rises by ₹40 × items. The placed order's total matches;
  the HomeKrafter's earnings for it include the ₹40s. Set Gift wrap to 0 in
  admin settings — the option disappears on both pages.
- **Taking a break.** HomeKrafter → Shop page → **Take a break**, pick a day.
  Their product cards say "Back on …", the product page says they are on a
  break, and adding to cart is refused with a sentence. **I'm back — open my
  shop** undoes it at once.
- **Deleting an account** (shopper only; web Profile, app Account → Profile).
  With an unfinished order or wallet money it refuses and says why. Otherwise
  "Yes, delete my account" signs out; signing in with the old email fails;
  the order history in admin shows "Deleted account".

### "Getting your shop ready" for new HomeKrafters (2026-12-13)

- Sign in as a HomeKrafter with fewer than 3 products on sale. Under the greeting
  on **Today**: "Getting your shop ready", "N of 3 done", and three steps — Tell
  buyers about you (with "% done"), Add your first product, Have 3 products on sale
  (with how many are on sale and how many await approval). Undone steps are links.
- A HomeKrafter with a complete About you page and 3+ products on sale sees no card.

### "What's new" for HomeKrafters (2026-12-13)

Sign in as a HomeKrafter and open **Today** (`/seller`). A **New in your
portal** card sits under the greeting: each change, its date, numbered steps
to try it, and a link where there is one. Worth trying:

- Press **Got it**: the card goes and stays gone on reload. On another
  browser or phone it shows again (remembered per device, on purpose).
- **What's new** in the side nav (or **More** on a phone) opens
  `/seller/whats-new`, the full list. Opening it also hides the card.
- A HomeKrafter who has never pressed Got it sees the two newest updates,
  not the whole history.

### Several listings for one HomeKrafter at once (2026-12-12)

**Admin → Catalog → "Add several for a HomeKrafter"** (`/admin/catalog/bulk`):
the "type it up for them" path for a maker who sent five photos and a price
list over WhatsApp. One card per product — photo, name, category, the maker's
price, how many they can make, a description, and only the questions that
category can't be saved without (a size for crochet, ingredients for food).
Gifts also ask "Days to make" for made-to-order pieces. Worth trying:

- Press Create with nothing filled in: it refuses, marks every missing field
  and takes you to the first. **No HomeKrafter picked** is refused too —
  there is no platform option here (use "New listing" for that).
- Fill one product, press **Add another product**: the new card keeps the
  category of the one before.
- Create three: each goes live straight away and folds to a single
  "— live · Add more details" line (opens the full editor for occasions,
  colours, extra sizes). Press Create again and **nothing is created twice**
  — only cards still open are sent.
- A price of ₹0 or blank is refused here, though the single form allows it.

### Adding an occasion, and searching for one (M43)

Until now nothing in the product could *create* an occasion — the list
was whatever the seed put there. Two things changed.

**Admin → Collections → Occasions → "Add an occasion".** Name, next date,
tagline, drag-and-drop cover. Worth trying:

- Type the name of one that already exists (any capitalisation). The
  form warns before you submit, and the server refuses with the existing
  name in the message if you get past it.
- Leave the date empty. That is a real answer — it files under "any time
  of year", the same as a birthday — and the field says so.
- A one-character name is refused.

**Everywhere occasions are picked is now a search box.** The
HomeKrafter's **Add listing → Occasions** was a wall of chips; it is a
picker you type into, with chosen ones as removable tags. Try the
keyboard alone: ↓ opens, ↑/↓ move, Home/End jump, Enter picks, Esc
closes, Backspace on an empty box removes the last tag.

> **A HomeKrafter cannot add an occasion, deliberately.** Type a name
> that does not exist on the listing form and it says so, with no "add
> it" option — that is an admin's job. Occasions are the shared
> vocabulary the whole catalogue browses by; if anyone could add one,
> "Diwali", "diwali" and "Deepavali" would become three separate pages
> splitting one festival's shoppers. The admin's collection editor
> *does* offer to add one inline, because that is the same person who
> owns the list.

### A slow load says so, after four seconds (M49)

Hard to trigger on a fast connection, and that is the point — you should
normally never see this line.

1. Open DevTools → **Network** → throttle to **Slow 3G**.
2. Navigate to **Homemade Food** (`/shop`), **Search** or **Snacks**.
3. The skeleton (grey card outlines with a slow pulse) appears at once,
   with a line of kitchen copy above it — "Letting the dough rest…" or
   similar.
4. If the page has still not landed after **four seconds**, a second line
   fades in under it: *"Still going — this one is taking longer than
   usual."*

What to check:

- **It is not there before four seconds.** A skeleton that apologises for
  itself immediately makes every ordinary load feel broken.
- **Nothing on the page moves when it arrives.** The line's space is
  reserved whether it is showing or not.
- **It does not blame your connection.** We cannot tell from here whether
  a delay is your network, our server or a slow query, so the copy says
  what is true and stops. Report any wording that tells you to check your
  internet.
- Turn on **Reduce motion** (macOS: System Settings → Accessibility →
  Display) and repeat: the pulse stops and the line arrives without a
  fade, but it must still arrive.

### HomeKrafter profiles (M16)

The storefront is now the page a buyer reads *before* deciding to trust
a kitchen. Three states are seeded so you can see all of them:

- **[Anjali's Kitchen](https://homekrafted.in/storefront/anjalis-kitchen)** —
  a full, verified profile. Story, kitchen photos, "usually ready in",
  working days, hygiene and packaging notes, cancellation and return
  policies, verified badges, and a "What we know about…" panel listing
  every trust check with the real number behind it.
- **[Home Batch](https://homekrafted.in/storefront/home-batch)** — half
  filled in, licence submitted but **not** checked. The badge must
  **not** appear, and the trust panel should say "Licence submitted,
  awaiting check".
- **Any other kitchen** (e.g. Crunch Corner) — no profile at all. You
  should see a plain storefront plus the trust panel, and **no** empty
  "Story"/"Inside the kitchen" sections. A blank profile should look
  like a simpler page, not a broken one.

As a HomeKrafter, the new **Profile** tab in the portal is where all of
that is written. Worth checking:

- The completeness meter at the top names what is still missing in plain
  words. Fill something in, save, and the meter and the list should both
  move.
- The three verification rows are **read-only** — you cannot tick your
  own. That is the point: a badge you can award yourself is worth
  nothing to a buyer.
- Change your FSSAI number and save. Any existing verification should
  drop off, and the trust score with it — a changed licence has not been
  checked. An admin has to look again.
- Kitchen photos drag/drop or click to upload, up to 12.
- **"What you make"** (M33), the first card on the page. Tick a second
  category — say a food kitchen adding **Candles & fragrance** — and save.
  It saves on its own button, separately from the profile below it. Things
  to check: no second application and no approval wait; the tag shows on
  your storefront and in the buyer-side filters straight away; and if you
  tick **Homemade food** on a craft-only account, the **FSSAI licence
  number** field appears further down the same page the moment you save
  (untick every food category and it goes again). Adding a category
  doesn't publish anything — each individual listing still goes through
  the review queue.
- Visit **/sell** while signed in as a HomeKrafter. It should tell you
  you're already selling and point at Profile, rather than inviting a
  second application. The form still works if you genuinely want one.

> The trust score is never shown as a bare number to buyers. What they
> see is a tier ("Trusted kitchen") and every check behind it, met and
> unmet. A score with no working shown isn't something a shopper can act
> on.

---

### Make it a gift (M50)

On any product page, under Add to cart. The three chips were decoration
until now — they looked like buttons and nothing happened.

- Press **Message card** and a box opens asking what it should say. Press
  **Gift wrap**. Press **Add to cart**, then go to Checkout: the gift
  section should already have both ticked and the message you typed
  already in the box. Nothing to find again.
- **Gift wrap this order** is new at checkout too (it was never saved until 2026-12-13 — a failure here before that date was that bug). Tick it, place the
  order, and open it from Order history — each line should read
  "· gift wrapped". The HomeKrafter's own order screen shows the same,
  plus the message card in a box saying "write this out", which is the
  point: they have to hand-write it before it goes in the parcel.
- **Ship to recipient** pre-ticks "This is a gift — ship to someone
  else", which then asks for the recipient's address as before.
- Worth checking: a message card on an order you are *keeping*. Tick only
  the card, ship to yourself, and it should still save.

### Asking for a shelf or an occasion (M50)

Sign in as a HomeKrafter and start a listing (**Listings → Add listing**).

- On **"Which shelf does it belong on?"**, type something that is not on
  the list — "Kombucha & Ferments". A row appears: *"Ask us to add
  “Kombucha & Ferments” as a new shelf"*. Press it and you should get
  "Sent. We'll look at it and let you know — pick the closest shelf for
  now." The listing still needs a shelf today; the ask is for next time.
- Ask for the **same name twice** and the second one should refuse in
  words: "You have already asked for …". Ask for one that already exists
  ("Bakery") and it should tell you to pick it instead. **Both messages
  must be readable** — if the dropdown list is covering one, that is a
  bug.
- The occasion picker on the full form does the same.
- Then sign in as **admin → Catalog → Suggestions**. The ask is there with
  the kitchen's name and whatever they typed. You can **rename it** before
  adding — that is deliberate, an admin turns "achaar" into "Pickles &
  Preserves" rather than refusing somebody who used their own words.
  Adding it puts the shelf on the real list immediately; check it appears
  in the listing form's picker. Declining needs a reason of at least ten
  characters, and the HomeKrafter gets it **word for word** in their
  notifications.

### Previewing a listing as a buyer sees it (M50)

**Admin → Catalog**, any row: **Preview card**. It draws the real product
card the shop grid uses, at the width it gets there. Nothing in the
preview is clickable, on purpose. It is worth opening on a listing with no
photograph — that is the case the 48px thumbnail hides.

### One basket, one maker (2026-09-14)

A basket holds one HomeKrafter's things — food or gifts, the same rule
either way.

Add something from one kitchen, then try to add anything from a different
maker. You should get a panel naming the first one ("Your basket already
has things from ___") with two buttons: **Empty basket & add this**, which
does exactly that in one press, and **View basket**. Check the named maker
is the right one, and that pressing Empty leaves you with only the new
item.

Worth trying: adding a *second* thing from the **same** maker still works
normally, and an empty basket accepts anything — that is what makes
"empty it and start again" the way out. The rule is enforced on the server,
so it holds even if a page is left open in two tabs.

### Claims we removed (2026-09-14)

Four surfaces asserted things nothing in the product records. If you see
any of them come back, it is a bug:

- A **badge on every product card**. "Fresh Today", "Handcrafted" and
  "Verified Kitchen" were fallbacks on `shippingScope` and `kind`, not on
  anything verified — "Verified Kitchen" in particular appeared on every
  food listing regardless of whether an admin had checked anything. Most
  cards now carry no badge; only Bestseller, Festive, Curated and New
  (while it is actually new) remain, and **since 2026-09-19 those are set
  by an admin only** (a HomeKrafter's form no longer shows Tags, and a tag a
  HomeKrafter sends is silently ignored), plus a last-resort **Featured**
  pill that reads the real admin-set flag and is never shown on a sold-out
  card.
- On the **product page**, "FSSAI registered home kitchen", "100% handmade
  by verified artisan", "hygienic", "premium materials" and "no commercial
  preservatives". The real verification is on the **kitchen's own page**,
  where it shows met and unmet — check a kitchen with no licence on file
  and confirm it does not claim one.
- In the **FAQ**, a "thorough home verification process covering clean prep
  areas" (nobody inspects kitchens) and a "HomeKrafted Guarantee" of a
  prompt full refund (a return is reviewed by a person and moves no money
  automatically). Rewritten to the actual rules — cancel until packed,
  seven days to raise a return.
- Two **filter chips on /shop** were mislabelled: "Fresh Today" filters
  listings delivered nearby, and "Pure Veg / Jain" filtered only
  vegetarian, so somebody keeping Jain would have been shown onion and
  garlic. Now "Delivered nearby" and "Pure veg".

A maker's own description saying "no preservatives" about their own
product is theirs to make and stays.

### The listing form asks different questions (2026-09-14)

**Adding a product, quick checks (2026-11-22).** Guided flow on *Handmade
Jewellery*: the last step shows Size and Material marked *required*, and
Submit without them stays on the step saying what to fill. Type a name,
reload: "We kept what you had started" appears; **Start fresh** clears it.
On **Products**, the copy icon (**Duplicate**) opens a new listing with
everything but name and photos filled in.

**HomeKrafter → Products → Add a product**, then the long form (the guided
flow links to it from every step).

The questions change with the **category**, not with food/craft. Pick
"Pickles" and the form asks for a shelf life and marks it required; pick a
cooked dish and the shelf-life question is not asked at all, because a
thali does not have one. Pick a jewellery shelf and it asks for the size
and material instead. Watch the field appear and disappear as you change
the category — it should happen in front of you, never only on Save.

Worth trying on purpose:

- **A "For her" / "For kids" shelf.** Those say who a gift is *for*, not
  what it is, so the form can only ask the general questions — and it says
  so, in a blue notice, pointing at the "also show it under" box. A silent
  short form would read as the form not caring.
- **Save with something missing.** The banner counts the problems ("2
  things need fixing") and the page **scrolls to the first one and puts the
  cursor in it**, with the field marked. The old message said "Something is
  missing — it is marked on the form" and marked nothing; that is what a
  HomeKrafter filmed. Try it from the admin side too (Admin → Catalog →
  any listing), which had none of this until now.
- **Colours.** Both forms now give you the swatch picker — the long form
  had a plain text box. Tick colours on a size row and watch the swatches
  grey out once the size and colours together approach 40 characters:
  that is the cap the server enforces on the label a shopper reads, and
  hovering a greyed swatch says to add another option instead.
- **Allergens.** Every food listing, and soap/balm, now asks "Does it
  contain any of these?" — the eight FSSAI names plus sesame and mustard.
  It never blocks a save. Ticking **"None of these"** is a real answer and
  is not the same as leaving it blank: on the product page the first shows
  "No common allergens declared" and the second shows nothing at all.
  Tick both "None of these" and a real allergen and the allergen wins.
- **Editing an existing listing to change only its price** should still be
  possible. Ingredients are required for food, so a listing made before we
  asked will stop you — but it will now take you straight to the field.

### The seasonal home page (2026-11-24)

The client's "Winter Edit" design. Check it at desktop width and on a phone.

- **Festive pass (2026-12-02):** under the first screen, a deep-pink
  **The Winter Edit 2026** banner with a photo of wrapped gifts on the
  right and the countdown in yellow tiles; **Occasions by Homekrafted**
  hangs a string of coloured flags along its top and shows six coloured
  cards, each with a picture (Anniversary, Baby Shower, Birthday …) —
  every card opens that occasion; on a phone they scroll sideways. The two
  promo cards and **The Salt Magic** are photo banners; text must never sit
  over the busy part of a picture. Hovering an occasion card must not turn
  its name gold.
  Second pass: **What are you in the mood for?** sits on a pale,
  see-through blue panel, **Bestsellers this week** on a pale rose one,
  **Shop gifts by recipient** shows six round pictures on a pale sand
  panel (each opens
  `/gifts` for that person); pine branches hang at the mood panel's top
  corners and a pine garland sits either side of **Bestsellers this
  week** — it must never cover the title or **View all**, on a phone too.
  The snow on the dark Winter Edit band, the meal-plans card and the round
  and rounded icon badges sits on top of each shape, curving over its
  corners — never a flat white strip inside it. Three dark winter banners follow the recipients — **Secret
  Santa, sorted.** (opens `/gifts` filtered to ₹0–500), **Year-end gifts
  for the team.** (`/corporate`), **Hampers, packed at home.** (`/hamper`).
  **Home Services** is now a photo banner beside The Salt Magic. Faint line
  drawings (snowflakes, pines, gifts) show on the cream between sections —
  they should be barely visible. Snow falls over the launch banner's gifts,
  never over its words; **Pause snow** stops it.

- **First screen:** "Winter tastes better when it's made at home." over
  a wide photo split on a slant: **Handcrafted gifts** on the right (the
  wider half, lit, gold arrow) opens `/gifts`; **Homemade food** on the
  left (frosted over and blue-grey, "Coming soon") opens `/shop`. Snow lies
  along the top and bottom edges and falls over the top of the photos,
  never across the words. On a computer, move the pointer toward one side:
  that half widens and warms up, the other turns cold and frosty; in the
  middle nothing moves. Tabbing to a half does the same. On a phone the
  two are cards, gifts first. **Pause snow** (top right of the photos)
  stops every snowing area on the page.
- **What are you in the mood for?** — six photo tiles. Each one opens a
  real page (meal plans, sweets, bakes, snacks on WhatsApp, hampers,
  gifts). On a phone they are a row you swipe.
- **The Winter Edit** — a dark green band with snow lying along its top
  edge and a little snow falling past four photo tiles (never across the
  headline on the left, or above it on a phone). The tiles have their names
  over the picture; "Explore collections" sits under the headline.
- **Bestsellers this week** — real listings, not the design's examples,
  and **no food while food orders are closed** (gifts only). The round
  arrow on the right pages along; it disappears at the end. On a phone,
  swipe. On a card with more than one photo, the small arrows on the
  photo change the picture and stay on the page; the heart saves it
  without opening the product; a click anywhere else opens the product.
- **On a phone, the menu (☰) shows "Food" with a "Coming soon" tag** while
  food orders are closed, as the desktop tab row does.
- **A product page's photo viewer** (the expand button on the photo) covers
  the whole page; nothing from the "Pairs well" row shows through it.
- **Two banners** — home kitchens and the gifting edit.
- **Shop gifts by recipient** — six tiles; each opens `/gifts` already
  filtered (For her, For him, For kids, For couples, For colleagues, For
  the home). The dark card opens meal plans.
- **The Homekrafted app** — the last section before the footer: the app's
  tile, a "Coming soon" tag, App Store / Google Play badges saying
  "Coming soon on …", and a **Join the waitlist** box (since 2026-11-29).
  The badges are not links and do nothing when pressed; on a phone they
  stack under the words.
- **Footer (every page):** a snow cap along its top edge with a little
  snow falling behind it, then
  Explore / Customer Care / About Homekrafted / Stay in the loop, then a
  row with every policy page, then the copyright line. "Follow
  @_homekrafted" opens Instagram in a new tab — there is no email signup.

### The Winter Edit launch, new pages and delivery slots (2026-11-29)

**Home page, top to bottom** (new sections in bold): first screen →
**The Winter Edit 2026** with a countdown (days/hours/minutes/seconds to
Christmas, then New Year, then Lohri — it should tick, and show the date
it counts to) → **five promises** (Verified Home Entrepreneurs, Homemade
with Love, Secure Payments, Freshly Prepared, Scheduled Deliveries) →
mood tiles → Winter Edit band → **Occasions by Homekrafted** (occasion
tiles + what a dated delivery includes) → bestsellers → banners →
recipients → **"Building India's largest home entrepreneur ecosystem"**
(the vision and the six achievements, partner logos unchanged) → **The
Salt Magic / Home Services — coming soon** → **Become a Home
Entrepreneur** (six tracks) → the app.

- **"Opening soon" is right today.** While food is closed and gifts go to
  ISB only, "Scheduled Deliveries" and the Occasions band's day, time and
  add-on rows say *opening soon*, and no Express row shows. That is not a
  bug — nobody can reach a delivery slot yet.
- **Every Notify me / Join the waitlist box** takes an email or a phone
  number and says *you're on the list* only once it saved. Sending the same
  one twice is fine (still one entry). Too many tries in a minute shows an
  error — that's the rate limit.
- **Menu:** on a phone (☰) all 13 items in the client's order, three with
  a *Soon* tag. On a computer the strip has 11 tabs: those three sit under
  one **Coming soon** tab (hover for the list; click opens a page with all
  three). It must stay on one line at any width above ~1190px, with no
  sideways scroll.
- **New pages:** `/become-a-home-entrepreneur` (six tracks; each "Apply"
  opens the application with that line already ticked — Home Service
  Professionals says it's opening soon), `/franchise` (a short form: name,
  phone, city), `/corporate` (now titled **Corporate & Bulk Orders**, with
  who it's for and how a quote works above the form), `/coming-soon`,
  `/salt-magic`, `/home-services`, `/app`. `/about` gains the vision and
  the achievements.
- **Admin → Waitlists** (Inbox group, needs *support*): every sign-up and
  franchise enquiry, filterable by topic, with a count per topic.
- **Admin → a shelf → "Buyer picks a delivery slot"**: switch it on for
  cakes, flowers or gift combos. **Settings → Express delivery fee**: 0
  keeps express off.
- **Checkout with a slot** (only reachable once "Deliver to me"/"Send as a
  gift" or food is opened): a basket with something from a switched-on
  shelf asks **Pick a day & time** (tomorrow to a week out, four three-hour
  windows from 9 AM to 9 PM) or **Express — today by 9 PM** (+fee, until 5 PM).
  Placing without a time says so. A row of **add-ons** from the same maker
  appears when an admin has filled the `add-ons` collection. The
  confirmation and every order screen (yours, the maker's, admin's) show
  *Delivery: Sat, 5 Dec · 3 PM – 6 PM* or *Express · today by 9 PM*.
- **Gift wrap and a message card now stick on an ISB order** too; the
  confirmation says *A handwritten message card is included*.

### The landing page (2026-09-23)

A full redesign — every section is laid out differently and each one does
something when you reach for it. Check it at desktop width and on a phone.

- **First screen:** "Homemade, handpicked." with the Homekrafted wordmark
  above it, the ISB crochet banner taped down at an angle, and four
  product photos scattered round it. **Drag a photo** — it should move
  wherever you put it inside that area and stay there; a quick click
  (without dragging) opens the product; a drag must **not** open it. On a
  phone the photos are a row you swipe instead, and under the banner its
  words are repeated as readable text with a "Shop crochet" link.
- **Send one, or order in:** two photos split by a diagonal, gifts wider.
  Point at the far left or far right and that side opens wider; the middle
  opens nothing. Tab onto either link — the same thing happens. With
  *Reduce motion* on, or on a phone, nothing opens — correct.
- **See what arrives** (the reels) is the third section — see the Reels
  notes below.
- **This week's bestsellers / trending:** click the small "trending" word
  next to the heading to switch lists. The All · Gifts · Food · Combos
  tabs move a dark marker and deal the cards back in; arrow keys move
  between tabs. Every other column of cards sits lower — by design.
- **The sentence:** point at (or tap) any underlined phrase — it fills in
  red and the dark card beside it explains the rule. "Opening soon"
  appears while food orders are closed.
- **Someone you owe a present:** hover down the list — a picture follows
  the pointer (a product for that occasion, or its initial in a gold ring
  when none is tagged). On a phone each row has a small picture instead.
- **Other ways in** (four tilted notes that straighten on hover),
  **categories** (round photo stickers), **How this works** (on a desktop
  the big word on the left stays put and changes — Browse. / Order. /
  Unwrap. — as you scroll the steps past it), two promo cards, the
  questions (first one open), and the dark "Your kitchen is already a
  business." closing section, whose button leans slightly toward the
  pointer.

### Reels — real clips (M52)

The four cards in the home page's **"See what arrives"** rail are real
footage: an office skit ("Nahi sir, pehle khana ho jaye"), a
sofa testimonial ("Lunch ho ya dinner"), "PG ka khana kha-kha ke bore?",
and @eatwith_aditi's biryani clip (credited to her handle, not ours).

- **Desktop:** hover a card, or tab to it — a silent eight-second preview
  fades in over the still; move off and the still comes back. Nothing
  plays until you do that.
- **Phone:** the card that is mostly on screen plays its silent preview
  on its own; scroll it away and it stops. With the OS's *Reduce motion*
  or the browser's *Data saver* on, nothing moves at all — that is
  correct, report it only if a preview plays anyway.
- **Open one:** the full clip plays, **sound off**, with a "Tap for
  sound" pill top-right. Tap the picture to pause (a play badge appears)
  and again to resume; a thin gold line along the foot shows progress.
  ← / → and the arrows move between reels; Escape closes; Tab stays
  inside.
- The rail is the **third section** on the home page, straight after the
  gifts/food doors, under "See what arrives". There are exactly four cards.

---

## Things that are deliberately off — don't report these

| Thing | Why |
|---|---|
| **No "build your own hamper"** anywhere | Removed in M18. A hamper is now a listing a HomeKrafter assembles and prices; `/hamper` lists those. If you see a wizard, you're on an old build. |
| **Full meals** has no menu — promo page only | By design on web. Meals are app-only. |
| **Snacks** has no cart/checkout | By design — WhatsApp ordering only. |
| **Payments** don't really charge | Test mode. Orders complete without a real transaction. |
| **Phone/OTP login** never sends a code | SMS provider not connected on staging. |
| **WhatsApp messages** don't actually send | WhatsApp provider not connected on staging. |
| **Live delivery tracking / map** missing on web | App-only by design. Web shows a status line. |
| Product photos show a **hatched placeholder** in some slots | Nobody has uploaded a photo for that item yet — add one and it replaces the placeholder. |
| The **video reel rail** always shows the same clips | Reels aren't wired to the backend yet — they come from fixed sample data. |
| Web addresses containing **`/seller`** | Internal naming; the visible wording is HomeKrafter. |
| **No Seller Guidelines, Seller Support, Offers or Events** in the footer or sitemap | The client listed them and supplied no content. They are left out rather than shown as dead links. |
| No occasion on the home page is **marked in red** | Only a dated occasion within six weeks gets the red dot and its countdown in red. Nothing dated is that close. |
| An occasion with **no countdown** on the hub | It has no date set — birthdays and thank-yous have no season. |
| A kitchen with **no story or photos** on its storefront | Nobody has filled that profile in yet. Sections with no content are hidden rather than shown empty. |
| **"0 orders delivered"** on a well-rated kitchen | Ratings are seeded demo data; delivered-order counts are real. They will disagree on staging until orders are actually placed. |
| **Product photos are generic stock shots** | M56 gave the demo catalogue licensed stock photography (recorded in `docs/IMAGE-LICENSES.md`) as stand-ins. A photo that doesn't exactly match a listing's description is expected until real makers upload their own. |
| A gift showing **"delivers to your area"** rather than posting | Not every craft posts. Shipping is set per listing, not per maker — the heavy stoneware is deliberately local while the prints and jewellery post nationally. |
| Accepting a corporate quote creates **no order** | By design. Acceptance agrees a price; an admin places the orders once there's a delivery address and payment terms. The schema has no way to express a corporate order today, and faking one would put uncollected money into a home cook's payout queue. |
| The quote email **doesn't arrive** | Email provider isn't connected on staging. The link is in the server log — ask whoever's running the box. |
| Anjali's **Menu** has a snack marked **"Needs a change"** | Seeded on purpose. It is the one demo listing an admin has rejected, so the screen that shows a HomeKrafter *why* something is off the site is actually on screen somewhere. The reason under it is the admin's words, verbatim. |
| The seller's mode switch in the header is an **icon with no label** | It reads "Switch to selling" on hover and to a screen reader. The labelled version was 147px wide and pushed the cart icon off the right of the screen. The drawer below 1190px still spells it out. |
| Signing in as a HomeKrafter shows the **portal instantly, with a grey pill where the kitchen name goes** for a beat | By design as of 2026-08-11. The name arrives from its own request; the pill is the honest "still loading". What you must **never** see in that beat: the "Sign in as a HomeKrafter" wall (that was a bug — it told a signed-in cook their sign-in had failed), the word "undefined", or a *different* kitchen's name. Report any of the three. The Continue button also stays busy until the portal paints — a second click should be impossible. |
| The desktop tab strip has a **Coming soon** tab instead of The Salt Magic, Home Services and Download App | By design (2026-11-29). The client's 13 menu items don't fit one row; the three not-yet-open ones fold under one tab (hover for the list). The phone menu (☰) lists all 13. Anything wrapping onto a second line, or a sideways scroll, *is* a bug. |
| **A rider can't sign in on the real site** | The rider app signs in by phone OTP only and no SMS provider is connected, so a code reaches nobody. A tester's number goes on the server's `OTP_TEST_PHONES` for the length of the test (never permanently — it is an auth bypass) |
| The rider pages say **"Some business details are not published yet"** | The registered address, phone number and grievance officer in `lib/legal.ts` are still blank. The banner is the site being honest about it |

---

## How to report a bug

Please include:

1. **Which account** you were signed in as (e.g. "HomeKrafter — laundry, Ravi")
2. **The page URL** — copy it from the address bar
3. **What you did**, step by step
4. **What you expected** vs **what happened**
5. A **screenshot**, if it's a visual problem

Also worth checking as you go: try it on your **phone** as well as a laptop.
The layout should adapt down to a narrow phone screen without anything
overlapping, cut off, or sideways-scrolling.

---

## If the site is down

It may just be restarting. Wait a minute and reload. If it's still down,
report it with the time you tried.

## Card payment (Razorpay test mode)

Live since 2026-09-01. Choose **Card / UPI** at checkout or **Top up** in
the wallet and a real Razorpay widget opens in test mode. Use Razorpay's
test card `4111 1111 1111 1111`, any future expiry, any CVV. **No real
money moves.** The order stays `pending-payment` until Razorpay's webhook
confirms the capture, which is the correct behaviour — an order is not
paid because a browser said so.

If the widget does not open, the deployment has no card keys set; the site
tells you so rather than hanging (`GET /payments/razorpay/config`).

## Courier delivery (Shadowfax)

Only visible when the deployment has `SHADOWFAX_ENABLED=true`. Most orders
have no parcel — a kitchen usually delivers itself — and the delivery panel
then does not render at all. That is correct, not a missing section.

**A rider is booked for gifts and never for food (2026-09-06).** Anything
in the `/gifts` catalogue can get a parcel; nothing on `/shop` ever does,
whatever the deployment's settings say. So the first thing to check is
that a food order marked packed produces **no** row in `/admin/shipping`
— and that this is true even with the module switched on.

The case worth going out of your way for is an order with **one gift and
one dish from the same kitchen**. Expect exactly one parcel, holding the
gift; expect the courier's "delivered" callback to move that parcel to
delivered and leave the *order* where it was; and expect the HomeKrafter
to still be able to mark the order shipped and delivered by hand, because
they are the one who still has the dish. If the order closes itself when
the gift arrives, the buyer's seven-day return window and the kitchen's
payout have both started on food nobody has delivered.

When a parcel does exist:

- **Buyer** — order detail shows a progress rail, where the parcel is, and
  the rider's name and number once one is assigned. Never a waybill.
- **HomeKrafter** — `/seller/orders/[id]` additionally shows the **waybill
  to write on the box**. While a rider is carrying the parcel the "mark as
  shipped/delivered" button is deliberately **blocked**: the status updates
  itself from the carrier, and a kitchen ticking "delivered" for a parcel
  it no longer has would start the buyer's return window on a guess.
- **Admin** — `/admin/shipping` is the despatch queue, defaulting to
  **parcels that could not be booked**, each showing the carrier's own
  refusal. "Book a rider" retries; "Call off" cancels (a reason is
  required). "Reconcile" polls the carrier for anything missed.

Note the HomeKrafter block is narrower than it reads: it bites only when
the courier is carrying the **whole** order. On a mixed order the buttons
stay live, deliberately — see above.

Worth testing: mark an order packed for a kitchen with **no pickup address
on file**. The order must still advance to `packed`, and the parcel must
appear in the despatch queue saying the address is missing. A courier being
unbookable must never block a kitchen from recording that it has cooked.

## The rider fleet (R4, 2026-09-25)

Homekrafted's own delivery riders: a separate Android app (`rider/`), a
**Fleet** group in the admin panel, and three public pages. R4 is the safety,
support and compliance half — SOS, support tickets, "your data" (a copy, and a
deletion request), the government gig-worker file, the rider legal pages, and
the admin screens for all of it. The plan and the honest gap list are
`docs/RIDER-APP.md` ("R4 — as built"); how it is proved automatically is
`docs/TESTS.md` ("The rider fleet"). **It is built and not deployed, and no
rider can sign in on production** (no SMS provider — see "Deliberately off").

**Before you start**

- **The admin screens need the live API.** With `NEXT_PUBLIC_USE_MOCK=true`
  every Fleet screen shows a notice ("This screen needs the live API"; the
  deposits and payouts say "Rider deposits and payouts only exist on the live
  API") instead of data — that is correct, not broken. The rider app has no mock
  mode at all; it talks to a real server. Point it at yours with
  `EXPO_PUBLIC_API_URL` (the full base, `/api/v1` included; an Android emulator
  reaches a local API at `http://10.0.2.2:4000/api/v1`, never `localhost`), and for
  offers to appear the server needs `RIDER_DISPATCH_ENABLED=true` — `rider/README.md`.
- **Scopes.** The Fleet screens are the `riders` section; **Rider deposits,
  Rider payouts and adjusting a rider's cash need `finance`**. A screen that says
  it is "not part of your access" is telling you the scope, not failing — see
  "Sub-admins (M47)".
- **There are no demo riders.** Seed the launch zones once
  (`cd server && npm run prisma:seed:rider-zones`), then make a rider by signing
  up in the app (below); it appears in **Riders → Waiting** when submitted.
- **A rider signs in by phone OTP only**, and no code is sent anywhere. On a
  local API put a test number on the server's `OTP_TEST_PHONES` with
  `OTP_TEST_CODE` set (see "Testing the one-time code"). Never leave a rider's
  number there.

### The three public pages — `/rider`, `/rider/terms`, `/rider/privacy`

No login. They sit on the ordinary shopper header and footer.

- **`/rider`** — "Ride with Homekrafted": what the work is, who can apply, how to
  apply, and a line reading **"Coming to Google Play soon"** in words. There must
  be **no store button or link**, no earnings figure, no "guaranteed", no
  approval time and no claim that we provide insurance.
- **`/rider/terms`** (Rider Agreement) and **`/rider/privacy`** (Rider Privacy
  Policy): each shows **"Version 2026-09-25.1 · Effective 25 September 2026"**
  under the title, a contents list whose links jump to the right section, and —
  while the business details are still blank — a note reading **"Some business
  details are not published yet"** that names them (registered office address,
  phone number, grievance officer today). The same words appear in place of
  those details in the text. **That banner is expected until `lib/legal.ts` is
  filled in**; don't report it.
- **A first-time visitor must not get the "where are you?" location box** on any
  of the three (open one in a private window). It is a question about buying and
  used to sit over a legal text.
- The privacy policy says a location point is deleted automatically after **30
  days**, names **no period** for photos or anything else, says only the **last 4
  digits** of an Aadhaar number are kept, and says the **Aadhaar photograph is not
  masked** — a whole number that shows is kept as it shows. Read it against what
  the app and the panel do; a sentence that is untrue of the product is a bug.
- `/sitemap.xml` lists the three URLs; the human **`/sitemap`** page has a "Ride
  with Homekrafted" group linking to them; `robots.txt` does not block them.
- Phone width: no sideways scroll, one `<h1>` each.
- **Both documents are our drafts and a lawyer has not read them.** Report a
  wrong fact, a dead link or a broken layout; don't report wording.

### Admin → Fleet

The sidebar has a **Fleet** group with six items: **Riders**, **Rider
deliveries**, **Zones**, **SOS alerts**, **Rider deposits**, **Rider payouts**.
The last two are hidden from an admin without `finance`. Riders, SOS alerts and
Rider deposits carry a count badge (riders waiting for review, open alerts,
deposits waiting), read from the dashboard and refreshed at most once a minute;
an admin without the analytics section sees the group and no numbers.

**Riders — `/admin/riders`.**

- Opens on **Waiting** (applications under review). The filter row is Waiting ·
  Approved · Suspended · Applying · Rejected · Deactivated · **Deletion
  requested**; each carries the server's count. **Deletion requested spans every
  status** — a rider who is approved and asked to leave must show up there.
- Search by name, phone or id (two characters minimum, after a short pause). **A
  search spans every status**, so a rider you know is found whichever filter you
  were on.
- A row shows the status pill, and a "Deletion requested" tag when the rider has
  asked to leave.
- **Gig-worker registry** card: pick From and To (both days included), press
  **Download gig-worker registry (CSV)**. It downloads
  `gig-worker-registry_<from>_to_<to>.csv`; a range that is missing, not real or backwards is refused with a
  sentence and nothing downloads. The card says to **check the columns against
  the government portal's upload template** — see "Known gaps". Open the CSV:
  the **header row is first**, one row per rider approved in the range
  (`onboard`) and one per rider who left in it (`exit`), a name that starts with
  `=` is neutralised, the Aadhaar is its last four digits only. Each download is
  audited with the range and a row count, and never a name.

**A rider's page — `/admin/riders/<id>`.**

- Sections down the side: **Decision**, **Application**, **Documents**, **Cash**,
  **Gig-worker portal** (approved, suspended or deactivated riders),
  **Bank details**, plus Consents. Every screen says what a button does *before*
  the button.
- **Documents: a photo is fetched only when you press Show photo.** Opening the
  page must not view any document. Each **Show photo** is recorded in the audit
  log; **Hide photo** drops it. The picture appears on the page — there is no
  link to copy or open in a new tab. An **Aadhaar** photo carries a line telling
  you to check that the first 8 digits are covered and to **reject** it if the
  whole number shows. **Approve** a document, or **Reject** it with a reason the
  rider receives word for word.
- **Decision.** The offered buttons follow the status: a waiting rider can be
  **Approved** (refused, naming what is missing, until every required document is
  approved) or **Rejected** (reason required); an approved one can be
  **Suspended** (reason required) or **Deactivated**; a suspended one
  **Reinstated** or **Deactivated**. **Deactivate** ends the engagement: the rider
  goes offline, unanswered offers are withdrawn, they are signed out everywhere and
  are sent your reason as written. It is **refused, naming the delivery, while
  they are carrying one** — and then nothing has changed. The sentence on the
  screen says plainly that it **deletes and anonymises nothing**.
- **A deletion request** shows a notice at the top, **"Deletion requested on
  <date>"**, saying the rider was taken offline when they asked and pointing at
  the **Cash** section to check what they owe. Deactivate is offered for a rider
  in any status who has asked to leave (for one who was never approved it closes
  the request and leaves "Left the platform" empty). Nothing here erases data.
- **Cash.** Shows what the rider owes from the ledger ("Owes ₹…", "Owes nothing"
  or "In credit ₹…"), pending deposits and pending payouts. **Cash limit** (0 to
  20,000, **Save limit**). **Adjust**: choose *Add to* or *Reduce* what the rider
  owes, an amount (digits, at most two decimals, no sign), and a note the rider is
  sent as written; **Review adjustment** shows the exact figure in words, then
  **Confirm adjustment**. Adjusting needs `finance`. The request carries one
  idempotency key, minted when the confirm step opens and not per click, so a
  retry after a timeout adds **one** ledger entry. (Known gap: a replayed key still
  writes a second audit row and messages the rider again.)
- **Bank details.** The account number is masked. **Reveal bank details** fetches
  the full number; it stays on the page until you press **Hide account number**
  or leave, and each reveal is audited. If the rider has no bank account on file it
  says so.
- **Gig-worker portal.** "Reported to the portal: Not yet", and — for an approved
  rider — **Mark reported to the gig-worker portal** with a two-step (**Mark as
  reported**) that stamps today and cannot be undone from the screen. A second press
  is refused. "Left the platform" appears once a rider has been deactivated.

**SOS alerts — `/admin/sos`.**

- Opens on **Open**; filters Open · Acknowledged · Resolved · All, with counts
  from the server that don't change when you switch filter. The Open view
  refreshes every 30 seconds while the tab is showing and announces a new alert.
- A row shows who (name, phone as a tap-to-call link), their vehicle and zone, the
  delivery it was raised on (or none), and where: coordinates and an **external
  map link** (no embedded map). An alert raised with no fix says so and shows no
  map link, never `0, 0`.
- **Acknowledge** (one press, records who); **Resolve…** asks "What happened, and
  what was done?" — required — then **Resolve alert**. A second acknowledgement
  by another admin is refused with a sentence naming the first.
- With two windows open, acknowledge the same alert in both: exactly one wins.

**Zones — `/admin/zones`.** (The page is `/admin/zones`; the API behind it is
`/admin/riders/zones`.) A list of the launch zones with **Open / Closed**; create or
edit one with Name, City, Centre latitude, Centre longitude and a Radius in whole
kilometres (the server accepts 3 to 10; the form warns under "Check before saving"
when a value looks wrong). Closing a zone stops new riders choosing it and new
deliveries being tagged with it; riders who already have it keep it. A zone is a
circle that **decides who gets offers** until cells are switched on, and a set of hexagons
underneath it (R7, below).

**Zone cells (R7) — `/admin/zones` → Edit cells.** *Needs the live API — the mock
has no zones and refuses a cell save with a sentence.* A banner at the top
says which geometry decides — "Dispatch still uses the circles…" while `RIDER_ZONES_H3` is off,
"Cells decide who gets offers." when it is on. Each row shows the zone's cell count with **Edit
cells** and **Edit details**; a coverage panel lists the active zones, the cells they hold, the
**kitchens no open zone covers** (names and the coarse area only — never an address) and the open
deliveries that have no zone (a link to Rider deliveries).
- Tab into the hexagon plot: **arrow keys** move to the neighbouring cell, **Space/Enter** adds or
  removes it, **Escape** goes back (with unsaved edits you get an inline "Leave without saving?" step).
  Every cell has a spoken name — "in ‹zone›, press to remove", "not in a zone, press to add", "held
  by ‹other zone›" — and a cell is named by the **nearest landmark** ("1.2 km NE of Sector 17,
  Chandigarh"), never by its id. A cell held by another zone is hatched and cannot be toggled;
  this zone's are solid with a tick; unsaved additions have a gold ring and unsaved removals a dashed
  outline. Zoom buttons and a live line ("14 cells · +2 −1 unsaved") sit beside it.
- **Save** is enabled only when the set differs from what the server holds. Two windows: paint the
  same cell in both — the second save is refused with the server's own sentence naming the first
  zone, verbatim in a red notice, and the map re-reads.
- A new zone starts with the cells inside its circle that nobody holds; **closing** a zone keeps its
  cells (they stop counting and stay taken).
- **Rider deliveries**: a delivery whose pickup no zone covers says **"No zone covers this pickup"**,
  highlighted while it is open. It still dispatches — to everybody — which is the point of saying so.
- Nothing changes for a rider until the flag is on; then a rider one hexagon outside a job's zone
  gets the offer only when nobody inside is available.

**Rider deliveries — `/admin/deliveries`.**

- Four tabs that together hold **every** job exactly once: **Needs a hand**
  (default — nobody holds it, it failed at the door, or its delivery code is
  locked after five wrong tries), **Active**, **Delivered**, **Cancelled**
  (cancelled or returned), plus **All**. A needs-a-hand row says why.
- **Create a delivery from an order**: type the order number (like `HK2042`) —
  not a database id. An order with parcels from more than one kitchen asks
  **"Which kitchen's parcel?"**; a parcel that already has a delivery shows that
  one. Only live orders can be dispatched: a cancelled, unpaid, delivered or
  returned order is refused with a sentence, and nothing is created.
- A delivery's page: **Rider and route** (pickup and drop details), **Delivery code** (hidden as ••••;
  **Show code** reveals the four digits, for resolving a dispute), **Timeline**,
  **Proof photos** and **Actions**. **Opening a live delivery is recorded in the
  audit log** as the delivery code being viewed. **Assign a rider / Reassign**
  vets the rider first and moves the job and its offer together; **Cancel
  delivery** ("Yes, cancel this delivery", reason required) is final for that
  parcel; **Mark as delivered** ("Yes, mark it delivered", reason required) is
  the strongest button on the page — read its sentence. On a **cash-on-delivery**
  job that a rider holds it also asks **"The rider collected ₹X in cash" / "No cash
  was collected"**, with neither chosen and the confirm button waiting for one:
  *collected* adds ₹X to that rider's cash balance in the same step (check the rider's
  page and their Cash screen), *no cash* leaves it alone. A prepaid job, or a cash job
  nobody holds, asks nothing.

**Rider deposits — `/admin/rider-deposits`.** Opens on **Pending**, filters
Pending · Verified · Rejected · All with server counts. Each row shows the rider
(name and the end of their id), the amount and 12-digit UTR, the rider's balance
now, and what verifying would leave them owing. **Verify deposit** takes it off
what they owe (the sentence says to check the UTR against the company UPI
statement first); **Reject deposit** needs a reason the rider is sent, and the
amount stays owed. Two admins deciding the same row: the second is told it was
already decided and the list re-reads. Needs `finance`.

**Rider payouts — `/admin/rider-payouts`.** Opens on **Pending**.

- **Generate payouts**: choose From (first day) and To (last day). The confirm
  sentence says whole **IST days**, and that Generate skips a rider who already
  has a payout for exactly that period or a pending or paid one that overlaps.
  **A period must have ended: an end date of today or later is refused** ("This
  period is not over yet… Choose an end date before today").
- The result lists the payouts created (with sums) and **"N riders were skipped"**,
  each with the reason: *already has a payout for exactly this period* or *already
  has a pending or paid payout that overlaps these dates*. Run it twice for the same
  dates: the second creates nothing and skips everyone. It covers every rider who
  has ridden — approved, suspended or deactivated — not only approved ones.
- **Record as paid…** asks for a bank or UPI transfer reference and says plainly
  that it **sends no money** — it notes a transfer you made elsewhere. A payout
  whose net is ₹0 (the whole amount went against cash owed) can be recorded with no
  reference. **Reject payout** needs a reason the rider is sent and puts the cash
  taken out of it back on their balance.
- **Known gap:** a rejected payout **does not free its period** — generating those
  exact dates again skips that rider.

**Settings → Rider fleet — `/admin/settings`.** Three fields: **Support phone**
(placeholder `+911800123456`), **Emergency phone** (placeholder `112`) and **Company
UPI id** (placeholder `name@bank`). Blank means "not set". Try a bad value — a phone
with letters, a UPI id with no `@` — and nothing is saved. Saving writes an audit row
with before and after. Changing the emergency phone also needs the `riders` section and
the UPI id also needs `finance`: without them the field is disabled with the reason.
What "not set" does in the app: no support phone hides **Call support**; no emergency
phone means SOS offers **112**; no UPI id hides the deposit's pay button and says "Ask
support how to deposit".

### The rider app — R4's half

Android only, and mostly **only on a real device or an emulator** — see the end of
this section. Sign in with a whitelisted number, choose a language, then:

- **The consent step ("Before you start").** It says "Getting the latest documents…"
  and **all four boxes are disabled and unticked until the documents have loaded**;
  with the API stopped it says the documents couldn't be loaded and offers Try again
  — never a form that looks ready. Each document line reads **"Version … · in force
  from …"** and opens the page on the website. You can continue only with all four
  ticked ("You'll need to agree to all four before you can continue"). In **Riders →
  a rider → Consents** the admin sees the version and time each was accepted. A rider
  who accepted an older version starts unticked for the current one.
- **The identity step.** Type only the **last 4 digits** of the Aadhaar number. Above
  each **Aadhaar photo** tile it says **"Cover the first 8 digits of your Aadhaar
  number before you take the photo."** (also in Hindi and Punjabi), and the helper
  line says the same rather than "we never store the full number".
- **SOS — two places.** An **SOS** button is pinned to the top of the **job
  screen**, and on **Home while you are online**; offline there is none. Press it: an
  inline two-step ("Send an SOS?"), then **Send SOS**. While it sends, **Call 112 is
  already on screen** with "don't wait — call 112". Outcomes to provoke:
  - **Sent** — "Alert sent to Homekrafted", and **Call <number>** (the rider's own
    emergency contact, else the emergency phone from Settings, else 112).
  - **Already sent** — press again within ten minutes: "Alert already sent a moment
    ago". In **Admin → SOS alerts** there is **one** row, and no second message went
    out; acknowledge it in the panel and press again — now it is a new alert.
  - **Not sent** — stop the API (or turn the phone's data off) and press: **"Your alert
    was NOT sent"**, with Call 112 and Try again, and the dialler opens once by itself.
    Pressing more than five times a minute also reads as not sent (429) — expected.
  - After a send, **"Tell support what happened"** opens the ticket form on *Safety or
    an accident*.
  - With location off or no fix the alert still goes; the admin row says there was no
    position.
- **Support tickets** (Account → Help → **My support tickets**, **Raise a ticket**).
  Choose what it is about — Payout or earnings · Cash or a deposit · A problem with an
  order · The app isn't working · Safety or an accident · My account or documents ·
  Something else — and write a message. The ticket appears in **Admin → Support**
  marked with its category (there is no category filter yet); reply there and the thread shows the answer. Writing back to a
  resolved ticket reopens it. Cash, Earnings and the SOS follow-up open the form with the
  topic already chosen. Account → **Request a change** says a vehicle, bank/UPI or zone
  change needs a ticket — **that is the only route** (known gap).
- **Your data** (Account → **Your data**, `/account/data`).
  - **Get a copy of my data** opens your phone's **share sheet** with the JSON. Ask more
    than three times in an hour and it says you can only ask a few times an hour. If the
    phone can't open the sheet for a very large copy it says so and offers a ticket.
    The copy has your own data only — no buyer names, phone numbers or addresses, no
    kitchen's address, no delivery code, no photographs and no location trail (only a
    summary of it and the last position the app saw).
  - **Delete my account** is a request, not an act. Two steps ("Ask us to delete your
    account?" with an optional reason, then **Yes, request deletion**). If you owe cash,
    are carrying a delivery, or have a deposit or payout waiting, the server's sentence
    says exactly which — with the rupee amount — and **nothing changes** (you stay
    online). Otherwise it reads **"Requested on <date>"**, you go **offline**, and
    **Cancel request** is offered.
  - **While a request is open**: Home says you're offline and **Go online is disabled**,
    with "Open Your data to cancel the request". Going online from another route, or
    accepting an offer, is refused with a sentence. Cancel it and you can go online
    again.
  - **Asking and cancelling share six an hour**; past that it says you've asked or
    cancelled too many times and that nothing was changed.
  - In **Admin → Riders → Deletion requested** the rider appears with the date; the
    notice on their page explains what Deactivate does.
- **A closed account.** Deactivate the rider in the panel. Sign in again — or leave the
  app open on Home: within about a minute (or as soon as the app returns to the
  foreground) it moves to **"Your rider account is closed"**, with the admin's reason as
  written, a way to raise a ticket, **Call support** if a number is set, **Your data** and
  Sign out. It is **not** the "paused" screen a suspended rider sees. Go-online and SOS
  are gone, and the phone's location notification stops. Their next token refresh is
  rejected and they are signed out. A closed rider can still **sign in** and can still
  ask for their data.
- **A suspended rider** sees the paused screen and is taken offline at the next re-read.

**What needs a real device or emulator, not a browser:** the background-location
notification and the foreground service stopping when a rider is deactivated or
suspended, the camera and the Aadhaar tile line above it, the dialler opening for **Call
112** and **Call support**, the share sheet, the app coming back to the foreground, and
OTP sign-in. **What needs the live API** (nothing here works against mock data): every
Fleet screen, every step above.

**Known gaps — don't report these**

- **A suspended rider keeps a delivery they were already carrying**, and can still see
  the buyer's address and phone, until an admin cancels, reassigns or marks it delivered.
- **A failed, cancelled or returned delivery can't be given to another rider** — creating
  it again is refused.
- **The delivery page lists proof photos but doesn't show them** ("Proof photos are not
  viewable here yet").
- **"Mark reported" is offered only for an approved rider**, and there is one stamp for
  both the onboarding and the exit report.
- **The registry file's columns are unverified** against the portal's template.
- **Nothing deletes a rider's data** — deactivating and the deletion request stop at a
  request; that needs a lawyer's procedure. Delivery proof photos are never purged, and
  the privacy text says so by naming no period for them.
- **Vehicle, bank/UPI and zone changes after approval** have no screen — a ticket only.
- **Almost all of Support and Your data is English and Hindi only**; Punjabi shows
  English there. The Hindi and Punjabi wording is a working translation.
- **Replaying a keyed money action** (verify a deposit, record a payout, adjust cash)
  returns the first result but still writes a second audit row and messages the rider
  again.
- **A rejected payout blocks re-cutting its exact period.**

### R6a — push, the location disclosure, and the deletion page (2026-09-26)

**Nothing below has been run on a phone.** Push needs a Firebase project, a service account on the box and a
`google-services.json` in the build; none exists yet.

*Server, no phone.* With no `FCM_SERVICE_ACCOUNT_FILE`: dispatch an offer, assign a delivery and cancel one a rider
holds — the API log shows one `[PUSH STUB …]` line each (a token is shown as `…` and its last six characters, never in
full) and the rider still gets the offer by the 5-second poll. `GET /rider/me/export` lists `devices` (platform, app
version, when registered, when last seen) and **no token anywhere**. Signing out unregisters the phone.

*With a service account and a real device* (`node scripts/verify-fcm.mjs <token>` first):
1. A build without `google-services.json`: no crash, no toast; offers still arrive by polling.
2. A build with it, notification permission granted: the token registers (a `RiderDevice` row appears).
3. **App closed:** an offer rings with the bundled ring on the "Delivery offers" channel; a manual assignment and
   a cancel of a held job show a notification. Tapping opens the right screen (an offer → home, an assignment →
   that job, a cancel → home). The lock screen shows **no address, name, phone or amount**.
4. **App in the foreground:** an offer gives **one** ring (the modal's), not two; the two job types show a banner.
5. Sign out: the phone stops being pushed to, and the next rider on it registers immediately.
6. Airplane mode at launch; a rotated token; an expired offer whose push arrives late (it should not).

*The location disclosure (Android 13+ and 11).* A fresh install, an approved rider, tap **Go online**: the
disclosure appears **before any** OS dialog. Continue → the foreground dialog → the background one ("Allow all the
time"). "Not now" and the back gesture ask nothing. Choose "While using the app" only and the disclosure returns.
Deny twice: Go online says to turn it on in Settings and **Account → App permissions → Fix** opens Settings. The
disclosure says who sees the location (staff who dispatch and handle safety alerts — not buyers, not kitchens) and
**no longer says "buyers can see your ETA"**. The notification dialog appears **once**, after the first successful
Go online, and never again. On Android 9 or below a document photo must still open the camera. The sign-in screen
has a "Read the Privacy Policy" link. The under-review screen no longer says "a couple of days". Hindi and Punjabi
text written in this pass is **unreviewed by a native speaker**.

*Web.* `/rider/delete-account` (no login, ordinary shopper chrome): six numbered sections — ask in the app
(Account → Your data → Delete my account), ask without the app (an email link), what to settle first (a delivery in
progress, cash owed, an account in credit, a deposit being checked, a payout waiting), what happens next, what we
keep, questions and complaints. It shows **no version line and no "not published yet" banner**, states no timeline
and no retention period other than the 30-day location trail, and `/rider/privacy` §7 links to it; `/sitemap` lists it
under "Ride with Homekrafted". `/rider/privacy` now discloses the notification token and Firebase, says buyers and
kitchens do not see the location, and no longer says the location is recorded with proof photos.

## Checkout, the basket and where you are (2026-09-16)

`/cart` sends you to `/checkout`. The basket is the first section there
and is editable in place — change a quantity or remove a line without
leaving the page. Worth testing: a quantity the maker cannot fill must
**not** move the number on screen; the server's own sentence appears
instead.

"Where should we deliver?" asks for a **pincode** now, or takes a GPS fix.
There is no list of sectors to scroll. Worth testing: a pincode that does
not exist says so and leaves what you typed alone, and "Skip for now"
still shows the whole catalogue — location is never a gate.

A **gift never speaks like a kitchen.** Open any handmade gift and check
the delivery block: it should say "Posted anywhere in India", never
"Fresh batch prepared daily" or "Kitchen delivers within 15 km", even for
older listings whose delivery scope still says local.

A listing a HomeKrafter has **paused** is gone from browse *and* from
their own storefront. If an approved listing is missing from `/gifts`,
that switch is the first thing to check — it is on the listing in the
seller portal.

## Deliver to ISB (2026-09-17)

Checkout's delivery step has a third option beside "Deliver to me" and
"Send as a gift": **Deliver to ISB**. Pick it and the order is
hand-delivered onto the ISB campus by us, free, as soon as the maker has
packed it — no courier is involved at all.

**Since 2026-09-20 it is the only option that works.** "Deliver to me" and
"Send as a gift" are still on screen, greyed out, each with a gold
**Coming soon** pill, and Deliver to ISB is already selected when you
arrive. Nothing is hidden and nothing else can be chosen.

What to test:

- The two closed options **cannot be clicked or tabbed to**, and only
  Deliver to ISB shows as selected (never "Deliver to me" beside it). Phone
  width: the three stack, and the pills stay on the same line as the label.
- **Step 5 (Delivery date) says "Delivering to the ISB campus"** and never
  the name of one of your saved addresses. Try it as a buyer with **no
  saved address** too: it must not tell you to add one in step 2, and the
  order summary must not ask "Which area are we delivering to?".
- Arrive from a product's **Make it a gift** block: checkout lands on
  Deliver to ISB, not on a recipient form.
- **Known gap, do not report:** the two ticks in step 3 (Gift wrap, message
  card) are only carried by "Send as a gift", so on an ISB order they are
  shown and **not saved**. The web is also the only gate — the server and
  the native app still accept a standard order.

- The panel asks for **nothing but an optional phone** (2026-09-17). It
  says we will message the pickup spot once the maker has packed the
  order — there is no "where on campus" box any more, because the spot
  depends on who is carrying it that day.
- **Delivery reads Free** in both bill summaries the moment you pick the
  option, even before the delivery rule has loaded — there is no fee left
  to work out.
- Your order afterwards says "Hand-delivered on the ISB campus by
  Homekrafted" under Shipping & payment, and the address on it reads
  "Indian School of Business, Knowledge City, Mohali 140306" with your
  building in it.
- The HomeKrafter's own order screen says **"We collect this one"**. Their
  job still ends at "packed" — they should not be waiting for a rider.
- Order to campus twice: your address book keeps **one** "ISB campus"
  entry.
- **The pickup spot, and the mail.** On `/admin/orders/marketplace/<id>`
  for a campus order there is a "Pickup spot on campus" box. Type where
  to collect it ("Gate 1 reception, ask for Homekrafted") and press **Send
  to buyer**: it should appear on the buyer's own order page, and they
  should get it by **email** as well as in their notifications. Sending a
  second, different spot must replace the first and message them again.
- Mark a campus order **packed** before any spot is set: the buyer's
  message should say we are bringing it onto campus and will message the
  spot shortly — never "it goes out for delivery next", and never a spot
  nobody typed.
- The same box must **not** appear on a normal (non-campus) order.
- The "ISB campus" address must **not** appear in the ordinary address
  list under "Deliver to me", or in the per-line address dropdown. It is
  written by us, not chosen.

## A listing can have several photos (2026-09-17)

Both listing forms (the four-question guided flow and the long form an
edit opens) now take up to **six** photos instead of one, as a grid you
can drop files onto. The **first** photo is the one shoppers see on the
card and in search.

What to test:

- Add three or four photos to a listing, save, then open the product page
  as a shopper: the thumbnails under the main picture are **pressable**
  and swap it, ←/→ moves between them, and "View" opens a full-screen
  viewer with arrows, a counter and Escape to close.
- A listing with **one** photo shows no thumbnail row and no counter —
  that is correct, not a missing feature.
- Adding, removing or replacing the **first** photo sends the listing back
  to the review queue (admin has to approve it again). Re-saving the same
  photos, or reordering the ones after the first, must **not**.

## The policy pages and the footer (2026-09-21)

The footer is now four columns — **Consumer Policy, Homekrafted, Sellers,
Compliance** — and every link in it opens a real page. Sixteen documents came
from the client: the wording is theirs, so report layout problems, not
sentences.

What to test:

- Click every footer link on the home page and on one inner page. None
  should 404, and each page should have the **header and the footer** (a
  policy page with no header is a bug).
- `/terms`, `/privacy` and `/refunds` still work from any old link. The
  cancellation policy is now its own page, `/cancellation-returns`.
- `/sitemap` lists the same pages as the footer, grouped; it is not the
  crawlers' `/sitemap.xml`.
- `/grievance-redressal` and `/contact` show the grievance officer, the phone
  and the address as **"not published yet"** with a notice above them — that
  is deliberate until the business supplies them. No page anywhere should
  show the text `[INSERT …]`.
- Email addresses in the documents are links that open a mail draft.
- At phone width the footer is two columns, brand line above; nothing
  scrolls sideways.

## The gift taxonomy screens (G1)

Three screens under `/admin/catalog`, and none of them changes anything a
buyer sees until somebody presses a button on them.

**Shelves** (`/admin/catalog/categories`) — clicking **Edit** on a row opens
what a shelf is besides its name: a one-sentence description, other words
for it (comma separated, so "gift box" stays one synonym), and its icon id.
Under that are the two decisions:

- **Retire** hides a shelf from the pickers and the browse page. Nothing is
  deleted — check that an old link to it still resolves afterwards, and
  that the row comes back with **Bring it back**.
- **Merge** moves every listing onto another shelf and retires this one. It
  is offered only for shelves on the same side of the catalogue. Worth
  testing: merge a shelf holding a listing that is *also* on the target
  shelf already — nothing should be duplicated, and the count in the
  confirmation should say how many actually moved.

Both say what they will do in a sentence **before** the button, and both
ask twice. Neither sends the listings it touches back into the review queue.

**Questions** (`/admin/catalog/attributes`) — what each shelf asks a maker.
The three switches are explained once in the legend at the top: *answer
matters* re-queues a live listing when it changes, *trust-sensitive* means
nothing may ever fill it in automatically, and *required* refuses a listing
without it. Worth testing: add an option to a question, then open
`/seller/listings/new` on a shelf that asks it — the new answer must be
offered with no deploy.

**Recategorise** (`/admin/catalog/recategorise`) — where each live gift
probably belongs on the new shelves. **Nothing moves until you press "Move
it" on a row**, and there is deliberately no button that moves everything.
Every row prints the words it matched on, which is the whole audit trail.
Three filters worth opening: *Suggested moves* (the default), *Couldn't
place* — the listings the rule gave up on, which are the ones that most
need a person — and *Already right*, so the screen says what it did **not**
want to touch. A moved row stays on screen marked "Moved to …" rather than
vanishing.

## Categories and subcategories (M58)

`/admin/catalog/categories` lists both halves of the catalogue as a tree.
There is a **+ Category** per section and a **+ Subcategory** on every
parent. Clicking a name renames it — the URL slug deliberately does not
change, so old links keep working.

Worth testing:

- Add a subcategory, then try to add it again with different
  capitalisation. It must refuse with the name of the shelf that already
  exists, not a generic error.
- The same name under a *different* parent is allowed, and takes that
  parent's side of the catalogue.
- Nesting cannot go two deep, and a group that already has children
  cannot itself be filed under something.

On a listing (`/seller/listings/[id]`) there are now two category boxes:
**Category** (the primary — the breadcrumb) and **Also show it under**.
Subcategories are labelled with their group, "Shop by meal › Breakfast",
so two shelves with the same name are told apart. A listing added to a new
shelf goes back into the review queue; re-saving the same shelves does
not.
