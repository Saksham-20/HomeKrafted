import { similarProducts } from "./similar-products";
import type { Product } from "@/lib/types";

const base = { categoryId: "c1", vendorId: "v1", rating: 4, reviewCount: 1, shippingScope: "local" } as const;
function make(id: string, over: Partial<Product> = {}): Product {
  return {
    id,
    slug: id,
    name: id,
    ...base,
    moderationStatus: "active",
    isAvailable: true,
    weightOptions: [{ sku: `${id}-s`, label: "One", price: 100, stock: 3 }],
    defaultWeightSku: `${id}-s`,
    ...over,
  } as unknown as Product;
}

describe("similarProducts", () => {
  const me = make("me");

  it("keeps same-shelf listings from other makers, best rated first", () => {
    const got = similarProducts(me, [
      me,
      make("own", { vendorId: "v1" }),
      make("other-shelf", { vendorId: "v2", categoryId: "c2" }),
      make("ok-low", { vendorId: "v2", rating: 3 }),
      make("ok-high", { vendorId: "v3", rating: 5 }),
    ]);
    expect(got.map((p) => p.id)).toEqual(["ok-high", "ok-low"]);
  });

  it("drops what cannot be bought or cannot reach the same buyer", () => {
    const got = similarProducts(me, [
      make("sold-out", { vendorId: "v2", weightOptions: [{ sku: "x", label: "One", price: 1, stock: 0 }], defaultWeightSku: "x" } as Partial<Product>),
      make("paused", { vendorId: "v2", isAvailable: false }),
      make("national", { vendorId: "v2", shippingScope: "national" }),
      make("fine", { vendorId: "v2" }),
    ]);
    expect(got.map((p) => p.id)).toEqual(["fine"]);
  });

  it("gives one maker at most two places", () => {
    const many = ["a", "b", "c", "d"].map((id) => make(id, { vendorId: "v2" }));
    expect(similarProducts(me, [...many, make("e", { vendorId: "v3", rating: 1 })], 3).filter((p) => p.vendorId === "v2")).toHaveLength(2);
  });
});

describe("pickedForYou", () => {
  it("leads with the latest shelf, skips what they opened and other shelves", async () => {
    const { pickedForYou } = await import("./similar-products");
    const viewed = [make("v-new", { categoryId: "c2" }), make("v-old", { categoryId: "c1" })];
    const got = pickedForYou(viewed, [
      ...viewed,
      make("c1-top", { categoryId: "c1", vendorId: "v2", rating: 5 }),
      make("c2-low", { categoryId: "c2", vendorId: "v3", rating: 2 }),
      make("c9", { categoryId: "c9", vendorId: "v4" }),
    ]);
    expect(got.map((p) => p.id)).toEqual(["c2-low", "c1-top"]);
  });
});
