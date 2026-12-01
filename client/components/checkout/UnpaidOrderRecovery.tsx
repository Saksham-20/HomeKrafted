"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { PendingOrderActions } from "@/components/account/PendingOrderActions";
import { useCompletePayment } from "@/components/account/useCompletePayment";
import { useReturnToCart } from "@/components/account/useReturnToCart";
import { getOrder, type ReturnToCartResult } from "@/lib/api/orders";
import { formatCurrency } from "@/lib/format";
import { needsPayment } from "@/lib/orders/pending-payment";
import { isAwaitingConfirmation, type PayFeedback } from "@/lib/payments/complete-payment";
import type { Order } from "@/lib/types";
import styles from "./UnpaidOrderRecovery.module.css";

export interface UnpaidOrderRecoveryProps {
  /** The order checkout created and could not get paid. */
  order: Order;
  /** Why we are here, in checkout's own words — a dismissed sheet, a decline, a wallet that could not cover it. */
  reason: string | null;
  /** Card / UPI can take a payment here. `false` means the only way to pay is the wallet. */
  cardAvailable: boolean;
  /**
   * Set when the attempt that brought us here ended somewhere checkout cannot
   * vouch for — the sheet accepted a payment and confirming it failed. The
   * panel then opens in its "confirming" state (no "nothing has been
   * charged", no second Pay, no return) and re-reads the order once, rather
   * than asserting the one thing it does not know. Absent, nothing was taken.
   */
  initialFeedback?: PayFeedback | null;
  /** The order left `pending-payment` because of a payment made from here. */
  onPaid: (order: Order) => void;
  /** The server has committed the return — rotate the idempotency key *now*, not when the report is closed. */
  onReturned: (result: ReturnToCartResult) => void;
  /** Leave the recovery panel for the checkout form, whose basket has been re-read. */
  onBackToCheckout: () => void;
}

/**
 * What checkout shows when it created an order and could not get it paid
 * (2026-09-19).
 *
 * It used to keep the form on screen with one red sentence — "your order is
 * saved and awaiting payment" — over a basket whose lines no longer existed
 * anywhere but this tab's memory (the server emptied it when it created the
 * order). The buyer's only moves were to press Place order again and hope,
 * or leave and find the order in Account. Now there are two explicit
 * actions, and **neither is taken for them**:
 *
 * - **Try payment again** pays *this order* by its own method. It does not
 *   go back through `createOrder`, so it cannot replay a stale idempotency
 *   key and cannot place a second order (see `CheckoutClient`'s
 *   `idempotencyKeyRef`).
 * - **Return items to cart** puts the lines back and calls the order off, as
 *   an inline two-step. This is what makes "pay another way" possible after
 *   a wallet that could not cover the total.
 *
 * A dismissed payment sheet **never cancels anything on its own**: the same
 * event fires after a decline and after a stray click on the sheet's
 * backdrop.
 */
export function UnpaidOrderRecovery({
  order,
  reason,
  cardAvailable,
  initialFeedback = null,
  onPaid,
  onReturned,
  onBackToCheckout,
}: UnpaidOrderRecoveryProps) {
  // The order as last read. A stale-order refusal re-reads it, and the
  // actions must draw what it now is, not what checkout created.
  const [current, setCurrent] = useState(order);

  function handleUpdated(updated: Order) {
    setCurrent(updated);
    // Paid, or placed by the webhook while this was open: the confirmation
    // screen takes over. `cancelled` is the other terminal state and stays
    // here, where the sentence explaining it (`credited-to-wallet`) is.
    if (updated.status !== "pending-payment" && updated.status !== "cancelled") onPaid(updated);
  }

  const payment = useCompletePayment(current, handleUpdated, initialFeedback);

  // Arrived not knowing whether money moved: ask the server once, the way
  // `useCompletePayment` does after a payment it did verify. It may already
  // have placed the order (the webhook lands a beat after the sheet), in which
  // case this hands over to the confirmation screen. The handler rides in a
  // ref so the effect runs once, on mount, and not on every render's new closure.
  const latest = useRef(handleUpdated);
  useEffect(() => {
    latest.current = handleUpdated;
  });
  const arrivedUnconfirmed = isAwaitingConfirmation(initialFeedback);
  const orderId = order.id;
  useEffect(() => {
    if (!arrivedUnconfirmed) return;
    let cancelled = false;
    // `getOrder` answers `undefined` for a failed read — nothing to apply.
    void getOrder(orderId).then((fresh) => {
      if (!cancelled && fresh) latest.current(fresh);
    });
    return () => {
      cancelled = true;
    };
  }, [arrivedUnconfirmed, orderId]);

  const returning = useReturnToCart(current, {
    onUpdated: handleUpdated,
    onReturned,
    onFinished: onBackToCheckout,
  });

  // The order is still there to be paid, and nobody has just called it off.
  // After a return the server has cancelled it while `current` still says
  // pending (the report is what is on screen), so "your order is saved" must
  // not sit above a report that says it is gone.
  // "Still to pay" also stops holding once a payment has gone through and is
  // waiting on the webhook: money may have moved, and "nothing has been
  // charged" would then be false.
  const settling = isAwaitingConfirmation(payment.feedback);
  const stillPending = needsPayment(current) && returning.step !== "report" && !settling;

  // This replaces the whole checkout form, so the button that was focused
  // (Place order) has just unmounted and focus would fall to `<body>`. Put it
  // on the heading — a screen reader reads where it is, and Tab starts here.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section className={clsx("container", styles.page)}>
      <div className={styles.panel}>
        <span className={styles.eyebrow}>Payment not completed</span>
        <h1 className={styles.title} ref={headingRef} tabIndex={-1}>
          {stillPending
            ? "Your order is saved, but it isn't paid yet"
            : settling
              ? "Confirming your payment"
              : `Order #${current.orderNumber}`}
        </h1>
        {reason && stillPending && (
          <p className={styles.reason} role="alert">
            {reason}
          </p>
        )}
        {stillPending && (
          <p className={styles.order}>
            Order <strong>#{current.orderNumber}</strong> · {formatCurrency(current.total)} · nothing has been
            charged
          </p>
        )}

        <PendingOrderActions
          order={current}
          payment={payment}
          returning={returning}
          payLabel="Try payment again"
          onNotNow={stillPending ? undefined : onBackToCheckout}
          notNowLabel="Back to checkout"
        />

        {stillPending && returning.available && returning.step === "idle" && current.paymentMethod === "wallet" && cardAvailable && (
          <p className={styles.hint}>
            To pay another way, return the items to your basket, then choose Card / UPI.
          </p>
        )}

        <p className={styles.foot}>
          You can also finish this later — it&rsquo;s under <Link href="/account/orders">Account → Orders</Link>.
        </p>
      </div>
    </section>
  );
}
