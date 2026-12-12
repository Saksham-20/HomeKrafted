/**
 * What a waiting screen says — and there are **two tiers**, because the
 * codebase has two and applying one rule to both goes wrong immediately.
 *
 * `client/lib/kitchen-copy.ts` holds ten atmospheric lines and is imported
 * in 26 files; every other waiting screen on the web writes its own
 * sentence, and those sentences carry information the module's do not
 * ("Loading your address book"). Take the rule literally — "loading copy
 * comes from `kitchen-copy.ts`" — and somebody waiting on their own order
 * history gets "Warming up the tawa", which is charming exactly once and
 * then reads as a site that does not know what it is doing (DS-2).
 *
 * So:
 *
 * * **Atmosphere** where the wait *is* the product's character — browsing,
 *   checkout, a kitchen saving its own work. `kitchenLoading()`.
 * * **"Loading your ___"** for anything rendering the signed-in person's
 *   own records. Plain, specific, and it names the thing.
 *
 * The determinism rule survives the port even though its original reason
 * did not. `kitchenLoading()` hashes a stable surface key because on the
 * web a random pick made the server and the browser disagree (React #418).
 * There is no SSR here — and a line that changes on every re-render while
 * somebody is looking at it is still worse than one that does not, so the
 * stable key stays.
 */
import { GENERAL_LOADING, MAKER_LOADING, CHECKOUT_LOADING, kitchenLoading } from "@shared/kitchen-copy";

export { GENERAL_LOADING, MAKER_LOADING, CHECKOUT_LOADING, kitchenLoading };

/**
 * Tier two. `noun` is the person's own thing, lowercase, as they would say
 * it: "your orders", "your address book", "your wallet".
 */
export function loadingOwn(noun: string): string {
  return `Loading ${noun}…`;
}

/**
 * The line under a skeleton, picked by tier.
 *
 * `surface` is the stable key — a route name is the right thing to pass,
 * so one screen keeps one line.
 */
export function loadingLine(
  surface: string,
  options: { own?: string; set?: readonly string[] } = {},
): string {
  if (options.own) return loadingOwn(options.own);
  return kitchenLoading(surface, options.set ?? GENERAL_LOADING);
}
