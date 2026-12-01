"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Button } from "@/components/ui/Button";
import { formatCurrency } from "@/lib/format";
import { isAwaitingConfirmation, payButtonLabel } from "@/lib/payments/complete-payment";
import { needsPayment, nothingChargedYet } from "@/lib/orders/pending-payment";
import type { Order } from "@/lib/types";
import type { CompletePayment } from "./useCompletePayment";
import type { ReturnStep, ReturnToCart } from "./useReturnToCart";
import styles from "./PendingOrderActions.module.css";

export interface PendingOrderActionsProps {
  order: Order;
  payment: CompletePayment;
  returning: ReturnToCart;
  /** Overrides the pay button's text — the detail panel keeps "Complete payment", checkout says "Try payment again". */
  payLabel?: string;
  /** Present in the dialog: draws the quiet third action. Absent, there is no way to dismiss and none is drawn. */
  onNotNow?: () => void;
  /**
   * What `onNotNow` is called. Defaults to "Not now" while the order is
   * still to pay for and to "Close" once it is settled; a caller that leaves
   * the screen (checkout's "Back to checkout") states where it goes, and that
   * label holds in both.
   */
  notNowLabel?: string;
  /**
   * Where "Add money" goes when the wallet cannot cover the order. `/wallet`
   * by default; the dialog is on `/account/orders`, so it leaves the page
   * for it, which is what the buyer asked for.
   */
  addMoneyHref?: string;
  className?: string;
}

/**
 * The three things a buyer can do with an unpaid order — pay it, take the
 * items back into the basket, or leave it — and every sentence around them,
 * shared by the complete-payment dialog, the order-detail panel and
 * checkout's recovery panel so the three cannot word one decision three
 * ways.
 *
 * Presentational: both hooks live in the container, because the dialog
 * needs `busy` (to refuse Escape while the payment sheet is open) and the
 * panel needs `step` (to stay on screen for the report after the order it
 * describes has stopped being pending).
 *
 * **"Return items to cart" is an inline two-step.** The first press shows the
 * sentence saying what the button does; the second commits it. The sentence
 * comes *before* the button that does it (the portal rule, `window.confirm`
 * being a browser dialog in somebody else's type).
 *
 * **Focus follows the step.** Swapping the action row for the confirmation
 * unmounts the button that was focused, and a dialog whose focus falls to
 * `<body>` lets the next Tab walk out into the page behind the scrim — the
 * focus-trap rule (M16), met from inside rather than at the edges.
 */
export function PendingOrderActions({
  order,
  payment,
  returning,
  payLabel,
  onNotNow,
  notNowLabel,
  addMoneyHref = "/wallet",
  className,
}: PendingOrderActionsProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const previousStep = useRef<ReturnStep>(returning.step);

  useEffect(() => {
    const before = previousStep.current;
    previousStep.current = returning.step;
    if (before === returning.step) return;
    // `busy` is the request in flight: the buttons are disabled and there is
    // nothing new to land on. Focus moves when it settles.
    if (returning.step === "busy") return;
    rootRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, [returning.step]);

  const working = payment.busy || returning.step === "busy";
  const amount = formatCurrency(order.total);
  const feedback = payment.feedback;
  const isWallet = order.paymentMethod === "wallet";
  // The SDK said it worked and the order has not flipped yet (or could not be
  // re-read). Paying again from here is how somebody pays twice, and a return
  // would be refused as `PAYMENT_IN_FLIGHT` — so both wait.
  const awaitingConfirmation = isAwaitingConfirmation(feedback);

  const messages = (
    <>
      {returning.error && (
        <p className={styles.error} role="alert">
          {returning.error}
        </p>
      )}
      {feedback && (
        <p
          className={feedback.tone === "error" ? styles.error : styles.note}
          role={feedback.tone === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      )}
    </>
  );

  // Paid or cancelled since this was opened — by this screen, another tab, or
  // the webhook. Nothing left to press; what is left is the sentence saying
  // what happened, which the parent may have unmounted the moment the status
  // changed had it been left to render it.
  //
  // Not while a return is in flight: the server commits the cancellation
  // *before* the basket is re-read, so the order reads cancelled for the
  // whole of `busy` — and the "Returning items…" button the buyer just
  // pressed must stay where it is until the report or the navigation
  // replaces it, not be swapped for an empty row.
  if (!needsPayment(order) && returning.step !== "report" && returning.step !== "busy") {
    return (
      <div ref={rootRef} className={clsx(styles.root, className)}>
        {messages}
        {onNotNow && (
          <div className={styles.actions}>
            <Button variant="secondary" size="sm" onClick={onNotNow} data-autofocus>
              {notNowLabel ?? "Close"}
            </Button>
          </div>
        )}
      </div>
    );
  }

  if (returning.step === "report" && returning.summary) {
    return (
      <div ref={rootRef} className={clsx(styles.root, className)}>
        {/* Focus lands here so a screen reader reads the outcome, and a
            keyboard user's next Tab is "Go to basket". */}
        <div className={styles.report} tabIndex={-1} data-autofocus role="status">
          <p className={styles.reportHeadline}>{returning.summary.headline}</p>
          {returning.summary.skipped.length > 0 && (
            <ul className={styles.skipped}>
              {returning.summary.skipped.map((line) => (
                <li key={line.name}>
                  <span className={styles.skippedName}>{line.name}</span> — {line.reason}
                </li>
              ))}
            </ul>
          )}
          {returning.refreshFailed && (
            <p className={styles.note}>
              We couldn&rsquo;t refresh your basket just now. It has been rebuilt — going to it reloads the page.
            </p>
          )}
        </div>
        <div className={styles.actions}>
          <Button variant="primary" size="sm" onClick={returning.finish}>
            Go to basket
          </Button>
        </div>
      </div>
    );
  }

  if (returning.step === "confirm" || returning.step === "busy") {
    return (
      <div ref={rootRef} className={clsx(styles.root, className)}>
        {messages}
        <p className={styles.sentence}>
          Your items go back to your basket and this order is cancelled.
          {nothingChargedYet(order) ? " You have not been charged." : ""}
        </p>
        <div className={styles.actions}>
          <Button
            variant="primary"
            size="sm"
            onClick={returning.confirm}
            disabled={returning.step === "busy"}
            data-autofocus
          >
            {returning.step === "busy" ? "Returning items…" : "Return items to cart"}
          </Button>
          <button
            type="button"
            className={styles.textButton}
            onClick={returning.keep}
            disabled={returning.step === "busy"}
          >
            Keep this order
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={rootRef} className={clsx(styles.root, className)}>
      {messages}
      <div className={styles.actions}>
        <Button variant="primary" size="sm" onClick={payment.pay} disabled={working || awaitingConfirmation}>
          {payment.busy ? (isWallet ? "Paying…" : "Opening payment…") : (payLabel ?? payButtonLabel(order, amount))}
        </Button>
        {feedback?.kind === "insufficient-wallet" && (
          <Link href={addMoneyHref} className={styles.linkButton}>
            Add money
          </Link>
        )}
        {returning.available && (
          <Button
            variant="secondary"
            size="sm"
            onClick={returning.ask}
            disabled={working || awaitingConfirmation}
            data-autofocus
          >
            Return items to cart
          </Button>
        )}
        {onNotNow && (
          <button type="button" className={styles.textButton} onClick={onNotNow} disabled={payment.busy}>
            {notNowLabel ?? "Not now"}
          </button>
        )}
      </div>
    </div>
  );
}
