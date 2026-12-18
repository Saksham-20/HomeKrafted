"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusTimeline } from "@/components/ui/StatusTimeline";
import { AppTrackingBand } from "@/components/laundry/AppTrackingBand";
import { ReorderButton } from "./ReorderButton";
import { OrderResolutionPanel } from "./OrderResolutionPanel";
import { CompletePaymentPanel } from "./CompletePaymentPanel";
import { ParcelTracking } from "@/components/shipping/ParcelTracking";
import { getOrderConsignments } from "@/lib/api/shipping";
import { getAddressById, getOrderHistoryEntry, getProductsByIds, toOrderEntry, type OrderHistoryEntry } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/format";
import { orderDeliveryWhen } from "@/lib/delivery-slots";
import { paymentSummaryLabel, wasPaidFor } from "@/lib/orders/pending-payment";
import type { Address } from "@/lib/types";
import { paymentMethodLabel } from "@/lib/orders/payment-method";
import {
  deriveItemsKind,
  kitchenLoading,
  localizeOrderSteps,
  type CopyKind,
} from "@/lib/kitchen-copy";
import styles from "./OrderDetailClient.module.css";

export interface OrderDetailClientProps {
  id: string;
}

/**
 * Order/booking detail (M7a) — basic status stepper (no live tracking,
 * per `lib/channel.ts`), item/service summary, address and payment. Fetches
 * client-side on mount (see `OrderDetailPage`'s comment on why) via
 * `getOrderHistoryEntry(id)`, which itself covers both seeded and this-
 * session-live orders/bookings.
 */
export function OrderDetailClient({ id }: OrderDetailClientProps) {
  const [entry, setEntry] = useState<OrderHistoryEntry | null | undefined>(undefined);
  const [orderKind, setOrderKind] = useState<CopyKind | undefined>(undefined);
  const [addresses, setAddresses] = useState<Record<string, Address>>({});
  /**
   * The read failed — as distinct from `entry === null`, which is "there
   * is no such order". Until 2026-09-06 the `.then` had no rejection
   * handler at all, so a 5xx or an offline fetch left `entry` at
   * `undefined` and this screen on its loading line for ever, with no
   * Notice and no Try again. That is `docs/APP.md` §5c's error row
   * failing in its worst form: not the empty state, but an infinite wait.
   */
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const loadParcels = useCallback(() => getOrderConsignments(id), [id]);

  useEffect(() => {
    let cancelled = false;
    getOrderHistoryEntry(id).then(
      async (found) => {
        if (cancelled) return;
        setEntry(found ?? null);

        // A legacy laundry booking labels itself (M37): service names and
        // slot labels ride on the payload, so the withdrawn module's
        // catalogue is never fetched here.

        const addressIds = new Set<string>();
        if (found?.order) {
          for (const addrId of found.order.shippingAddressIds) addressIds.add(addrId);
        }
        if (found?.booking) addressIds.add(found.booking.addressId);

        const resolved: Record<string, Address> = {};
        await Promise.all(
          Array.from(addressIds).map(async (addrId) => {
            const address = await getAddressById(addrId);
            if (address) resolved[addrId] = address;
          }),
        );
        if (!cancelled) setAddresses(resolved);

        if (found?.order) {
          const immediateKind = deriveItemsKind(found.order.items);
          if (immediateKind) {
            if (!cancelled) setOrderKind(immediateKind);
          } else if (
            // Lines carry `kind` from the server now; fetch products only for a payload that lacks it.
            found.order.items.some((item) => !item.kind && !item.hamperId) &&
            found.order.items.every((item) => item.productId || item.hamperId)
          ) {
            const productIds = Array.from(
              new Set(
                found.order.items
                  .map((item) => item.productId)
                  .filter((pid): pid is string => Boolean(pid)),
              ),
            );
            if (productIds.length > 0) {
              const products = await getProductsByIds(productIds).catch(() => []);
              const byId = new Map(products.map((product) => [product.id, product]));
              const derived = deriveItemsKind(
                found.order.items.map((item) => {
                  if (item.hamperId) return { isHamper: true };
                  const prod = item.productId ? byId.get(item.productId) : undefined;
                  return { kind: prod?.kind, isHamper: prod?.isHamper };
                }),
              );
              if (!cancelled) setOrderKind(derived);
            }
          }
        }
      },
    ).catch(() => {
      // Covers both legs: the history read and the address resolution
      // inside it. A partial address read used to leave `addresses` as
      // `{}` while the page was already on screen, which the row renderer
      // then reads as "gift recipient" — see `addressLabel` below.
      if (!cancelled) setLoadFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [id, reloadToken]);

  if (loadFailed) {
    return (
      <div className={styles.wrap}>
        <Link href="/account/orders" className={styles.backLink}>
          <ArrowLeft size={15} strokeWidth={1.8} /> Back to orders
        </Link>
        <Card className={styles.notFound}>
          <p className={styles.emptyTitle}>We couldn&rsquo;t open that order</p>
          {/* Not "we couldn't find it": we cannot tell a missing order
              from a failed read here, and claiming the first over the
              second tells somebody their order is gone. */}
          <p className={styles.emptyCopy}>
            That&rsquo;s on us, not your connection. Nothing about the order has changed.
          </p>
          <button
            type="button"
            className={styles.emptyAction}
            onClick={() => {
              setLoadFailed(false);
              setEntry(undefined);
              setReloadToken((token) => token + 1);
            }}
          >
            Try again
          </button>
        </Card>
      </div>
    );
  }

  if (entry === undefined) {
    return (
      <div className={styles.wrap}>
        <p className={styles.loading} role="status" aria-live="polite">
          {kitchenLoading("account/order-detail")}
        </p>
      </div>
    );
  }

  if (entry === null) {
    return (
      <div className={styles.wrap}>
        <Link href="/account/orders" className={styles.backLink}>
          <ArrowLeft size={15} strokeWidth={1.8} /> Back to orders
        </Link>
        <Card className={styles.notFound}>
          <p className={styles.emptyTitle}>We couldn&rsquo;t find that order</p>
          <p className={styles.emptyCopy}>
            It may have been from an older session. Check your full list on the Orders page.
          </p>
        </Card>
      </div>
    );
  }

  const { order, booking } = entry;

  return (
    <div className={styles.wrap}>
      <Link href="/account/orders" className={styles.backLink}>
        <ArrowLeft size={15} strokeWidth={1.8} /> Back to orders
      </Link>

      <div className={styles.header}>
        <span className={styles.eyebrow}>
          {entry.kind === "laundry" ? "Laundry booking" : "Marketplace order"}
        </span>
        <h1 className={styles.title}>#{entry.number}</h1>
        <p className={styles.subtitle}>{formatDate(entry.date, { day: "2-digit", month: "long", year: "numeric" })}</p>
      </div>

      {/* Courier parcels (M57). Renders nothing unless a rider actually
          has one, which is most orders — the kitchen usually delivers
          itself. Placed under the status timeline because it is the
          finer-grained answer to the same question the timeline asks. */}
      <ParcelTracking load={loadParcels} />

      <Card className={styles.statusCard}>
        <StatusTimeline orientation="horizontal" steps={localizeOrderSteps(entry.steps, orderKind)} />
      </Card>

      {/* Delivery is the only moment a review can be written (the server
          requires a delivered order), and until M15 nothing in the app
          said so — every rating on the site was seed data. */}
      {order?.status === "delivered" && (
        <Card className={styles.actionsCard}>
          <div className={styles.actionsText}>
            <span className={styles.cardTitle}>How was it?</span>
            <p className={styles.actionsBody}>
              Your review is what the next buyer reads before trusting a HomeKrafter.
            </p>
          </div>
          <div className={styles.actionsButtons}>
            <ReorderButton orderId={order.id} />
            <Link href="/account/reviews" className={styles.actionLink}>
              {orderKind === "craft"
                ? "Review these gifts"
                : orderKind === "food"
                  ? "Review these dishes"
                  : "Review these items"}
            </Link>
          </div>
        </Card>
      )}

      {/* An order that was created and never paid (2026-09-04). First,
          above everything else: until this is settled the maker has not
          started, and the buyer's cart was emptied when the order was
          created — so this is the only way back to the thing they were
          buying. Renders nothing unless the status is `pending-payment`. */}
      {order && (
        <CompletePaymentPanel
          order={order}
          kind={orderKind}
          // Rebuilt, not merged: `steps`, `statusLabel` and `cancelled`
          // are derived from `order.status`, so patching the order alone
          // left the timeline asserting the status the server had just
          // changed.
          onUpdated={(updated) => setEntry(toOrderEntry(updated))}
          // The server has cancelled it and put the items back in the
          // basket. Show that now, under the panel that is still on screen
          // reading out anything that could not come back — the panel keeps
          // its report after the status stops being pending.
          onReturned={() =>
            setEntry(
              toOrderEntry({ ...order, status: "cancelled", cancelledAt: new Date().toISOString() }),
            )
          }
        />
      )}

      {/* Cancel / return (M15). Placed above the item summary because
          someone opening a problem order is here for this, not to re-read
          what they bought. Renders nothing when neither applies. */}
      {order && (
        <OrderResolutionPanel
          order={order}
          kind={orderKind}
          // Rebuilt, not merged: `steps`, `statusLabel` and `cancelled`
          // are derived from `order.status`, so patching the order alone
          // left the timeline asserting the status the server had just
          // changed.
          onUpdated={(updated) => setEntry(toOrderEntry(updated))}
        />
      )}

      {order && (
        <Card className={styles.card}>
          <span className={styles.cardTitle}>
            {orderKind === "craft" ? "Gifts" : orderKind === "food" ? "Dishes" : "Items"}
          </span>
          <div className={styles.itemRows}>
            {order.items.map((item) => (
              <div key={item.id} className={styles.itemRow}>
                <span>
                  {item.name} × {item.quantity}
                  {item.giftWrap ? " · gift wrapped" : ""}
                  {item.personalisation ? ` · personalised “${item.personalisation}”` : ""}
                </span>
                <span>{formatCurrency(item.price * item.quantity)}</span>
              </div>
            ))}
          </div>
          <div className={styles.totals}>
            <div className={styles.itemRow}>
              <span>Subtotal</span>
              <span>{formatCurrency(order.subtotal)}</span>
            </div>
            <div className={styles.itemRow}>
              <span>Shipping</span>
              <span>{order.shippingFee === 0 ? "Free" : formatCurrency(order.shippingFee)}</span>
            </div>
            {/* Only once money has moved: `walletApplied` is the buyer's
                intent and equals the total on a wallet order from the moment
                it is created, so an unpaid one read "Paid from wallet". */}
            {order.walletApplied > 0 && wasPaidFor(order) && (
              <div className={styles.itemRow}>
                <span>Paid from wallet</span>
                <span>− {formatCurrency(order.walletApplied)}</span>
              </div>
            )}
            <div className={styles.totalRow}>
              <span>Total</span>
              <span>{formatCurrency(order.total)}</span>
            </div>
          </div>
        </Card>
      )}

      {order && (
        <Card className={styles.card}>
          <span className={styles.cardTitle}>Shipping &amp; payment</span>
          <div className={styles.itemRows}>
            {order.shippingAddressIds.map((addrId) => {
              const address = addresses[addrId];
              return (
                <div key={addrId} className={styles.addressRow}>
                  {address ? (
                    <>
                      <span className={styles.addressLabel}>{address.label}</span>
                      <span className={styles.addressLine}>
                        {address.recipientName} · {address.line1}, {address.city} {address.pincode}
                      </span>
                    </>
                  ) : (
                    <span className={styles.addressLine}>Gift recipient address</span>
                  )}
                </div>
              );
            })}
            <div className={styles.itemRow}>
              <span>Payment</span>
              <span>{paymentSummaryLabel(order)}</span>
            </div>
            {/* 2026-11-29 — the day and time a cake/flowers/combo order asked for. */}
            {orderDeliveryWhen(order) && (
              <div className={styles.itemRow}>
                <span>Delivery</span>
                <span>{orderDeliveryWhen(order)}</span>
              </div>
            )}
            {/* 2026-09-17 — a campus order is carried by us, so the screen
                says so rather than leaving the buyer to read a courier
                promise into "on its way". Absent on every order placed
                before the option existed, which is why it is a check on
                the value and not on the field. */}
            {order.deliveryMode === "isb-campus" && (
              <>
                <div className={styles.itemRow}>
                  <span>Delivery</span>
                  <span>Hand-delivered on the ISB campus by Homekrafted</span>
                </div>
                {/* The spot, once a person has named one, in their own
                    words — or the promise checkout made, which is the
                    honest thing to show until then. Never a guessed spot
                    (2026-09-17). */}
                <div className={styles.itemRow}>
                  <span>Pickup spot</span>
                  <span>
                    {order.pickupSpot ??
                      "We’ll message you once it’s packed — the spot depends on who is carrying it."}
                  </span>
                </div>
              </>
            )}
          </div>
        </Card>
      )}

      {booking && (
        <Card className={styles.card}>
          <span className={styles.cardTitle}>Booking details</span>
          <div className={styles.itemRows}>
            {booking.lines.map((line, index) => {
              const qty = line.estimatedWeightKg ?? line.itemCount ?? line.estimatedHours ?? 0;
              return (
                <div key={index} className={styles.itemRow}>
                  <span>
                    {line.serviceName ?? "Service"} (est. {qty} {line.unitLabel})
                  </span>
                  <span>{formatCurrency(line.estimatedPrice)}</span>
                </div>
              );
            })}
            <div className={styles.itemRow}>
              <span>Pickup</span>
              <span>
                {formatDate(booking.pickupSlot.date)} · {booking.pickupSlotLabel ?? ""}
              </span>
            </div>
            <div className={styles.itemRow}>
              <span>Delivery</span>
              <span>
                {formatDate(booking.deliverySlot.date)} · {booking.deliverySlotLabel ?? ""}
              </span>
            </div>
            {addresses[booking.addressId] && (
              <div className={styles.addressRow}>
                <span className={styles.addressLabel}>{addresses[booking.addressId].label}</span>
                <span className={styles.addressLine}>
                  {addresses[booking.addressId].recipientName} ·{" "}
                  {addresses[booking.addressId].line1}, {addresses[booking.addressId].city}
                </span>
              </div>
            )}
            <div className={styles.itemRow}>
              <span>Payment</span>
              <span>{paymentMethodLabel(booking.paymentMethod)}</span>
            </div>
          </div>
          <div className={styles.totalRow}>
            <span>Estimated total</span>
            <span>{formatCurrency(booking.estimatedTotal)}</span>
          </div>
        </Card>
      )}

      {booking && booking.status !== "cancelled" && (
        <AppTrackingBand />
      )}
    </div>
  );
}
