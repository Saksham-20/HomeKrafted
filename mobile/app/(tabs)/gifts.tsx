/**
 * Handcrafted gifts — a product grid, and that is the point.
 *
 * The asymmetry with Food is deliberate: buying a candle is not a
 * decision about whose kitchen it came from in the way ordering a curry
 * is, so this half stays a grid of things rather than a grid of people.
 * See `ProductGridScreen` for what the two halves do share.
 *
 * `getCraftProducts`, never `getProducts` — the same `kind` split
 * `/gifts` has browsed on since M20, and the same predicate
 * `courier-eligibility.ts` books a rider on, so what a buyer sees here is
 * exactly what a courier collects.
 */
import { useMemo } from "react";

import { ProductGridScreen } from "@/browse/ProductGridScreen";
import { useLocation } from "@/location/LocationContext";
import { useCategories, useCraftProducts, useOccasions, useVendors } from "@/query/catalogue";

export default function GiftsScreen() {
  const { coords, ready } = useLocation();
  const products = useCraftProducts(coords);
  const vendors = useVendors();
  const categories = useCategories();
  const occasions = useOccasions();

  const vendorNameById = useMemo(
    () => new Map((vendors.data ?? []).map((v) => [v.id, v.name])),
    [vendors.data],
  );

  return (
    <ProductGridScreen
      title="Handcrafted gifts"
      lead="Made by hand, by people you can read about."
      noun={{ one: "gift", many: "gifts" }}
      surface="gifts"
      products={products.data ?? []}
      categories={categories.data ?? []}
      occasions={occasions.data ?? []}
      vendorNameById={vendorNameById}
      loading={!ready || products.isPending || vendors.isPending || categories.isPending}
      error={products.error ?? vendors.error ?? categories.error ?? occasions.error}
      onRetry={() => void products.refetch()}
      emptyBody="We are still signing up makers who ship to you. Change your area to see who is working elsewhere in the tricity."
    />
  );
}
