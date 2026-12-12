/**
 * What a product grid owns, and what it must not decode.
 *
 * `/gifts` ships a real inconsistency: `useBrowseFilters` decodes
 * `?diet=` into state and re-serialises it on every write while
 * `GiftsClient` hard-codes `dietary: new Set()` into its predicate. So
 * `/gifts?diet=vegan` keeps the parameter in the address bar for ever,
 * filters nothing, and shows no removable chip — invisible, unremovable
 * state on a shared link. On a phone the same shape is a held set that
 * changes nothing and an "N filters" badge that over-reports.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { useEffect } from "react";
import { act, create } from "react-test-renderer";

import { SHIPPING_SCOPE_VALUES } from "@shared/browse-params";
import type { Category, Occasion, Product } from "@shared/types";

import { useBrowseFilters } from "@/browse/useBrowseFilters";

type Browse = ReturnType<typeof useBrowseFilters>;

const categories = [
  { id: "ct1", slug: "candles", name: "Candles", group: "gifts" },
] as unknown as Category[];
const occasions = [{ id: "oc1", slug: "diwali", name: "Diwali" }] as unknown as Occasion[];

const craft = {
  id: "p1",
  slug: "beeswax-candle",
  name: "Beeswax candle",
  vendorId: "vd1",
  categoryId: "ct1",
  kind: "craft",
  occasionIds: [],
  // A craft carries no dietary tags. Nobody asked, and nobody should.
  dietary: [],
  tags: [],
  images: [],
  rating: 0,
  reviewCount: 0,
  defaultWeightSku: "s1",
  weightOptions: [{ sku: "s1", label: "One", price: 400, mrp: 400, stock: 3 }],
  description: "",
} as unknown as Product;

let value: Browse;

function mount(initialQuery: string, facets?: { dietary?: boolean; view?: boolean }) {
  function Probe() {
    const browse = useBrowseFilters({
      products: [craft],
      categories,
      occasions,
      initialQuery,
      facets,
    });
    useEffect(() => {
      value = browse;
    });
    return null;
  }
  act(() => {
    create(<Probe />);
  });
}

test("a grid that does not apply dietary does not decode it either", () => {
  mount("diet=vegan", { dietary: false, view: false });
  expect(value.selectedDietary.size).toBe(0);
  // And it does not inflate the filter count, which is the visible half
  // of the same defect.
  expect(value.activeCount).toBe(0);
  expect(value.ownsDietary).toBe(false);
});

test("applying it would filter a craft catalogue to nothing — which is why it is off", () => {
  // Proof the facet is genuinely wrong here rather than merely unused:
  // with it owned, one ticked tag empties the grid.
  mount("diet=vegan", { dietary: true, view: true });
  expect(value.selectedDietary.size).toBe(1);
  expect(value.filtered).toHaveLength(0);
});

test("a grid with no view toggle ignores ?view=dishes", () => {
  mount("view=dishes", { dietary: false, view: false });
  expect(value.ownsView).toBe(false);
  expect(value.view).toBe("kitchens");
});

test("/shop still owns both by default", () => {
  mount("diet=vegan&view=dishes");
  expect(value.ownsDietary).toBe(true);
  expect(value.ownsView).toBe(true);
  expect(value.view).toBe("dishes");
});

test("the facets a grid DOES own still decode", () => {
  mount("category=candles&sale=1&occasion=diwali", { dietary: false, view: false });
  expect([...value.selectedCategories]).toEqual(["ct1"]);
  expect([...value.selectedOccasions]).toEqual(["oc1"]);
  expect(value.saleOnly).toBe(true);
});

test("there is one shipping order in the tree, and it is the shared constant", () => {
  // `GiftsClient` builds its pills from a literal `['national','local']`
  // while `SHIPPING_SCOPE_VALUES` is `['local','national']` — the same
  // two values with two orderings in one product. Everything here reads
  // the constant, so which order is friendlier to a gift shopper is an
  // argument about one line rather than a drift.
  const source = readFileSync(path.resolve(__dirname, "../src/browse/FilterSheet.tsx"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  expect(source).toContain("SHIPPING_SCOPE_VALUES");
  expect(source).not.toMatch(/\["national",\s*"local"\]/);
  expect(SHIPPING_SCOPE_VALUES).toEqual(["local", "national"]);
});
