import { CheckCircle2, Clock, Gift } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { StatusTimeline } from "@/components/ui/StatusTimeline";
import { getOrderStatusSteps } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { orderDeliveryWhen } from "@/lib/delivery-slots";
import { deriveItemsKind, localizeOrderSteps, type CopyKind } from "@/lib/kitchen-copy";
import { wasPaidFor } from "@/lib/orders/pending-payment";
import type { Order } from "@/lib/types";
import styles from "./OrderConfirmation.module.css";

export interface OrderConfirmationProps {
  order: Order;
  kind?: CopyKind;
  onContinueShopping: () => void;
}

/**
 * Post-place-order confirmation state (M3) — rendered in place of the
 * checkout form, not a separate route: order number + a basic status
 * stepper, no live tracking. Full order history/detail is
 * `/account/orders` in M7 — this is just the immediate "you're done"
 * screen.
 *
 * The stepper is derived from `getOrderStatusSteps(order.status)` rather
 * than hardcoded (M28). It used to hold its own copy of the five labels
 * with the first marked done, which meant the kitchen-diary rewording had
 * two places to land and the confirmation screen would have kept saying
 * "Placed → Confirmed → Packed" while the history row said something
 * else. Deriving it also makes the screen honest if the order is not
 * actually at `placed` — a `pending-payment` order now says so instead of
 * showing a tick it has not earned.
 *
 * **The headline and the icon are derived the same way** (2026-09-19). They
 * were hard-coded "Order placed!" over a check mark, so an order the
 * Razorpay webhook had not yet confirmed — the SDK said yes, the re-read
 * still says `pending-payment` — got a celebration above a timeline whose
 * one dot said the opposite. Pending reads "Almost there", with a clock.
 */
export function OrderConfirmation({ order, kind, onContinueShopping }: OrderConfirmationProps) {
  const pending = order.status === "pending-payment";
  const resolvedKind = kind ?? deriveItemsKind(order.items);
  return (
    <div className={styles.wrap}>
      <div className={styles.header}>
        {pending ? (
          <Clock size={44} strokeWidth={1.5} className={styles.icon} />
        ) : (
          <CheckCircle2 size={44} strokeWidth={1.5} className={styles.icon} />
        )}
        <h1 className={styles.title}>{pending ? "Almost there — payment pending" : "Order placed!"}</h1>
        <p className={styles.orderNumber}>
          Order <strong>#{order.orderNumber}</strong>
        </p>
        <p className={styles.copy}>
          {pending
            ? "We're confirming your payment with the bank. It can take a minute — you can check it any time under Account → Orders."
            : "We’ll send updates on WhatsApp and email as it moves along."}
        </p>
      </div>

      <div className={styles.card}>
        <StatusTimeline
          orientation="horizontal"
          steps={localizeOrderSteps(getOrderStatusSteps(order.status), resolvedKind)}
        />
      </div>

      <div className={styles.card}>
        <span className={styles.cardTitle}>Order summary</span>
        <div className={styles.items}>
          {order.items.map((item) => (
            <div key={item.id} className={styles.itemRow}>
              <span>
                {item.name} × {item.quantity}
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
            <span>{order.expressDelivery ? "Shipping (incl. express)" : "Shipping"}</span>
            <span>{order.shippingFee === 0 ? "Free" : formatCurrency(order.shippingFee)}</span>
          </div>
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
        {/* 2026-11-29 — the day and slot a cake/flowers/combo order asked for. */}
        {orderDeliveryWhen(order) && (
          <p className={styles.giftNote}>
            <Clock size={14} className={styles.giftIcon} aria-hidden="true" />
            Delivery: {orderDeliveryWhen(order)}
          </p>
        )}
        {/* "Sent as a gift" only when it went to somebody else — a message
            card on the buyer's own order (2026-11-29) has no recipient. */}
        {order.gift?.isGift && (order.gift.recipientName || order.gift.recipientAddressId) ? (
          <p className={styles.giftNote}>
            <Gift size={14} className={styles.giftIcon} aria-hidden="true" />
            Sent as a gift to {order.gift.recipientName ?? "your recipient"}
            {order.gift.hidePrice ? " — prices hidden on their copy." : "."}
          </p>
        ) : order.gift?.message ? (
          <p className={styles.giftNote}>
            <Gift size={14} className={styles.giftIcon} aria-hidden="true" />
            A handwritten message card is included.
          </p>
        ) : null}
      </div>

      <div className={styles.actions}>
        <Button variant="primary" onClick={onContinueShopping}>
          {resolvedKind === "craft"
            ? "Browse more gifts"
            : resolvedKind === "food"
              ? "Browse more food"
              : "Continue shopping"}
        </Button>
        <p className={styles.footnote}>
          Track this order any time from Account → Orders.
        </p>
      </div>
    </div>
  );
}
