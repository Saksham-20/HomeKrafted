/**
 * Site search — one fan-out, and one correction to what comes back.
 *
 * `search()` is a fan-out over `/products`, `/vendors` and `/snacks`
 * rather than a fourth endpoint, deliberately: each of those already
 * carries the right visibility rules (the M22 allowlist, the paused-item
 * check, the delivery radius), and a dedicated search route would be a
 * fourth copy of "what is a buyer allowed to see".
 *
 * **A snack-flagged listing comes back from both arms.** Since M20 a
 * `Product` with `isSnack: true` is on the snacks menu *and* in the
 * products catalogue, and neither list endpoint excludes the other's
 * rows: `ProductsService.list`'s `where` never mentions `isSnack`, and
 * `SnacksService.listFlaggedProducts` maps the product straight through
 * — `id: product.id`, `slug: product.slug`. So a query matching such a
 * listing renders it twice on one page and counts it twice in the
 * heading. Because the flagged row keeps the product's own id, the
 * de-duplication is exact rather than a name heuristic.
 *
 * Dropped from the snacks side, not the products side: the product card
 * is the richer rendering (prices, sizes, the maker line, the diet mark)
 * and its route is the one a shopper wants. Nothing is hidden — the
 * listing is still on the Snacks screen, where it is the only rendering.
 */
import { useQuery } from "@tanstack/react-query";

import { search, type SearchResults } from "@shared/api/search";
import type { Coords } from "@shared/geo";

import { coordsKey } from "./catalogue";

/**
 * A route parameter is whatever somebody typed into a link.
 *
 * expo-router hands back `string | string[]` for the same reason Next
 * does — a repeated parameter is legal in a URL. `/search?q=a&q=b` is a
 * link anybody can construct or share, and the web's route declares
 * `{ q?: string }`, narrows nothing, and calls `query.trim()` on an
 * array: a TypeError, a 500, on the one route whose input is a raw URL.
 * First value wins here, and a missing one is the empty string, which is
 * already the "ask me something" state.
 */
export function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export interface DedupedSearch extends SearchResults {
  /** How many rows the snack arm returned that the product arm already had. */
  duplicates: number;
}

export function dedupeSearch(results: SearchResults): DedupedSearch {
  const productIds = new Set(results.products.map((p) => p.id));
  const snacks = results.snacks.filter((snack) => !productIds.has(snack.id));
  return {
    ...results,
    snacks,
    duplicates: results.snacks.length - snacks.length,
    // Recomputed, not carried: the server's `total` is the sum of the
    // three arms and counts a flagged listing twice.
    total: results.products.length + results.vendors.length + snacks.length,
  };
}

export function useSearch(query: string, coords?: Coords) {
  return useQuery({
    queryKey: ["search", query, coordsKey(coords)],
    queryFn: async () => dedupeSearch(await search(query, coords)),
    // An empty box is not a request. `search()` answers an empty result
    // for a blank query anyway; not firing keeps it out of the cache too.
    enabled: query.trim().length > 0,
  });
}
