/**
 * `client/lib/gift/gift-intent` resolves here, and importing it throws.
 *
 * **Not a stub with a fallback — a refusal.** `mock-data-stub.ts` next
 * door throws on *read* because 22 shared `lib/api` modules import a
 * fixture array statically and must still resolve. Nothing needs this
 * one, so the honest failure is at import: the file is not missing, it
 * is wrong here, and a "could not locate module" would send whoever hits
 * it looking for a typo.
 *
 * **What is actually wrong with it.** `readGiftIntent`/`writeGiftIntent`/
 * `clearGiftIntent` reach `window.sessionStorage` directly. Hermes
 * defines `window` and does not define `sessionStorage`, so the property
 * read throws a TypeError — and the module catches it itself, at three
 * separate call sites, because on the web that catch is the correct
 * handling of a private window or blocked site data. On a phone the same
 * catch turns a total failure into silence: every read answers
 * `EMPTY_GIFT_INTENT`, every write is discarded, and the "Make it a gift"
 * block reports success while losing the message the buyer typed.
 *
 * That is the worst shape a shared file can have — it resolves, it
 * compiles, it type-checks, and it is wrong only on the device.
 *
 * **The fix belongs to A4**, and it is a split rather than an alias: the
 * type, `EMPTY_GIFT_INTENT`, `hasGiftIntent` and the validating parse are
 * pure and shared; only the two storage calls are platform work. Until
 * that lands the app has no gift-intent hand-off, and checkout asks — the
 * same fallback the web has always had when site data is blocked.
 *
 * Mirrored in `metro.config.js` (REFUSED, which throws at bundle time),
 * `test/resolver.js`, `jest.config.js` and `scripts/check-bundle.mjs`.
 */
const MESSAGE =
  "client/lib/gift/gift-intent is refused in the app: it reads " +
  "window.sessionStorage and swallows the TypeError Hermes throws, so on a " +
  "device every gift the buyer asks for is silently lost. A4 splits the pure " +
  "half out; until then there is no gift-intent hand-off on mobile. " +
  "See mobile/src/platform/gift-intent-refused.ts.";

throw new Error(MESSAGE);
