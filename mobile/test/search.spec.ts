/**
 * Two things the web's `/search` gets wrong, and both are one-liners.
 */
import type { Product, Snack, Vendor } from "@shared/types";
import type { SearchResults } from "@shared/api/search";

import { dedupeSearch, firstParam } from "@/query/search";

describe("the query parameter is a URL, so it comes from anybody", () => {
  it("takes the first value of a repeated parameter", () => {
    // `/search?q=a&q=b` is a link anybody can construct or share. Both
    // Next and expo-router hand it back as `string[]`; the web route
    // declares `{ q?: string }`, narrows nothing, and calls
    // `query.trim()` on it — a TypeError, a 500, on the one route whose
    // whole input is a raw URL.
    expect(firstParam(["a", "b"])).toBe("a");
  });

  it("treats an absent or empty parameter as the ask-me state", () => {
    expect(firstParam(undefined)).toBe("");
    expect(firstParam([])).toBe("");
    expect(firstParam("mango")).toBe("mango");
  });
});

describe("a snack-flagged listing comes back twice", () => {
  // Since M20 a `Product` with `isSnack: true` is on the snacks menu AND
  // in the products catalogue, and neither list endpoint excludes the
  // other's rows. `listFlaggedProducts` maps the product straight
  // through — `id: product.id` — so the duplicate is exact and can be
  // removed by id rather than by a name heuristic.
  const shared = { id: "pr9", slug: "masala-chakli", name: "Masala Chakli" };

  const results: SearchResults = {
    query: "chakli",
    products: [shared as unknown as Product],
    vendors: [{ id: "vd1" } as unknown as Vendor],
    snacks: [
      shared as unknown as Snack,
      { id: "sn2", slug: "banana-chips", name: "Banana chips" } as unknown as Snack,
    ],
    // The server's own total: the sum of the three arms, counting the
    // flagged listing in both.
    total: 4,
  };

  it("shows it once and counts it once", () => {
    const out = dedupeSearch(results);
    expect(out.snacks.map((s) => s.id)).toEqual(["sn2"]);
    expect(out.duplicates).toBe(1);
    expect(out.total).toBe(3);
    expect(out.total).not.toBe(results.total);
  });

  it("drops it from the snack arm, never from the products one", () => {
    // The product card is the richer rendering — prices, sizes, the maker
    // line, the diet mark — and its route is the one a shopper wants.
    // Nothing is hidden: the listing is still on the Snacks screen, where
    // it is the only rendering there is.
    const out = dedupeSearch(results);
    expect(out.products.map((p) => p.id)).toEqual(["pr9"]);
  });

  it("leaves a result set with no overlap alone", () => {
    const clean = { ...results, products: [], total: 3 };
    const out = dedupeSearch(clean);
    expect(out.snacks).toHaveLength(2);
    expect(out.duplicates).toBe(0);
    expect(out.total).toBe(3);
  });
});
