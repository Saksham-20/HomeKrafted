"use client";

import { makerOrderAction, makerOrderStatus, orderKind } from "@/lib/sell/kind-copy";
import { useSellerOrderProducts } from "./useSellerOrderProducts";
import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { RouteSkeleton } from "@/components/feedback/RouteSkeleton";
import { kitchenLoading, MAKER_LOADING } from "@/lib/kitchen-copy";
import { NotFoundCard } from "@/components/feedback/NotFoundCard";
import { StatusTimeline, type StatusTimelineStep } from "@/components/ui/StatusTimeline";
import { ParcelTracking } from "@/components/shipping/ParcelTracking";
import { getSellerOrderConsignments } from "@/lib/api/shipping";
import { OrderStatusPill } from "./OrderStatusPill";
import { SellerPageHeader } from "./SellerPageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  FULFILLMENT_SEQUENCE,
  advanceSellerOrderStatus,
  getAddressById,
  getSellerOrder,
  nextFulfillmentStatus,
  apiErrorMessage,
} from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/format";
import { orderDeliveryWhen } from "@/lib/delivery-slots";
import type { Address, SellerOrder } from "@/lib/types";
import { paymentMethodLabel } from "@/lib/orders/payment-method";
import styles from "./MakerOrderDetailClient.module.css";

export interface MakerOrderDetailClientProps {
  orderId: string;
}

/**
 * `/seller/orders/[id]` — order detail with a `StatusTimeline` over the
 * fulfilment pipeline and an "advance to next status" action. Since M37
 * the payload is the seller-scoped `SellerOrder`: only this kitchen's own
 * line items arrive, and `itemsSubtotal` is their share rather than the
 * buyer's total. On an order shared with another kitchen (`multiVendor`),
 * `shipped`/`delivered` are recorded by the Homekrafted team — the button
 * explains instead of offering a move that the server would 403.
 */
export function MakerOrderDetailClient({ orderId }: MakerOrderDetailClientProps) {
  const { ready, seller } = useAuth();
  const products = useSellerOrderProducts(seller?.vendorId);
  const [order, setOrder] = useState<SellerOrder | undefined>(undefined);
  const [address, setAddress] = useState<Address | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [advancing, setAdvancing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!seller?.vendorId) return;
    const found = await getSellerOrder(seller.vendorId, orderId);
    setOrder(found);
    if (found) {
      const addressId = found.shippingAddressIds[0];
      if (addressId) setAddress(await getAddressById(addressId));
    }
    setLoading(false);
  }, [seller, orderId]);

  useEffect(() => {
    if (!ready || !seller?.vendorId) return;
    (async () => {
      await load();
    })();
  }, [ready, seller, load]);

  async function handleAdvance() {
    if (!seller?.vendorId) return;
    setAdvancing(true);
    setError(null);
    try {
      await advanceSellerOrderStatus(seller.vendorId, orderId);
      await load();
    } catch (err) {
      // A refused advance used to leave the button on "Updating…"
      // permanently, with the order unmoved and nothing said — on the
      // screen a HomeKrafter uses to run every order they take.
      setError(apiErrorMessage(err, "Couldn't update this order. Try again."));
    } finally {
      setAdvancing(false);
    }
  }

  // Hoisted above every early return — this component returns early both
  // while loading and for a missing order, and hooks must run in the same
  // order on every render.
  const loadParcels = useCallback(() => getSellerOrderConsignments(orderId), [orderId]);

  if (!ready || loading) {
    return <RouteSkeleton variant="page" message={kitchenLoading("seller/maker-order", MAKER_LOADING)} />;
  }

  if (!order) {
    return (
      <NotFoundCard
        title="We couldn’t find that order"
        body="No order containing one of your items matches this id. It may have been opened from a stale tab."
        backHref="/seller/orders"
        backLabel="Back to orders"
      />
    );
  }

  const kind = orderKind(order.items, products);
  const campus = order.deliveryMode === "isb-campus";
  const orderLabel = kind === "food" ? "Food order" : kind === "craft" ? "Gift order" : "Order";
  const linesLabel = kind === "food" ? "Your food" : kind === "craft" ? "Your gifts" : "Your items";
  const isTerminalNonDelivered = order.status === "cancelled" || order.status === "returned";
  const next = nextFulfillmentStatus(order.status);
  const currentIndex = FULFILLMENT_SEQUENCE.indexOf(order.status);

  const steps: StatusTimelineStep[] = FULFILLMENT_SEQUENCE.map((status, index) => ({
    label: makerOrderStatus(status, kind, campus),
    done: currentIndex >= 0 && index <= currentIndex,
    current: currentIndex >= 0 && index === currentIndex,
  }));

  return (
    <div>
      <SellerPageHeader
        title={`${orderLabel} #${order.orderNumber}`}
        subtitle={`Placed ${formatDate(order.placedAt)}`}
        actions={<OrderStatusPill status={order.status} kind={kind} campus={campus} />}
        back={{ href: "/seller/orders", label: "Orders" }}
      />

      <div className={styles.grid}>
        <div>
          <Card className={styles.card}>
            <h2 className={styles.cardTitle}>{linesLabel}</h2>
            {order.items.map((item) => (
              <div key={item.id} className={styles.itemRow}>
                <div>
                  <div className={styles.itemName}>{item.name}</div>
                  <div className={styles.itemMeta}>
                    Qty {item.quantity}
                    {item.giftWrap ? " · gift wrapped" : ""}
                  </div>
                  {/* G4: hand work, so it sits on the line it belongs to, word for word. */}
                  {item.personalisation && (
                    <div className={styles.giftMessage}>
                      <span className={styles.giftMessageLabel}>Personalise — put this on it</span>
                      <p className={styles.giftMessageText}>“{item.personalisation}”</p>
                    </div>
                  )}
                </div>
                <span className={styles.itemPrice}>{formatCurrency(item.price * item.quantity)}</span>
              </div>
            ))}
            {/* The card the buyer asked for, in their own words. This is
                work the HomeKrafter has to do by hand before the parcel
                goes out, so it belongs on the screen they pack from —
                the message was stored from the day gifting shipped and
                was shown on no screen at all. */}
            {order.gift?.message && (
              <div className={styles.giftMessage}>
                <span className={styles.giftMessageLabel}>Message card — write this out</span>
                <p className={styles.giftMessageText}>“{order.gift.message}”</p>
              </div>
            )}
            {order.items.some((item) => item.giftWrap) && (
              <p className={styles.itemMeta}>Gift wrap requested.</p>
            )}
            {order.multiVendor && (
              <p className={styles.itemMeta}>
                Another HomeKrafter&apos;s items are also on this order — only yours are
                listed here.
              </p>
            )}
          </Card>

          <Card className={clsx(styles.card, styles.cardSpaced)}>
            <h2 className={styles.cardTitle}>Fulfilment status</h2>
            {isTerminalNonDelivered ? (
              <p className={styles.terminalNote}>
                This order was {order.status} — no further status changes.
              </p>
            ) : (
              <>
                <StatusTimeline steps={steps} orientation="horizontal" />
              {/* The waybill goes on the box, so the HomeKrafter is the
                  one role that is shown it. Also carries the rider's name
                  and number, which is what a kitchen needs when somebody
                  is at the door. */}
              {kind !== "food" && !campus && <ParcelTracking heading={kind === "craft" ? "Gift courier pickup" : "Parcel tracking"} load={loadParcels} showWaybill />}
                {next &&
                  (order.multiVendor && (next === "shipped" || next === "delivered") ? (
                    <p className={styles.terminalNote}>
                      This order also contains another HomeKrafter&apos;s items, so
                      {kind === "craft" && !campus ? "shipping and delivery" : "fulfilment updates"} are recorded for the whole order at once
                      by the Homekrafted team. Mention order #{order.orderNumber} to
                      support when your part is ready.
                    </p>
                  ) : (
                    <Button variant="primary" onClick={handleAdvance} disabled={advancing}>
                      {advancing ? "Updating…" : makerOrderAction(next, kind, campus)}
                    </Button>
                  ))}
                {error && (
                  <p className={styles.error} role="alert">
                    {error}
                  </p>
                )}
              </>
            )}
          </Card>
        </div>

        <div>
          <Card className={styles.card}>
            <h2 className={styles.cardTitle}>Your share</h2>
            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>{linesLabel}</span>
              <span>{formatCurrency(order.itemsSubtotal)}</span>
            </div>
            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>Payment</span>
              <span>{paymentMethodLabel(order.paymentMethod)}</span>
            </div>
            {/* 2026-11-29 — the buyer named a day and time (cakes, flowers, combos). */}
            {orderDeliveryWhen(order) && (
              <div className={styles.metaRow}>
                <span className={styles.metaLabel}>Deliver</span>
                <span>{orderDeliveryWhen(order)}</span>
              </div>
            )}
            {/* 2026-09-17 — the kitchen's part ends at "packed" either
                way, but without this the screen implies a courier will
                collect. For a campus order Homekrafted collects it. */}
            {order.deliveryMode === "isb-campus" && (
              <div className={styles.metaRow}>
                <span className={styles.metaLabel}>Collection</span>
                <span>
                  {order.pickupSpot
                    ? `We collect this one — ISB campus, ${order.pickupSpot}`
                    : "We collect this one — ISB campus hand-delivery"}
                </span>
              </div>
            )}
            <p className={styles.itemMeta}>
              This is the figure your payout is computed from — the buyer&apos;s
              basket total isn&apos;t shown here.
            </p>
          </Card>

          {address && (
            <Card className={clsx(styles.card, styles.cardSpaced)}>
              <h2 className={styles.cardTitle}>{kind === "craft" && !campus ? "Ship to" : kind === "food" ? "Deliver to" : "Order address"}</h2>
              <div className={styles.addressBlock}>
                {address.recipientName}
                <br />
                {address.line1}
                {address.line2 ? `, ${address.line2}` : ""}
                <br />
                {address.city}, {address.state} {address.pincode}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
