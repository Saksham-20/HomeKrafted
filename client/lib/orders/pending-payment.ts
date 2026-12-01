/**
 * What a buyer can do with an order that was created and never paid, and
 * the words for it.
 *
 * **Every order is written at `pending_payment` before it is paid**, and the
 * cart is emptied in the same transaction, so a buyer who closes the payment
 * sheet is left with a saved order and an empty basket. There are two ways
 * out and both are offered together: pay it (`CompletePaymentDialog`, the
 * detail panel, checkout's recovery panel) or take the items back into the
 * basket (`POST /orders/:id/return-to-cart`).
 *
 * Pure, and it takes no clock: the native app compiles this file through
 * Metro, and the sentences below are what the server's error codes mean to
 * a person. **Screens branch on the code, never on the sentence** (the
 * `CART_OTHER_MAKER` rule) — the sentence is only what is shown.
 */
import type { Order } from "@/lib/types";
import type { ReturnToCartResult } from "@/lib/api/orders";

/** The order is no longer awaiting payment — paid, cancelled or already returned. */
export const ORDER_NOT_PENDING = "ORDER_NOT_PENDING";
/** Razorpay reports a payment on the order, or could not be asked. Fails closed. */
export const PAYMENT_IN_FLIGHT = "PAYMENT_IN_FLIGHT";
/** Cash on delivery: it legitimately sits at `pending-payment`, so it is never abandoned. */
export const RETURN_TO_CART_UNSUPPORTED = "RETURN_TO_CART_UNSUPPORTED";

/**
 * An order somebody still has to pay for.
 *
 * Cash on delivery is left out on purpose. It sits at `pending-payment`
 * until it is delivered, so calling it "unpaid" nags a buyer about an order
 * that is behaving exactly as designed, and offering to pay it online is
 * offering a button the server refuses (`createRazorpayOrder` 400s for a
 * `cod` order). Checkout no longer offers COD; only legacy rows reach here.
 */
export function needsPayment(order: Order): boolean {
  return order.status === "pending-payment" && order.paymentMethod !== "cod";
}

/**
 * The server refuses a return-to-cart for cash on delivery, so the button is
 * not drawn at all — hiding it up front beats a refusal after the press.
 */
export function canReturnToCart(order: Order): boolean {
  return needsPayment(order);
}

/**
 * Whether "nothing has been charged" is a fact worth stating.
 *
 * A `pending-payment` order has, by construction, captured no money —
 * `walletApplied` is not evidence either way (it records the buyer's
 * *intent* and is the whole total on a wallet order from the moment it is
 * created), so the status is the only thing read here.
 */
export function nothingChargedYet(order: Order): boolean {
  return order.status === "pending-payment";
}

/**
 * Whether a screen may say money was taken for this order.
 *
 * `walletApplied` cannot answer it: on a wallet order it is the whole total
 * from the moment the order is created (it records intent), so an order
 * that was never paid reads "Paid from wallet − ₹678" beside a wallet that
 * never moved. Status decides. `false` for `pending-payment`, and for a
 * cancellation with `refundStatus: "none"` — which is either an order that
 * was never paid (a paid cancellation is written `refunded`) or one an
 * operator cancelled by hand without refunding it. The client cannot tell
 * those apart, so it claims neither.
 */
export function wasPaidFor(order: Pick<Order, "status" | "refundStatus">): boolean {
  if (order.status === "pending-payment") return false;
  if (order.status === "cancelled" && order.refundStatus === "none") return false;
  return true;
}

/**
 * The "Payment" line on an order's detail: what it was paid with, how it was
 * going to be, or — when the order was cancelled and the screen cannot know
 * whether it was ever paid — only the method.
 */
export function paymentSummaryLabel(order: Pick<Order, "status" | "refundStatus" | "paymentMethod">): string {
  if (order.paymentMethod === "cod") return "Cash on delivery";
  const wallet = order.paymentMethod === "wallet";
  if (order.status === "pending-payment") return wallet ? "Wallet — not paid yet" : "Card / UPI — not paid yet";
  if (!wasPaidFor(order)) return wallet ? "Wallet" : "Card / UPI";
  return wallet ? "Paid from wallet" : "Card / UPI";
}

/** Plain words for how an order is to be paid. */
export function paymentMethodPlain(method: Order["paymentMethod"]): string {
  switch (method) {
    case "wallet":
      return "Homekrafted wallet";
    case "razorpay":
      return "Card or UPI";
    case "cod":
      return "Cash on delivery";
  }
}

export interface ItemPreview {
  /** Up to `limit` lines, in order, as `Name × 2` (the quantity only when it is not 1). */
  shown: string[];
  /** How many lines were left out — rendered as "and N more". */
  more: number;
}

/** "Ragi Almond Cookies × 2" — the quantity only when it says something. */
function lineLabel(item: { name: string; quantity: number }): string {
  return item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name;
}

/**
 * The first few lines of an order, and how many were left off.
 *
 * Three is what a dialog can carry without becoming a receipt; the total
 * and the order number are what identify the order, the names are only
 * there to jog a memory ("which one was this?").
 */
export function previewItems(
  items: readonly { name: string; quantity: number }[],
  limit = 3,
): ItemPreview {
  return {
    shown: items.slice(0, limit).map(lineLabel),
    more: Math.max(0, items.length - limit),
  };
}

/** "1 item" / "3 items". */
export function itemCountLabel(count: number): string {
  return `${count} item${count === 1 ? "" : "s"}`;
}

/** What to say after a return-to-cart has committed. */
export interface ReturnSummary {
  /** One sentence for the top of the report. */
  headline: string;
  /** Lines that could not go back, each with the server's reason. Verbatim. */
  skipped: { name: string; reason: string }[];
  /**
   * Nothing was left behind, so the buyer can be taken straight to the
   * basket. Any skipped line means they must read the report first — a
   * basket quietly missing half an order is worse than one that says which
   * half.
   */
  complete: boolean;
}

export function describeReturn(result: Pick<ReturnToCartResult, "restored" | "skipped">): ReturnSummary {
  const back = result.restored.length;
  const skipped = result.skipped;

  if (skipped.length === 0) {
    return {
      headline:
        back === 0
          ? "This order has been cancelled."
          : `${back === 1 ? "Your item is" : `Your ${itemCountLabel(back)} are`} back in your basket.`,
      skipped,
      complete: true,
    };
  }
  if (back === 0) {
    return {
      headline: "This order has been cancelled, but nothing from it could go back into your basket.",
      skipped,
      complete: false,
    };
  }
  return {
    headline: `${itemCountLabel(back)} ${back === 1 ? "is" : "are"} back in your basket. ${
      skipped.length === 1 ? "One item" : `${skipped.length} items`
    } couldn't come back:`,
    skipped,
    complete: false,
  };
}

export type ReturnFailureKind = "stale" | "in-flight" | "unsupported" | "other";

export interface ReturnFailure {
  kind: ReturnFailureKind;
  message: string;
}

/** Reads a field off whatever was thrown without assuming it is an `ApiError` (this file may not import one). */
function readField(err: unknown, field: "code" | "status" | "message"): unknown {
  return typeof err === "object" && err !== null && field in err
    ? (err as Record<string, unknown>)[field]
    : undefined;
}

/**
 * Which of the refusals a failed return-to-cart was, and what to show.
 *
 * - `stale` — the order is not pending any more (paid in another tab, or
 *   already returned). Nothing is wrong; the screen is behind, so it
 *   reloads the order rather than showing an error over a settled one.
 * - `in-flight` — the server could not rule out a payment going through, so
 *   it refused. The order is kept exactly as it is; the server's own
 *   sentence is shown (it says to check orders in a minute).
 * - `unsupported` — cash on delivery. The button is hidden for these, so
 *   this is only a stale client meeting a fresh server.
 */
export function classifyReturnFailure(err: unknown): ReturnFailure {
  const code = readField(err, "code");
  const status = Number(readField(err, "status"));
  const serverSentence = typeof readField(err, "message") === "string" ? (readField(err, "message") as string) : "";

  if (code === ORDER_NOT_PENDING) {
    return { kind: "stale", message: "This order was already handled — refreshing." };
  }
  if (code === PAYMENT_IN_FLIGHT) {
    return {
      kind: "in-flight",
      message:
        serverSentence ||
        "A payment for this order may still be going through — check your orders in a minute.",
    };
  }
  if (code === RETURN_TO_CART_UNSUPPORTED) {
    return {
      kind: "unsupported",
      message: serverSentence || "This order can't be returned to your basket.",
    };
  }
  if (status === 404) {
    return { kind: "other", message: "We couldn't find that order any more." };
  }
  return {
    kind: "other",
    // The server's own sentence when there is one — the transport already
    // words an unreachable API as "us, not you" or "you appear offline".
    // Retrying is safe: the request is keyed on the order, so a repeat
    // replays the first answer instead of returning anything twice.
    message: serverSentence || "That didn't go through. Try again in a moment — you haven't been charged.",
  };
}
