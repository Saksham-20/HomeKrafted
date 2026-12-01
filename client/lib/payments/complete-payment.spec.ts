import { ApiError } from "@/lib/api/http";
import {
  PAYMENTS_UNAVAILABLE_MESSAGE,
  PaymentDismissed,
  PaymentUnconfirmed,
  UNCONFIRMED_PAYMENT_MESSAGE,
  feedbackAfterPayment,
  feedbackForPayFailure,
  isAwaitingConfirmation,
  isInsufficientBalance,
  payButtonLabel,
} from "@/lib/payments/complete-payment";
import type { Order } from "@/lib/types";

/**
 * The words for paying an order that already exists. The rule under all of
 * them: paid is only ever what a re-read of the order says, never what the
 * SDK's callback implies.
 */
const pending = { status: "pending-payment" } as Order;
const placed = { status: "placed" } as Order;

describe("a payment that threw", () => {
  it("reports a decline with the bank's reason", () => {
    expect(feedbackForPayFailure(new PaymentDismissed("Your card was declined."))).toEqual({
      tone: "error",
      kind: "declined",
      message: "That payment didn't go through: Your card was declined.",
    });
  });

  it("reports a plain dismissal calmly — nothing was taken", () => {
    const feedback = feedbackForPayFailure(new PaymentDismissed());
    expect(feedback.tone).toBe("note");
    expect(feedback.kind).toBe("dismissed");
    expect(feedback.message).toBe("No payment was taken. Your order is still here whenever you want to finish.");
  });

  it("types a 402 as the wallet being short, so the screen can offer Add money", () => {
    const feedback = feedbackForPayFailure(new ApiError(402, "INSUFFICIENT_BALANCE", "Wallet balance is insufficient"));
    expect(feedback.kind).toBe("insufficient-wallet");
    expect(feedback.tone).toBe("error");
    expect(feedback.message).toContain("Add money");
    expect(feedback.message).toContain("return the items to your basket");
  });

  it("recognises a short wallet by status or by code", () => {
    expect(isInsufficientBalance({ status: 402 })).toBe(true);
    expect(isInsufficientBalance({ code: "INSUFFICIENT_BALANCE" })).toBe(true);
    expect(isInsufficientBalance({ status: 409 })).toBe(false);
    expect(isInsufficientBalance(null)).toBe(false);
    expect(isInsufficientBalance("402")).toBe(false);
  });

  it("marks a 409 stale and keeps the server's sentence, so the screen reloads the order", () => {
    const feedback = feedbackForPayFailure(new ApiError(409, "CONFLICT", "Order is not awaiting payment (status: placed)"));
    expect(feedback.kind).toBe("stale");
    expect(feedback.message).toBe("Order is not awaiting payment (status: placed)");
  });

  it("shows the server's sentence for anything else it sent", () => {
    const feedback = feedbackForPayFailure(new ApiError(400, "BAD_REQUEST", "Order payment method is cod"));
    expect(feedback).toEqual({ tone: "error", kind: "failed", message: "Order payment method is cod" });
  });

  it("falls back for a failure with no server sentence", () => {
    expect(feedbackForPayFailure(new Error("Failed to load Razorpay Checkout")).message).toBe(
      "That payment didn't go through. Please try again.",
    );
  });

  it("has a fixed sentence for a deployment with no card keys", () => {
    expect(PAYMENTS_UNAVAILABLE_MESSAGE).toBe("Card payments aren't available right now. Please try again later.");
  });
});

describe("a payment attempt that ended without throwing", () => {
  it("is silent when the re-read shows the order has moved on", () => {
    expect(feedbackAfterPayment(placed, { orderApplied: true })).toBeNull();
    expect(feedbackAfterPayment(placed)).toBeNull();
  });

  it("says it is confirming when the order still reads pending", () => {
    // The SDK's success callback fires on a valid signature; the capture that
    // places the order is the webhook's, and can land a beat later.
    const feedback = feedbackAfterPayment(pending, { orderApplied: true });
    expect(feedback?.kind).toBe("confirming");
    expect(feedback?.tone).toBe("note");
    expect(feedback?.message).toContain("confirming it with the bank");
  });

  it("does not say the payment was received when the order could not be re-read", () => {
    // `getOrder` swallows every failure, so a 500 looks like "no such order".
    const feedback = feedbackAfterPayment(undefined);
    expect(feedback?.kind).toBe("unconfirmed");
    expect(feedback?.message).not.toContain("Payment received");
    expect(feedback?.message).toContain("before paying twice");
  });

  it("says the money is in the wallet when the payment landed after the order was cancelled", () => {
    // orderApplied === false: captured, but the order was no longer pending.
    const cancelled = { status: "cancelled" } as Order;
    const feedback = feedbackAfterPayment(cancelled, { orderApplied: false });
    expect(feedback?.kind).toBe("credited-to-wallet");
    expect(feedback?.message).toContain("already been cancelled");
    expect(feedback?.message).toContain("in your wallet");
  });

  it("says the same when the cancelled order could not be re-read", () => {
    expect(feedbackAfterPayment(undefined, { orderApplied: false })?.kind).toBe("credited-to-wallet");
  });

  it("treats an absent flag as applied — an older server never credits the wallet instead", () => {
    expect(feedbackAfterPayment(placed, {})).toBeNull();
  });
});

describe("the pay button's label", () => {
  it("puts the amount in it", () => {
    expect(payButtonLabel({ paymentMethod: "razorpay" }, "₹678")).toBe("Pay ₹678 now");
    expect(payButtonLabel({ paymentMethod: "wallet" }, "₹678")).toBe("Pay ₹678 from wallet");
  });
});

describe("a payment the sheet accepted and our server could not confirm", () => {
  // The Razorpay handler only fires once the buyer's payment was accepted, so a
  // failure after it is not "the payment didn't go through". It used to be
  // worded as one, and checkout's recovery panel then said "nothing has been
  // charged" to somebody who had just paid.
  it("is answered as not-known, never as a failed payment", () => {
    const feedback = feedbackForPayFailure(new PaymentUnconfirmed(new Error("Network request failed")));
    expect(feedback).toEqual({ tone: "note", kind: "unconfirmed", message: UNCONFIRMED_PAYMENT_MESSAGE });
    expect(feedback.message).not.toMatch(/didn't go through|declined|nothing was taken/i);
  });

  it("holds every screen at 'confirming': no second Pay, no return-to-cart", () => {
    expect(isAwaitingConfirmation(feedbackForPayFailure(new PaymentUnconfirmed()))).toBe(true);
  });
});

describe("while a payment is waiting to be confirmed", () => {
  it("is true only for the two states where money may have moved", () => {
    expect(isAwaitingConfirmation(feedbackAfterPayment(pending))).toBe(true);
    expect(isAwaitingConfirmation(feedbackAfterPayment(undefined))).toBe(true);
  });

  it("is false for everything else, so a buyer whose payment failed can pay again", () => {
    expect(isAwaitingConfirmation(null)).toBe(false);
    expect(isAwaitingConfirmation(feedbackForPayFailure(new PaymentDismissed()))).toBe(false);
    expect(isAwaitingConfirmation(feedbackForPayFailure(new PaymentDismissed("declined")))).toBe(false);
    expect(isAwaitingConfirmation(feedbackAfterPayment({ status: "cancelled" } as Order, { orderApplied: false }))).toBe(false);
  });
});
