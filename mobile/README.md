# mobile/ — Homekrafted native apps

React Native / Expo, one binary for buyers and HomeKrafters. Scaffolded in
milestone A0 (2026-09-06): Expo SDK 57, React Native 0.86, New
Architecture, Hermes, `expo-router`, Continuous Native Generation.

```bash
cd client && npm ci && cd ../mobile && npm ci   # both — see docs/APP.md §5
npm run verify   # typecheck -> lint -> test -> expo export -> check:bundle
```

A3 replaced the A0 smoke screen. The buyer's browse half is built —
Home, Food (kitchens-first), Gifts, Hampers, Snacks, Search, Collections,
Occasions, Guides, product detail and a kitchen's storefront — over the
location layer in `src/location/` and the browse state in `src/browse/`.
Cart and checkout are A4; kitchen mode is A6.

**Named `mobile/`, not `app/`, on purpose (2026-09-06.)** `client/app/` is
the Next App Router and this package's own routes will be `mobile/app/`
(expo-router). Three directories called `app` in one repo is a coin-flip
every time a brief says "add the route under `app/`", and `CLAUDE.md`'s
directory map already has to warn that a bare `app/` means `client/app/`.

**Read `docs/APP.md` before touching anything here** — the bootstrap, the
API-URL decision table, the shared-code contract and the failure catalogue
all live there.

## What this shares

The same `server/` API, and `client/lib` compiled directly through Metro
(`watchFolders` plus a tsconfig path), not copied. That boundary is a
contract with rules, pinned by `client/lib/shared-boundary.spec.ts`:
nothing under `client/lib` may import `react`, `next`, `@/components/*`, a
non-`@/lib` alias, or a DOM global. Platform divergence lives in
`mobile/src/platform/`.

**Three of those files are aliased, not merely avoided.** With
`"@/lib/*": ["../client/lib/*"]` in tsconfig, a shared module's
`import { http } from "./http"` *resolves* — so Metro would bundle a
session layer that reads `window.localStorage`, and the failure would
arrive at runtime inside a file nobody in this package wrote.
`metro.config.js` redirects `client/lib/api/http`, `client/lib/auth/session`
and `client/lib/api/unreachable` to `src/platform/*`; `test/resolver.js`
mirrors it for jest; `scripts/check-bundle.mjs` reads the export's source
maps and fails the build if the web files are present **or** if the shim
is absent. An alias that fails open has no symptom, which is why the
positive assertion is there too.

`client/lib/data/**` is stubbed for the same class of reason: Metro does
not tree-shake, so a hardcoded `isMockMode() === false` kills the branch
and not the 204 KB import above it.

## What A3 corrected on the way through

Porting `client/lib` rule-by-rule found seven live web defects, and each
was fixed at the source rather than routed around — a wrong rule in a
two-package contract is wrong in two products:

* `productMatchesFacets` never read `Product.categoryIds`, so an M58
  secondary shelf matched nothing and counted nothing on both listing
  pages.
* `browse-params.ts` carried a private five-entry dietary list against a
  seven-member union, so `?diet=non-vegetarian` was written and silently
  dropped on the way back.
* `ProductPurchasePanel` opened on `defaultWeightSku` while the card adds
  `purchasableSku`, so a listing whose default size is out showed a
  working "+" on the grid and a dead detail page.
* `/search?q=a&q=b` was a 500 — a repeated parameter reaching
  `query.trim()` as an array.
* A snack-flagged listing came back from both arms of search and was
  rendered and counted twice.
* `SnacksClient` read `CHANNEL_RULES` directly instead of through
  `getChannelRule`.
* `gift/gift-intent` reads `window.sessionStorage` and swallows its own
  TypeError, so on Hermes it loses every gift silently — refused in Metro
  rather than aliased, and the DOM-global ban finally has a scan.

Three more are corrections the app makes and the web still owes:
`Product.isAvailable` is read nowhere in the web's product area; the
storefront withholds a kitchen's reply to a review and its custom-order
offer; and the occasion hubs are the only product grids that ignore the
delivery radius. Each is written up in `CHANGELOG.md`.

## The kit so far

`src/theme/` (generated — `npm run theme`), and in `src/components/`:
`Text` · `Eyebrow` · `Button`/`IconButton` · `Card` · `Chip`/`ChipGroup`/
`Badge` · `Notice` · `EmptyState` · `Skeleton` · `ImageSlot` ·
`MakerPortrait` · `DietDot` · `ProductCard` · `KitchenCard` · `Field` ·
`Sheet`.

Still owed for A1b: `Select` (RN has no native `<select>`, so the honest
equivalent is a sheet, not a custom listbox), the portal kit
(`FormSection`/`SaveBar`/`Toolbar`/`SegmentedFilter`/`Pager`/
`LoadingRows`), and **`Combobox`, which is a rewrite rather than a port** —
the web's is a WAI-ARIA editable combobox riding on
`aria-activedescendant`, and React Native has neither listbox semantics
nor activedescendant.

## What the old version of this file promised, and why it is gone

It advertised app-only full-meal ordering and live rider tracking. Neither
is buildable as described: there is no same-day ordering module on the
server, and no rider GPS exists on either half of the platform (a courier
carries gifts and never food — `server/src/shipping/courier-eligibility.ts`).
The website's matching copy is corrected in milestone A9.
