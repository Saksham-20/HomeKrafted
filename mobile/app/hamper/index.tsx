/**
 * Gift hampers — the catalogue filtered on `Product.isHamper`.
 *
 * **A hamper is an ordinary listing with a flag, and there is no
 * builder.** The buyer-assembled wizard (box tier, then fill from the
 * catalogue) was deleted in M18; a HomeKrafter assembles and prices one
 * themselves. The flag must stay **only** a filter — the moment it
 * decides visibility, pricing or eligibility, the duplication comes back.
 * So a hamper also appears in Gifts, in Food, in search and in its own
 * category: hiding it there would cost the kitchen sales for ticking a
 * box.
 *
 * Not a tab. The web traded this nav slot away in M35 — /hamper listed
 * one product, and a top-three slot has to carry a catalogue. It comes
 * back when there are roughly six or more live, and until then it is
 * reached from Gifts and from the occasion hubs.
 */
import { useMemo } from "react";

import { ProductGridScreen } from "@/browse/ProductGridScreen";
import { useLocation } from "@/location/LocationContext";
import { useCategories, useHamperProducts, useOccasions, useVendors } from "@/query/catalogue";

export default function HamperScreen() {
  const { coords, ready } = useLocation();
  const products = useHamperProducts(coords);
  const vendors = useVendors();
  const categories = useCategories();
  const occasions = useOccasions();

  const vendorNameById = useMemo(
    () => new Map((vendors.data ?? []).map((v) => [v.id, v.name])),
    [vendors.data],
  );
  const hamperCategories = useMemo(() => {
    const usedIds = new Set((products.data ?? []).map((p) => p.categoryId));
    return (categories.data ?? []).filter(
      (cat) => cat.group === "craft" || usedIds.has(cat.id),
    );
  }, [categories.data, products.data]);

  return (
    <ProductGridScreen
      title="Gift hampers"
      lead="Put together by one HomeKrafter, packed as one box."
      noun={{ one: "hamper", many: "hampers" }}
      surface="hamper"
      products={products.data ?? []}
      categories={hamperCategories}
      occasions={occasions.data ?? []}
      vendorNameById={vendorNameById}
      loading={!ready || products.isPending || vendors.isPending || categories.isPending}
      error={products.error ?? vendors.error ?? categories.error ?? occasions.error}
      onRetry={() => void products.refetch()}
      emptyBody="No HomeKrafter near you has a hamper listed yet. Change your area, or browse gifts one at a time."
    />
  );
}
