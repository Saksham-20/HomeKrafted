import { compareFeatured, isFeatured } from "@/lib/featured-order";
import type { Product } from "@/lib/types";

/**
 * How the home page's product shelves are ordered when nobody has curated
 * them (2026-09-19).
 *
 * The four "Bestsellers" / "Trending" rails read an admin-curated
 * collection when there is one. When the collection is missing or empty
 * they fall back to the catalogue itself, and so does the in-house
 * "By HomeKrafted" shelf. Both used to mean "highest rated"; both now
 * lead with the listings an admin **featured**, in the admin's order,
 * because "feature this" that does nothing on the home page is not a
 * feature. Pure and clock-free, so the Server Component and a test agree.
 */

/**
 * Featured first (in the admin's order), then rating, then review count,
 * then **newest** (2026-12-13). The last one matters more than it looks: on a
 * young catalogue most listings tie at no reviews, and the tie used to fall
 * to whatever order the API returned — so a maker who joined last week was
 * reliably at the back. Newest-first among equals is the cold-start boost
 * marketplaces give new sellers, without promoting them over earned ratings.
 */
export function compareTopRated(a: Product, b: Product): number {
  return (
    compareFeatured(a, b) ||
    b.rating - a.rating ||
    b.reviewCount - a.reviewCount ||
    newestFirst(a, b)
  );
}

function newestFirst(a: Product, b: Product): number {
  const at = a.createdAt ? Date.parse(a.createdAt) : 0;
  const bt = b.createdAt ? Date.parse(b.createdAt) : 0;
  return bt - at;
}

/** At most this many of one maker's listings in a rail, unless the rail would otherwise run short. */
export const MAX_PER_MAKER = 2;

/**
 * Re-rank a sorted list so no maker crowds a rail (2026-12-13). Marketplaces
 * diversify their front pages for two reasons that both apply here: a
 * shopper scanning ten cards learns more from ten makers than from one, and
 * a new maker only gets seen if the best-reviewed shop cannot take every
 * slot. Order is otherwise kept: each pass walks the list in rank order.
 *
 * Each slot takes the best-ranked card left that is (1) from a maker under
 * `MAX_PER_MAKER` and not the maker of the card just placed; failing that,
 * (2) any maker under the cap; failing that, (3) the best card left — so a
 * catalogue of one or two makers still fills the rail.
 */
export function diversifyByMaker(sorted: readonly Product[], limit: number): Product[] {
  const pool = [...sorted];
  const out: Product[] = [];
  const held = new Map<string, number>();
  const underCap = (product: Product) => (held.get(product.vendorId) ?? 0) < MAX_PER_MAKER;

  while (out.length < limit && pool.length > 0) {
    const previous = out[out.length - 1]?.vendorId;
    let index = pool.findIndex((product) => underCap(product) && product.vendorId !== previous);
    if (index < 0) index = pool.findIndex(underCap);
    if (index < 0) index = 0;
    const [chosen] = pool.splice(index, 1);
    out.push(chosen);
    held.set(chosen.vendorId, (held.get(chosen.vendorId) ?? 0) + 1);
  }
  return out;
}

/**
 * The uncurated rail: `products` are already this rail's kind, live and in
 * stock. Returns at most `limit`, featured first, then top-rated.
 *
 * **A featured listing is in the pool whether or not anybody has reviewed
 * it.** The reviewed-only pool exists so a rail called "most loved" is not
 * led by a tie of zeros (a listing somebody has reviewed is one somebody
 * loved); a listing an admin deliberately placed is the opposite of a tie
 * of zeros, and filtering it out would make featuring a new listing do
 * nothing here whenever any other listing has a review. With no reviews
 * anywhere the pool is everything, as before.
 */
export function uncuratedRail(products: readonly Product[], limit: number): Product[] {
  const anyReviewed = products.some((p) => p.reviewCount > 0);
  const sorted = products
    .filter((p) => isFeatured(p) || !anyReviewed || p.reviewCount > 0)
    .sort(compareTopRated);
  return diversifyByMaker(sorted, limit);
}

/**
 * "Just added" — the newest listings, diversified the same way. Unfiltered by
 * reviews on purpose: this is the one rail whose job is to show what nobody
 * has rated yet.
 */
export function newArrivalsRail(products: readonly Product[], limit: number): Product[] {
  const sorted = [...products].filter((p) => p.createdAt).sort(newestFirst);
  return diversifyByMaker(sorted, limit);
}
