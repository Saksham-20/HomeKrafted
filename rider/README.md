# Homekrafted Rider

The delivery-partner app — own-fleet delivery for Chandigarh tricity.
Android-first (docs/RIDER-APP.md D1: background location + a location
foreground service put an app under Play's sensitive-permission review,
so this is a **separate** Expo app from `mobile/`, not a role inside it).

This directory now holds **R5a (shell, auth, onboarding) + R5b (duty,
offers, job flow) + R5c (money, account, help)**: sign-in, language, the
ten-step application form, the Home/Earnings/Cash/Account tab shell,
background-location duty toggle, the offer ring, the full pickup→drop job
stepper with camera proofs, OTP entry, COD confirm, can't-deliver, and
SOS — plus, from R5c: Earnings (today/week, per-job pay breakdown, payout
history), Cash (balance-vs-limit bar, the codBlocked banner, a UPI deposit
sheet with a copy button and a `upi://pay` intent, a UTR entry, pending
deposits, the ledger, and the settlement-mode toggle), and Account
(profile, a digital ID card with a QR, document re-upload, a "request a
change" support call for vehicle/bank/zone, language, a notification
sound test, permission health, help (FAQ + call support), legal links,
and "coming soon" states for download-my-data / delete-account).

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
                                active-job card, the offer modal
      earnings.tsx             R5c: today/week segmented, per-job pay breakdown, payout history
      cash.tsx                 R5c: balance bar, blocked banner, deposit sheet, ledger, settlement mode
      account.tsx               R5c: settings list — profile, links, request-a-change, language,
                                sound test, permissions link, help, legal, data/delete, sign out
    account/                   R5c drill-downs, pushed over the tab bar (see (app)/_layout.tsx)
      id-card.tsx                name/rider id/zone/vehicle/status + a QR of the rider id (no photo — never returned)
      documents.tsx               reuses onboarding's PhotoTile for status + re-upload
      help.tsx                    static FAQ + call support (no ticket UI — see the gaps list)
    job/[id].tsx               the pickup→drop stepper — one primary action per `job.status`
    disclosure.tsx              prominent background-location disclosure (Play policy, before the OS prompt)
    permissions.tsx             location/notifications/battery-optimisation health check
src/
  account/                  idCard.ts — the QR payload, pure
  api/                      http.ts (fetch wrapper, single-flight refresh), types.ts
                            (R1 fields + the "R2 contract" + "R3 contract" blocks), auth.ts,
                            rider.ts, documents.ts (KYC upload), duty.ts, location.ts, offers.ts,
                            jobs.ts, jobPhotos.ts (proof-photo upload), sos.ts,
                            cash.ts (R5c: getCash/createDeposit/setSettlementMode),
                            earnings.ts (R5c: getEarnings)
  audio/                    ring.ts — useOfferRing(active), expo-audio + Vibration; also reused
                            by Account's notification-sound test (R5c)
  auth/                     AuthContext.tsx, phone.ts (loose mobile-number shape check)
  cash/                     ledger.ts (R5c, pure) — cashBarPercent, UTR validation/sanitising,
                            deposit-amount validation, the upi://pay intent builder
  components/               Text, Button, Field, Notice, Checkbox, ChoiceRow, Screen,
                            StepHeader, StepGate, PhotoTile, CountdownRing (react-native-svg),
                            OtpInput, SosButton, OfferModal, ProofPhotoButton,
                            Segmented, BalanceBar, SettingsRow/SettingsSection, DepositSheet (R5c)
  duty/                     useDuty.ts — the go-online/go-offline flow (permissions → disclosure → fix → API)
  earnings/                 grouping.ts (R5c, pure) — today/week grouping, `now` always a parameter;
                            `toLocalIsoDate` (never `toISOString().slice(0,10)` — see its own doc)
  i18n/                     strings.ts (en/hi/pa table — pa for onboarding+job-flow only, R5c's
                            money/account/help keys are en+hi), index.tsx (useT(), persisted language)
  jobs/                     steps.ts (primaryActionFor — pure), otp.ts (sanitise/paste — pure),
                            proofState.ts (AsyncStorage: has a stage already been photographed)
  location/                 task.ts (TaskManager.defineTask, module scope), service.ts
                            (start/stop + permission calls), pingQueue.ts (pure batch/prune/drop),
                            queueStore.ts (AsyncStorage-backed flush), currentJob.ts
  offers/                   countdown.ts (pure: remaining/expired/progress), useOfferPolling.ts
  onboarding/                validators.ts, steps.ts (step order + resume logic +
                            required-docs-by-vehicle), useRiderMe.ts, legal-versions.ts
  permissions/               health.ts — location-always/notifications/battery-optimisation reads
  platform/                  env.ts, session.ts (SecureStore), reachability.ts,
                            navigation.ts, reporter.ts
  qr/                       renderQr.ts (R5c) — SVG markup via `qrcode` (pure JS) + react-native-svg's SvgXml
  sos/                       triggerSos.ts — pure send-then-dial-112-on-failure
  support/                  contact.ts (R5c) — placeholder support phone + legal URLs
  theme/                     tokens.generated.ts (generated), index.ts, fonts.ts
  format.ts                 formatCurrency — rider/ doesn't compile client/lib, so a standalone copy
```

## Known gaps / decisions that need confirmation

See the build report for the full list. In short:

1. **`POST /rider/sos` has no server controller yet** (R4 scope, not R2)
   — `SosRequest`/`SosResponse` in `src/api/types.ts` are still the
   documented-not-confirmed shape from docs/RIDER-APP.md §4. Everything
   else in the "R2 contract" block is checked field-by-field against the
   landed `server/src/rider/rider-duty.controller.ts`/
   `rider-jobs.controller.ts`/`rider-offers.controller.ts` and their
   services/DTOs.
2. **No offline queue for job-status transitions**, on purpose
   (docs/RIDER-APP.md R5b) — a failed `arrived-pickup`/`picked-up`/
   `arrived-drop`/`deliver`/`fail` call shows the server or network
   sentence with a retry; it is never queued for a later retry the rider
   can't see happen.
3. **"Has this proof photo already been taken" is tracked locally**
   (`src/jobs/proofState.ts`, AsyncStorage), not read from the server —
   `GET /rider/jobs/active` doesn't return a `proofs` list (confirmed
   against `rider-jobs.mapper.ts`). Worst case after an app kill
   mid-step: a rider retakes a photo that already uploaded; harmless,
   never blocking.
4. **No real brand assets.** `assets/*.png` are still the Expo scaffold's
   defaults (blue "E" mark) — swap for real Homekrafted Rider icon/splash
   art before any build leaves a developer's machine.
5. **`RIDER_AGREEMENT_VERSION`/`RIDER_PRIVACY_VERSION`** in
   `src/onboarding/legal-versions.ts` are placeholders — R4 (not built)
   publishes the real `/rider/terms`/`/rider/privacy` pages and their
   real version strings.
6. **`android/` and `ios/` are gitignored (CNG)**, same as `mobile/` —
   generated by `expo prebuild` from `app.json` + config plugins, never
   hand-edited, never committed. `foregroundServiceType="location"` does
   **not** appear in a fresh `expo prebuild` output — it lives in
   `expo-location`'s own Android library manifest and is merged in by
   Gradle only during a real build (`eas build` / `./gradlew`), not at
   prebuild/codegen time. Confirmed by reading
   `node_modules/expo-location/android/src/main/AndroidManifest.xml`
   directly; see the build report for the full trace.
7. **`@types/jest` is a major-version mismatch** per `expo-doctor`
   (expects `29.5.14`, R5a pinned `^30.0.0`) — pre-existing from R5a, not
   touched here; left as-is rather than making an unscoped version bump.
8. **R5c's "R3 contract" block in `src/api/types.ts` is now CONFIRMED** —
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
9. **No rider-facing support ticket UI** — `server/src/support/
   support.controller.ts` carries no `@Roles()` restriction (so a rider
   token isn't technically refused), but `CreateSupportTicketDto` has no
   `category` field and no rider-specific categories exist (the R4 brief's
   "payment, cash, order issue, app problem, documents, accident, other"
   set isn't there), and `SupportTicket` itself has no `category` column
   — confirmed against `prisma/schema.prisma`. `app/(app)/account/help.tsx`
   is FAQ + call support only, per the R5c brief's own instruction for
   exactly this case.
10. **Download-my-data and delete-account are "coming soon" panels, not
    dead buttons.** `POST /rider/me/deletion-request` and `GET /rider/me/
    export` are R4 scope and don't exist yet (confirmed: no match under
    `server/src/rider` or `server/src/admin/riders`). Tapping either row
    in Account expands a real explanation ("not available yet — call
    support") rather than opening a screen or a button that does nothing.
11. **Support phone number is a placeholder** (`src/support/contact.ts`) —
    same number as the web `client/lib/support/contact.ts` copy. Confirm
    whether riders should reach a dedicated line.
12. **`expo-clipboard`, `expo-web-browser` and `qrcode` are new
    dependencies**, added this milestone (`npx expo install
    expo-clipboard expo-web-browser`, `npm install qrcode @types/qrcode`).
    `qrcode` is pure JS — its `package.json#browser` field maps away the
    Node-only `fs`/canvas code path, so only its SVG renderer ever runs
    here; no native module, no `app.json` plugin needed for it.
    `expo-web-browser` did add itself to `app.json`'s `plugins` list on
    install (`expo-clipboard` needed none).

## Known gap until R6: offers need the app open

Offer polling is a React Query interval. Android suspends JS timers when
the app is backgrounded, so while the location foreground service keeps
sending pings, **new offers are only fetched while the app is on screen**.
A rider who switches to Google Maps will not hear the next ring until they
come back. `refetchIntervalInBackground: true` does not change that on a
device. The fix is an FCM data message (R6) — do not "fix" it by polling
from the location task, which would turn a 10 s location cadence into an
API call per fix and still miss offers while stationary.
