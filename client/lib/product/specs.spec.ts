import { formatPrepNotice, productSpecs } from "./specs";
import type { Product } from "@/lib/types";

describe("productSpecs", () => {
  it("lists only what the maker stated, declarations and seller last", () => {
    const product = { ingredients: "Jaggery, sesame", netQuantity: 250, netQuantityUnit: "g", countryOfOrigin: "India" } as Product;
    expect(productSpecs(product, "Asha's Kitchen, Mohali")).toEqual([
      { k: "Ingredients", v: "Jaggery, sesame" },
      { k: "Net quantity", v: "250 g" },
      { k: "Country of origin", v: "India" },
      { k: "Sold by", v: "Asha's Kitchen, Mohali" },
    ]);
    expect(productSpecs({} as Product)).toEqual([]);
  });

  it("words a notice period", () => {
    expect([formatPrepNotice(45), formatPrepNotice(180), formatPrepNotice(2880)]).toEqual(["45 mins", "3 hours", "2 days"]);
  });
});
