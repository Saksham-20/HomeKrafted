/**
 * The words and the branching for paying an order that already exists.
 *
 * Extracted from `CompletePaymentPanel` (2026-09-19) when the payment moved
 * into a hook shared by the panel, the orders-list dialog and checkout's
 * recovery panel. Everything that decides *what to tell somebody* lives
 * here as plain functions, because the hook holds the browser-only half
 * (the SDK, the wallet store, React state) and this half is the half worth
 * checking on paper.
 *
 * Pure: no React, no DOM, no clock. Two rules it exists to keep:
 *
 * - **Never claim a state the server has not confirmed.** The SDK's
 *   `onSuccess` fires after the *signature* checks out; the capture that
 *   actually places the order can land a moment later, from the webhook. So
 *   "paid" is only ever what a re-read of the order says, and anything else
 *   is reported as "we're confirming".
 * - **A failed request is not an answer.** `getOrder` ends in a bare
 *   `catch { return undefined }`, so a 500, a 403 and a dropped connection
 *   all arrive as "no order". The message for that case must not say the
 *   payment was received.
 */
import type { Order } from "@/lib/types";
import type { RazorpayVerifyResult } from "@/lib/api/wallet";
import { apiErrorMessage } from "@/lib/api/errors";

/** The modal closed without a verified payment; carries Razorpay's reason if an attempt failed. */
export class PaymentDismissed extends Error {
  constructor(readonly failureReason?: string) {
    super("DISMISSED");
  }
}

/**
 * The payment sheet reported a payment, and confirming it with our server then
 * failed — a dropped connection, a 5xx, a refused signature.
 *
 * **Money may have moved.** Razorpay's handler only fires once the buyer's
 * payment has been accepted on their side, so a failure *after* it is not "the
 * payment didn't go through": the capture can already be on its way (the
 * webhook applies it whatever this request did). It used to reject with the
 * bare error, which every screen worded as a failed payment — and checkout's
 * recovery panel then said "nothing has been charged" over a buyer who had just
 * paid. Wrap the rejection in this at the one place that knows it came from the
 * handler (`openRazorpayCheckout`'s `onError`), and `feedbackForPayFailure`
 * answers "we're not sure" instead.
 */
export class PaymentUnconfirmed extends Error {
  constructor(readonly detail?: unknown) {
    super("UNCONFIRMED");
  }
}

/** What every screen says when a payment was made and could not be confirmed. */
export const UNCONFIRMED_PAYMENT_MESSAGE =
  "We couldn't confirm that payment just now. Nothing is lost — check this order again in a moment before paying twice.";

export const PAYMENTS_UNAVAILABLE_MESSAGE = "Card payments aren't available right now. Please try again later.";

export type PayFeedbackKind =
  /** Closed the sheet without paying. Nothing was taken. */
  | "dismissed"
  /** The bank or Razorpay refused an attempt. */
  | "declined"
  /** 402 — the wallet cannot cover this order. Offer "Add money". */
  | "insufficient-wallet"
  /** 409 — the order is not awaiting payment any more; the screen is behind. */
  | "stale"
  /** No usable card keys on this deployment. */
  | "unavailable"
  /** Signature verified, order not yet flipped by the webhook. */
  | "confirming"
  /** Could not re-read the order after the SDK reported success. */
  | "unconfirmed"
  /** The payment arrived after the order had been cancelled; the money went to the wallet. */
  | "credited-to-wallet"
  /** Anything else — the server's own sentence, or a fallback. */
  | "failed";

export interface PayFeedback {
  /** `error` is drawn in terracotta and announced assertively; `note` is calm. */
  tone: "error" | "note";
  kind: PayFeedbackKind;
  message: string;
}

/** 402 from `POST /orders/:id/pay` — the wallet balance cannot cover the total. */
export function isInsufficientBalance(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const { status, code } = err as { status?: unknown; code?: unknown };
  return Number(status) === 402 || code === "INSUFFICIENT_BALANCE";
}

function statusOf(err: unknown): number | undefined {
  if (typeof err !== "object" || err === null || !("status" in err)) return undefined;
  const status = Number((err as { status?: unknown }).status);
  return Number.isFinite(status) ? status : undefined;
}

/** What to say when paying an existing order threw. */
export function feedbackForPayFailure(err: unknown): PayFeedback {
  if (err instanceof PaymentUnconfirmed) {
    // `unconfirmed`, so `isAwaitingConfirmation` holds: no "nothing has been
    // charged", no second Pay, and no return-to-cart the server would refuse
    // as `PAYMENT_IN_FLIGHT`.
    return { tone: "note", kind: "unconfirmed", message: UNCONFIRMED_PAYMENT_MESSAGE };
  }
  if (err instanceof PaymentDismissed) {
    return err.failureReason
      ? { tone: "error", kind: "declined", message: `That payment didn't go through: ${err.failureReason}` }
      : {
          tone: "note",
          kind: "dismissed",
          message: "No payment was taken. Your order is still here whenever you want to finish.",
        };
  }
  if (isInsufficientBalance(err)) {
    return {
      tone: "error",
      kind: "insufficient-wallet",
      message:
        "Your wallet doesn't have enough for this order. Add money and pay, or return the items to your basket.",
    };
  }
  if (statusOf(err) === 409) {
    // The order moved on without this screen — paid in another tab, or
    // cancelled. The server's sentence says which; the caller reloads it.
    return {
      tone: "error",
      kind: "stale",
      message: apiErrorMessage(err, "This order has changed since you opened it."),
    };
  }
  return {
    tone: "error",
    kind: "failed",
    message: apiErrorMessage(err, "That payment didn't go through. Please try again."),
  };
}

/**
 * What to say once a payment attempt has ended without throwing, given the
 * order as it re-reads from the server. `null` means it is paid and there
 * is nothing to explain.
 *
 * `orderApplied === false` is the case a re-read cannot explain by itself:
 * the money was captured, but the order had already been cancelled (returned
 * to the basket, or cancelled from another tab), so the server credited the
 * buyer's wallet instead. Without this sentence the buyer sees a cancelled
 * order and a card statement that says they paid.
 */
export function feedbackAfterPayment(
  fresh: Order | undefined,
  verified?: Pick<RazorpayVerifyResult, "orderApplied">,
): PayFeedback | null {
  if (verified?.orderApplied === false) {
    return {
      tone: "note",
      kind: "credited-to-wallet",
      message:
        "That payment reached us after this order had already been cancelled, so the money is now in your wallet instead. Nothing is lost.",
    };
  }
  if (fresh && fresh.status !== "pending-payment") return null;

  /**
   * Two different sentences, and they were one until 2026-09-06: `getOrder`
   * swallows every failure, so a 500 and a dropped connection arrived here
   * indistinguishable from "no such order" — and the old copy answered
   * every one with "Payment received", a fact only the webhook owns.
   */
  return fresh
    ? {
        tone: "note",
        kind: "confirming",
        message: "Payment received — we're confirming it with the bank. Refresh in a moment to see it.",
      }
    : { tone: "note", kind: "unconfirmed", message: UNCONFIRMED_PAYMENT_MESSAGE };
}

/**
 * The SDK said it worked and the order has not been seen to flip — still
 * pending on a re-read, or not re-readable at all.
 *
 * While this holds, **money may have been taken**, so every screen must stop
 * saying "nothing has been charged", must not offer to pay again (how
 * somebody pays twice) and must not offer to return the items (the server
 * would refuse it as `PAYMENT_IN_FLIGHT` anyway). One predicate, because
 * four surfaces need the same answer and one that forgot would keep telling a
 * buyer who has just paid that they have not.
 */
export function isAwaitingConfirmation(feedback: PayFeedback | null): boolean {
  return feedback?.kind === "confirming" || feedback?.kind === "unconfirmed";
}

/** The pay button's label, with the amount in it so the buyer reads what they are about to spend. */
export function payButtonLabel(order: Pick<Order, "paymentMethod">, amountText: string): string {
  return order.paymentMethod === "wallet" ? `Pay ${amountText} from wallet` : `Pay ${amountText} now`;
}
