/**
 * "This order still needs paying" — the way back into a payment that was
 * started and not finished, and the way out of one that will not be.
 *
 * **Every order is created before it is paid.** `OrdersService.create`
 * writes the row at `pending-payment` and empties the cart in the same
 * transaction; only the Razorpay webhook (or `POST /orders/:id/pay` for a
 * wallet order) moves it to `placed`. So a buyer who dismissed the
 * payment sheet, lost signal, or backgrounded the app mid-payment was
 * left holding an order nothing could pay and a cart that no longer held
 * their things.
 *
 * The web grew this screen on 2026-09-04 (`CompletePaymentPanel`); the
 * app shipped without it, and checkout's own refusal copy promises it in
 * as many words — *"Order #1234 is saved and waiting"*. This is the button
 * that sentence names, and since 2026-09-19 it has a second one beside it:
 *
 * - **Pay** — `POST /payments/razorpay/order` reuses the live Razorpay
 *   order for a `pending-payment` order rather than minting a second
 *   payable page (the double-charge guard), and `POST /orders/:id/pay` is
 *   idempotent.
 * - **Return items to cart** — `POST /orders/:id/return-to-cart`: one
 *   server transaction restocks, closes the open Razorpay order, cancels
 *   the order and rebuilds the cart from the order's own lines. A
 *   client-side "cancel, then reorder" cannot do that (it is not atomic,
 *   it reprices, and it loses gift wrap, hampers and per-line addresses),
 *   and it is the only way out for a wallet order the balance can no
 *   longer cover.
 *
 * Rules worth keeping:
 *
 * - **It renders only for `pending-payment`** — plus the report after a
 *   return, which outlives the status it describes. Any other status means
 *   the money question is settled, and a pay button beside a paid order is
 *   how somebody pays twice.
 * - **The SDK saying yes is not the order being paid.** `confirmPayment`
 *   re-reads the order until it leaves `pending-payment`; running out of
 *   attempts is reported as "we could not confirm it yet", never as
 *   failure. While that holds money may have moved, so **both** buttons
 *   wait — paying again is how somebody pays twice, and the server would
 *   refuse a return as `PAYMENT_IN_FLIGHT` anyway.
 * - **A closed sheet is not a cancellation.** It closes the same way for
 *   a dismissal, a declined card and a timeout, so the copy says no
 *   payment was taken and leaves the blame unassigned. Nothing here ever
 *   calls an order off on its own: the return is a two-step the buyer
 *   presses twice.
 * - **The refusals are branched on by `code`, never the sentence**
 *   (`classifyReturnFailure`): `ORDER_NOT_PENDING` is not an error (the
 *   screen is behind, so the order is re-read), `PAYMENT_IN_FLIGHT` leaves
 *   everything as it was, `RETURN_TO_CART_UNSUPPORTED` is cash on delivery
 *   and never draws the button.
 * - **Past the server's answer, everything is reporting a success.** The
 *   order is cancelled and the cart rebuilt by then. Partial success is the
 *   normal outcome — a maker pauses an item, or it clashes with another
 *   maker's cart — so any skipped line is read out first, with the server's
 *   own reason, and only a clean return goes straight on.
 *
 * The mobile app does not call `POST /payments/razorpay/verify`, so the
 * web's `orderApplied` flag has no counterpart here: a payment that lands
 * on an order already called off is credited to the wallet by the server
 * (the wallet query is refreshed after a payment attempt).
 */
import { useState } from "react";
import { StyleSheet } from "react-native";
import { router } from "expo-router";

import { apiErrorMessage } from "@shared/api/errors";
import { payOrder, type ReturnToCartResult } from "@shared/api/orders";
import { createRazorpayOrder } from "@shared/api/wallet";
import { formatCurrency } from "@shared/format";
import {
  canReturnToCart,
  classifyReturnFailure,
  describeReturn,
  needsPayment,
  type ReturnSummary,
} from "@shared/orders/pending-payment";
import { isInsufficientBalance } from "@shared/payments/complete-payment";
import type { Order } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { useCart } from "@/cart/CartContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Eyebrow } from "@/components/Eyebrow";
import { Notice } from "@/components/Notice";
import { Text } from "@/components/Text";
import { confirmPayment } from "@/payments/confirm-payment";
import { openRazorpay, PaymentsUnavailableError } from "@/payments/razorpay";
import { reportError } from "@/platform/reporter";
import { useRefreshAfterPayment, useReturnToCart } from "@/query/orders";
import { space } from "@/theme";

/**
 * `idle` — nothing asked. `confirm` — the sentence saying what the button
 * does is showing. `busy` — the request is in flight, **and** the stretch
 * after the server has committed while the cart is re-read. `report` — the
 * return committed and there is something to read before going on.
 */
type ReturnStep = "idle" | "confirm" | "busy" | "report";

export function CompletePayment({
  order,
  kind,
  onUpdated,
  onReturned,
  onFinished,
  finishLabel = "Go to your cart",
  lead,
}: {
  order: Order;
  kind?: "food" | "craft";
  /**
   * The heading and the reason a screen puts above this card when it arrives
   * here because a payment did not finish (checkout's recovery). Owned by
   * this component rather than the screen because they are only true while
   * the order is still to pay for: once a return has cancelled it, or a
   * payment is being confirmed, "Payment not finished — finish paying for it
   * now" would sit over a card saying the opposite, and only this component
   * knows which of those it is in.
   */
  lead?: { reason: string; tone: "info" | "danger" };
  /**
   * The order changed under this card — a payment went through, or the
   * server said it had already moved on. `fresh` is the order as last
   * read when this card has one, and absent after a stale refusal, where
   * the caller re-reads it.
   */
  onUpdated: (fresh?: Order) => void;
  /**
   * The server has committed the return (before the cart is re-read).
   * Anything that must not wait for the buyer to close a report belongs
   * here — checkout rotates its idempotency key.
   */
  onReturned?: (result: ReturnToCartResult) => void;
  /**
   * What "done" means once the cart has been re-read. Omitted, it is the
   * cart screen, which replaces this one: the order is gone from the list
   * by then and there is nothing left to come back to.
   */
  onFinished?: (result: ReturnToCartResult) => void;
  /** The report's one button. Checkout is already looking at the basket, so it says so. */
  finishLabel?: string;
}) {
  const { user } = useAuth();
  const cart = useCart();
  const returnToCart = useReturnToCart();
  const refreshAfterPayment = useRefreshAfterPayment();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // The SDK said yes and the order has not been seen to flip.
  const [awaiting, setAwaiting] = useState(false);
  const [step, setStep] = useState<ReturnStep>("idle");
  const [report, setReport] = useState<{ result: ReturnToCartResult; summary: ReturnSummary } | null>(
    null,
  );

  // Not `!== pending-payment` alone: a return cancels the order while the
  // report about it is still on screen. And not the bare status either — cash
  // on delivery sits at `pending-payment` by design and the server refuses to
  // take it online, so it never draws a Pay button (`needsPayment`).
  if (!needsPayment(order) && step === "idle") return null;

  const returning = step === "confirm" || step === "busy";
  const canReturn = canReturnToCart(order) && !awaiting;
  // Still an order to pay for, and nobody has just called it off or paid it.
  const stillToPay = step !== "report" && !awaiting;

  /** The screen's own heading, only while it is true (see `lead`). */
  const header = lead ? (
    stillToPay ? (
      <>
        <Eyebrow>{`Order #${order.orderNumber}`}</Eyebrow>
        <Text variant="h1">Payment not finished</Text>
        <Notice tone={lead.tone}>{lead.reason}</Notice>
      </>
    ) : (
      <Text variant="h1">{`Order #${order.orderNumber}`}</Text>
    )
  ) : null;

  function finish(result: ReturnToCartResult) {
    if (onFinished) onFinished(result);
    else router.replace("/cart");
  }

  async function pay() {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      if (order.paymentMethod === "wallet") {
        // Keyed per order rather than per press: a per-click key does
        // nothing for the retry a timeout provokes (the M26 rule).
        const paid = await payOrder(order.id, `order-pay-${order.id}`);
        refreshAfterPayment();
        onUpdated(paid);
        return;
      }

      const rzp = await createRazorpayOrder({ purpose: "order", orderId: order.id });
      let outcome;
      try {
        outcome = await openRazorpay(rzp, `Order #${order.orderNumber}`, {
          name: user?.name,
          email: user?.email ?? undefined,
          phone: user?.phone ?? undefined,
        });
      } catch (cause) {
        if (!(cause instanceof PaymentsUnavailableError)) throw cause;
        reportError(cause, { where: "order.payments" });
        setError(
          "Card payments are not set up here yet. This order is saved and unpaid — nothing has been charged.",
        );
        return;
      }

      if (!outcome.completed) {
        reportError(new Error(outcome.reason), { where: "order.razorpay" });
        setNote("No payment was taken. This order is still here whenever you want to finish.");
        return;
      }

      const confirmation = await confirmPayment(order);
      refreshAfterPayment();
      onUpdated(confirmation.order);
      if (!confirmation.confirmed) {
        setAwaiting(true);
        setNote(
          "Payment received — we are still confirming it with the bank. Check back in a moment before paying again.",
        );
      }
    } catch (cause) {
      setError(
        isInsufficientBalance(cause)
          ? // The one refusal with a way out on this very card.
            "Your wallet does not have enough for this order. Top it up, or return the items to your cart and pay another way."
          : apiErrorMessage(cause, "That payment did not go through. Nothing was charged."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirmReturn() {
    setStep("busy");
    setError(null);
    setNote(null);

    let result: ReturnToCartResult;
    try {
      result = await returnToCart.mutateAsync(order.id);
    } catch (cause) {
      const failure = classifyReturnFailure(cause);
      setError(failure.message);
      // Only a generic failure leaves the confirming step up — the request
      // is keyed on the order, so pressing again replays rather than
      // repeats. The other three are answers, not accidents.
      setStep(failure.kind === "other" ? "confirm" : "idle");
      // The screen is behind the server (paid or already returned
      // elsewhere): reload the order rather than show an error over a
      // settled one.
      if (failure.kind === "stale") onUpdated();
      return;
    }

    onReturned?.(result);
    try {
      await cart.refresh();
    } catch {
      // The order is cancelled and the cart rebuilt; only this device's
      // copy is stale. Never a failed return.
    }
    // `refresh` does not throw — it records a failed read as `cart.loadFailed`
    // and keeps the stale copy. So whoever `onFinished` hands the buyer to owes
    // that flag a Notice with a retry rather than the empty state: the cart
    // screen has one, and checkout's form branch renders its own before it says
    // "Your cart is empty" (`app/checkout.tsx`).

    const summary = describeReturn(result);
    if (summary.complete) {
      setStep("idle");
      finish(result);
      return;
    }
    setReport({ result, summary });
    setStep("report");
  }

  if (step === "report" && report) {
    return (
      <>
        {header}
        <Card style={styles.card}>
          <Eyebrow>Order cancelled</Eyebrow>
          <Text variant="cardTitle">{report.summary.headline}</Text>
          {report.summary.skipped.map((line) => (
            <Text key={line.name} variant="small" color="muted">
              {`${line.name} — ${line.reason}`}
            </Text>
          ))}
          <Button variant="primary" onPress={() => finish(report.result)}>
            {finishLabel}
          </Button>
        </Card>
      </>
    );
  }

  return (
    <>
      {header}
      <Card style={styles.card}>
        <Eyebrow>{awaiting ? "Confirming" : "Still to pay"}</Eyebrow>
        <Text variant="cardTitle">
          {awaiting ? "Confirming your payment" : "This order still needs paying"}
        </Text>
        {returning ? (
          <Text variant="small" color="muted">
            {/* Always true here: this step is only reachable from a
                `pending-payment` order nobody is mid-payment on, and a
                pending order has captured nothing. Not read off the order,
                which flips to `cancelled` while the cart is still being
                re-read and would drop the sentence mid-stretch. */}
            {"Your items go back to your cart and this order is cancelled. You have not been charged."}
          </Text>
        ) : awaiting ? null : (
          <Text variant="small" color="muted">
            {(() => {
              const who = kind === "food" ? "kitchen" : kind === "craft" ? "maker" : "HomeKrafter";
              return canReturn
                ? `Nothing has been charged and the ${who} has not started it. Your items are held on this order — finish paying and it goes straight to them, or put them back in your cart.`
                : `Nothing has been charged and the ${who} has not started it. Your items are held on this order — finish paying and it goes straight to them.`;
            })()}
          </Text>
        )}

        {returning ? (
          <>
            <Button
              variant="primary"
              onPress={() => void confirmReturn()}
              busy={step === "busy"}
              disabled={step === "busy"}
            >
              Return items to cart
            </Button>
            <Button
              variant="ghost"
              onPress={() => {
                setError(null);
                setStep("idle");
              }}
              disabled={step === "busy"}
            >
              Keep this order
            </Button>
          </>
        ) : (
          <>
            <Button variant="primary" onPress={() => void pay()} busy={busy} disabled={busy || awaiting}>
              {order.paymentMethod === "wallet"
                ? `Pay ${formatCurrency(order.total)} from your wallet`
                : `Pay ${formatCurrency(order.total)}`}
            </Button>
            {canReturn ? (
              <Button
                variant="secondary"
                onPress={() => {
                  setError(null);
                  setNote(null);
                  setStep("confirm");
                }}
                disabled={busy}
              >
                Return items to cart
              </Button>
            ) : null}
          </>
        )}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {note && !error ? <Notice tone="info">{note}</Notice> : null}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s2, alignItems: "flex-start" },
});
