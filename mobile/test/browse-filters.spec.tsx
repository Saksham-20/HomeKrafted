/**
 * The browse state — what a deep link decodes to, and what the counts count.
 *
 * The codec is `client/lib/browse-params.ts`, imported unchanged, so
 * these also assert that a `homekrafted.in` link opens the same narrowed
 * screen here that it opens in a browser.
 */
import { useEffect } from "react";
import { act, create } from "react-test-renderer";

import type { Category, Occasion, Product } from "@shared/types";

import { priceBandsFor } from "@/browse/price-bands";
import { priceBoundsOf, useBrowseFilters } from "@/browse/useBrowseFilters";

type Browse = ReturnType<typeof useBrowseFilters>;

const categories = [
  { id: "ct1", slug: "pickles", name: "Pickles", group: "food" },
  { id: "ct7", slug: "for-her", name: "For Her", group: "gifts" },
] as unknown as Category[];

const occasions = [{ id: "oc1", slug: "diwali", name: "Diwali" }] as unknown as Occasion[];

function product(over: Partial<Product> = {}): Product {
  return {
    id: "p1",
    slug: "p1",
    name: "Mango Thokku",
    vendorId: "vd1",
    categoryId: "ct1",
    occasionIds: [],
    dietary: [],
    tags: [],
    images: [],
    rating: 0,
    reviewCount: 0,
    defaultWeightSku: "s1",
    weightOptions: [{ sku: "s1", label: "250 g", price: 200, mrp: 200 }],
    description: "",
    ...over,
  } as unknown as Product;
}

let value: Browse;

function mount(products: Product[], initialQuery = "") {
  function Probe() {
    const browse = useBrowseFilters({ products, categories, occasions, initialQuery });
    useEffect(() => {
      value = browse;
    });
    return null;
  }
  act(() => {
    create(<Probe />);
  });
}

test("a deep link decodes to the same filters the web would show", () => {
  mount([product()], "category=pickles&diet=non-vegetarian&sale=1");
  expect([...value.selectedCategories]).toEqual(["ct1"]);
  // The pair the web's private allowlist used to drop on the way in.
  expect([...value.selectedDietary]).toEqual(["non-vegetarian"]);
  expect(value.saleOnly).toBe(true);
});

test("an unknown slug shows the catalogue, not an empty grid", () => {
  // A link to a shelf that has since been renamed must not filter to
  // nothing — that reads as a broken site rather than a stale link.
  mount([product()], "category=achaar");
  expect(value.selectedCategories.size).toBe(0);
  expect(value.filtered).toHaveLength(1);
});

test("M58 — a secondary shelf matches and counts", () => {
  const multi = product({ categoryIds: ["ct7"] } as Partial<Product>);
  mount([multi]);
  expect(value.counts.category.get("ct1")).toBe(1);
  // Counted on BOTH shelves. Before the fix this read `undefined`, and a
  // zero-count chip is dimmed and disabled — an unpressable tile over a
  // shelf with a listing on it.
  expect(value.counts.category.get("ct7")).toBe(1);

  act(() => value.toggleCategory("ct7"));
  expect(value.filtered).toHaveLength(1);
});

test("price bounds are guarded — an empty catalogue is null, not Infinity", () => {
  // `ShopClient` computes Math.min(...[]) with no guard and hands
  // Infinity/-Infinity to its slider and its URL clamp; GiftsClient, the
  // same machinery one directory over, has the guard. The shared version
  // takes it.
  expect(priceBoundsOf([])).toBeNull();
  mount([]);
  expect(value.priceBounds).toBeNull();
  expect(value.priceNarrowed).toBe(false);
});

test("the price range clamps to what is loaded", () => {
  // A URL written when the catalogue was wider must not hide rows the
  // sheet says are there.
  mount([product(), product({ id: "p2", weightOptions: [{ sku: "s2", label: "1 kg", price: 400, mrp: 400 }] } as Partial<Product>)], "minPrice=1&maxPrice=9999");
  expect(value.priceRange).toEqual([200, 400]);
  expect(value.filtered).toHaveLength(2);
});

test("clearing drops every facet, including price", () => {
  mount([product()], "category=pickles&diet=vegetarian&sale=1&minPrice=100&maxPrice=150");
  expect(value.activeCount).toBeGreaterThan(0);
  act(() => value.clearFilters());
  expect(value.activeCount).toBe(0);
  expect(value.priceNarrowed).toBe(false);
});

test("kitchens is the default view", () => {
  // The whole reason /shop exists in this shape. A tab labelled Food
  // that opens a dish wall reverses it.
  mount([product()]);
  expect(value.view).toBe("kitchens");
});

describe("price bands", () => {
  it("offers nothing when there is nothing to narrow", () => {
    expect(priceBandsFor(null)).toEqual([]);
    // Three identical bands over a one-price catalogue is a control that
    // cannot change anything.
    expect(priceBandsFor([200, 240])).toEqual([]);
  });

  it("cuts the observed range, not a hardcoded ladder", () => {
    const bands = priceBandsFor([80, 400]);
    expect(bands).toHaveLength(3);
    expect(bands[0].min).toBe(80);
    expect(bands[2].max).toBe(400);
    // Contiguous — a gap between bands is a price nothing can be found at.
    expect(bands[0].max).toBe(bands[1].min);
    expect(bands[1].max).toBe(bands[2].min);
  });

  it("falls back to two bands rather than repeating one", () => {
    const bands = priceBandsFor([100, 260]);
    expect(bands.length).toBeGreaterThanOrEqual(2);
    const labels = new Set(bands.map((b) => b.label));
    expect(labels.size).toBe(bands.length);
  });
});
