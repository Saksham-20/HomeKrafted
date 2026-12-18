/**
 * The public routes the fast CI gate walks.
 *
 * **One list, because two lists lie differently.** Until M27 `a11y.spec.ts`
 * held seven routes and `presentation.spec.ts` held eight (it had
 * `/hamper`), and both files described themselves as covering the public
 * site. Nobody had noticed they disagreed, which is the ordinary fate of
 * a constant that exists twice.
 *
 * **This is deliberately not the whole site, and the docs must not say it
 * is.** `CLAUDE.md` claimed the axe suite ran "over every public route"
 * when it ran over seven of about thirty-one — and that gap is not
 * academic: 114 contrast failures accumulated on the routes it did not
 * visit, found by the M26 sweep and fixed there. What is not measured is
 * not fixed.
 *
 * The division of labour, so neither instrument gets mistaken for the
 * other:
 *
 * - **This list** is the CI gate. It runs on every push, has to stay
 *   fast, and covers the surfaces a broken deploy would embarrass you on
 *   first.
 * - **`e2e/sweep.mjs`** is the real coverage: every route in its own
 *   `ROUTES` list (the count is whatever that list holds — read it there, it
 *   grows), each visited as the one role that can reach it and at every
 *   viewport in its `VIEWPORTS`, axe included, screenshots written. It is
 *   slower and run deliberately — before calling a visual change done, per
 *   `CLAUDE.md`.
 *
 * Adding a public route means adding it here *and* to the sweep's own
 * list. If you only do one, do the sweep.
 */
export const PUBLIC_ROUTES = [
  '/',
  '/shop',
  '/snacks',
  '/gifts',
  '/hamper',
  '/collections',
  '/about',
  '/meal-plans',
  // One long-form policy (every policy shares `LegalPage`) and the
  // sitemap page — the footer, which every route renders, is covered by
  // all of them.
  '/terms',
  '/sitemap',
  // The rider recruitment page and the two rider documents (R4), and the
  // account-deletion page Google Play requires (R6a). Public, under the
  // ordinary consumer chrome, and unreviewed drafts — so they are exactly the
  // pages that owe the contrast gate before anybody links them.
  // Only while the fleet is switched on (NEXT_PUBLIC_RIDER_ENABLED,
  // client/lib/rider-flag.ts) — off, they answer 404.
  ...(process.env.NEXT_PUBLIC_RIDER_ENABLED === 'true'
    ? ['/rider', '/rider/terms', '/rider/privacy', '/rider/delete-account']
    : []),
  // The client's 2026-11-29 pages: onboarding, franchise, Corporate & Bulk
  // Orders, and the coming-soon hub with its three lines.
  '/become-a-home-entrepreneur',
  '/franchise',
  '/corporate',
  '/coming-soon',
  '/salt-magic',
  '/home-services',
  '/app',
] as const;
