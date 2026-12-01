"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { formatCurrency } from "@/lib/format";
import { focusableWithin, trapTab } from "@/lib/focus-trap";
import {
  needsPayment,
  nothingChargedYet,
  paymentMethodPlain,
  previewItems,
} from "@/lib/orders/pending-payment";
import { isAwaitingConfirmation } from "@/lib/payments/complete-payment";
import type { ReturnToCartResult } from "@/lib/api/orders";
import type { Order } from "@/lib/types";
import { PendingOrderActions } from "./PendingOrderActions";
import { useCompletePayment } from "./useCompletePayment";
import { useReturnToCart } from "./useReturnToCart";
import styles from "./CompletePaymentDialog.module.css";

export interface CompletePaymentDialogProps {
  /** The order being paid. The caller mounts the dialog only while it is open, and keeps this current through `onUpdated`. */
  order: Order;
  onClose: () => void;
  /** The order as re-read from the server after an attempt that could have changed it. */
  onUpdated: (order: Order) => void;
  /** Fired once, when the order is confirmed as no longer pending because *this* dialog paid it. */
  onPaid?: (order: Order) => void;
  /**
   * Fired when a payment went through on the buyer's side but the order has
   * not been seen to flip (the webhook is a beat behind). The list stops
   * saying "nothing has been charged" for it — money may have moved.
   */
  onAwaitingConfirmation?: (order: Order) => void;
  /** Fired the moment the server commits a return-to-cart, before the buyer has read the report. */
  onReturned: (result: ReturnToCartResult) => void;
  /**
   * Where to put focus back, read when the dialog closes — normally the
   * button that opened it, or the row that replaced it once the order is
   * paid. `document.activeElement` at mount is the fallback, but Safari does
   * not focus a button on click, so relying on it alone returns focus to
   * `<body>` there.
   */
  restoreFocusTo?: RefObject<HTMLElement | null>;
}

/**
 * "Finish paying for #HK2042" — the popup that completes a payment from the
 * orders list, without opening the order first (2026-09-19).
 *
 * The buyer gets everything needed to decide, in one place: which order it
 * is, what is in it, what it costs, how it was going to be paid, and that
 * **nothing has been charged yet** (the sentence is only drawn while it is
 * true). Then three ways out — pay now, put the items back in the basket,
 * or leave it alone.
 *
 * **A dialog owes three things, not one** (M16): focus moves in on open, Tab
 * is trapped at both ends (`lib/focus-trap`, never a private copy), and
 * focus goes back to the opener. Plus Escape and the scroll lock. It is
 * pinned by `e2e/tests/focus-traps.spec.ts`.
 *
 * Three details that are easy to undo:
 *
 * - **The effect that owns focus runs once.** Callbacks ride in a ref. An
 *   `onClose` that changed identity on every parent render re-ran the
 *   effect, whose cleanup restored focus to the opener — behind a
 *   still-open dialog — and whose next run captured *that* as the place to
 *   return to. `ReelViewer` shipped exactly that until M29.
 * - **Escape, the scrim and "Not now" do nothing while a payment or a
 *   return is in flight.** The Razorpay sheet is a sibling of this dialog
 *   on `<body>`; a key that reaches this document must not tear down the
 *   thing that is waiting on it.
 * - **A dismissed payment sheet never cancels anything.** Dismiss also
 *   fires after a decline and on a stray click on the sheet's backdrop; the
 *   order is called off only by the two-step press.
 */
export function CompletePaymentDialog({
  order,
  onClose,
  onUpdated,
  onPaid,
  onAwaitingConfirmation,
  onReturned,
  restoreFocusTo,
}: CompletePaymentDialogProps) {
  const router = useRouter();
  const panelRef = useRef<HTMLDivElement>(null);

  const payment = useCompletePayment(order, onUpdated);
  const returning = useReturnToCart(order, {
    onUpdated,
    onReturned,
    // The basket is section one of checkout (`/cart` redirects there), so
    // "go to your basket" is a route change. Closing first keeps the scroll
    // lock and the focus restore from outliving the navigation.
    onFinished: () => {
      onClose();
      router.push("/checkout");
    },
  });

  const busy = payment.busy || returning.step === "busy";

  // What the long-lived listeners need to read, without becoming
  // dependencies of the effect that installs them (see the header).
  const paying = payment.busy;
  const settling = isAwaitingConfirmation(payment.feedback);
  const live = useRef({ onClose, onPaid, onAwaitingConfirmation, order, busy, paying });
  useEffect(() => {
    live.current = { onClose, onPaid, onAwaitingConfirmation, order, busy, paying };
  });

  useEffect(() => {
    if (settling) live.current.onAwaitingConfirmation?.(live.current.order);
  }, [settling]);

  useEffect(() => {
    if (!payment.paid) return;
    live.current.onPaid?.(live.current.order);
    live.current.onClose();
  }, [payment.paid]);

  useEffect(() => {
    const panel = panelRef.current;
    // The fallback is what had focus when this opened. The ref is read again
    // at cleanup, not here: a paid order's button is gone by the time the
    // dialog closes, and the caller points the ref at the row that replaced it.
    const openedFrom = document.activeElement as HTMLElement | null;
    // Read at call time on purpose. The exhaustive-deps warning about a ref
    // changing before cleanup is about a ref to a node React renders; this
    // one is a plain slot the caller re-points, and the *latest* value is the
    // whole point of it.
    // The first candidate that is still on the page. A control that unmounted
    // while the dialog was open (a row that settled, or left the list) is a
    // detached node: focusing it is a silent no-op that leaves focus on
    // `<body>`, so a stale pointer falls through to the next candidate.
    const focusBack = () =>
      [restoreFocusTo?.current, openedFrom].find((element) => element?.isConnected)?.focus?.();
    if (panel) focusableWithin(panel)[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!live.current.busy) live.current.onClose();
        return;
      }
      // While Razorpay's sheet is open it owns focus and the keyboard; pulling
      // focus back here would steal it from a payment form.
      if (live.current.paying) return;
      // Focus can be on `<body>` — a focused button that became disabled, or
      // an element that unmounted. `trapTab` compares against the first and
      // last controls, so from `<body>` it lets the browser walk into the
      // page behind the scrim; pull it back first.
      if (event.key === "Tab" && panel && !panel.contains(document.activeElement)) {
        event.preventDefault();
        focusableWithin(panel)[0]?.focus();
        return;
      }
      trapTab(panel, event);
    };
    document.addEventListener("keydown", onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      focusBack();
    };
  }, [restoreFocusTo]);

  const preview = previewItems(order.items);
  const reporting = returning.step === "report";
  // Still an order to pay for. `needsPayment(order)` alone is not enough:
  // after a return the server has cancelled the order while the caller's copy
  // (`payingOrder`) still says pending, and what is on screen is the report —
  // so the heading, and the dialog's accessible name that reads it, must not
  // say "Finish paying" above "This order has been cancelled".
  const pending = needsPayment(order) && !reporting;

  return (
    <div
      className={styles.backdrop}
      onClick={(event) => {
        // Only a press on the scrim itself, never one that bubbled up from
        // the card.
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hk-pay-title"
        aria-describedby="hk-pay-desc"
      >
        <span className={styles.eyebrow}>
          {settling ? "Confirming payment" : pending ? "Payment pending" : "Order update"}
        </span>
        <h2 id="hk-pay-title" className={styles.title}>
          {pending && !settling ? `Finish paying for #${order.orderNumber}` : `Order #${order.orderNumber}`}
        </h2>

        <div id="hk-pay-desc" className={styles.summary} hidden={reporting}>
          <ul className={styles.items}>
            {preview.shown.map((label, index) => (
              <li key={`${index}-${label}`}>{label}</li>
            ))}
            {preview.more > 0 && <li className={styles.more}>and {preview.more} more</li>}
          </ul>
          <dl className={styles.facts}>
            <div className={styles.fact}>
              <dt>Total</dt>
              <dd className={styles.total}>{formatCurrency(order.total)}</dd>
            </div>
            <div className={styles.fact}>
              <dt>Pay with</dt>
              <dd>{paymentMethodPlain(order.paymentMethod)}</dd>
            </div>
          </dl>
          {nothingChargedYet(order) && !settling && (
            <p className={styles.reassure}>Nothing has been charged yet.</p>
          )}
        </div>

        <PendingOrderActions
          order={order}
          payment={payment}
          returning={returning}
          onNotNow={onClose}
          className={styles.actions}
        />
      </div>
    </div>
  );
}
