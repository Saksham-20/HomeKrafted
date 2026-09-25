# Homekrafted Rider

The delivery-partner app — own-fleet delivery for Chandigarh tricity.
Android-first (docs/RIDER-APP.md D1: background location + a location
foreground service put an app under Play's sensitive-permission review,
so this is a **separate** Expo app from `mobile/`, not a role inside it).

This directory now holds **R5a (shell, auth, onboarding) + R5b (duty,
offers, job flow) + R5c (money, account, help) + R4's app half (safety,
support, compliance)**: sign-in, language, the ten-step application form,
the Home/Earnings/Cash/Account tab shell, background-location duty toggle,
the offer ring, the full pickup→drop job stepper with camera proofs, OTP
entry, COD confirm, can't-deliver, and SOS — plus Earnings (today/week,
per-job pay breakdown, payout history), Cash (balance-vs-limit bar, the
codBlocked banner, a UPI deposit sheet with a copy button and a `upi://pay`
intent, a UTR entry, pending deposits, the ledger, and the settlement-mode
toggle) and Account (profile, a digital ID card with a QR, document
re-upload, language, a notification sound test, permission health, help,
legal links).

**R4 adds** (docs/RIDER-APP.md §10): the consent step reads its versions
from the server; SOS states its outcome honestly (sent / already sent /
NOT sent); real support tickets with seven categories; **Your data** (a
copy through the OS share sheet, and a deletion *request*); and a plain
"your rider account is closed" screen for a deactivated rider. See "R4:
safety, support, compliance" below.

## Read first

- `../docs/RIDER-APP.md` — the whole plan. §2.2/§2.3 are the shift and
  delivery journeys this app implements; §4 is the API contract it calls;
  §5 is this app's own file tree and native-module list; the R5a/R5b
  briefs (§10) are exactly what's built here.
- `../CLAUDE.md` — repo-wide rules (design tokens, docs upkeep, etc).
  `rider/` follows the same token/contrast/motion rules as `mobile/`.
- `../docs/APP.md` §6/§7 — `mobile/`'s native-module ledger and failure
  catalogue. `rider/` doesn't share `mobile/`'s Metro aliasing (it does
  **not** compile `client/lib` — docs/RIDER-APP.md D2), but the general
  Expo/EAS lessons (dev-client rebuilds, `expo prebuild`, CNG) apply
  identically.

## Bootstrap

```bash
cd rider
npm install
npx expo-doctor            # catches most setup faults before you burn a build
npx expo start --dev-client
```

There is no dev-client artifact checked in anywhere — build one per
platform once native modules are locked in for a milestone:

```bash
npx eas build --profile development --platform android
```

## Which API do I point at?

Same three-row table as `docs/APP.md` §3: `EXPO_PUBLIC_API_URL` is the
**full base including `/api/v1`**, inlined at bundle time (editing `.env`
needs `--clear` to take effect), and `localhost` is wrong on a physical
device (the phone has its own localhost). Android emulator against a
locally running API: `http://10.0.2.2:4000/api/v1`.

`RIDER_DISPATCH_ENABLED=true` must be set on the server for offers to
ever appear — the dispatcher tick is off by default, same shape as
Shadowfax's own enable flag.

## Run commands

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint .
npm test            # jest
npm run doctor       # npx expo-doctor
npm run theme        # regenerate src/theme/tokens.generated.ts from client/styles/*.css
npm run ring         # regenerate assets/audio/offer-ring.wav (scripts/generate-ring-tone.mjs)
npm run verify       # typecheck + lint + test, in order
```

## The theme is generated, from `client/`

`scripts/generate-theme.mjs` is copied and adapted from
`mobile/scripts/generate-theme.mjs` — it reads
`client/styles/tokens.css` then `client/styles/tokens.extend.css` (in
that cascade order) and writes `src/theme/tokens.generated.ts`. This is
the **one** place `rider/` reads anything from `client/`, and it is a
build-time codegen step over two stylesheets, not a runtime import —
`rider/` does not compile `client/lib` (D2), so there is no Metro alias
and no shared-code contract to maintain here. Re-run `npm run theme`
after a token change on the web side; never hand-edit the generated file.

Two deliberate app-specific decisions layered on top, in
`src/theme/index.ts` and `src/components/Button.tsx` (both commented in
place): the body type size is bumped to 18px and the primary tap target
to 56pt — "big targets for gloves and sunlight" (docs/RIDER-APP.md §5),
not the brand token's defaults.

## The offer ring is generated, never downloaded

`scripts/generate-ring-tone.mjs` synthesises `assets/audio/offer-ring.wav`
by hand (a plain 16-bit PCM WAV, two tones and a pause) — no stock sound
file, so there's no licence to have checked. Regenerate with `npm run
ring` after changing the pattern in that script; never hand-edit the
`.wav`.

## Structure

```
app/
  _layout.tsx              imports src/location/task FIRST (side effect), fonts,
                            keychain hydrate, QueryClientProvider, auth gate → Stack
  index.tsx                THE GATE — decides /login, an onboarding step, /(onboarding)/status, or /(app)
  login.tsx                phone → OTP → POST /rider-enrolment, one screen
  (onboarding)/             language, consents, personal, emergency, vehicle,
                            identity, bank, documents, zone, kit, review, status
  (app)/
    _layout.tsx              Stack over (tabs): job/[id], disclosure, permissions push over the tab bar
    (tabs)/
      _layout.tsx              Tabs: Home / Earnings / Cash / Account
      index.tsx                Home — duty toggle, today placeholders, cash card, zone,
                                active-job card, the offer modal, SOS while online, the
                                deletion-pending notice + link, quiet re-reads of /rider/me
      earnings.tsx             R5c: today/week segmented, per-job pay breakdown, payout history
      cash.tsx                 R5c: balance bar, blocked banner, deposit sheet, ledger, settlement mode
      account.tsx               R5c: settings list — profile, links, request-a-change, language,
                                sound test, permissions link, help, legal, data/delete, sign out
    account/                   R5c/R4 drill-downs, pushed over the tab bar (see (app)/_layout.tsx)
      id-card.tsx                name/rider id/zone/vehicle/status + a QR of the rider id (no photo — never returned)
      documents.tsx               reuses onboarding's PhotoTile for status + re-upload
      help.tsx                    FAQ, "Raise a ticket", "My support tickets", Call support (only with a server-published number)
      data.tsx                    R4: "Your data" — copy of my data (share sheet) + delete-my-account request/cancel
      tickets/index.tsx           R4: my tickets, newest first
      tickets/new.tsx             R4: category (7, preselectable by ?category=) + message
      tickets/[id].tsx            R4: the thread + reply box
    job/[id].tsx               the pickup→drop stepper — one primary action per `job.status`
    disclosure.tsx              prominent background-location disclosure (Play policy, before the OS prompt)
    permissions.tsx             location/notifications/battery-optimisation health check
src/
  account/                  idCard.ts — the QR payload, pure; closed.ts (R4) — isAccountClosed,
                            the one place status/exitedAt are read; shareExport.ts (R4) — the
                            export into React Native's own Share, no native module
  api/                      http.ts (fetch wrapper, single-flight refresh), types.ts
                            (R1 fields + the "R2 contract" + "R3 contract" + "R4 contract" blocks), auth.ts,
                            rider.ts, documents.ts (KYC upload), duty.ts, location.ts, offers.ts,
                            jobs.ts, jobPhotos.ts (proof-photo upload), sos.ts,
                            cash.ts (R5c: getCash/createDeposit/setSettlementMode),
                            earnings.ts (R5c: getEarnings),
                            legal.ts (R4: GET /rider/legal, validated), support.ts (R4: /support/tickets),
                            dataRights.ts (R4: export, deletion request + cancel)
  audio/                    ring.ts — useOfferRing(active), expo-audio + Vibration; also reused
                            by Account's notification-sound test (R5c)
  auth/                     AuthContext.tsx, phone.ts (loose mobile-number shape check)
  cash/                     ledger.ts (R5c, pure) — cashBarPercent, UTR validation/sanitising,
                            deposit-amount validation, the upi://pay intent builder
  components/               Text, Button, Field, Notice, Checkbox, ChoiceRow, Screen,
                            StepHeader, StepGate, PhotoTile, CountdownRing (react-native-svg),
                            OtpInput, SosButton, OfferModal, ProofPhotoButton,
                            Segmented, BalanceBar, SettingsRow/SettingsSection, DepositSheet (R5c),
                            LegalLink (R4)
  duty/                     useDuty.ts — the go-online/go-offline flow (permissions → disclosure → fix → API);
                            onDuty.ts (pure) — isOnDuty(me): approved AND online AND no deletion request
  earnings/                 grouping.ts (R5c, pure) — today/week grouping, `now` always a parameter;
                            `toLocalIsoDate` (never `toISOString().slice(0,10)` — see its own doc)
  i18n/                     strings.ts (en/hi/pa table — pa for onboarding+job-flow only, R5c/R4's
                            money/account/help/support/data keys are en+hi, bar `data.copyBody`, which
                            also has pa), index.tsx (useT(), persisted
                            language), format.ts (R4: {name} placeholders — fill())
  legal/                    R4: useRiderLegal (GET /rider/legal, shared), useOpenDocument (open a
                            document link, remember when it failed so the address can be printed)
  jobs/                     steps.ts (primaryActionFor — pure), otp.ts (sanitise/paste — pure),
                            proofState.ts (AsyncStorage: has a stage already been photographed)
  location/                 task.ts (TaskManager.defineTask, module scope), service.ts
                            (start/stop + permission calls), pingQueue.ts (pure batch/prune/drop),
                            queueStore.ts (AsyncStorage-backed flush), currentJob.ts
  offers/                   countdown.ts (pure: remaining/expired/progress), useOfferPolling.ts
  onboarding/                validators.ts, steps.ts (step order + resume logic +
                            required-docs-by-vehicle), useRiderMe.ts (reload = with a spinner,
                            refresh = quiet), consents.ts (R4, pure: what the
                            consent step shows and sends), meEvents.ts (R4: "/rider/me is stale"),
                            useKeepRiderMeFresh.ts (R4: re-read on foreground + every 60 s while Home is mounted)
  permissions/               health.ts — location-always/notifications/battery-optimisation reads
  platform/                  env.ts, session.ts (SecureStore), reachability.ts,
                            navigation.ts, reporter.ts, links.ts (R4: dial + open a document link)
  qr/                       renderQr.ts (R5c) — SVG markup via `qrcode` (pure JS) + react-native-svg's SvgXml
  sos/                       triggerSos.ts — pure send-then-dial-112-on-failure
  support/                  categories.ts (R4) — the seven ticket categories, the subject rule,
                            which screen opens which category; keys.ts — React Query keys
  theme/                     tokens.generated.ts (generated), index.ts, fonts.ts
  format.ts                 formatCurrency — rider/ doesn't compile client/lib, so a standalone copy
```

## Known gaps / decisions that need confirmation

See the build reports for the full list. In short (R4 closed the old items about the SOS route, the placeholder consent versions, the missing ticket UI, the "coming soon" data/delete panels and the placeholder support number):

1. **No offline queue for job-status transitions**, on purpose
   (docs/RIDER-APP.md R5b) — a failed `arrived-pickup`/`picked-up`/
   `arrived-drop`/`deliver`/`fail` call shows the server or network
   sentence with a retry; it is never queued for a later retry the rider
   can't see happen.
2. **"Has this proof photo already been taken" is tracked locally**
   (`src/jobs/proofState.ts`, AsyncStorage), not read from the server —
   `GET /rider/jobs/active` doesn't return a `proofs` list (confirmed
   against `rider-jobs.mapper.ts`). Worst case after an app kill
   mid-step: a rider retakes a photo that already uploaded; harmless,
   never blocking.
3. **No real brand assets.** `assets/*.png` are still the Expo scaffold's
   defaults (blue "E" mark) — swap for real Homekrafted Rider icon/splash
   art before any build leaves a developer's machine.
4. **`android/` and `ios/` are gitignored (CNG)**, same as `mobile/` —
   generated by `expo prebuild` from `app.json` + config plugins, never
   hand-edited, never committed. `foregroundServiceType="location"` does
   **not** appear in a fresh `expo prebuild` output — it lives in
   `expo-location`'s own Android library manifest and is merged in by
   Gradle only during a real build (`eas build` / `./gradlew`), not at
   prebuild/codegen time. Confirmed by reading
   `node_modules/expo-location/android/src/main/AndroidManifest.xml`
   directly; see the build report for the full trace.
5. **`@types/jest` is a major-version mismatch** per `expo-doctor`
   (expects `29.5.14`, R5a pinned `^30.0.0`) — pre-existing from R5a, not
   touched here; left as-is rather than making an unscoped version bump.
6. **R5c's "R3 contract" block in `src/api/types.ts` is now CONFIRMED** —
   R3 landed on the server mid-milestone. Three real corrections from the
   first documented-not-confirmed draft, worth knowing if you touched the
   Cash/Earnings screens before this: `GET /rider/cash`'s
   `pendingDeposits`/`entries.items` rows carry no `status`/`note`/
   `jobNumber` (an earlier guess added all three); `settlementMode` rides
   on the SAME `GET /rider/cash` response, not `RiderMe.cash` (both now
   carry it, but the Cash tab reads the one it's already fetching);
   `GET /rider/earnings`'s shape is `{ jobs, totals: { jobCount,
   totalEarnings }, payouts }`, not `{ from, to, totalPay,
   totalDeliveries, jobs, payouts }`. `EarningsJobRow` has no `id`
   (`jobNumber` is the only identifier) and its four pay fields
   (base/distance/wait/incentive) are never `undefined` — the mapper
   defaults each to `0`.
7. **`expo-clipboard`, `expo-web-browser` and `qrcode` are new
    dependencies**, added this milestone (`npx expo install
    expo-clipboard expo-web-browser`, `npm install qrcode @types/qrcode`).
    `qrcode` is pure JS — its `package.json#browser` field maps away the
    Node-only `fs`/canvas code path, so only its SVG renderer ever runs
    here; no native module, no `app.json` plugin needed for it.
    `expo-web-browser` did add itself to `app.json`'s `plugins` list on
    install (`expo-clipboard` needed none).
8. **`expo-web-browser` is no longer imported anywhere** (R4 opens every
    document with `Linking.openURL`, as specified). It is still in
    `package.json` and `app.json`'s `plugins`; removing it changes the
    lockfile and the native config, so it is left for whoever next touches
    dependencies.
9. ~~No SOS entry between jobs.~~ Built: Home shows the same `SosButton` while
    the rider is online (see "SOS says what happened" below).

## R4: safety, support, compliance

The server half is in `docs/RIDER-APP.md` §10 (R4); this is what the app
does with it, and the rules that are easy to undo.

- **Consent versions come from the server.** `GET /rider/legal` says which
  Rider Agreement and Privacy Policy are in force, where to read them and
  since when; `POST /rider/me/consents` sends exactly those versions. There
  is **no version constant in the app** (the `draft-2026-09-14` placeholder
  and `src/onboarding/legal-versions.ts` are gone) and no hardcoded
  `homekrafted.in/rider/...` URL. Until the answer arrives every checkbox
  on the consent step is disabled *and unchecked*; a failed read is a
  Notice with Try again, never a form that looks ready. A rider who
  accepted an **older** version starts unticked for it (the box they see is
  for the document in force now); a 400 from the server (the versions
  changed while the screen was open) is shown verbatim and re-reads the
  documents. The links open the server's URLs with `Linking.openURL`; if the
  phone cannot, the address is printed as selectable text.
- **Phone numbers come from the same call.** `supportPhone` is `null` until
  an admin sets `rider.supportPhone`; a null hides "Call support" (Account,
  Help, the closed-account screen) and leaves tickets. `emergencyPhone`
  arrives with the SOS response; **112 is a constant in the app**
  (`sos/triggerSos.ts`), never read from a server that just failed to
  answer.
- **SOS says what happened, and never waits on us.** One `SosButton`, in two
  places: pinned top-right on the job screen, and on **Home while the rider is
  online** (`POST /rider/sos` takes no `jobId`, so a rider who is waiting for an
  order has one too; Home passes the active job's id when there is one, and
  makes room for the button above the first card). Offline, there is none.
  Every press is an inline two-step (no `Alert.alert`) and goes: a *quick* fix
  only (`getQuickFix`, never the slow high-accuracy read) capped at **2 s**
  (`SOS_FIX_WAIT_MS`) — with no fix the request carries no coordinates, never
  0,0, and the server falls back to the rider's newest ping — then the send,
  capped at **10 s** (`SOS_SEND_TIMEOUT_MS`), so a stalled connection ends in
  the failure path instead of a spinner. **While it is sending, Call 112 is
  already on screen** (with a line saying not to wait); a rider who presses it
  has opened the dialler themselves, so a send that then fails does not open
  it a second time. The outcomes: sent → "Alert sent to Homekrafted" + Call
  <number>; already sent (`duplicate: true` — the rider already has an OPEN,
  not-yet-acknowledged SOS from the last **ten minutes**, so the server notified
  no one a second time) → "Alert already sent a moment ago"; failed → "Your
  alert was NOT sent" with Call 112 and Try again on the spot (and the dialler
  opens once by itself, on the first failure of a press — not again on every
  retry). An alert an admin has acknowledged never absorbs a press: the next
  one is a new emergency and reads as "sent". The window was two minutes until
  the server changed it; nothing in the app is keyed to the number. **112 is a
  constant in the app**, never read from a server that just failed to answer.
  A sixth press inside a minute is a 429 (five a minute per rider) and reads
  like any failed send. After a send, "Tell support what happened" opens the
  ticket form filed under Safety or an accident.
- **Phone numbers a rider types are checked looser than the server, never
  stricter** (`auth/phone.ts`, used by the login box and the emergency-contact
  field; the server side is `identifier.util.ts`, libphonenumber-js region IN).
  Ten digits, first digit 1-9, with any of `+91`, `91`, `0091` and/or a leading
  `0` in front, and spaces, dashes, dots and brackets ignored — so `098450
  12345`, `0091 98450 12345` and an STD-coded landline like `0172 270 0000` all
  enable the button, exactly what was typed is sent, and the server decides.
  `normalizePhone` reads all of those forms too, so the rider's own number is
  still caught as "someone else's number, not your own" however they write it
  (the server compares E.164). Not chased, and documented in the file: another
  country's `+` number, 9-digit `1…` service numbers and toll-free `1800…` —
  the server takes them, the app has always refused them, and none is an Indian
  personal number. `KNOWN_STRICTER` in the contract story is empty; a new
  disagreement fails `npm run contract`.
- **Documents are the ten a rider can upload.** `RiderDocumentKind` is the
  server's `SELF_UPLOADABLE_DOCUMENT_KINDS` (`server/src/rider/required-documents.ts`).
  The server's Prisma enum also has `police_verification`; it is not a member of
  the app's type and has no label, because `POST /rider/documents/:kind` refuses
  it, no required list asks for it and no admin route writes one (whose it is,
  R4/§8 Q10, is still open) — so it can neither be uploaded nor arrive on
  `RiderMe.documents`. `test/documentKinds.spec.ts` pins the ten (a `Record` over
  the union, so `tsc` refuses a drift either way) and the contract story proves
  the server's refusal by sending that kind through a cast.
- **Nothing masks an Aadhaar photograph, so the rider does.** The app is only
  allowed the last four digits of the *number* (D12), but both sides of the card
  print all twelve and the server keeps the image as taken. Each Aadhaar tile
  (`PhotoTile`, on the documents step and on Account → Documents) therefore says,
  in a line **above** the camera control, "Cover the first 8 digits of your
  Aadhaar number before you take the photo" (`identity.aadhaarPhotoCover`, en/hi/
  pa), and the identity step's helper line says the same instead of "we never
  store the full number" (`identity.aadhaarHelper`). Pinned by
  `test/aadhaarPhoto.spec.tsx`. The hi/pa wording is a working translation.
- **Support tickets.** The shopper app's own `/support/tickets` routes, with
  R4's one added field: `category`, one of `payout · cash_deposit ·
  order_problem · app_problem · safety_accident · account_documents ·
  other` (`support/categories.ts`, pinned by `test/support.spec.tsx`). A
  rider types a category and one message; the subject the queue shows is
  derived (`"<English category>: <first line>"`, capped at 200). Screens that
  already know the topic open the form with it chosen: Cash → cash_deposit,
  Earnings → payout, an SOS follow-up → safety_accident, a vehicle/bank/zone
  change → account_documents. A failed read is a Notice with Try again; a
  failed send keeps the message; the reply box is disabled, with a sentence,
  while a message is in flight.
- **Your data (DPDP).** *A copy:* `GET /rider/me/export` (3 an hour — a 429 is
  a sentence, not a retry) into React Native's own `Share` sheet as
  pretty-printed JSON — no file, no new native module. The limit of that
  choice: `Share.share({ message })` rides an Android intent, so a very
  large export could fail to open; the fix would be a file plus a sharing
  module, which the native-module ledger does not have this milestone.
  *Deletion:* `POST /rider/me/deletion-request` is a request, not an act —
  the server takes the rider offline and an admin completes it. Inline
  two-step (no `Alert.alert`), the server's 409 (cash owed, a job in flight,
  a payout or a deposit waiting) is shown **verbatim**, and the copy says
  "some records we are required to keep will be retained" and **states no
  period** — how long is a legal decision that has not been made. An open
  request shows "Requested on <date>" with Cancel request. **While a request
  is open the server refuses to put the rider back on duty**: a 409 on `POST
  /rider/duty {online:true}` and on accepting an offer, each with its own
  sentence ("You have asked us to close your account, so you cannot go
  online…") — shown **verbatim**, and a 409 also re-reads the rider, because
  the request may have been filed from another phone. Home therefore does not
  wait to be refused: with `RiderMe.deletionRequestedAt` set it says the rider
  is offline, **disables Go online up front** and offers "Open Your data to
  cancel the request" (→ `/account/data`). Asking and cancelling share **one server budget of
  six an hour** (a 429 from either): the screen says "You've asked or cancelled
  too many times in the last hour… Nothing was changed" — never the client's
  generic "Too many requests. Try again in about 60 minute(s)". Filing or
  cancelling stops the location service and tells every mounted `useRiderMe` to
  re-read (`onboarding/meEvents.ts`).
- **A closed account.** `status === "deactivated"` **or** `exitedAt` set
  (`account/closed.ts`, the one place either is read) → the gate sends the
  rider to `(onboarding)/status`, which shows "Your rider account is
  closed" (the admin's reason verbatim, a ticket always, a call when a
  number exists, their own data, sign out) — not the "paused" copy a
  suspended rider gets. Home also redirects a closed account, so the
  go-online control never renders for one. Signing in is not blocked (OTP
  still works); the closed screen is what they meet.
  **A deactivation while the app is open reaches the rider without waiting for
  their token to expire:** while Home is mounted, `GET /rider/me` is re-read
  **when the app returns to the foreground and every 60 seconds**
  (`onboarding/useKeepRiderMeFresh.ts`; the interval only ticks on screen —
  Android suspends JS timers in the background, so the foreground read is what
  covers a phone put in a pocket). The re-read is `useRiderMe().refresh()`, the
  *quiet* twin of `reload()`: no spinner, the screen is not rebuilt (an offer's
  countdown survives it), and a failed read keeps the last answer — a dropped
  connection at the 60-second mark says nothing about the account. On the way
  to the status screen Home also **stops the location service**: a deactivation
  on the server does not stop the phone tracking, and a rider whose engagement
  has ended must not still be tracked. **Home's on-duty state follows the same
  read:** `useDuty(isOnDuty(me))` takes the server's answer whenever it
  *changes* (`duty/useDuty.ts`), and "on duty" is the server's own rule for
  keeping a position (`duty/onDuty.ts`) — `isOnline` **and** `status ===
  "approved"` **and** no `deletionRequestedAt` — not `isOnline` alone. So a
  rider the server forced offline (suspended, or a deletion request filed from
  another phone) sees "You're offline" and loses the SOS button and offer
  polling at the next read, and the location service is stopped — the server
  going offline does not stop the phone tracking; and a read that still says
  `isOnline: true` but no longer says approved, or carries a deletion request,
  does the same (the server would discard those positions anyway). A screen
  that **opens** on an off-duty answer has no change to notice, so `useDuty`
  stops a foreground service the OS kept alive — only if one is running, and
  never one the rider started that session. A read that *fails* is not an
  answer and stops nothing. Because
  only a *change* is followed, Home re-reads the rider straight after every
  successful Go online / Go offline of its own: without that, `RiderMe` would
  still say "offline" from before the press, and a later server-forced offline
  would arrive as offline-after-offline, no change, and nothing followed.

## Contract test: the app against the real server

```bash
npm run contract                  # boots a scratch database and the real API, runs the story, cleans up
npm run contract -- --fresh-db    # the same on a brand-new database, dropped afterwards
npm run contract -- -t "deletion" # anything after -- goes to jest
```

**Why it exists.** Every unit test in this app hands it a fixture the app's
own author typed, so a server that names a field differently, nests it
differently, sends `null` where the type says "absent", or answers an empty
200 where an object was promised passes all of them and fails on a phone.
This runs the app's **real** `src/api/**` modules (real `http.ts`, real
single-flight refresh, real session shim) at the **real** Nest server
(`server/dist/main.js`, the production bootstrap) on a real Postgres, and
checks every response against the shape the app's types promise. It found
four defects on its first run and two open disagreements — see "What it has
found" below.

**What it needs.** Postgres on localhost (`createdb` allowed for your user;
override with `CONTRACT_PG_BASE`), `server/node_modules` installed, Node 20+.
It creates `hk_r4_contract` if missing, applies **every** migration with
`prisma migrate deploy`, builds `server/dist` only if `server/src` is newer,
starts the API on a free port with its **own working directory and a minimal
environment** (so `server/.env` and any real provider key in your shell can
never reach it), and stops it afterwards. About twenty seconds end to end.
It never drops a database it did not create; the scratch database is left in
place and reused.

**The story** (`test/contract/rider-story.contract.ts`, one sequential run, a
new phone every time so it starts as a new rider):

1. a seller's number is refused enrolment (the 409 `login.tsx` keys on);
2. OTP sign-up as a consumer, then `POST /rider-enrolment` re-issues tokens as `rider`;
3. onboarding as the screens send it: `GET /rider/legal`, consents built by the
   app's own `buildConsentsRequest` (and a stale version refused), every
   application field echoed back under the same name, the documents each of
   the four vehicle types owes (the app's list must equal the server's), all
   ten documents uploaded as real JPEG/PNG multipart, a rejected document and
   a rejected application, submit, approval;
4. going online, pings (the app's own drop rules must be the server's);
5. one job offered and **declined**; one cash-on-delivery job accepted and
   carried through every geofence, both photos and the buyer's OTP (read from
   the database: the app is never sent it) to delivered; one job that **fails**
   at the door; history, earnings (including a delivery on the last day of the
   week), cash, two deposits, both settlement modes;
6. SOS with no fix (falls back to the newest ping), duplicate, resolved, and a
   429; a ticket in every one of the seven categories, a reply, the desk's answer;
7. an expired access token refreshed once for several concurrent requests;
8. the data export (nothing that is not the rider's), the deletion request
   refused while cash is owed (amount in the sentence), accepted once a
   deposit is verified, **going online and accepting an offer refused with
   the server's own sentences while it is open**, cancelled, and past six
   asks-or-cancels an hour both routes answering 429;
9. deactivation: the app reads the account as closed, safety and legal routes
   still answer, the next refresh is **rejected** and the session ends, and a
   closed rider can still sign in and out;
10. **every route the app's `src/api` modules can call has been called**, and
    the run **removes every row it made and fails if any is left**.

**The instruments** (each has its own test, `test/contract/*.spec.ts`, which
also runs under plain `npm test`):

- `support/shape.ts` + `support/shapes.ts` — the shape checker. `optional(x)`
  means the key may be *missing* and a `null` is a disagreement (that is the
  null-versus-undefined bug); `nullable(x)` means present and possibly null.
  Each check is annotated with the app type it mirrors (`Check<RiderMe>`), so
  `tsc` fails if `shapes.ts` and `src/api/types.ts` drift apart.
- `support/routes.ts` — derives the routes the app can call from `src/api`
  and fails the run for any the story did not reach. Adding a new endpoint to
  the app fails `npm run contract` until you add a step for it.
- `support/db.ts` — cleanup by walking foreign keys (no hand-kept table list),
  then a row-count comparison of every table before and after.
- `support/rn-shims.ts` — `XMLHttpRequest` and `FormData` over Node's `fetch`
  so the real upload modules run; it **refuses** a file part that is not a full
  `{ uri, name, type }` (the Android `content://` trap that uploads nothing on
  a phone), and `platform.contract.ts` proves it, and proves a dead server is
  reported as "us, not you" without signing anybody out.

**Stubbed, and only as far as it must be:** `expo-secure-store` (an in-memory
Map under the real session shim), NetInfo (always connected), `react-native`
(two constants, for `Linking`/`Share`), and the two RN networking globals
above. Nothing about the server is stubbed. **Not proven here:** anything on a
device (background location, the camera, notifications, the native modules), the
screens themselves, a real SMS, or a provider key. The sign-in uses the
server's scoped OTP test bypass, exactly as `docs/TESTING.md` describes.

**Pointing it at a server you already run.**

| Variable | Meaning |
|---|---|
| `CONTRACT_API_URL` | the API base, e.g. `http://127.0.0.1:4000/api/v1` |
| `CONTRACT_DATABASE_URL` | the database **that server uses**. The run seeds a kitchen, a buyer and three orders into it and removes them again. Use a scratch database, never a real one |
| `CONTRACT_RIDER_PHONE` | ten digits, never signed up, in the server's `OTP_TEST_PHONES` (with `OTP_TEST_CODE` set; `CONTRACT_OTP_CODE` if it is not `123456`) |
| `CONTRACT_SELLER_PHONE` | optional second whitelisted number, for the seller-is-refused step |
| `CONTRACT_EXPECT_THROTTLES=false` | if that server raised `THROTTLE_SOS_LIMIT` / `THROTTLE_RIDER_EXPORT_LIMIT` / `THROTTLE_RIDER_DELETION_LIMIT` (skips the three 429 checks) |

That server needs `RIDER_DISPATCH_ENABLED=true` (offers come from its 5-second
dispatch loop), no auth throttle low enough to trip a sign-up, and an https
`SITE_URL`. Files it writes to its own `RIDER_KYC_DIR` / `UPLOAD_DIR` are named
by the rider's id and are not removed by this run. Without `CONTRACT_API_URL`
the app's API URL is forced to a discard port, so an unconfigured run cannot
reach production.

**What it has found** (items 1–4 and 6 fixed; 5 open):

1. `PublicUser.email` / `phone` are `string | null` on the wire; the app's type
   said `email?: string`. Type and session mapping corrected (`api/auth.ts`).
2. `deliverJob` / `failJob` are typed `… | null` but resolve `undefined` (an
   empty 200 body). Now coerced like `getActiveJob` (`api/jobs.ts`).
3. `GET /rider/earnings` read a bare `to=YYYY-MM-DD` as midnight UTC at the
   *start* of that day, so every delivery on the last day of a week vanished
   from that week's earnings. A bare date is now a whole IST calendar day
   (`server/src/rider/earnings-range.ts`).
4. `Rider.deliveredCount` had readers (the Home screen's "All-time
   deliveries", the admin list, the export) and **no writer**: it read 0 for
   ever. Recomputed from the delivered rows when a job is delivered
   (`server/src/rider/rider-stats.ts`).
5. *Open:* `POST /rider/me/submit` refuses with a joined sentence in
   `error.message` (code `VALIDATION_ERROR`); the app's `ApiError.missing` path
   is written for a structured `{ message, missing }` the server's shared error
   envelope cannot carry, so it is never set. The path is **left in place**: the
   review screen still reads `err.missing` (and falls back to `err.message`,
   which names every missing item, so nothing is lost today) — remove the two
   together if the server never grows the structured body.
6. *Fixed:* the app's phone check (`auth/phone.ts#looksLikeIndianMobile`, also
   the login box) was **stricter** than the server's `libphonenumber-js` parse
   for an emergency contact typed with the `0` trunk prefix (`098450 12345`) or
   `0091`, and for landline-shaped numbers (leading 1-5), so a rider met a
   disabled button for a number the server would take. The check now takes
   those forms (see "Phone numbers a rider types" above). The story still
   probes the field against the server for every form (and for the rider's own
   number written five ways); `KNOWN_STRICTER` is now an empty registry, so any
   *new* case where the app blocks what the server accepts fails the run.
   Every other field (PAN, IFSC, vehicle number, pincode, date of birth) is
   looser or equal.

Troubleshooting: the run prints the server's error and warning lines when it
fails. "already has an account" means the phone was used before (managed mode
picks a new one every run). A leak report names the table; the database is
`hk_r4_contract` unless `CONTRACT_DB_NAME` says otherwise.

## Known gap until R6: offers need the app open

Offer polling is a React Query interval. Android suspends JS timers when
the app is backgrounded, so while the location foreground service keeps
sending pings, **new offers are only fetched while the app is on screen**.
A rider who switches to Google Maps will not hear the next ring until they
come back. `refetchIntervalInBackground: true` does not change that on a
device. The fix is an FCM data message (R6) — do not "fix" it by polling
from the location task, which would turn a 10 s location cadence into an
API call per fix and still miss offers while stationary.
