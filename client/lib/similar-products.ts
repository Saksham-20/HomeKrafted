import { isPurchasable } from "@/lib/catalog-availability";
import { compareTopRated, diversifyByMaker } from "@/lib/home-rails";
import type { Product } from "@/lib/types";

/**
 * "More like this" (2026-12-13): buyable listings on the same shelf from
 * **other** makers (this maker's own are already offered beside the
 * price), ranked like the home rails and at most two per maker. Same
 * delivery reach only, so a campus-only listing never suggests one that
 * cannot reach the same buyer. Pure: the app can share it.
 */
export function similarProducts(product: Product, candidates: readonly Product[], limit = 8): Product[] {
  const scope = product.shippingScope ?? "local";
  const pool = candidates
    .filter(
      (p) =>
        p.id !== product.id &&
        p.vendorId !== product.vendorId &&
        p.categoryId === product.categoryId &&
        (p.shippingScope ?? "local") === scope &&
        isPurchasable(p),
    )
    .sort(compareTopRated);
  return diversifyByMaker(pool, limit);
}

/**
 * "Picked for you" (2026-12-13): from the shelves of what a shopper looked
 * at lately, the buyable listings they have **not** opened — the shelf of
 * the most recent view first, then the best rated, at most two per maker.
 * `viewed` is newest first, as `lib/recently-viewed.ts` keeps it.
 */
export function pickedForYou(viewed: readonly Product[], candidates: readonly Product[], limit = 10): Product[] {
  const seen = new Set(viewed.map((p) => p.id));
  const shelves = [...new Set(viewed.map((p) => p.categoryId))];
  const shelfRank = (p: Product) => shelves.indexOf(p.categoryId);
  const pool = candidates
    .filter((p) => !seen.has(p.id) && shelfRank(p) >= 0 && isPurchasable(p))
    .sort((a, b) => shelfRank(a) - shelfRank(b) || compareTopRated(a, b));
  return diversifyByMaker(pool, limit);
}
