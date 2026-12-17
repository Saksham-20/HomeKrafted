"use client";

import { MakerOrderDetailClient } from "./MakerOrderDetailClient";
import { SnackOrderDetailClient } from "./SnackOrderDetailClient";

export interface SellerOrderDetailClientProps {
  orderId: string;
  /** `"snack"` for a WhatsApp snack order; anything else is a marketplace order. */
  kind?: string;
}

/**
 * `/seller/orders/[id]` — M10b type router, same reasoning as
 * `SellerOrdersClient` above (a maker `Order` and a snack `SnackOrder`
 * are unrelated shapes with unrelated status unions, so each gets its
 * own detail screen; this only picks which one to render).
 *
 * The link says which (`?kind=snack`), not the seller's specialties: a
 * maker who sells snacks *and* takes marketplace orders was sent to the
 * snack screen for every order, and an emailed order link had no way in.
 */
export function SellerOrderDetailClient({ orderId, kind }: SellerOrderDetailClientProps) {
  if (kind === "snack") {
    return <SnackOrderDetailClient orderId={orderId} />;
  }
  return <MakerOrderDetailClient orderId={orderId} />;
}
