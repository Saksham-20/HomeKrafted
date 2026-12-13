# Notifications — every message this platform sends

What goes out, to whom, on which channel, and from which line of code
(2026-09-04). Keep it in step when you add a trigger: a message nobody
can find the source of is a message nobody can turn off.

Three entirely different paths, and the difference matters (the third, added in R6a, is a rider's phone).

---

## 1. Direct sends — preferences do not apply (email, except the SOS alert)

These bypass `NotificationPreference` on purpose: each one is either a
credential or a legal/commercial document, and a person who has switched
off "account" email still has to be able to get into their account.
The last row is the exception in kind — a safety alert, not a credential — and it goes by more than email.

| When | To | Code | Notes |
|---|---|---|---|
| **Sign-in code requested** with an email identifier | that address | `auth/otp.service.ts` | Goes by WhatsApp (`hk_otp` template via MSG91) instead when the identifier is a phone number — or by SMS while MSG91 is unconfigured. The whole one-time-code door exists because a real kitchen may have no password (M17/M32). |
| **Password reset requested** (`POST /auth/password/forgot`) | the account's email | `auth/auth.service.ts#forgotPassword` | Single-use, 60-minute link. Always answers `200`, whether or not the address exists — an enumeration guard. |
| **Account created** with an email — register, `POST /auth/continue`, social | the new account | `auth/auth.service.ts#sendWelcomeEmail`, fired from `createUserWithAccounts` | Every signup route, because it hangs off the one place that mints a user. Never awaited: a mail outage must not fail a signup. A phone-OTP-only account has no address, so nothing is sent. |
| **HomeKrafter application approved**, and **"resend invite"** | the applicant | `admin/seller-invite.service.ts#sendApprovalInvite` | Email **and** SMS. Carries the single-use, 7-day set-password link — never a password (a mailed password sits readable in an inbox forever and is the credential that can change payout details). The admin screen reports per-channel delivery and shows the link for hand-delivery when nothing landed. |
| **Corporate quote sent** by an admin | the enquiry's contact | `admin/corporate.service.ts` | Total, validity date and a unique quote link. |
| **A rider presses SOS** (`POST /rider/sos`, R4) | every admin who is not suspended and holds the `riders` scope (the 25 oldest accounts) | `rider/sos-notifier.service.ts#notifyAdmins`, called from `rider/rider-sos.service.ts#raise` | Direct although it is neither a credential nor a document: `NotificationPreference` is **never read**, because an admin who switched off "account" WhatsApp did not thereby ask not to hear that a rider is in danger. **First** an in-app inbox row per admin (`account`, `refType: riderSos`, `refId` the alert's id), written before the rider's request returns. **Then** email (shared shell, HTML and text, to admins with an address), SMS and WhatsApp (to admins with a phone), fired after the response and best effort: a channel with no provider key is a logged stub, a failure is logged and never thrown and stops no other channel, and the `RiderSosEvent` row is the record whatever happens. WhatsApp is the `hk_sos_alert` template via MSG91, so until `MSG91_*` is set and the template approved **email and SMS are the reliable channels**. **Only the first press of a burst notifies:** a repeat while the rider's earlier alert is still `open` and under 10 minutes old refreshes its position and tells nobody — unless it arrives 15 seconds or more after the first and no inbox row exists for that alert (the first press reached nobody), in which case it tells again. An acknowledged alert absorbs nothing: the next press is a new emergency. An SOS that reaches nobody (no admin holds `riders`, or the lookup failed) is logged at `error` as `SOS <id> … reached NOBODY`. **Recipients are `riders`, not `support` as the R4 brief said** — an open owner decision; a support-only admin is neither paged nor able to open `/admin/sos`. |

## 2. `deliver()` — inbox row + the channels that recipient allows

Everything else goes through `NotificationsDeliveryService.deliver`,
which reads that person's `NotificationPreference` for the category and
fans out. Defaults (`defaultChannelsFor`): **WhatsApp + email + in-app
on, SMS off** for every transactional category; **in-app only** for
`promo`, because a WhatsApp block is per-sender and one marketing message
costs every future order update to that person.

**Which number.** SMS/WhatsApp go to the account's phone. When the account
has none (an email-only buyer, or a HomeKrafter approved onto an email
account), order messages fall back to `fallbackPhone`: the buyer's **own**
delivery-address phone for that order — **never on a gift**, whose address
is the recipient's — or the HomeKrafter's pickup phone
(`VendorProfile.pickupPhone`).

WhatsApp goes as a template (`WhatsAppService.sendNotice`, via MSG91):
`order` → `hk_order_notice`, `wallet` → `hk_wallet_notice`, each `{{1}}`
title + `{{2}}` body. **Every other category (`account`, `meals`, `promo`,
…) is never sent on WhatsApp**, whatever the preference says — email and
in-app carry it. Owner decision 2026-11-21: Meta classed every generic
"account update" template as Marketing (~6× the cost), and a promo through
a Utility template breaks Meta policy. Putting a category back on WhatsApp
means a narrow, approved Utility template for it.

Each email renders through the shared shell with a button whose
destination comes from `refType`/`category`, and a line saying why they
received it.

### Buyer

| When | Code | Category |
|---|---|---|
| Order reaches `pending_payment`, `placed`, `confirmed`, `packed`, `shipped`, `delivered`, `cancelled`, `returned` — from checkout, the kitchen's portal, an admin override, or a courier callback. **Worded for what was ordered** (2026-12-01): an all-food order hears of the *home kitchen* and *cooking fresh*, an all-craft/hamper order of the *maker*, a mix stays plain; a gift names its recipient on the way and at delivery ("on its way to Meera"). One template (`hk_order_notice`) carries every variant | `orders/order-notifications.service.ts#notifyBuyerOfStatus` (+ `orderKind`) + `orders/order-status-copy.ts` | `order` |
| A courier booking succeeds and the parcel has a waybill | `#notifyBuyerOfDespatch` | `order` |
| **An own-fleet rider picks up their parcel** (2026-12-01) — "Order X is on its way", with the **doorstep code** the rider will ask for (one per parcel; a multi-kitchen order has one per kitchen). Before this the code was only on the order page. A gift's code goes to the buyer, never the recipient | `#notifyBuyerOfDeliveryCode`, from `rider/rider-jobs.service.ts#pickedUp` | `order` |
| An admin refunds an order — "Refund for order X", the amount, and that it is in the wallet, not back on the card or UPI | `#notifyBuyerOfRefund` | `wallet` |
| **A card/UPI payment lands after the order was already cancelled** (2026-09-19 — a UPI approval that arrives after the buyer took the order back into their basket): the captured amount is credited to their wallet and the **same** "Refund for order X" message is sent, **after the credit's transaction commits** so it cannot be sent for a credit that rolled back | `orders/orders.service.ts#notifyLateCaptureCredited`, fired from `payments/payments.service.ts#settleCapture` (webhook or `POST /payments/razorpay/verify`, whichever gets there first) | `wallet` |
| **A listing on their wishlist is back** (2026-12-13) — "X is back", once, when a saved listing that ran out can be bought again (live, not paused, stock on an option, shop not on a break). Email button "See it" → the product. A listing saved while sold out is marked at once; one that sells out later is marked by the next sweep, so a sell-out and restock inside 15 minutes is not announced | `wishlist/back-in-stock.service.ts#sweep` (every 15 min; `WishlistItem.awaitingRestock`) | `account` |
| An admin credits or debits their wallet | `admin/wallet.service.ts` | `wallet` |
| A support ticket is replied to, or resolved | `admin/support.service.ts` | `account` |
| Meal subscription created, paused, resumed, cancelled, renewed | `meals/meal-subscriptions.service.ts` | `meals` |
| A kitchen blacks out a date their meals were scheduled on | `meals/blackout-cascade.service.ts` | `meals` |
| A dated menu they are scheduled for is **changed** (a first-time set notifies nobody) | `meals/day-menus.service.ts` | `meals` |

### HomeKrafter

| When | Code | Category |
|---|---|---|
| A new order lands on their kitchen — **only once it is paid** (2026-11-22): on wallet pay or Razorpay capture; at checkout only for COD. An unpaid card order is never announced, so its cancel or return-to-cart sends no stop-work either | `orders/order-notifications.service.ts#notifyHomeKraftersOfNewOrder`, from `OrdersService` (`create` for COD, `payWithWallet`, `markPaidByRazorpayTx`) | `order` |
| A buyer cancels an order they may have started — "Order X was cancelled", "Stop work on this one if you had started. Nothing is owed for it." | `#notifyHomeKraftersOfCancellation`, from `OrdersService.cancelOrder` | `order` |
| **Somebody else moves their order** (2026-11-21) — an admin override to `placed` ("Order X is paid … go ahead and accept it" — a captured payment sends the itemised new-order message instead), a rider or courier picks it up or delivers it, an admin overrides the status (an admin cancel sends the stop-work message), or a return closes. **On a shared order, another HomeKrafter accepting or packing it** (2026-12-01) — "accepted by another HomeKrafter … your items still need you" / "marked packed by another HomeKrafter … make sure your items are packed too". Never to the HomeKrafter who made the move. One message per HomeKrafter, with a link to `/seller/orders` | `#notifyHomeKraftersOfStatus` (copy: `order-status-copy.ts#makerOrderMessage`), from `AdminOrdersService` override, `DeliveryOrderReconcileService` (rider), `ShippingService` (courier), `SellerOrdersService.advance` (with the acting vendor, so only the others hear) | `order` |
| **A buyer takes an unpaid order back into their basket** (2026-09-19, `POST /orders/:id/return-to-cart`) — **nobody is messaged** (2026-11-22). The buyer asked for it, and the HomeKrafter was never told of an unpaid card order (they hear at payment), so there is no work to stop | — (`OrdersService.returnToCart` sends nothing) | — |
| **"Bring a maker" rewards** (2026-12-13) — to the new HomeKrafter "Your shop is live, and featured for a week", to the one who invited them "<name> is live — thank you", and at three live friends "You're a Community maker". No cash; the reward is featured days | `maker-invites/maker-invites.service.ts#sweep` (hourly) | `account` |
| **"Your week on Homekrafted"** (2026-12-13) — every Monday from 10:00 IST to every approved HomeKrafter: orders that week, this week's Maker of the week, their invite link and friends' progress. Once per week (`PlatformSetting` `sellerWeekly.lastSentWeek`, marked before sending). Email button "Invite a maker" → `/seller/invite` | `maker-invites/seller-weekly-email.service.ts#sendIfDue` (checks every 15 min) | `account` |
| A listing is approved, rejected, hidden, taken down or flagged — the moderator's reason is carried **verbatim** | `admin/moderation-notifications.service.ts` | `account` |
| A category/occasion they suggested is added or declined | `admin/taxonomy-suggestions.service.ts` | `account` |
| A payout is approved, sent or declined | `admin/payouts.service.ts` | `wallet` |
| A verification badge is granted or withdrawn | `admin/sellers.service.ts` | `account` |
| Their application is approved (also the invite above) or declined | `admin/sellers.service.ts` | `account` |
| **Somebody reviews their listing or storefront** | `reviews/reviews.service.ts#notifySeller` | `account` |

### Admin

| When | Code | Category |
|---|---|---|
| A corporate or bulk enquiry is submitted | `corporate/corporate.service.ts#notifyAdmins` | `account` |
| **A rider asks to close their account** (`POST /rider/me/deletion-request`, R4) — to every admin who is not suspended and holds `riders` (25 at most). Carries the rider's optional reason, which is stored nowhere else. **Once per rider per 24 hours**, however often they ask and take the ask back (recognised by an inbox row for that rider with this title in the last 24 hours; the request itself is recorded every time) | `rider/rider-deletion.service.ts#tellAdmins`, after the request commits; never throws | `account` |
| **A delivery has had no rider for a while** — a job unassigned for `rider.unassignedAlertMin` (default 10) minutes with nobody to offer it to. Only while `RIDER_DISPATCH_ENABLED` is on, once per job **per API process** (an in-memory set: a restart forgets and can alert again), to every admin holding `riders` (suspended ones are not filtered out here, and there is no cap). **`order`, not `account`** (2026-12-01), so it reaches WhatsApp (`hk_order_notice`) — it is time-critical | `rider/dispatch.service.ts#alertAdminsOfNoCandidate` | `order` |

### Rider

Everything a rider is told goes through `deliver()`, category `account` — except deposit and payout
decisions, which are `wallet` (2026-12-01) so they reach WhatsApp (`hk_wallet_notice`): their preferences apply, and
WhatsApp + email + in-app are on by default (`account` never actually reaches WhatsApp — see the template mapping). `refType` is `rider` (`riderDeposit` and `riderPayout` for
money), and the email's button lands on `/account/notifications`, because `linkFor` knows no rider ref.
Each is sent after the decision commits and never throws into the admin's action.

| When | Code | Category |
|---|---|---|
| **A document is rejected in review** — "A document needs to be re-uploaded", with the reviewer's note verbatim (or "One of your documents was rejected — check the app for which one." when there is none). Approving a document sends nothing. `refId` is the document's id, not the rider's | `admin/riders/riders.service.ts#reviewDocument` | `account` |
| **Application approved** — "You're approved to ride with Homekrafted" | `admin/riders/riders.service.ts#approve` | `account` |
| **Application rejected** — "Your rider application needs another look", the admin's reason verbatim | `#reject` | `account` |
| **Suspended** — "Your Homekrafted rider account has been suspended", the reason verbatim | `#suspend` | `account` |
| **Reinstated** — "Your Homekrafted rider account is active again" | `#reinstate` | `account` |
| **Account closed by an admin** (R4) — "Your Homekrafted rider account has been closed", the admin's reason verbatim. It is the only explanation the rider gets: the same action revokes their refresh tokens | `#deactivate` | `account` |
| **Cash balance adjusted** — "Your cash balance was adjusted": "An admin added/removed ₹X to/from what you owe", then the admin's note | `#cashAdjustment` | `account` |
| **A cash deposit is verified** — "Your deposit was verified", the amount "has been taken off your cash balance" | `admin/riders/deposits.service.ts#verify` | `account` |
| **A cash deposit is rejected** — "Your deposit could not be verified", the reason verbatim | `admin/riders/deposits.service.ts#reject` | `account` |
| **A payout is paid** — "Payout sent", the net amount and the reference if one was typed | `admin/riders/payouts.service.ts#pay` | `account` |
| **A payout is rejected** — "Your payout was rejected", the reason verbatim (the cash deduction is reversed in the same action) | `admin/riders/payouts.service.ts#reject` | `account` |

- **A replay of the same `Idempotency-Key` on deposit verify, payout pay and cash adjustment returns the
  first answer but writes a second audit row and sends the message again** — the audit row and the notice
  come after `IdempotencyService.run`, not inside it. Known, not fixed.
- **A fleet delivery moving an order** is the buyer's ordinary `order` message
  (`rider/delivery-order-reconcile.service.ts` → `OrderNotificationsService#notifyBuyerOfStatus`), so it
  has no row of its own above.
- **Nobody is told** when a rider submits an application, submits a deposit or raises a support ticket, when
  a payout is cut `pending`. (A delivery *offered*, *assigned* or *cancelled* now reaches a rider's phone — §3 — and the app still polls every 5 seconds.) An admin finds
  applications and deposits in the dashboard's queue counts (`attention.ridersUnderReview`,
  `riderDepositsPending`, and `sosOpen`, which need the `analytics` scope) and support tickets in
  `/admin/support` — where a `safety_accident` ticket is a routing tag, not an alert; SOS is the alert.

---

## 3. Push to a rider's phone — preferences do not apply (R6a)

A rider's phone is told about **live work** directly, through `RiderPushService` (FCM HTTP v1), to each device the
rider has registered (`RiderDevice`). It bypasses `NotificationPreference` on purpose: it is an operational alert, not
a message a person opts out of by category — a rider who has switched off "account" email must still learn that a
delivery was assigned to them (**owner decision D22 — confirm or overturn**). It writes **no** inbox row. Without
`FCM_SERVICE_ACCOUNT_FILE` it is a logged `[PUSH STUB …]` and nothing is sent. Every send is `void`, after the
commit, and swallows its own failure; a stale push (an offer already answered or expired, a job no longer that
rider's) is skipped. **A lock screen is a public surface**: only the job number, an id or a time — never an address,
name, phone, amount or code. English only.

| When | To | Code | Notes |
|---|---|---|---|
| **A rider is offered a delivery** — "New delivery offer", `ttl` = seconds left on the offer | the offered rider's devices | `rider/dispatch.service.ts` (`offerNext`) → `rider/rider-push.service.ts#notifyOffer` | Off the flag `RIDER_DISPATCH_ENABLED` like the offer itself |
| **An admin assigns a job to a named rider** — "A delivery was assigned to you" | that rider's devices | `admin/riders/deliveries.service.ts#reassign` → `#notifyAssigned` | The only way work reaches a rider while dispatch is off |
| **An admin cancels a job a rider is carrying** (accepted, at pickup, picked up, at drop) — "Delivery cancelled" | that rider's devices | `admin/riders/deliveries.service.ts#cancel` → `#notifyCancelled` | None for a job nobody holds |

**Not pushed, known:** an admin reassigning a held job *away* from a rider (they lose it silently until the app
refetches); a ringing offer withdrawn by an admin action (the poll clears it).

---

## Rules that hold across all of it

- **A notification never throws into its caller.** Every call site is
  `void`-ed and every method swallows and logs. A paid order must not
  roll back because a message failed.
- **Every path that writes `Order.status` owes the buyer a message** —
  three modules do, and all three go through
  `OrderNotificationsService`, never a bare `notify()`. **The one
  deliberate exception is a return-to-cart** (`OrdersService.returnToCart`):
  the buyer pressed the button, and "your order was cancelled" about what
  they just did is noise. The kitchen is still told.
- **A refusal carries its reason, verbatim** (M22). Moderation and
  taxonomy declines pass the admin's sentence through untouched: it is
  the only thing telling somebody what to change.
- **Category `account`, never `promo`, for anything transactional** —
  see the WhatsApp-block reasoning above.
- **No email is sent to an address we do not have.** A channel with no
  contact detail is skipped with a debug log, not an error.
- **Free text a rider typed is cleaned before it reaches an admin** (`rider/notification-text.ts#plainLabel`). An SOS or a deletion notice goes out from the platform's own sender as plain text on SMS, WhatsApp and the inbox with no escaping (only the email path escapes HTML), so a name reading "X. Call +91… now. Open http://evil.example" would look like an instruction from the platform. It is cut to one line, with no link, no control or direction-override character, at most 40 characters for a name and 300 for a reason. The phone an admin is told to call always comes from the rider's account, never from that text.
- **With no provider key, nothing is sent** and the message is logged
  `[EMAIL STUB]`. That is a supported state, and the admin approve screen
  reads it to say "we could not reach them" rather than claiming success.
