"use client";

import { useState } from "react";
import { getOrder, payOrder } from "@/lib/api/orders";
import { createRazorpayOrder, type RazorpayVerifyResult } from "@/lib/api/wallet";
import { ApiError, isMockMode } from "@/lib/api/http";
import { openRazorpayCheckout } from "@/lib/payments/razorpay";
import {
  PAYMENTS_UNAVAILABLE_MESSAGE,
  PaymentDismissed,
  PaymentUnconfirmed,
  feedbackAfterPayment,
  feedbackForPayFailure,
  type PayFeedback,
} from "@/lib/payments/complete-payment";
import { useAuth } from "@/lib/auth/AuthContext";
import { useWallet } from "@/lib/wallet/WalletContext";
import type { Order } from "@/lib/types";

const RAZORPAY_KEY_ID = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? "rzp_test_placeholder";

export interface CompletePayment {
  /** A payment is in progress — the sheet is open, or the wallet debit is in flight. */
  busy: boolean;
  /** The last attempt ended with the order confirmed as no longer pending. */
  paid: boolean;
  /** What to tell the buyer about the last attempt, or `null` when there is nothing to say. */
  feedback: PayFeedback | null;
  /** Pays the order by its own method. Never throws — every outcome lands in `feedback`. */
  pay: () => Promise<void>;
}

/**
 * Pay an order that already exists — the payment half of "this order still
 * needs paying", shared by the detail panel, the orders-list dialog and
 * checkout's recovery panel.
 *
 * Extracted from `CompletePaymentPanel` (2026-09-19) unchanged in what it
 * does to the Razorpay path; the wording and the branching live in
 * `lib/payments/complete-payment.ts` so they can be checked without a
 * browser. What is new here:
 *
 * - **The wallet path refreshes the wallet store.** It called `payOrder`
 *   directly, so the balance in the header and on `/wallet` stayed at its
 *   pre-payment figure until a reload. In mock mode the ledger *is* the
 *   store and nothing on the server debits it, so the debit goes through
 *   `useWallet().pay` — the only thing that writes the mock ledger.
 * - **A 402 is a typed outcome**, `feedback.kind === "insufficient-wallet"`,
 *   so the screen can offer "Add money" beside "Return items to cart"
 *   instead of a bare sentence with nowhere to go.
 * - **`orderApplied: false` is said out loud.** A payment that lands after
 *   the order was cancelled is credited to the wallet by the server; the
 *   buyer sees a cancelled order and a card debit, and needs to be told.
 *
 * `onUpdated` receives the order as re-read from the server after every
 * attempt that could have changed it. **Nothing here assumes the SDK's
 * `onSuccess` means paid** — that fires once the signature checks out, and
 * the capture that places the order can arrive a moment later from the
 * webhook, so paid is only ever what a re-read says.
 */
export function useCompletePayment(
  order: Order,
  onUpdated: (order: Order) => void,
  /**
   * How the hook starts, for a screen that arrives already knowing an attempt
   * ended somewhere it cannot vouch for — checkout, after a payment the sheet
   * accepted and the server could not confirm. Read once, on mount.
   */
  initialFeedback: PayFeedback | null = null,
): CompletePayment {
  const { user } = useAuth();
  const wallet = useWallet();
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(false);
  const [feedback, setFeedback] = useState<PayFeedback | null>(initialFeedback);

  /** Records how an attempt that did not throw ended. `null` feedback is a clean payment. */
  function conclude(next: PayFeedback | null) {
    setFeedback(next);
    setPaid(next === null);
  }

  async function pay() {
    setBusy(true);
    setFeedback(null);
    setPaid(false);
    try {
      if (order.paymentMethod === "wallet") {
        if (isMockMode()) {
          // The mock ledger lives in the wallet store, not in `lib/api`, so
          // this is the debit. A refusal is rethrown as the 402 the real
          // server would send, so both modes meet one code path below.
          const debit = await wallet.pay(order.total, {
            title: `Paid — Order #${order.orderNumber}`,
            refType: "order",
            refId: order.id,
          });
          if (!debit.ok) {
            throw new ApiError(402, "INSUFFICIENT_BALANCE", "Wallet balance is insufficient for this payment");
          }
        }
        // Idempotent server-side, and keyed per order rather than per click
        // — a per-click key does nothing for the retry a timeout provokes
        // (the M26 rule).
        const updated = await payOrder(order.id, `order-pay-${order.id}`);
        wallet.refresh();
        onUpdated(updated);
        conclude(feedbackAfterPayment(updated));
        return;
      }

      const rzpOrder = await createRazorpayOrder({ purpose: "order", orderId: order.id });
      // A mock order id means this deployment has no usable keys. Opening
      // the SDK with one hangs forever with the page scroll-locked
      // (`PaymentsService.cardPaymentsEnabled`), so refuse instead.
      if (rzpOrder.mock) {
        setFeedback({ tone: "error", kind: "unavailable", message: PAYMENTS_UNAVAILABLE_MESSAGE });
        return;
      }
      const verified = await new Promise<RazorpayVerifyResult>((resolve, reject) => {
        void openRazorpayCheckout({
          keyId: rzpOrder.keyId || RAZORPAY_KEY_ID,
          amountPaise: rzpOrder.amountPaise,
          currency: rzpOrder.currency,
          name: "Homekrafted",
          description: `Order #${order.orderNumber}`,
          orderId: rzpOrder.razorpayOrderId,
          prefill: { name: user?.name, email: user?.email ?? undefined, contact: user?.phone ?? undefined },
          onSuccess: (result) => resolve(result),
          onDismiss: (failureReason) => reject(new PaymentDismissed(failureReason)),
          // Only ever fires after the sheet reported a payment (see
          // `PaymentUnconfirmed`) — a failed script load rejects through the
          // `.catch` below, where nothing was taken.
          onError: (error) => reject(new PaymentUnconfirmed(error)),
        }).catch(reject);
      });

      // The webhook is what flips the row, and it can arrive a beat after
      // the SDK's callback. One re-read, reported as it comes back.
      const fresh = await getOrder(order.id);
      if (fresh) onUpdated(fresh);
      // The money may have gone to the wallet (`orderApplied: false`).
      wallet.refresh();
      conclude(feedbackAfterPayment(fresh, verified));
    } catch (err) {
      const next = feedbackForPayFailure(err);
      setFeedback(next);
      if (next.kind === "stale") {
        // Somebody else moved this order on — another tab paid it, or it
        // was cancelled. Show what it is now rather than an error over a
        // settled order. `getOrder` reports its own failure as `undefined`.
        const fresh = await getOrder(order.id);
        if (fresh) onUpdated(fresh);
      }
    } finally {
      setBusy(false);
    }
  }

  return { busy, paid, feedback, pay };
}
