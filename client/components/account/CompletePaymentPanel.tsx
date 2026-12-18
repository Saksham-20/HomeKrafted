"use client";

import { Card } from "@/components/ui/Card";
import { formatCurrency } from "@/lib/format";
import { needsPayment } from "@/lib/orders/pending-payment";
import { isAwaitingConfirmation } from "@/lib/payments/complete-payment";
import type { ReturnToCartResult } from "@/lib/api/orders";
import type { CopyKind } from "@/lib/kitchen-copy";
import type { Order } from "@/lib/types";
import { PendingOrderActions } from "./PendingOrderActions";
import { useCompletePayment } from "./useCompletePayment";
import { useReturnToCart } from "./useReturnToCart";
import styles from "./CompletePaymentPanel.module.css";

export interface CompletePaymentPanelProps {
  order: Order;
  kind?: CopyKind;
  /** Called with the re-read order once payment lands, so the screen re-renders around it. */
  onUpdated: (order: Order) => void;
  /** Called the moment the server commits a return-to-cart, so the screen can show the order as cancelled. */
  onReturned?: (result: ReturnToCartResult) => void;
}

/**
 * "This order still needs paying" — the way back into a payment that was
 * started and not finished (2026-09-04), and, since 2026-09-19, the way to
 * take the items back into the basket instead.
 *
 * **Every order is created before it is paid.** `OrdersService.create`
 * writes the row at `pending_payment` and **empties the cart in the same
 * transaction**, and only the Razorpay webhook (or `POST /orders/:id/pay`
 * for a wallet order) moves it to `placed`. So a buyer who closed the
 * Razorpay modal — dismissed it, lost the connection, closed the tab —
 * was left with an order nothing could pay and a cart that no longer held
 * their things. Checkout said "your order is saved and awaiting payment"
 * and there was no screen anywhere that could act on that sentence: the
 * client had **no call site for `payOrder` outside checkout at all**.
 * This is that screen.
 *
 * The payment itself is `useCompletePayment` (shared with the orders-list
 * dialog and checkout's recovery panel), and the two-step return is
 * `useReturnToCart`; this component is the card around them. Two rules worth
 * keeping:
 *
 * - **It renders for an order that needs paying, and for nothing else.**
 *   Any other status means the money question is settled, and a "pay"
 *   button beside a paid order is how somebody pays twice. Cash on delivery
 *   is included in "nothing else": it sits at `pending-payment` by design
 *   and the server refuses to take it online.
 * - **Three things outlive the status.** The return that is in flight, the
 *   report of one that left lines behind, and the sentence explaining that a
 *   late payment went to the wallet — all describe an order that has
 *   *stopped* being pending, and all would vanish with the card the moment
 *   the parent re-rendered around the new status.
 */
export function CompletePaymentPanel({ order, kind, onUpdated, onReturned }: CompletePaymentPanelProps) {
  const payment = useCompletePayment(order, onUpdated);
  const returning = useReturnToCart(order, { onUpdated, onReturned });
  const who = kind === "food" ? "kitchen" : kind === "craft" ? "maker" : "HomeKrafter";

  const pending = needsPayment(order);
  const reporting = returning.step === "report";
  const creditedToWallet = payment.feedback?.kind === "credited-to-wallet";
  // Paid, and waiting on the webhook: money may have moved, so the panel must
  // not go on saying nothing was charged.
  const settling = isAwaitingConfirmation(payment.feedback);

  // The server cancels the order before the basket is re-read, so the order
  // stops being pending while the press that did it is still `busy`. Returning
  // null there took the "Returning items…" button off the screen mid-request
  // and mounted the report fresh afterwards — an actions component whose
  // first step is already `report` never sees a change, so it never moved
  // focus to the outcome.
  const returningNow = returning.step === "busy";

  if (!pending && !reporting && !returningNow && !creditedToWallet) return null;

  return (
    <Card className={styles.card}>
      <div className={styles.body}>
        <span className={styles.title}>
          {settling ? "Confirming your payment" : pending ? "This order still needs paying" : "About this order"}
        </span>
        {pending && !reporting && !settling && (
          <p className={styles.copy}>
            Nothing has been charged and the {who} hasn&rsquo;t started it yet. Your items are held on
            this order — finish paying and it goes straight to them, or put them back in your
            basket.
          </p>
        )}
      </div>
      {pending && !reporting && !settling && (
        <span className={styles.amount}>{formatCurrency(order.total)}</span>
      )}
      <PendingOrderActions
        order={order}
        payment={payment}
        returning={returning}
        payLabel={order.paymentMethod === "wallet" ? "Pay from wallet" : "Complete payment"}
      />
    </Card>
  );
}
