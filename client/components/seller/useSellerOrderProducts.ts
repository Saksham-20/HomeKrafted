import { useEffect, useState } from "react";
import { getSellerListings } from "@/lib/api";
import type { Product } from "@/lib/types";

export function useSellerOrderProducts(vendorId?: string) {
  const [catalogue, setCatalogue] = useState<{ vendorId: string; products: Product[] }>();
  useEffect(() => {
    if (!vendorId) return;
    let active = true;
    void getSellerListings(vendorId).then(
      (products) => { if (active) setCatalogue({ vendorId, products }); },
      () => { if (active) setCatalogue(undefined); },
    );
    return () => { active = false; };
  }, [vendorId]);

  return catalogue?.vendorId === vendorId ? catalogue?.products : undefined;
}
