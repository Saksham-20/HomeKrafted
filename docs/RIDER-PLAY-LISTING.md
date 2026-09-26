# Homekrafted Rider — Google Play pack (R6a)

Written 2026-09-26. Scope: the paperwork for listing `in.homekrafted.rider` on Google Play — the store
listing, the Data safety form, the background-location and foreground-service declarations, account
deletion, app access, the content/audience/ads declarations, and the release path. Plan and decisions:
`docs/RIDER-APP.md` §0 D7, §6 (R6), §7, §8, §10 "R6". Launch blockers that are not code:
`docs/LAUNCH-READINESS.md` §0.5.

**This is a working document, not legal advice and not a submission.** Nothing here has been entered
into Play Console, no build has been uploaded, and the rider legal drafts it leans on are still
"requires legal review" (`client/lib/rider-legal/privacy.ts`, `agreement.ts`).

## 0. How to read this

**Every claim about what the app does names the file it comes from.** Every claim about what Google
requires names a URL and the date it was read. Each has one of four statuses (the closing table
lists them all):

| Status | Meaning |
|---|---|
| **verified in code** | read in a file in this checkout (working tree, 2026-09-26) |
| **verified in policy on 2026-09-26** | read on the Google/Firebase/Android page named, fetched that day |
| **UNVERIFIED** | not confirmed — from memory, from a search-result snippet, or a fact only a device, a build or Play Console can show. Do not repeat it as fact |
| **owner decision** | a choice, not a fact; somebody with authority makes it |

**A caveat on the policy quotes.** The fetch tool returns a model's summary of each page, not the raw
HTML. The sentences in quotation marks below are the ones it returned as quotations; they are
consistent with what the pages are known to say, but **re-read each page in Play Console at the time
of submission** — policy text changes and a stale rule costs a rejection. Where a fetched page showed
a date it is given; most showed none. The Data safety page's fetched copy said "Last updated:
December 5, 2023", which is old enough to have been superseded — treat it as a floor, not the current
text.

**Status update — later on 2026-09-26, after this document's findings were acted on.** Sections 4.3, 4.4, 5.2, 5.3, 6
and 10 below describe the app **as it stood when reviewed**. Where they disagree with this block, **this block wins**:

| Finding below | Now |
|---|---|
| §4.3 problem 1 — the foreground prompt precedes the disclosure | **Fixed.** `goOnline()` only reads permissions; the disclosure's Continue asks foreground then background; no location prompt can precede an acceptance on any path (`rider/src/location/service.ts`, `disclosure.ts`, `locationPromptGuard.spec.ts`) |
| §4.3 problem 2 — Permissions "Fix" requests location with no disclosure | **Fixed.** It opens the disclosure; a permanently denied permission gets the Settings path |
| §4.3 problem 3 and §10.3 item 14 — "buyers can see your ETA" | **Removed** from the disclosure (en/hi/pa) and all four OS permission strings. The disclosure now has four sections: what, when, what it is used for, **who sees it** (staff who dispatch and handle safety alerts — not buyers, not kitchens) and that the saved trail is deleted after 30 days |
| §4.3 problems 4–5 — "arrival can be checked" is foreground; SOS and the staff route view not named | The new text names the real uses (deliveries near you, the latest position on SOS, the route of one delivery for our team) |
| §4.4 the video's beat order | Swap beats 2 and 3: the **disclosure now comes first**. The notification dialog appears after the first successful Go online — pre-grant it before filming, or include it |
| §5.2 `SYSTEM_ALERT_WINDOW` / `WRITE_EXTERNAL_STORAGE` | `SYSTEM_ALERT_WINDOW` is now in `blockedPermissions` (a scratch `expo prebuild` changed exactly that one manifest line). **`WRITE_EXTERNAL_STORAGE` is deliberately still there:** `expo-image-picker` requires it to open the camera on Android 9 and below and every proof photo uses the camera (`rider/test/manifestPermissions.spec.ts` reads that source). The AAB's merged manifest is still UNVERIFIED |
| §5.3 nothing asks for the notification permission | It is asked **once**, after the first successful Go online, never blocking it (`rider/src/push/askOnce.ts`) |
| §6 — no web deletion resource | **Built:** `https://homekrafted.in/rider/delete-account` (in the sitemap; **404 on production until the web deploys**). It states no timeline, retention period or identity check. **Still a gap: nothing erases anything** (`deactivate` deletes and anonymises nothing; no runbook) |
| §10.2 items 7, 8, 9, 13 | Fixed as above; the login screen now has a "Read the Privacy Policy" link (it opens the API origin's `/rider/privacy`, so it works only once the web deploys) |
| §10.4 — proof-photo location, "show buyers the status", the push token, consent withdrawal | **Fixed in the privacy draft** (`client/lib/rider-legal/privacy.ts`): the proof-photo location claim removed, the location uses rewritten to what the code does, the push token and Firebase disclosed, withdrawal described honestly (support, no button). Both legal versions are now `2026-09-26.1` |
| §10.4 — the under-review "a couple of days" and the data-export copy | Both reworded (`rider/src/i18n/strings.ts`) |
| **Still open** | Reviewer access without SMS (§7, an owner decision); the scaffold store icon; the developer account and name; the Firebase project; foreground-service behaviour after a reboot or a server-forced offline (needs a device); the battery-optimisation intent; the erasure runbook; the unreviewed Hindi and Punjabi in the disclosure, the under-review screen and the data-export copy |

**Push sentences** in this document reflect `rider/src/push/*` and `server/src/rider/rider-push*.ts` as merged on
2026-09-26. Real FCM, a real phone and Android's dialogs were never exercised.

### 0.1 What stands between this app and an approved listing (ranked)

Full detail in §10. In one place, because the first four are the ones nobody can code around:

1. **Reviewers cannot sign in.** Riders sign in by SMS one-time code only, no SMS provider is wired on
   production, and Google requires reusable credentials that bypass OTP (§7). The obvious fix
   (`OTP_TEST_PHONES`) is one `CLAUDE.md` says never to leave in place for a rider number.
2. **There is no public privacy-policy URL.** `https://homekrafted.in/rider/privacy` and `/rider`
   returned **404** when fetched on 2026-09-26 (`/privacy`, the shopper policy, returned 200). The rider
   pages are built (`client/app/rider/**`) and not deployed. Play needs a live URL.
3. **There is no web page for requesting account deletion**, and nothing behind the in-app request
   actually erases anything (§6).
4. **The store icon is Expo's scaffold artwork** (`rider/assets/icon.png`, read 2026-09-26: a blue
   chevron on a construction grid; the README already says so). Nothing in this file invents a
   replacement.
5. **The in-app background-location disclosure has two policy-shaped holes** (§4.3): the OS
   foreground-location prompt appears *before* the disclosure on the go-online path, and the
   Account → Permissions "Fix" button requests location with no disclosure at all. It also promises
   "buyers can see your ETA", which the product does not do.
6. **The Firebase project and `google-services.json` do not exist** (owner, `docs/RIDER-APP.md` §8 Q9).
   Without them there is no push, and the 30-second video's last beat (an offer arriving while the app
   is in the background) cannot be shown honestly.
7. **The privacy draft does not mention the push token** R6a adds, and two of its sentences are not
   backed by the code (§10.4). Bump the versions when the wording moves.
8. **Personal-account testing rule.** If the developer account is a personal one created after
   2023-11-13, Google requires 12 testers opted in to a closed test for 14 continuous days before
   production. Twelve testers cannot sign in without SMS (§9).

## 1. The app, from the code

Every row is something the rest of this file leans on.

| Fact | Source |
|---|---|
| Name **Homekrafted Rider**, package `in.homekrafted.rider`, version `0.1.0`, scheme `hkrider`, portrait, light UI | `rider/app.json` |
| Android is the only shipped platform (`app.json` also carries an `ios` block; the recruitment page says "Android-only for now") | `rider/app.json`; `client/lib/rider-legal/recruitment.ts` |
| Expo SDK 57 (`expo ~57.0.22`), React Native 0.86.3 | `rider/package.json`; `rider/node_modules/react-native/package.json` |
| `minSdk 24`, **`targetSdk 36`**, `compileSdk 36` — the values the generated Android project takes from React Native's version catalog (`expo-root-project` reads `targetSdk` from it) | `rider/node_modules/react-native/gradle/libs.versions.toml`; `rider/node_modules/expo-modules-autolinking/android/expo-gradle-plugin/.../ExpoRootProjectPlugin.kt`. A search result for Expo's SDK 57 changelog agrees ("compile SDK 36, target SDK 36") — snippet only, not fetched. The **built AAB** has not been inspected: UNVERIFIED |
| Sign-in is **phone number + one-time code only**; no password. A new number becomes a `consumer`, then `POST /rider-enrolment` makes it a `rider` | `rider/app/login.tsx`; `rider/src/api/auth.ts`; `rider/src/api/rider.ts` |
| The app's own requests all go to one host, `https://homekrafted.in/api/v1` (the production profile sets it explicitly), plus `/health/db` on the same origin as a reachability probe. `@react-native-community/netinfo` (12.0.1) may run its own connectivity check to a third-party URL — it carries no user data, and whether it does so in this version on Android is **UNVERIFIED** | `rider/src/platform/env.ts`; `rider/eas.json`; `rider/src/platform/reachability.ts` |
| **No analytics, advertising or crash-reporting SDK.** `reportError` writes to `console.warn`; the server's Sentry is unset | `rider/package.json` (no such dependency); `rider/src/platform/reporter.ts`; `docs/LAUNCH-READINESS.md` §1 |
| Session tokens live in the Android Keystore-backed store; the ping queue, current job id, language, proof state and (R6a) push-registration record live in AsyncStorage | `rider/src/platform/session.ts`; `rider/src/location/queueStore.ts`, `currentJob.ts`; `rider/src/i18n/index.tsx`; `rider/src/push/record.ts` |
| Background location: task `hkr-background-location`, `Accuracy.High`, **every 10 s or 25 m**, foreground service with a notification, `killServiceOnDestroy: false`; batches of ≤ 50 pings to `POST /rider/location`; queue capped at 500 pings, pings older than 10 min dropped on-device | `rider/src/location/service.ts`, `task.ts`, `pingQueue.ts`, `queueStore.ts`, `api/location.ts` |
| Each ping carries lat, lng, accuracy, speed, timestamp and, while on a job, the job id | `rider/src/location/task.ts`; `rider/src/api/types.ts` (`LocationPingBody`) |
| The server keeps pings **30 days**, then deletes them on its own timer | `server/src/rider/location-retention.service.ts` (`PING_RETENTION_DAYS = 30`) |
| Location is also read once, in the foreground, at: going online/offline (`getCurrentFix`), "Arrived" at pickup and drop (`getCurrentFix`), and SOS (`getQuickFix`) | `rider/src/duty/useDuty.ts`; `rider/app/(app)/job/[id].tsx` L133/L150; `rider/src/api/sos.ts` |
| The "Navigate" button hands over to Google Maps (`google.navigation:`), so the app is backgrounded for the ride | `rider/app/(app)/job/[id].tsx` L488–L491 |
| Dispatch ranks online riders by distance from each one's **latest position** to the pickup | `server/src/rider/dispatch.ts` L111 (`lastLat`/`lastLng`) |
| Buyers get delivery status, the rider's **first name** and (until delivered) the delivery code. Kitchens get status, first name and vehicle type. **No position, no ETA, no phone** | `server/src/rider/rider-jobs.mapper.ts` (`mapDeliveryForBuyer`, `mapDeliveryForSeller`) |
| Admins holding the `riders` scope can see the ping trail of one delivery (last 200 points) and receive an SOS with a map link | `server/src/admin/riders/deliveries.service.ts` L220; `server/src/rider/sos.ts` |
| Photos come **only** from the camera (`launchCameraAsync`); there is no gallery picker | `rider/src/components/PhotoTile.tsx` L72; `ProofPhotoButton.tsx` L56; `rider/app.json` (`photosPermission: false`) |
| Ten document kinds a rider can upload; which are required depends on the vehicle | `rider/src/api/types.ts` (`RiderDocumentKind`); `rider/src/onboarding/steps.ts` |
| Fields collected in the ten-step application: name, DOB (18+ enforced), gender (optional), email (optional), home address and pincode, languages, emergency contact (name, relation, phone), vehicle type/number, DL number/expiry, Aadhaar **last 4**, PAN, bank account (holder, number, IFSC) **or** UPI ID, T-shirt size, home zone | `rider/src/api/types.ts` (`RiderApplicationFields`); `rider/src/onboarding/steps.ts`; `rider/src/onboarding/validators.ts` |
| Consents are timestamped per purpose (agreement, privacy, location, background verification); versions come from `GET /rider/legal`, never from the app | `rider/src/api/types.ts` (`RiderConsentState`, `RiderLegal`); `rider/README.md` "R4" |
| In-app privacy/terms links: Account → Legal, and the consent step. **Not** on the login screen | `rider/app/(app)/(tabs)/account.tsx` L138–L142; `rider/app/login.tsx` |
| In-app deletion **request**: Account → Your data → "Delete my account" → confirm → `POST /rider/me/deletion-request`; refused with amounts while cash is owed, a job is in flight, or a payout/deposit is pending; an admin completes it; nothing erases rows | `rider/src/api/dataRights.ts`; `rider/src/i18n/strings.ts` L856–L890; `docs/RIDER-APP.md` §8 item 19 |
| In-app data export (JSON via the share sheet), 3 an hour | `rider/src/api/dataRights.ts` |
| Languages: Hindi on every string (test-enforced); Punjabi on sign-up, home, duty, disclosure, permissions, offers, job and SOS screens (test-enforced) and English fallback elsewhere | `rider/test/i18n.spec.ts`; `rider/src/i18n/strings.ts`. The hi/pa wording is a working translation, unreviewed (`docs/RIDER-APP.md` R4 "Known gaps") |
| Cash ledger, UPI deposit (the app opens a `upi://pay` intent; it processes no payment), earnings and payout history | `rider/src/cash/ledger.ts`; `rider/README.md` |

## 2. Store listing (English)

Limits — app name 30, short description 80, full description 4000 characters — **verified in policy on
2026-09-26** ([Create your store listing](https://support.google.com/googleplay/android-developer/answer/9859152),
[Metadata policy](https://support.google.com/googleplay/android-developer/answer/9898842): "Your app title
must be 30 characters or less"). Counts below are code points, computed 2026-09-26.

### 2.1 Text

| Field | Text | Chars |
|---|---|---|
| **App name** | `Homekrafted Rider` | 17 / 30 |
| **Short description** (recommended) | `Delivery-partner app for Homekrafted orders in the Chandigarh tricity.` | 70 / 80 |
| Short description (alternative) | `Deliver food and gifts from home kitchens around the Chandigarh tricity.` | 72 / 80 |

**Full description** (2,682 / 4,000):

```
Homekrafted Rider is the delivery-partner app for Homekrafted, which brings food from home kitchens and gifts from local makers to buyers around the Chandigarh tricity. Use it to receive delivery offers, collect an order from a kitchen or a maker, and take it to the buyer's door.

You ride as an independent partner, not as an employee. You choose when to go online and whether to accept an offer.

How it works
- Sign in with your mobile number and a one-time code.
- Read and accept the Rider Agreement and the Privacy Policy in the app.
- Fill in your details and photograph your documents with the app's camera. There is no gallery upload.
- A person at Homekrafted reviews your application. If a document needs fixing, the app tells you which one and why.
- Once you are approved, go online. Offers arrive one at a time, showing the pickup and drop areas, the pay, and any cash you would collect. You have a short time to accept or decline.
- At pickup and at drop-off the app asks for a photo taken with your camera. At the door, the buyer reads out a 4-digit delivery code and you type it in.
- If the buyer paid in cash, the amount is recorded on your account and settled with Homekrafted, either by deduction from your payout or by a UPI deposit that you make and enter in the app.
- Your earnings, deductions and payout history are shown in the app.

Location - please read before you install
Homekrafted Rider collects your precise location to offer you nearby deliveries, including when the app is closed or not in use, while you are online or on a delivery. The app shows a notification while it is doing this, and it stops when you go offline. Your location is not shown to buyers or kitchens.

Safety and help
- An SOS button alerts the Homekrafted team and sends your latest position. It does not replace calling the emergency services on 112.
- Raise a support ticket from the app, or call support when a number is shown there.

Your data
- Get a copy of your data, or ask us to delete your account, from Account > Your data in the app.
- The Rider Agreement and Privacy Policy are at homekrafted.in/rider.

Who can apply
- You are 18 or older.
- You have your own bicycle, e-bike, scooter or motorcycle.
- You have an Android phone with a camera and mobile data.
- You have a bank account or UPI ID for payouts, and your PAN and Aadhaar cards to photograph in the app.
- If you ride a scooter or motorcycle: a valid driving licence, the vehicle's registration certificate and insurance papers, and a helmet whenever the law says you must.

The app is in English and Hindi. Punjabi is available for sign-up and the delivery screens.

Questions: info@homekrafted.in
```

**Conditional paragraph** (82 chars) — add after "Your location is not shown…" **only if the build
uploaded to Play ships `google-services.json`** (otherwise offers reach a rider only while the app is
open — `rider/README.md` "Known gap until R6", `rider/src/push/register.ts` header):

```
New offers also arrive as a notification on your phone, even if the app is closed.
```

**Where each sentence comes from, and what was left out on purpose.**

| Sentence | Backed by |
|---|---|
| Independent partner, free to go online/offline and to decline | `client/lib/rider-legal/agreement.ts` §2, §5 |
| The eight "How it works" steps | `client/lib/rider-legal/recruitment.ts` (`work.steps`, `apply.steps`); `agreement.ts` §5, §7; `rider/app/(app)/job/[id].tsx` |
| "A person at Homekrafted reviews your application" | `recruitment.ts` (`apply.steps[3]`); `docs/RIDER-APP.md` §2.1 |
| Location sentence, "stops when you go offline", "not shown to buyers or kitchens" | `rider/src/i18n/strings.ts` (`disclosure.*`, `duty.notification*`); `rider-jobs.mapper.ts` (§1). **If a buyer-facing ETA is ever built, delete the last clause** |
| SOS alerts the team, sends the latest position, does not replace 112 | `agreement.ts` §9; `server/src/rider/sos.ts` (what the alert carries); `rider-sos.service.ts` L165 (the fallback to the newest ping); `rider/README.md` "R4" |
| "Sign in with your mobile number and a one-time code" | `rider/app/login.tsx`. **The word "SMS" is deliberately absent** — no SMS provider is live, and the channel is not this file's promise to make |
| Language sentence | `rider/test/i18n.spec.ts` (§1) |
| `homekrafted.in/rider`, `info@homekrafted.in` | `client/app/rider/page.tsx`; `client/lib/legal.ts` (`supportEmail`, "confirm the mailbox exists" is the file's own note for the grievance one). **The URL 404s until R4 web is deployed** |

**On the location paragraph.** `docs/RIDER-APP.md` §1 states that "the store description must say location is
collected when the app is closed". That sentence is **not** on any Play page fetched for this pack — what Google's
location policy requires is the *in-app* disclosure (§4) — so it is **UNVERIFIED as a Play rule**. The paragraph is
in the description anyway: it is true, and a rider deciding whether to install should read it before installing.

**Not in the listing, deliberately** (`recruitment.ts`'s own rules, `rider-legal.spec.ts`; Play's Metadata
policy, fetched 2026-09-26, prohibits unattributed testimonials, rankings ("#1", "Best of Play"),
price/promotion claims and Google-program words such as "New"): no earnings figure or "earn ₹…", no
"guaranteed" anything, no "zero commission", no payout day, **no approval time** (see §10.5 — the app
itself says "a couple of days"), no insurance claim (`agreement.ts` §9 says the agreement includes none),
nothing "verified" that a person does not verify, no store-rating language, no "SMS", no emoji.

### 2.2 Hindi and Punjabi

**TODO (native reviewer) — short and full descriptions, Hindi and Punjabi.** Not written here: the app's
own hi/pa strings are working translations nobody has reviewed (`docs/RIDER-APP.md` R4 "Known gaps"),
and a wrong sentence on a store page about location and money is worse than none. Recommendation: submit
**English only** first; Play shows the default language to everyone, and a localised listing can be added
in any release.

For the reviewer's consistency, terms the app already uses (from `rider/src/i18n/strings.ts`; still
unreviewed):

| English | Hindi | Punjabi |
|---|---|---|
| Go online | ऑनलाइन जाएं | ਆਨਲਾਈਨ ਜਾਓ |
| Rider Agreement | राइडर समझौता | ਰਾਈਡਰ ਸਮਝੌਤਾ |
| Privacy Policy | गोपनीयता नीति | ਪਰਦੇਦਾਰੀ ਨੀਤੀ |
| Using your location | आपकी लोकेशन का उपयोग | ਤੁਹਾਡੇ ਟਿਕਾਣੇ ਦੀ ਵਰਤੋਂ |
| It stops the moment you go offline. | आपके ऑफ़लाइन होते ही यह बंद हो जाता है। | ਤੁਹਾਡੇ ਆਫਲਾਈਨ ਹੁੰਦੇ ਹੀ ਇਹ ਬੰਦ ਹੋ ਜਾਂਦਾ ਹੈ। |

(The last row is `disclosure.stops`; the reviewer should check every row against
`rider/src/i18n/strings.ts`, not against this table.)

### 2.3 Graphics, contact details, category

| Item | State |
|---|---|
| **App icon** (Play asks for a 512 × 512 PNG — size from memory, **UNVERIFIED**; the fetched listing page did not include it) | **Missing.** `rider/assets/icon.png` and the three `android-icon-*.png` are Expo's scaffold (`rider/README.md` "Known gaps" 3; icon viewed 2026-09-26). The login screen also draws `icon.png`. **Owner supplies the brand mark**; nothing is drawn here |
| Feature graphic (1024 × 500 — **UNVERIFIED**, from memory) | Missing; owner supplies |
| Phone screenshots (2–8, dimension rules — **UNVERIFIED**, from memory) | None yet. Capture from a real build with **fictional** data. Suggested set, all real screens: login, consents, documents step (shows the "Cover the first 8 digits of your Aadhaar number" line), Home offline, the disclosure, Home online, an offer, the job stepper, Account → Your data. **Skip Earnings and Cash** or shoot them empty — a screenshot with rupee figures reads as an earnings claim. No real rider, buyer or address on screen |
| Promo video | None; optional |
| Contact email (required by Play — **UNVERIFIED**) | `info@homekrafted.in` (`client/lib/legal.ts`) — owner confirms the mailbox |
| Website | `https://homekrafted.in/rider` — **404 today** |
| **Privacy policy URL** | `https://homekrafted.in/rider/privacy` — **404 today**. Play's User Data policy (fetched 2026-09-26): must be "available on an active, publicly accessible and non-geofenced URL (no PDFs) and is non-editable", and must also be linked or reproduced inside the app (it is: §1) |
| Developer name | Public. The operator per `client/lib/legal.ts` is **Tics Foodworks Pvt. Ltd.** (brand: Homekrafted); the registered address in that file is still `TO BE FILLED`. **Owner decision** |
| Category | **Owner decision.** Chosen from Play's fixed list, which was not fetched |
| Target audience | 18+, see §8 |
| Marketing that appeals to children | Avoid it — Play (fetched 2026-09-26, Target audience page) rejects an 18+ listing carrying "youthful animation or young characters" |

## 3. Data safety form

Play (fetched 2026-09-26, [Data safety help](https://support.google.com/googleplay/android-developer/answer/10787469))
defines **collect** as "transmitting data from your app off a user's device" — including data collected
by SDKs — and **share** as transferring user data "to a third party". Not counted as sharing: transfer to a
**service provider** ("an entity that processes user data on behalf of the developer and based on the
developer's instructions"), transfer "for specific legal purposes, such as in response to a legal obligation
or government requests", user-initiated transfers, and fully anonymised data. Not counted as collection:
on-device-only processing, end-to-end encrypted data, and **ephemeral** processing. **Required** =
"users can't turn off this data collection"; **Optional** = "users can choose whether this data is
collected". The form must "remain accurate and complete at all times"; a discrepancy can mean "blocked
updates or removal". The privacy policy must "align" with it (User Data policy, fetched the same day).

### 3.1 Answers, row by row

"Shared" is **No** on every row unless stated, on the service-provider and legal-purpose exemptions above;
whether those exemptions cover each recipient is **owner decision (counsel)** — see F5 and F6 below the
table. "Encrypted in transit" is **Yes** for all of them (§3.2). "Deletion" — see §6: a request path exists
in the app, no web URL does.

| Play category → type | What the app sends, and from where | Collected | Required / optional | Ephemeral | Purposes | Basis in code |
|---|---|---|---|---|---|---|
| **Location → Precise location** | Pings (lat, lng, accuracy, speed, time, job id) every 10 s / 25 m **while online**, including in the background; one-off fixes at go online/offline, "Arrived", SOS | Yes | **Required** (the app cannot go online without it — `duty.foregroundDenied`). "Optional" is defensible too, since the rider chooses when to go online; Google's own wording does not settle it — **owner decision** | **No** (kept 30 days server-side; queued on-device) | App functionality; Fraud prevention, security and compliance (arrival check, "do not fake your location", SOS) | `location/service.ts`, `task.ts`; `useDuty.ts`; `job/[id].tsx`; `retention` service |
| Location → Approximate location | The manifest asks for `ACCESS_COARSE_LOCATION` as well as fine, but the app requests `High` accuracy. Declaring Precise covers what is sent; also ticking Approximate avoids a manifest-vs-form mismatch. **UNVERIFIED** whether Play expects both | — | — | — | — | `rider/app.json` |
| **Personal info → Name** | Full name "as on Aadhaar"; the emergency contact's name; the account name given at sign-up | Yes | Required | No | App functionality; Account management; Fraud prevention, security and compliance | `personal.fullName`; `RiderApplicationFields` |
| Personal info → **Email address** | Optional application field | Yes | **Optional** | No | Account management; App functionality | `RiderApplicationFields.email`; `docs/RIDER-APP.md` §2.1 ("email (optional)"); `steps.ts` `personalComplete` does not require it |
| Personal info → **Phone number** | Sign-in number; the emergency contact's number | Yes | Required | No | Account management; App functionality; Fraud prevention (OTP) | `login.tsx`; `emergencyPhone` |
| Personal info → **Address** | Home address lines, city, pincode | Yes | Required | No | App functionality; Fraud prevention, security and compliance | `homeLine1`…`homePincode`; `steps.ts` `personalComplete` |
| Personal info → **User IDs** | Account / rider id, job numbers | Yes | Required | No | App functionality; Account management | `session.ts` |
| Personal info → **Other info** | DOB; gender (optional); languages spoken; emergency contact's relation; vehicle number; driving-licence number and expiry; **Aadhaar last 4 digits**; **PAN**; T-shirt size; home zone. Google's fetched list has no separate sub-type for government ID numbers ("Other info": "any other personal information such as date of birth, gender identity…"); mapping them here is **UNVERIFIED** | Yes | Required (gender optional) | No | App functionality; Account management; Fraud prevention, security and compliance (identity checks; the government gig-worker registry — `agreement.ts` §13) | `RiderApplicationFields`; `steps.ts` `identityComplete` |
| **Financial info → User payment info** | Bank account holder, account number, IFSC **or** a UPI ID, for payouts. (The fetched excerpt named the sub-type but not its definition — **UNVERIFIED**; the other candidate is "Other financial info") | Yes | Required (one of the two) | No | App functionality; Account management | `bank.*`; `steps.ts` `bankComplete` |
| Financial info → **Other financial info** | Cash deposit amounts and the 12-digit UPI reference the rider types; the rider's cash-in-hand ledger, earnings and payouts are *server-generated* and shown, not collected from the phone | Yes | Required for the cash features | No | App functionality; Fraud prevention, security and compliance | `api/cash.ts`; `CreateDepositRequest` (`utr`) |
| **Photos and videos → Photos** | Selfie; Aadhaar front and back; PAN; driving licence front and back; vehicle registration; vehicle insurance; vehicle photo with plate; cancelled cheque/passbook; pickup, drop and failed-attempt proof photos. **Camera only.** No video, no audio | Yes | Required for onboarding/proof | No | App functionality; Fraud prevention, security and compliance | `documents.ts`; `jobPhotos.ts`; `PhotoTile.tsx` |
| **Messages → Other in-app messages** | Support ticket subject, category, text and replies; the optional (≤ 500 chars) reason on a deletion request; an SOS | Yes | Optional (rider chooses to write) | No | App functionality | `api/support.ts`; `dataRights.ts` |
| **App activity → Other actions** | Offers accepted/declined, job status steps, delivery-code attempts, duty on/off times, consent timestamps. Play has no obvious slot for "the work record"; this is the closest. **UNVERIFIED** mapping | Yes | Required | No | App functionality; Fraud prevention, security and compliance | `api/jobs.ts`, `offers.ts`, `duty.ts` |
| **Device or other IDs** *(R6a, only in a build that ships `google-services.json`)* | The **FCM registration token** the app PUTs to `/rider/me/device` (stored server-side in `RiderDevice`, never returned by an API), and the **Firebase installation ID** the FCM SDK creates. Google's own example for this type is "Firebase installation ID" | Yes | The token: **Optional** (only sent if the rider granted notifications). The installation ID is created by the SDK: Google's Firebase page calls it "collected automatically" | No | App functionality | `CONTRACT.md` decision 6–7; `rider/src/push/register.ts`; Firebase page, read 2026-09-26 (below) |
| **App info and performance** *(same build condition)* | FCM "collects the app's version" and a "Firebase user agent" (OS version, SDK versions, device metadata) — Firebase files this under "Application info and performance"; the sub-type to tick is **UNVERIFIED** | Yes (by the SDK) | Required (automatic) | No | App functionality; Analytics (Firebase's own listed purpose — platform/version adoption; tick per the Console's guidance — **UNVERIFIED**) | [Firebase → Google Play data disclosure](https://firebase.google.com/docs/android/play-data-disclosure), page footer "Last Updated: 2026-09-24 UTC", read 2026-09-26 |
| App info and performance → Crash logs / Diagnostics | **Not collected by the app.** No crash SDK; `reportError` logs to the console. Server request logs (IP, user agent) exist and `privacy.ts` §2 mentions "your IP address, the app version and the type of phone"; whether Play expects them declared, and under which type, is **UNVERIFIED** | — | — | — | — | `rider/package.json`; `reporter.ts`; `privacy.ts` §2 |

**Not collected** — evidence: contacts, calendar, files and docs, health/fitness, web browsing, SMS/MMS,
call logs, audio, video, installed apps. No such permission is requested (`rider/app.json` lists only
location, foreground-service, camera, notifications and wake-lock; the generated manifest adds only
`INTERNET`, `VIBRATE`, `MODIFY_AUDIO_SETTINGS`, `RECEIVE_BOOT_COMPLETED`, `SYSTEM_ALERT_WINDOW` and a
`WRITE_EXTERNAL_STORAGE` capped at API 32 — `rider/android/app/src/main/AndroidManifest.xml`, a
gitignored prebuild output read 2026-09-26; the **release** manifest is UNVERIFIED until the AAB is
dumped), `blockedPermissions` removes `READ_MEDIA_IMAGES`, `READ_EXTERNAL_STORAGE` and `RECORD_AUDIO`,
and `privacy.ts` §2 makes the same statement ("call logs, contacts, text messages, audio recordings or
your photo gallery"). The export is a share-sheet string, not a file. The rider's own **advertising ID**
is not used (§8).

**Data the app *shows* but does not collect from the rider:** the buyer's first name, address and phone and
the kitchen's address and phone, for a job the rider holds in the right window (`mapActiveJobForRider`).
That is other people's data handled by the app; the agreement (§5) tells riders to use it only for that
delivery. Whether Play's form has a place for it is UNVERIFIED (the fetched page addresses the *user's*
data).

### 3.2 Security practices, and facts the code cannot show

| Question | Answer | Basis |
|---|---|---|
| Encrypted in transit | **Yes** | Production profile sets `https://homekrafted.in/api/v1` (`eas.json`); `env.ts` defaults to it; no `usesCleartextTraffic` in the generated manifest. Play requires personal and sensitive data to be sent "using modern cryptography (for example, over HTTPS)" (User Data policy, fetched 2026-09-26) |
| Users can request deletion | **Yes** (in-app request) — web URL missing, §6 | `dataRights.ts` |
| Independent security review | **No** | none exists |
| Follows the Families policy | **No** — 18+ only | §8 |

**Facts that would change an answer and that no file here can show:**

- **F1. Encryption at rest** (Postgres, the KYC directory, uploads). The fetched Data safety page asks only
  about encryption *in transit*. Nothing here claims at-rest encryption and `privacy.ts` §9 does not either
  ("stored in private storage that is not served on the public internet" is a statement about the nginx
  layout, `RIDER_KYC_DIR`, not about encryption). **Keep it that way**; do not add "encrypted at rest" to a
  form, policy or listing without evidence from the host — UNVERIFIED.
- **F2. TLS on the box** (certificate, protocol versions) is nginx, outside the repo. `CLAUDE.md` says
  Let's Encrypt; the app cannot prove it.
- **F3. Whether anything else copies the data** (backups, exports, staff downloads). Off-box backups are
  not set up (`docs/LAUNCH-READINESS.md` §1), so a claim about backup handling would be invented.
- **F4. Retention.** Only the location trail has a deletion job. KYC photos, proof photos (served from
  `/uploads/` with no login — `docs/RIDER-APP.md` §8 item 18) and account rows are kept; nothing purges
  them and no erasure tooling exists (§8 items 18–19). The form's deletion answer and any retention wording
  must not outrun that.
- **F5. Recipients as processors.** The VPS host, the SMS provider (OTP), and the SMS/WhatsApp/email channels
  an SOS uses (rider name, phone and a position link — `server/src/rider/sos.ts`) all receive rider data.
  "Service provider" treatment is the standard reading; **counsel** confirms it, particularly for WhatsApp
  (Meta). Provider contracts were not seen.
- **F6. The government gig-worker registry.** A CSV an operator uploads by hand, on a legal duty
  (`docs/RIDER-APP.md` §10 R4; `agreement.ts` §13). Play exempts transfers "for specific legal purposes";
  whether that covers a periodic upload is **counsel's** call. Its column set is itself unverified.
- **F7. Firebase rows** apply only if the shipped AAB contains `google-services.json`. If it does not, the
  SDK is still in the binary (`expo-notifications`' manifest registers `ExpoFirebaseMessagingService`) but
  Firebase is not initialised; confirm with a network capture before deleting the two rows.
- **F8. Emergency contact.** The rider supplies a *third party's* name and phone. Nobody asked that person.
  A DPDP question for counsel, not for this form.

## 4. Background-location declaration

Policy read on 2026-09-26: [Use of location permissions](https://support.google.com/googleplay/android-developer/answer/9799150).

### 4.1 What Google requires (fetched text)

- **Core function.** "Your app should only request access to the location in the background if it's required
  for the core functionality of the app." It "may only be used when it provides a significant benefit to
  users"; "significant user benefits include physical safety, perceived safety, and health/fitness";
  "minimal user benefits may include ads or offerings, analytics, personalization, entertainment, and
  convenience"; "you should never request location permissions … for the sole purpose of advertising or
  analytics".
- **Prominent in-app disclosure** — "must describe the data being accessed or collected" and "explain how the
  data will be used and/or shared"; "include the term 'location'"; indicate background use with one of
  **'background' / 'when the app is closed' / 'always in use' / 'when the app is not in use'**; "list all of
  the app features that use location in the background"; "must be displayed in the normal usage of the app and
  not require the user to navigate into a menu or settings"; "cannot only be placed in a privacy policy or
  terms of service"; "cannot be included with other Disclosures unrelated to personal or sensitive data
  collection"; needs no "accept" button because the runtime prompt follows; and "**must appear before an
  app's location runtime permission**". Suggested shape: "[This app] collects location data to enable
  [features] even when the app is closed or not in use."
- **Declaration form** — Play Console → App content → Sensitive app permissions → Location. "Tell us about
  **one** location-based feature only … The inclusion of multiple features will result in an app's
  rejection." **Video**: "aim for a video duration of 30 seconds or less"; YouTube preferred, a Drive MP4
  accepted; it "must demonstrate the declared feature … while the app is not in use", show "the feature
  being activated from the background", "the prominent in-app disclosure dialog" and the "runtime prompt",
  and "reflect your app's behavior on an Android device".
- **Foreground service** (same page): use "must be initiated as a continuation of an in-app, user-initiated
  action" and "terminated immediately after the application completes the intended use case".

### 4.2 The declaration (proposed text)

**Feature (one).** *Live position while a delivery partner is online, so the next delivery offer goes to a
rider who is actually near the pickup.*

**Justification.**

> Homekrafted Rider is used by delivery partners who carry food and gifts from home kitchens to buyers.
> A rider goes online with an explicit tap. From then until they go offline the app runs a foreground
> service, shown by a persistent notification ("You're online"), that reports the phone's position every
> 10 seconds or 25 metres. It has to keep running when the app is not on screen, because the rider's
> normal workflow leaves it there: the job screen's Navigate button hands over to Google Maps, and riders
> lock the screen or use other apps while they wait. The next delivery offer is ranked by the distance
> between each online rider's latest position and the pickup; if the position freezes when the app leaves
> the screen, offers go to riders who have already moved on, and the team cannot follow a delivery that goes
> wrong (the recorded trail of a delivery is what staff can see). The location is not used for advertising,
> and the stored trail is deleted after 30 days.

Every clause is backed: foreground service and cadence (`service.ts`), Navigate hand-off (`job/[id].tsx`),
ranking by latest position (`dispatch.ts`), staff view of one delivery's trail
(`server/src/admin/riders/deliveries.service.ts` L220), 30 days (`location-retention.service.ts`). SOS is
deliberately **not** in the justification: an SOS is pressed in the app and takes a foreground fix, falling
back to the newest ping under fifteen minutes old only when that fails (`server/src/rider/rider-sos.service.ts`
L165, `rider/src/api/sos.ts`), so it leans on the background trail only at the margin. **Two cautions:**

- *"Not used for analytics"* is true **today** only. R7 writes a res-9 demand-bucket `cell` on every ping and
  "nothing reads it" (`docs/RIDER-APP.md` R7 as built). The day a heatmap or surge reads it, this paragraph,
  the disclosure and the Data safety purposes (add **Analytics**) all change, and analytics alone is not a
  core purpose under Google's text above.
- *Push is what makes the feature complete.* Before R6a an offer is only fetched while the app is on screen
  (`rider/README.md` "Known gap until R6"), which weakens "the rider is offered work while the app is in the
  background". R6a's FCM ring closes that; the declaration is best submitted with it.

The disclosure and the Data safety form list further uses of the same data (SOS position, a team member
following a delivery's route). The form takes one feature; the disclosure must list all of them. Google's
text asks for both, so this is stated rather than hidden — how the reviewer reconciles them is UNVERIFIED.

### 4.3 The in-app disclosure, checked against `rider/app/(app)/disclosure.tsx`

The screen is full-screen, opened by `router.push("/disclosure")` when the rider taps **Go online** and
background permission is missing (`rider/app/(app)/(tabs)/index.tsx` L158–L160; `useDuty.ts`). It shows a
title, three labelled sections, one line, and two buttons. Text today (English, `strings.ts` L378–L407):

> **Using your location**
> **What we collect** — Your precise location, including while the app is in the background or your screen is off.
> **When** — Only while you're online, or on a delivery. Never while you're offline.
> **Why** — So nearby orders can find you, arrival at a kitchen or a door can be checked, buyers can see your ETA, and we can help if something goes wrong.
> It stops the moment you go offline.
> [Continue] [Not now]

| Google's element | On screen today | Status |
|---|---|---|
| Describes the data | "Your precise location…" | met |
| Includes "location" | yes | met |
| Names background use with an allowed phrase | "in the background" | met |
| Lists all features that use location in the background | "nearby orders can find you", "arrival … can be checked", "buyers can see your ETA", "we can help" | **partly** — see below |
| Says how it is used **and/or shared** | how: yes; who sees it: silent | **partial** |
| In normal use, not via a menu | opened by the Go-online tap | met on that path; **not met** on the Permissions path |
| Not only in a privacy policy | separate screen | met |
| Not bundled with unrelated disclosures | location only | met |
| **Before the location runtime prompt** | before the **background** prompt only | **gap** |

**The problems, each one a reviewer can reproduce:**

1. **Order.** `useDuty.goOnline()` asks for **foreground** location first
   (`requestForegroundPermission()`, `useDuty.ts` L144–L148) and only then returns `needs_disclosure` for the
   background step. A fresh install therefore shows the OS "Allow … access this device's location?" dialog
   before any explanation. Google's line is that a prominent disclosure "must appear before an app's location
   runtime permission"; whether that binds the *foreground* prompt as tightly is not something the fetched text
   settles — **UNVERIFIED — treat as a risk and show the disclosure first.**
2. **A second entry with no disclosure.** Account → App permissions → "Location — always" → **Fix** calls
   `requestForegroundPermission()` then `requestBackgroundPermission()` with no disclosure
   (`rider/app/(app)/permissions.tsx` L46–L50). This is a normal-usage path to the runtime prompt without the
   disclosure. **Against the text Google returned, this reads as a violation** ("must appear before an app's
   location runtime permission"; "must be displayed in the normal usage of the app").
3. **A feature that does not exist.** "buyers can see your ETA" — no buyer surface shows an ETA or a rider
   position (`mapDeliveryForBuyer` returns status, first name and the code; a repo-wide search for an ETA
   feature found none). The same claim is in the iOS `NSLocation…` strings and the `expo-location` plugin
   strings in `app.json`. Claiming a use that is not made misinforms the rider; remove it or build it.
4. **A feature that uses no background location.** "arrival … can be checked": the arrival check sends a
   one-off foreground fix at the "Arrived" tap (`job/[id].tsx` L133/L150), not the background trail. It is a
   real use of location, just not a *background* one.
5. **Not named although real:** SOS uses the newest ping when no fresh fix arrives; a team member can see the
   trail of one delivery (§1). Neither is on the screen.

**Proposed replacement text** (English; for the owner or the app agent to adopt — this file changes nothing).
Every clause is backed; any change needs hi and pa updated (`i18n.spec.ts` requires pa on `disclosure.*`) and a
native review of both:

> **Using your location**
> Homekrafted Rider collects your precise location **in the background — when the app is closed or your
> screen is off —** while you are online or on a delivery. It never collects it while you are offline.
> **What it is used for:** to offer you deliveries near where you are; to send your latest position if you press
> SOS; and so our team can see the route of a delivery if something goes wrong.
> **Who sees it:** Homekrafted staff who dispatch orders and handle safety alerts. It is not shown to buyers or
> kitchens. Location points are deleted after 30 days.
> It stops the moment you go offline.

Route both entries (Go online, and Account → App permissions → Fix) through this screen, and show it before the
first location prompt of either kind.

### 4.4 The 30-second video (shot list)

Recording conditions: a real **Android 11+** device (the "all the time" choice is a system Settings page from
Android 11, and the video must "reflect your app's behavior on an Android device"); the same build that is being
submitted; an approved rider in a zone; fictional job data; no real phone number, OTP or personal data visible;
**notification permission already granted** (nothing in the normal flow asks for it — see §5.3); the server the
build points to has `RIDER_DISPATCH_ENABLED=true` and FCM configured; an operator ready to create a delivery
for that rider (`POST /admin/deliveries`, `docs/RIDER-APP.md` §10). No voice-over is needed; on-screen captions in
plain type are fine. Upload as an unlisted YouTube video, or a Drive MP4.

The sequence below is the app **as it behaves today** (foreground prompt first). If the order fix in §4.3 is made,
swap beats 2 and 3.

| Time | Screen | Action | What it proves |
|---|---|---|---|
| 0:00–0:03 | Home, "You're offline" (`home.offlineStatus`) | Tap **Go online** | the feature starts from an explicit user action |
| 0:03–0:07 | OS dialog "Allow Homekrafted Rider to access this device's location?" | Choose "While using the app" | the runtime prompt (foreground) |
| 0:07–0:15 | Full-screen **Using your location** | Hold on the text for at least 6 s; tap **Continue** | the prominent in-app disclosure |
| 0:15–0:19 | Android's app-location settings page | Select **Allow all the time** | the background runtime permission |
| 0:19–0:22 | Home | Tap **Go online** again; "You're online — Waiting for a nearby order." (`home.onlineStatus`, `home.onlineHint`) | the feature is active |
| 0:22–0:25 | Press Home (or lock the phone), pull the notification shade | Shade shows **You're online — Homekrafted Rider is using your location to send you nearby orders.** (`duty.notification*`) | running with the app not in use; the visible foreground-service notification |
| 0:25–0:30 | Lock screen / another app | A heads-up **New delivery offer** arrives (R6a); tap it; the **New delivery** screen opens with Accept / Decline (`offers.newOrder`) | the benefit — a nearby offer reaches a rider whose app is in the background |

**Do not record beat 7 without working push.** Without FCM the app cannot show an offer while it is in the
background (`rider/README.md`); staging it any other way would misrepresent the app, and Google's text says
the video must show the declared feature "activated from the background".

## 5. Foreground service, notifications, camera, blocked permissions

### 5.1 Foreground service — location

Policy (fetched 2026-09-26, [Foreground service and full-screen intent requirements](https://support.google.com/googleplay/android-developer/answer/13392821)):
apps targeting Android 14+ declare each foreground-service type in Play Console (App content); the form asks for
"a description of the app functionality that is using each foreground service type", "the user impact if the task
is deferred … and/or interrupted", "a link to a video demonstrating each foreground service feature", and a use
case chosen from a **pre-set list** (the list is visible only in Console — its entries are **UNVERIFIED** here).
The `location` type needs `FOREGROUND_SERVICE_LOCATION` plus a granted fine/coarse location permission.

| Field | Answer | Source |
|---|---|---|
| Type / permission | `location`; `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_LOCATION` declared. The service `LocationTaskService` carries `foregroundServiceType="location"`, but that element is merged only at Gradle time, not at prebuild — confirm it in the built AAB | `rider/app.json`; `rider/node_modules/expo-location/android/src/main/AndroidManifest.xml`; `rider/README.md` "Known gaps" 4 |
| Feature | Live position while the rider is online (§4.2) | `service.ts` |
| Started by | the rider's **Go online** tap (`startBackgroundLocation` after the fix and permissions); restarted silently only if the OS killed it while the server still says the rider is online | `useDuty.ts` L127–L138, L169 |
| Ends | **Go offline** (`stopBackgroundLocation`); when the server says the rider is not on duty (suspended, deletion requested, deactivated) on the next foreground read, every 60 s while Home is open; on a cold start on the status screen | `useDuty.ts` L97, L188–L199; `duty/onDuty.ts`; `duty/useStopStrayTracking.ts`; `rider/README.md` "R4" |
| Notification shown | "You're online" / "Homekrafted Rider is using your location to send you nearby orders." | `strings.ts` (`duty.notification*`) |
| User impact if deferred or interrupted | Offers would be ranked on a stale position and would reach riders who have moved; a rider mid-delivery could not be found for an SOS. The app restarts the service if the OS ends it (`useDuty.ts`), and asks for battery-optimisation exemption (see below) | §4.2 |
| Video | the §4.4 video, beats 5–6 | — |

**Two behaviours a reviewer might read as "not terminated immediately", both UNVERIFIED on a device:**
(a) `killServiceOnDestroy: false` keeps tracking after the app is swiped away, and if an admin suspends or
deactivates a rider **while the app is closed** the phone keeps tracking until the app is next opened
(`useStopStrayTracking` header comment states this); (b) `expo-task-manager` registers a boot receiver
(`node_modules/expo-task-manager/android/src/main/AndroidManifest.xml`) — whether the location task and its
notification resume after a **reboot** with no tap is not something the code shows. **Test on a device:** go
online, reboot, and see whether "You're online" reappears before the app is opened. If it does, that sits
badly with "initiated as a continuation of an in-app, user-initiated action".

**Battery-optimisation exemption.** `permissions/health.ts` fires
`ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`. The Android documentation (fetched 2026-09-26,
[Doze and App Standby](https://developer.android.com/training/monitoring-device-state/doze-standby)) says Play
"prohibit[s] apps from requesting direct exemption … unless the core function of the app is adversely
affected", lists messaging-over-FCM, VoIP, safety, task-automation and companion apps as acceptable cases and
does not list delivery/dispatch, and says the direct-request intent is "restricted to apps with acceptable use
cases" and needs the `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` permission. `app.json` does **not** declare that
permission (also absent from the generated manifest), so the direct intent may not work on a device
(UNVERIFIED), and the code's `catch` falls back to `ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS`, the general
list, which the same page calls available to most apps. **Do not add the permission** without a Play
justification; keep the fallback.

### 5.2 Permission table

| Permission | Why the app has it | Source | Play declaration? |
|---|---|---|---|
| `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` | going online, arrival check, SOS, the trail | `app.json`; `service.ts` | runtime prompt |
| `ACCESS_BACKGROUND_LOCATION` | the trail while the app is not in use | `app.json`; `task.ts` | **yes** — §4 |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION` | the "You're online" service | `app.json` | **yes** — §5.1 |
| `CAMERA` | document and proof photos, taken in the app | `PhotoTile.tsx`, `ProofPhotoButton.tsx` | no (not on Play's declaration list — [Permissions policy](https://support.google.com/googleplay/android-developer/answer/9888170), fetched 2026-09-26) |
| `POST_NOTIFICATIONS` | the foreground-service notification and, in R6a, offer/assignment/cancellation pushes | `app.json`; `permissions/health.ts` | no (same page) — §5.3 |
| `WAKE_LOCK` | Listed in the R5a brief (`docs/RIDER-APP.md` R5a) with no stated reason; `useKeepAwake` runs on the job screen. **Which library actually needs it is UNVERIFIED** — if none does, drop it | `job/[id].tsx` L52; `app.json` | no |
| `INTERNET`, `VIBRATE`, `MODIFY_AUDIO_SETTINGS`, `RECEIVE_BOOT_COMPLETED` | network, ring vibration, ring audio, `expo-notifications`/`expo-task-manager` receivers — added by libraries | generated manifest; library manifests (read above) | no |
| `SYSTEM_ALERT_WINDOW` | **none** — Expo's prebuild template adds it | generated manifest | not on the declaration list (fetched); still a special permission Google steers users to Settings for. **Consider adding to `blockedPermissions`** — owner/app decision, and confirm in the release AAB |
| `WRITE_EXTERNAL_STORAGE` (`maxSdkVersion 32`) | from `expo-image-picker`'s library manifest; unused | generated manifest | no; harmless on API 33+, shows in the permission list for older devices. Could be blocked |
| **Blocked:** `READ_MEDIA_IMAGES`, `READ_EXTERNAL_STORAGE`, `RECORD_AUDIO` | Proofs are camera-only (D15, "a gallery pick is not proof of anything") and nothing records audio; `microphonePermission: false` on both `expo-image-picker` and `expo-audio`. Play (fetched): apps targeting Android 13+ "may only request the `READ_MEDIA_IMAGES` and `READ_MEDIA_VIDEO` permissions if system pickers … are not sufficient" — this app has no picker at all | `app.json`; `docs/RIDER-APP.md` D15; generated manifest shows all three with `tools:node="remove"` | — |

### 5.3 Notifications (`POST_NOTIFICATIONS`)

- **Today** the permission covers the foreground-service notification and the rider's own status read.
- **R6a** adds offer/assignment/cancellation pushes on a channel `offers`; push text carries no address, name, phone,
  amount or code (`CONTRACT.md` decision 5).
- **Nothing in the normal flow asks for it.** The only prompt is Account → **Check app permissions** →
  Notifications → Fix (`permissions.tsx` L52–L59; `rider/src/push/register.ts` header: "It never asks for the
  permission"). On Android 13+ a rider who never opens that screen gets no offer notification at all, and the
  reviewer will not either. Ask in context (for example on the first **Go online**) — app decision.

### 5.4 Camera

Used only by `expo-image-picker`'s `launchCameraAsync({ quality: 0.8 })` for the ten document kinds and the
pickup, drop and failed-attempt proof photos. No gallery permission, no microphone (`app.json`). The Aadhaar
tile tells the rider to cover the first eight digits before shooting; the server keeps the image as taken
(`docs/RIDER-APP.md` D12, §8 item 20 — this is still open and counsel decides whether the image is collected).

## 6. Account deletion

Policy (fetched 2026-09-26, [Account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111);
[User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311)): an app that lets users
create an account must offer an **in-app path** ("intuitive … prominent, for example within the account settings")
**and** "a web link resource where users can request app account deletion and associated data deletion". The link
must be "functional", "relevant in scope … prominently featured and easily discoverable", and reference "the app or
developer name (that is, as it appears on your store listing)". It **need not be a dedicated page** — "a customer
service email or a form" is acceptable — and a request-only flow that completes later is acceptable; prerequisites
(cancelling a subscription, and so on) "must be clearly outlined". The URL is entered in the Data safety form,
App content page. Retained data must be disclosed in the privacy policy. "Temporary account deactivation,
disabling, or 'freezing' the app account does not qualify as account deletion".

| | State |
|---|---|
| **In-app path** | **Exists.** Account → Your data → **Delete my account** → confirm → `POST /rider/me/deletion-request` (`rider/src/api/dataRights.ts`; `strings.ts` `data.delete*`). It states the prerequisites (cash owed, delivery in progress, payout or deposit waiting), that the rider goes offline at once, that an admin completes it and that some records are kept |
| **Web resource** | **Does not exist. This is a gap.** There is no `/rider/delete-account` (or any dedicated) page (`client/app/rider/` holds `page.tsx`, `privacy/`, `terms/` only). `/rider/privacy` §7 tells a rider to "use support in the app or write to {{supportEmail}}", but it is a twelve-section policy with the request buried in a list and it **404s today**. The shopper `/privacy` is not the rider's. Do **not** point the Data safety field at a stand-in without an owner decision |
| **What actually happens** | **Nothing erases anything.** `deactivate` "deletes and anonymises nothing" (`docs/RIDER-APP.md` R4); "No erasure tooling exists" (§8 item 19); the erasure procedure is an open row in `docs/LAUNCH-READINESS.md` §0.5. A "deactivation" is exactly what Google says does not count. The in-app button and the privacy text both promise a person will erase what the law does not require kept — a promise no runbook yet executes |

**What the web page has to carry** (page not built; all of it is already stated in `agreement.ts` §12 and
`privacy.ts` §7 — nothing new is invented):

1. The app name **Homekrafted Rider** and the developer name exactly as on the store listing, at the top.
2. How to request it **in the app** (the path above), and how to request it **without** the app (a rider with a lost
   phone cannot use the app): write to `info@homekrafted.in`. **TODO (owner):** how the person is identified — an
   erasure email is an account-takeover route.
3. The prerequisites, as the server states them: cash owed, a delivery in progress, a payout or a cash deposit
   still being processed.
4. What follows: offline at once; a member of the team completes it; some records must be kept as the law requires.
5. **TODO (counsel, owner):** which records are kept and for how long, and how fast a request is handled. Only the
   30-day location trail has a period today (`PING_RETENTION_DAYS`); no other period may be printed
   (`privacy.ts` header comment).

**Before the first real request:** a runbook that actually erases or anonymises, decided by counsel
(`docs/LAUNCH-READINESS.md` §0.5). Until it exists, "deletion available" on the form is true of the *request*, not of
the *deletion*.

## 7. App access — the reviewer cannot sign in

Policy (fetched 2026-09-26, [App access](https://support.google.com/googleplay/android-developer/answer/15748846)):
supply "the necessary information … to log in and access all app functionality", as "standard sign-in details … an
active demo account … or any other access resources such as QR codes or specific instructions". Sign-in details "must
be accessible at all times, reusable, and valid regardless of user location" and "maintained at all times without any
error". For OTP: "if your app typically requires a 2-Step verification code or One-time password, make sure to provide
**reusable login credentials that can bypass these requirements**." "If the provided password expires, we may not be
able to review your app and, therefore, the app may be rejected."

**The situation, plainly:**

- A rider signs in by phone OTP only (`login.tsx`). There is no password, no email sign-in, no demo mode.
- On production **no SMS provider is wired** and `OTP_TEST_PHONES` is empty (`docs/RIDER-APP.md` §9; `CLAUDE.md`
  "Standing blockers"). An OTP reaches nobody.
- Even a working SMS provider does **not** satisfy Google: a reviewer outside India cannot receive an Indian SMS, and
  the rule asks for credentials that *bypass* OTP.
- The only bypass in the product is `OTP_TEST_CODE`, "scoped to `OTP_TEST_PHONES` and never applies to an admin"
  (`CLAUDE.md` "Hampers, auth and notifications" M18; `docs/LAUNCH-READINESS.md` §0.5). It is an auth bypass, `CLAUDE.md`
  says rider numbers must **never** be added to it permanently, and Google wants the credential **valid at all times**.
  These conflict, and choosing between them is an **owner decision** — not something a listing agent settles.
- Approval is a human act: the account must be an approved rider, with a zone, for the reviewer to see Home, Cash,
  Earnings and the job screens (`app/index.tsx` gates on `RiderStatus`). For an offer or a job screen an operator has
  to create a delivery for that rider (`POST /admin/deliveries` — manual despatch works with dispatch off, `CLAUDE.md`
"Rider fleet").
- **UNVERIFIED:** whether a reviewer outside India could be offered a job. No distance cap was found in
  `dispatch.ts`/`dispatch-guards.ts`, but eligibility and zone tests were not traced end to end for a rider whose
  position is on another continent.

**Options, safest first:**

1. **One dedicated reviewer number in `OTP_TEST_PHONES`, switched on only for the days a review is in flight.** A
   number the operator owns (never a real rider's), an ordinary rider account approved for the purpose, no cash, no
   real documents, no real pay history, fictional test jobs; both env vars set for the review window and removed after.
   Blast radius: `OTP_TEST_CODE` applies only to that one listed number and never to an admin. Cost: Google may re-test
   after publication and find the login failing (a possible rejection); the code is known to whoever reads the Play
   Console instructions. Rotate the number per submission.
2. **The same, permanent.** One number left in the list for good so the credential is "valid at all times". Meets
   Google's wording, reverses `CLAUDE.md`'s "never permanent". Only if the owner accepts a one-number standing bypass on
   production in writing.
3. **A separate review deployment** with its own database and the bypass on. Cannot serve the production track: the API
   URL is inlined at bundle time (`env.ts`), and `eas.json` has no staging profile (all three profiles point at
   production), so it would need a distinct build and a distinct track. It does suit internal/closed testing.

**Never** invent a number or a code in this document. Instructions template for Play Console (fill at submission; do
not commit real values to the repo):

```
Sign-in: open the app, enter the phone number <REVIEW_PHONE> (10 digits, no +91), tap "Send code",
enter the code <REVIEW_CODE> and tap "Verify". No SMS will arrive; this number accepts a fixed code.
The account is an approved rider in the Chandigarh zone, so Home, Earnings, Cash and Account are all reachable.
To see the location feature: Home -> Go online -> Continue -> "Allow all the time".
To see an offer or a delivery: <OPERATOR-STEP: describe the standing test delivery, or who to contact and when>.
Notifications: Account -> Check app permissions -> Notifications -> Allow.
The application form can be tested with any other number by the same flow; it will stay "under review".
```

Owner action list for access: pick option 1, 2 or 3; make a reviewer rider (approved, zone set); keep one standing test
delivery or a named operator; note the on/off dates.

## 8. Content rating, audience, ads, financial features

| Declaration | Answer | Basis and status |
|---|---|---|
| **Content rating (IARC questionnaire)** — Policy → App content ([Content ratings](https://support.google.com/googleplay/android-developer/answer/9859655), fetched 2026-09-26: "answers must be accurate… misrepresentation … may result in removal or suspension") | Violence, sexual content, profanity, controlled substances, gambling: **none**. User-generated content shared with other users: **no** — support tickets go to staff, nothing is public. **Shares the user's location with other users: no** — no buyer or kitchen surface carries a position (`rider-jobs.mapper.ts`); **this answer becomes "yes" if the ETA the disclosure promises is ever built.** Digital purchases: no. Unrestricted internet/browser: no (legal links open the phone's browser; `expo-web-browser` is installed but unused — `rider/README.md` "Known gaps" 8) | verified in code. The category names in the questionnaire and the resulting rating were **not fetched**: UNVERIFIED. Do not claim a rating; it is Google's output |
| **Target audience** ([Target audience and app content](https://support.google.com/googleplay/android-developer/answer/9867159), fetched 2026-09-26) | **18+ only.** Not designed for, and must not appeal to, children. Consider "Restrict minor access" — Google's page says users determined to be under 18 "cannot search, download, or purchase" the app | the app enforces 18+ from the DOB (`onboarding/validators.ts` L14–L18); `agreement.ts` §3; `privacy.ts` §10; `recruitment.ts`. Avoid youthful artwork in the listing (§2.3) |
| **Ads** | **No ads.** | verified in code — no ad SDK (`rider/package.json`) |
| **Advertising ID** ([Advertising ID](https://support.google.com/googleplay/android-developer/answer/6048248), fetched 2026-09-26) | **Not used.** For apps targeting Android 13+ the `com.google.android.gms.permission.AD_ID` permission concerns SDKs that use it; Google's page says an SDK's library manifest can add it by manifest merge. The generated manifest has it **absent**; FCM alone is not known to add it. Confirm in the release AAB; if it appears, block it | UNVERIFIED for the release build |
| **Financial features declaration** ([page](https://support.google.com/googleplay/android-developer/answer/13849271), fetched 2026-09-26: "All developers … must complete" it; categories include mobile payments and digital wallets, money transfer, earned wage advances, "Other"; else "My app doesn't provide any financial features") | Probably "**My app doesn't provide any financial features**": the app collects bank/UPI details for payouts, shows a cash ledger and opens a `upi://pay` intent to an external UPI app; it holds no balance, processes no payment and advances no wages (payouts are recorded transfers made elsewhere — `docs/LAUNCH-READINESS.md` §0.5). The fetched page did not address worker-payout or cash-settlement apps | **owner decision**; UNVERIFIED how Google treats a gig-payout app. **R6b's Razorpay UPI deposit** (not built) may change it |
| Other Console declarations | Play Console lists more (for example a health-apps declaration, government apps, news) — answer each against the app's real behaviour. Names and wording were not fetched | UNVERIFIED |

## 9. Release plan

### 9.1 Requirements in force today (policy, fetched 2026-09-26)

| Rule | Text | Consequence here |
|---|---|---|
| **Target API** — [Target API level requirement](https://support.google.com/googleplay/android-developer/answer/11926878) | "Effective August 31, 2026: New apps and app updates must target Android 16 (API level 36) or higher to be submitted to Google Play"; an extension "to November 1, 2026" may be requested | It applies **now**. The generated project targets **36** (§1). Confirm on the AAB — UNVERIFIED |
| **16 KB page size** — [Android developers](https://developer.android.com/guide/practices/page-sizes) | Apps targeting Android 15+ with native code must support 16 KB pages; the fetched page gave **February 1, 2027** as the date after which non-compliant updates cannot be released (it named no earlier date — the enforcement dates I remembered, Nov 2025 / May 2026, are **not** on that page; re-read it). Check with `bundletool dump config --bundle=<aab> \| grep alignment` (`PAGE_ALIGNMENT_16K`) or `check_elf_alignment.sh` | The app has native code (Hermes, React Native, the modules in §1). Check the AAB; not run here — UNVERIFIED |
| **Closed testing for new personal accounts** — [testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465) | Applies to "personal Google Play Console accounts created after November 13, 2023": "at least **12 testers** must be opted in to your closed test when you apply for production access, and they must have been opted in continuously for the preceding **14 days**"; review "usually takes seven days or less" | Organisation accounts are not named on that page: **whether they are exempt is UNVERIFIED** (the [account-types page](https://support.google.com/googleplay/android-developer/answer/13634885) also says nothing on it). Plan the 14 days anyway. Twelve testers need working sign-in — see §7 and item 8 in §0.1 |
| **Organisation account** — [account types](https://support.google.com/googleplay/android-developer/answer/13634885) | A D-U-N-S number is "a mandatory requirement when providing developer account information for your organization or business" | `docs/RIDER-APP.md` §8 Q8 (who owns the account) is still open; the registration fee and further verification steps were not on the fetched page |
| **Developer verification** — [Android Developers Blog, 2026-06](https://android-developers.googleblog.com/2026/06/android-developer-verification.html) | Enforcement from **2026-09-30** in Brazil, Indonesia, Singapore and Thailand; global "in 2027 and beyond"; developers on Play are "largely unaffected" | India is not in the first wave. The blog did not address India or direct-APK installs — UNVERIFIED. It matters if riders are ever given an EAS `preview` APK instead of a Play link |

### 9.2 Path

1. **Internal testing** (owner's team) — `eas build -p android --profile production` (AAB, `autoIncrement`, remote
   version source — `rider/eas.json`). The `production` profile builds an `app-bundle`; `development`/`preview` build
   APKs. Whether the *first* upload to Play must be manual and how `eas submit` authenticates are **UNVERIFIED** here
   (not read); check EAS's current docs. Play App Signing and keystore custody: **UNVERIFIED — owner**; a lost upload
   key is a support case.
2. **Closed testing** — 12+ testers if the account rule applies (§9.1), each able to sign in.
3. **Production access application**, then **production**. `README.md`/`docs/RIDER-APP.md` R6 already assume this order.

Checks to run on the **built** AAB (none has been run): `bundletool dump manifest --bundle=<aab>` — target SDK 36;
`foregroundServiceType="location"` on `LocationTaskService`; the permission list matches §5.2 (no
`READ_MEDIA_*`, no `AD_ID`, decide `SYSTEM_ALERT_WINDOW`); alignment (§9.1). Command names are UNVERIFIED as run.

### 9.3 Checklist

| # | Item | Code ready? | Owner must do |
|---|---|---|---|
| 1 | Play developer account (organisation, D-U-N-S) or personal | — | Create; choose the type; supply legal entity details (`lib/legal.ts` address is `TO BE FILLED`) |
| 2 | **Firebase project** and `google-services.json` | server FCM client + app registration built by R6a (`CONTRACT.md`); `rider/app.config.js` adds the file only when `GOOGLE_SERVICES_JSON` is set | Create the project; upload the file as an EAS file secret; put the service account **outside the git clone** and set `FCM_SERVICE_ACCOUNT_FILE`; run `server/scripts/verify-fcm.mjs <token>` |
| 3 | **Signing keys**, EAS project | `eas.json` profiles exist | Create the EAS project/keystore; back the upload key up |
| 4 | **Public privacy-policy URL live** | pages built (`client/app/rider/**`) | **Deploy R4 web** (owner go-ahead + backup per `CLAUDE.md`), then re-fetch `/rider/privacy` and `/rider` |
| 5 | **Privacy-policy content** | draft exists | Lawyer review; add the push token/Firebase; fix §10.4 sentences; fill `lib/legal.ts` (address, grievance officer, phone); bump `RIDER_PRIVACY_VERSION` in `server/src/rider/legal-versions.ts` **and** `client/lib/rider-legal/versions.ts` together |
| 6 | **Account-deletion web page** and **an erasure runbook** | not built | Build the page (§6); counsel + owner decide retention and the runbook |
| 7 | **Reviewer access** | not possible today | Choose §7 option; approve a reviewer rider; prepare the standing test delivery |
| 8 | **Real SMS/OTP provider (DLT-registered)** | endpoint exists (`/auth/otp`) | Owner: provider and DLT registration (`docs/LAUNCH-READINESS.md` §0.5) — also the precondition for testers |
| 9 | **Disclosure fixes** (order, Permissions path, the ETA claim) and hi/pa text | **not done** | App change + native review of hi/pa; then the video |
| 10 | Notification permission asked in context | not done | App decision (§5.3) |
| 11 | **Real app icon**, feature graphic, screenshots | scaffold art only | Owner supplies the mark; capture screenshots from a real build with fictional data |
| 12 | 30-second video | script in §4.4 | Record on a device once 2, 9 and dispatch are working |
| 13 | Data safety form | answers in §3 | Owner/counsel confirm F1–F8; enter; re-read the live form text |
| 14 | Background-location and foreground-service declarations | text in §4–§5 | Enter; attach video; choose the FGS use case from the Console list |
| 15 | Content rating, target audience, ads, financial features | answers in §8 | Enter; owner decides the financial-features answer |
| 16 | Hindi and Punjabi listing | TODO (§2.2) | Native reviewer; optional for first release |
| 17 | AAB inspected: target 36, permissions, 16 KB alignment, FGS type | not run | Run the §9.2 checks |
| 18 | Device pass: reboot behaviour, server-forced offline while closed, battery-optimisation intent, the disclosure paths | none possible in this environment | Test on a real Android 11+ device |
| 19 | Rider legal drafts reviewed; grievance officer named | drafts only | Counsel; owner |
| 20 | `info@homekrafted.in` and `grievance@homekrafted.in` mailboxes exist | addresses in `lib/legal.ts` | Ops confirms |

## 10. Gaps, and where the drafts and the app disagree

### 10.1 Blockers (a submission fails or cannot start)

1. **Reviewer access** — §7.
2. **Privacy policy URL is 404** — §2.3, checklist 4.
3. **No account-deletion web resource; no erasure procedure** — §6.
4. **Scaffold app icon** — §2.3.
5. **No Firebase project**; the video and the "offers while the app is closed" sentence depend on it — §4.4.
6. **Twelve testers, if the rule applies, cannot sign in without SMS** — §9.

### 10.2 Policy risks in the app as it stands

7. Disclosure order (foreground prompt before the disclosure) — §4.3 (1). **Risk.**
8. Permissions-screen "Fix" requests location with no disclosure — §4.3 (2). **Reads as a violation** of the disclosure-before-prompt rule.
9. Nothing asks for the notification permission in the normal flow — §5.3.
10. Foreground service may outlive its purpose after a server-forced offline while the app is closed, and may
    restart after a reboot — §5.1 (UNVERIFIED on a device).
11. `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` without the permission; Play restricts the direct request — §5.1.
12. Manifest hygiene: `SYSTEM_ALERT_WINDOW` and `WRITE_EXTERNAL_STORAGE` (≤ 32) ship from library defaults — §5.2.
13. No privacy link on the login screen, where the phone number is first typed. Reachable at the consent step and in
    Account, which meets Google's "link or text within the app"; adding one on login is an easy hardening (owner).

### 10.3 Disclosures that say more than the product does

14. **"buyers can see your ETA"** — `strings.ts` L397, and the `app.json` location strings. No such surface
    (`mapDeliveryForBuyer`). The listing sentence "Your location is not shown to buyers or kitchens" is true and stays true
    only while that is so.
15. **"arrival … can be checked"** is a foreground read, not the background trail — §4.3 (4).

### 10.4 Places the rider legal drafts and the app or server disagree

| Draft says | Reality | Where |
|---|---|---|
| "…to show buyers the status of their order" (privacy §2, as a use of location) | The order status is not derived from location; buyers see no position. §2's list of location uses (offers, arrival, status) is not what the code does with the trail (dispatch ranking, SOS fallback, a staff view of one delivery) | `privacy.ts` §2; `rider-jobs.mapper.ts`; `dispatch.ts` |
| "Delivery proof photos, and **the location recorded with them**" (§6) and "**when and where** each pickup and drop-off photo was taken" (§7) | `RiderJobsService#pickupPhoto`/`#dropPhoto`/`#failedPhoto` create the `DeliveryProof` row with **no lat/lng**; the app sends them (`jobPhotos.ts`) and the service ignores them. The export's `proofs[].lat/lng` are therefore always null | `server/src/rider/rider-jobs.service.ts` L97–L101, L165, L176–L179; `rider-export.mapper.ts` L334–L339; `rider/src/api/jobPhotos.ts` header |
| No mention of a **push token** or Firebase | R6a stores an FCM token per device and the FCM SDK collects an installation ID | `privacy.ts` §2 vs `CONTRACT.md` decisions 6–7; §3 above |
| §5 "companies that help us run the service, such as hosting, messaging and SMS providers" | Adequate as a category; it does not name Google/Firebase | `privacy.ts` §5 |
| "Data travels … over encrypted connections" (§9) | True of the production build; nothing is said, or verifiable here, about at-rest encryption — keep it unsaid (§3.2 F1) | `privacy.ts` §9 |
| Recruitment page: "No approval-time promise" (a rule its spec enforces) | The app's own under-review screen says "**This usually takes a couple of days**" (`status.underReviewBody`, hi and pa carry it too). The store listing repeats neither | `recruitment.ts` header; `rider/src/i18n/strings.ts` L285–L289 |
| Agreement §5: "The kitchen's address is shown to you once you accept, and the buyer's address and phone once you have collected the order." | Matches the server (`mapActiveJobForRider` windows `accepted`/`at_pickup` then `picked_up`/`at_drop`). No conflict | `agreement.ts` §5; `rider-jobs.mapper.ts` |
| `RIDER_AGREEMENT_VERSION` / `RIDER_PRIVACY_VERSION` both `2026-09-25.1` although the wording moved after they were set | Bump both, in both files, before the first rider accepts (`docs/RIDER-APP.md` R4 "Known gaps") | `client/lib/rider-legal/versions.ts` |
| `privacy.ts` §4 "You can withdraw a consent at any time" | The app has no withdraw-consent control; support is the only route. Location consent withdrawn = go offline, which stops collection | `privacy.ts` §4 vs the app (no such screen) |

### 10.5 Owner decisions this file cannot make

Developer name and account type; category; whether "Precise location" is Required or Optional; the financial-features
answer; the §7 option; whether to ship English-only first; whether the ETA is built or the claim removed; whether to
block `SYSTEM_ALERT_WINDOW`; the deletion identity check and retention; F1–F8.

## 11. Policy pages read

All fetched 2026-09-26 (a model-summarised copy each; re-read in Console before submitting).

| Page | URL | Date shown on the page |
|---|---|---|
| Location permissions / background location | https://support.google.com/googleplay/android-developer/answer/9799150 | none shown |
| Data safety section | https://support.google.com/googleplay/android-developer/answer/10787469 | "Last updated: December 5, 2023" on the fetched copy |
| Account deletion | https://support.google.com/googleplay/android-developer/answer/13327111 | none shown (mentions 2023–2024 deadlines) |
| User Data policy | https://support.google.com/googleplay/android-developer/answer/10144311 | none shown |
| Foreground service / full-screen intent | https://support.google.com/googleplay/android-developer/answer/13392821 | none shown |
| Target API level | https://support.google.com/googleplay/android-developer/answer/11926878 | none shown |
| New personal accounts: closed testing | https://support.google.com/googleplay/android-developer/answer/14151465 | none shown |
| Developer account types / D-U-N-S | https://support.google.com/googleplay/android-developer/answer/13634885 | none shown |
| Store listing | https://support.google.com/googleplay/android-developer/answer/9859152 | none shown |
| Metadata policy | https://support.google.com/googleplay/android-developer/answer/9898842 | none shown |
| App access | https://support.google.com/googleplay/android-developer/answer/15748846 | none shown |
| Content ratings | https://support.google.com/googleplay/android-developer/answer/9859655 | none shown |
| Target audience and app content | https://support.google.com/googleplay/android-developer/answer/9867159 | none shown |
| Financial features declaration | https://support.google.com/googleplay/android-developer/answer/13849271 | none shown (refers to a 2023 deadline) |
| Advertising ID | https://support.google.com/googleplay/android-developer/answer/6048248 | none shown |
| Permissions and sensitive APIs | https://support.google.com/googleplay/android-developer/answer/9888170 | none shown |
| Firebase → Google Play data disclosure | https://firebase.google.com/docs/android/play-data-disclosure | "Last Updated: 2026-09-24 UTC" |
| Android: Doze and App Standby | https://developer.android.com/training/monitoring-device-state/doze-standby | none shown |
| Android: 16 KB page sizes | https://developer.android.com/guide/practices/page-sizes | none shown |
| Android developer verification (blog) | https://android-developers.googleblog.com/2026/06/android-developer-verification.html | 2026-06 (URL) |
| Live site checks | https://homekrafted.in/rider/privacy and /rider → **404**; https://homekrafted.in/privacy → 200 | 2026-09-26 |

Read only as a **search-result snippet** (not fetched): Expo SDK 57 changelog (`https://expo.dev/changelog/sdk-57`)
— "compile SDK 36, target SDK 36".

## 12. Claims and their status

| # | Claim | Source | Status |
|---|---|---|---|
| 1 | Package `in.homekrafted.rider`, name "Homekrafted Rider" | `rider/app.json` | verified in code |
| 2 | Target/compile SDK 36, min 24 in the generated project | `libs.versions.toml`; `ExpoRootProjectPlugin.kt` | verified in code |
| 3 | The built AAB targets 36 and merges the expected permissions | — | UNVERIFIED |
| 4 | New apps/updates must target API 36 from 2026-08-31 | Target API page | verified in policy on 2026-09-26 |
| 5 | Sign-in is phone OTP only | `rider/app/login.tsx` | verified in code |
| 6 | No SMS provider live on production | `docs/RIDER-APP.md` §9; `CLAUDE.md` | verified in docs (not re-tested) |
| 7 | Reviewer must be given reusable OTP-bypass credentials | App access page | verified in policy on 2026-09-26 |
| 8 | A reviewer number in `OTP_TEST_PHONES` is acceptable to leave in place | `CLAUDE.md` M18 says no | owner decision |
| 9 | Background pings every 10 s / 25 m, high accuracy, foreground service | `rider/src/location/service.ts` | verified in code |
| 10 | Server keeps pings 30 days, then deletes | `location-retention.service.ts` | verified in code |
| 11 | Dispatch ranks by the rider's latest ping position | `server/src/rider/dispatch.ts` L111 | verified in code |
| 12 | Buyers/kitchens see status and first name, never a position or ETA | `rider-jobs.mapper.ts` | verified in code |
| 13 | The disclosure claims "buyers can see your ETA" | `strings.ts` L397 | verified in code — **a claim the product does not back** |
| 14 | Disclosure precedes the background prompt on Go online | `useDuty.ts`; `index.tsx` L158 | verified in code |
| 15 | The foreground prompt precedes the disclosure on Go online | `useDuty.ts` L144–L148 | verified in code |
| 16 | The Permissions screen requests location with no disclosure | `permissions.tsx` L46–L50 | verified in code |
| 17 | Disclosure must appear before the location runtime permission; must name background use, list all features, say how used/shared; not only in a policy | Location policy page | verified in policy on 2026-09-26 |
| 18 | The foreground prompt is bound by "before the runtime permission" as tightly as the background one | — | UNVERIFIED |
| 19 | Declaration form takes one feature; video ≤ ~30 s showing disclosure, runtime prompt and the feature from the background | Location policy page | verified in policy on 2026-09-26 |
| 20 | Arrival check uses a one-off foreground fix | `job/[id].tsx` L133/L150 | verified in code |
| 21 | Navigate hands over to Google Maps | `job/[id].tsx` L488–L491 | verified in code |
| 22 | Photos are camera-only; media/audio permissions blocked | `app.json`; generated manifest | verified in code |
| 23 | No analytics/ads/crash SDK in the app | `rider/package.json`; `reporter.ts` | verified in code |
| 24 | "Not used for analytics" stays true only while nothing reads the R7 `cell` | `docs/RIDER-APP.md` R7 | verified in docs |
| 25 | FCM collects installation ID, app version and Firebase user agent; must be declared | Firebase data-disclosure page | verified in policy on 2026-09-26 |
| 26 | Data safety: collect/share definitions and exemptions; purposes; Required vs Optional | Data safety page (copy dated 2023-12-05) | verified in policy on 2026-09-26 (re-read live) |
| 27 | Data safety row → sub-type mappings for government ID, payment info, "other actions", diagnostics | — | UNVERIFIED |
| 28 | Encryption in transit | `eas.json`; `env.ts` | verified in code |
| 29 | Encryption at rest, TLS configuration, backup handling | — | UNVERIFIED (no evidence in repo) |
| 30 | In-app deletion request path exists | `dataRights.ts`; `strings.ts` | verified in code |
| 31 | A web deletion resource is required and may be an email/form | Account-deletion page | verified in policy on 2026-09-26 |
| 32 | No web deletion page exists | `client/app/rider/` | verified in code |
| 33 | Nothing erases a rider's data; `deactivate` deletes nothing | `docs/RIDER-APP.md` R4, §8 item 19 | verified in docs |
| 34 | Temporary deactivation does not count as deletion | User Data policy | verified in policy on 2026-09-26 |
| 35 | `https://homekrafted.in/rider/privacy` and `/rider` are not live | live fetch | verified on 2026-09-26 (404) |
| 36 | Privacy policy must be a public, non-PDF URL and linked in-app | User Data policy | verified in policy on 2026-09-26 |
| 37 | The icon is Expo scaffold art | `rider/assets/icon.png`; `rider/README.md` | verified in code |
| 38 | Listing limits 30 / 80 / 4000; icon/feature-graphic/screenshot sizes | listing page; memory | limits verified in policy on 2026-09-26; image specs UNVERIFIED |
| 39 | Full description 2,682 chars; short 70; name 17 | count run 2026-09-26 | verified (computed) |
| 40 | No earnings figure, payout day, approval time, insurance or "verified" claim in the listing | `recruitment.ts` rules; `agreement.ts` §9 | verified in code (drafts) |
| 41 | The app says "usually takes a couple of days" for review | `strings.ts` L285–L289 | verified in code — conflicts with the recruitment rule |
| 42 | Languages: hi on every string, pa on named prefixes | `rider/test/i18n.spec.ts` | verified in code |
| 43 | Hindi/Punjabi listing text | — | TODO — native reviewer |
| 44 | 12 testers × 14 days for personal accounts created after 2023-11-13 | Testing page | verified in policy on 2026-09-26 |
| 45 | Organisation accounts are exempt from that rule | — | UNVERIFIED |
| 46 | Organisation account needs a D-U-N-S number | Account-types page | verified in policy on 2026-09-26 |
| 47 | Registration fee, first-upload-is-manual, `eas submit` credentials, Play App Signing custody | — | UNVERIFIED |
| 48 | 16 KB page-size deadline 2027-02-01 | Android page | verified in policy on 2026-09-26 (re-read — differs from memory) |
| 49 | Direct battery-exemption intent is restricted and needs a permission the app lacks | Android Doze page | verified in policy on 2026-09-26; on-device effect UNVERIFIED |
| 50 | Foreground service reboot behaviour and server-forced-offline-while-closed | code comments; manifest | UNVERIFIED on a device |
| 51 | `SYSTEM_ALERT_WINDOW` / `WRITE_EXTERNAL_STORAGE` ship from library defaults | generated manifest | verified in code (release AAB UNVERIFIED) |
| 52 | Content-rating outcome, IARC category wording | — | UNVERIFIED |
| 53 | Financial-features answer | Financial features page | owner decision |
| 54 | Developer name, category, Required-vs-Optional for location | — | owner decision |
| 55 | Android developer verification: BR/ID/SG/TH from 2026-09-30, global from 2027; India not addressed | Android Developers Blog | verified in policy on 2026-09-26 for the dates; India UNVERIFIED |
| 56 | Privacy draft says location is recorded with proof photos | `privacy.ts` §6–§7 | verified in code — **not backed** (`rider-jobs.service.ts`) |
| 57 | Privacy draft omits the push token | `privacy.ts` §2 | verified in code |
