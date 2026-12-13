import type { Product } from "@/lib/types";

/** One row of a product's details, as the web's Details tab and the app's product screen show it. */
export interface ProductSpec {
  k: string;
  v: string;
}

/** "45 mins" / "3 hours" / "2 days" — a maker's notice period in words. */
export function formatPrepNotice(mins: number): string {
  if (mins < 60) return `${mins} mins`;
  if (mins < 60 * 24) {
    const hours = Math.round(mins / 60);
    return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  }
  const days = Math.round(mins / (60 * 24));
  return `${days} ${days === 1 ? "day" : "days"}`;
}

/**
 * A listing's details, in one order for web and app (2026-12-13). Includes the
 * label declarations a marketplace must show (Legal Metrology / E-Commerce
 * Rules) — only as the maker stated them, nothing filled in. `seller` is
 * "Name, area"; never a street address.
 */
export function productSpecs(product: Product, seller?: string): ProductSpec[] {
  return [
    product.dimensions && { k: "Dimensions", v: product.dimensions },
    product.material && { k: "Material", v: product.material },
    product.ingredients && { k: "Ingredients", v: product.ingredients },
    product.shelfLife && { k: "Shelf life", v: product.shelfLife },
    product.storageInstructions && { k: "Storage", v: product.storageInstructions },
    product.careInstructions && { k: "Care", v: product.careInstructions },
    product.prepTimeMins && { k: "Prep notice", v: formatPrepNotice(product.prepTimeMins) },
    product.madeIn && { k: "Made in", v: product.madeIn },
    product.genericName && { k: "Product", v: product.genericName },
    product.netQuantity !== undefined && {
      k: "Net quantity",
      v: `${product.netQuantity}${product.netQuantityUnit ? ` ${product.netQuantityUnit}` : ""}`,
    },
    product.countryOfOrigin && { k: "Country of origin", v: product.countryOfOrigin },
    seller && { k: "Sold by", v: seller },
  ].filter((row): row is ProductSpec => Boolean(row));
}
