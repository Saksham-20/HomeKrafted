import {
  ORDER_NOT_PENDING,
  PAYMENT_IN_FLIGHT,
  RETURN_TO_CART_UNSUPPORTED,
  canReturnToCart,
  classifyReturnFailure,
  describeReturn,
  itemCountLabel,
  needsPayment,
  nothingChargedYet,
  paymentMethodPlain,
  paymentSummaryLabel,
  previewItems,
  wasPaidFor,
} from "@/lib/orders/pending-payment";
import type { Order } from "@/lib/types";

/**
 * What a buyer may do with an unpaid order, and the sentences for it. Every
 * expectation is worked out on paper — a snapshot of today's copy would lock
 * in a wrong claim about somebody's money.
 */
function orderOf(over: Partial<Order> = {}): Order {
  return {
    id: "o1",
    orderNumber: "HK2042",
    status: "pending-payment",
    paymentMethod: "razorpay",
    refundStatus: "none",
    total: 678,
    items: [],
    ...over,
  } as Order;
}

describe("which orders need paying", () => {
  it("is a pending order paid by card or wallet", () => {
    expect(needsPayment(orderOf({ paymentMethod: "razorpay" }))).toBe(true);
    expect(needsPayment(orderOf({ paymentMethod: "wallet" }))).toBe(true);
  });

  it("is never cash on delivery, which sits at pending-payment by design", () => {
    // The server refuses to take it online and legitimately never abandons
    // it; a "finish paying" nag over one is a button that always fails.
    expect(needsPayment(orderOf({ paymentMethod: "cod" }))).toBe(false);
    expect(canReturnToCart(orderOf({ paymentMethod: "cod" }))).toBe(false);
  });

  it("is never an order that has moved on", () => {
    for (const status of ["placed", "confirmed", "packed", "shipped", "delivered", "cancelled", "returned"] as const) {
      expect(needsPayment(orderOf({ status }))).toBe(false);
    }
  });
});

describe("what may be said about the money", () => {
  it("says nothing has been charged only while the order is pending", () => {
    expect(nothingChargedYet(orderOf({ status: "pending-payment" }))).toBe(true);
    expect(nothingChargedYet(orderOf({ status: "placed" }))).toBe(false);
  });

  it("does not read walletApplied as evidence of payment", () => {
    // `walletApplied` is the total from the moment a wallet order is created.
    expect(nothingChargedYet(orderOf({ paymentMethod: "wallet", walletApplied: 678 }))).toBe(true);
    expect(wasPaidFor(orderOf({ paymentMethod: "wallet", walletApplied: 678 }))).toBe(false);
  });

  it("claims payment for an order that has moved on and was not cancelled unrefunded", () => {
    expect(wasPaidFor(orderOf({ status: "placed" }))).toBe(true);
    expect(wasPaidFor(orderOf({ status: "delivered" }))).toBe(true);
    // A paid cancellation is written `refunded`.
    expect(wasPaidFor(orderOf({ status: "cancelled", refundStatus: "refunded" }))).toBe(true);
  });

  it("claims neither way for a cancellation with no refund", () => {
    // Either never paid, or an operator cancelled it by hand without refunding.
    expect(wasPaidFor(orderOf({ status: "cancelled", refundStatus: "none" }))).toBe(false);
  });

  it("labels the payment line by what is known", () => {
    expect(paymentSummaryLabel(orderOf({ paymentMethod: "wallet" }))).toBe("Wallet — not paid yet");
    expect(paymentSummaryLabel(orderOf({ paymentMethod: "razorpay" }))).toBe("Card / UPI — not paid yet");
    expect(paymentSummaryLabel(orderOf({ paymentMethod: "wallet", status: "placed" }))).toBe("Paid from wallet");
    expect(paymentSummaryLabel(orderOf({ paymentMethod: "razorpay", status: "placed" }))).toBe("Card / UPI");
    expect(paymentSummaryLabel(orderOf({ paymentMethod: "wallet", status: "cancelled" }))).toBe("Wallet");
    expect(paymentSummaryLabel(orderOf({ paymentMethod: "cod" }))).toBe("Cash on delivery");
  });

  it("names the payment method in plain words", () => {
    expect(paymentMethodPlain("wallet")).toBe("Homekrafted wallet");
    expect(paymentMethodPlain("razorpay")).toBe("Card or UPI");
    expect(paymentMethodPlain("cod")).toBe("Cash on delivery");
  });
});

describe("previewing the items", () => {
  const line = (name: string, quantity = 1) => ({ name, quantity });

  it("shows up to three lines, with the quantity only when it is not one", () => {
    const preview = previewItems([line("Ragi Almond Cookies", 2), line("Green Chilli Chutney")]);
    expect(preview.shown).toEqual(["Ragi Almond Cookies × 2", "Green Chilli Chutney"]);
    expect(preview.more).toBe(0);
  });

  it("counts what it left out, for 'and N more'", () => {
    const preview = previewItems([line("A"), line("B"), line("C"), line("D"), line("E", 3)]);
    expect(preview.shown).toEqual(["A", "B", "C"]);
    expect(preview.more).toBe(2);
  });

  it("is exactly full at three, with nothing more", () => {
    const preview = previewItems([line("A"), line("B"), line("C")]);
    expect(preview.shown).toHaveLength(3);
    expect(preview.more).toBe(0);
  });

  it("copes with an empty order", () => {
    expect(previewItems([])).toEqual({ shown: [], more: 0 });
  });

  it("pluralises the item count", () => {
    expect(itemCountLabel(1)).toBe("1 item");
    expect(itemCountLabel(0)).toBe("0 items");
    expect(itemCountLabel(3)).toBe("3 items");
  });
});

describe("the report after items go back to the basket", () => {
  const back = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Item ${i + 1}`, quantity: 1 }));

  it("goes straight to the basket when nothing was left behind", () => {
    const summary = describeReturn({ restored: back(3), skipped: [] });
    expect(summary.complete).toBe(true);
    expect(summary.headline).toBe("Your 3 items are back in your basket.");
    expect(summary.skipped).toEqual([]);
  });

  it("says 'item is', not 'items are', for one", () => {
    expect(describeReturn({ restored: back(1), skipped: [] }).headline).toBe("Your item is back in your basket.");
  });

  it("makes the buyer read the report when any line was skipped, and keeps each reason verbatim", () => {
    const skipped = [{ name: "Mango Pickle", reason: "Only 1 left" }];
    const summary = describeReturn({ restored: back(2), skipped });
    expect(summary.complete).toBe(false);
    expect(summary.headline).toBe("2 items are back in your basket. One item couldn't come back:");
    expect(summary.skipped).toEqual(skipped);
  });

  it("counts several skipped lines", () => {
    const skipped = [
      { name: "A", reason: "x" },
      { name: "B", reason: "y" },
    ];
    expect(describeReturn({ restored: back(1), skipped }).headline).toBe(
      "1 item is back in your basket. 2 items couldn't come back:",
    );
  });

  it("says so when nothing at all could come back", () => {
    const summary = describeReturn({ restored: [], skipped: [{ name: "A", reason: "gone" }] });
    expect(summary.complete).toBe(false);
    expect(summary.headline).toBe("This order has been cancelled, but nothing from it could go back into your basket.");
  });

  it("does not claim a basket for an empty order", () => {
    expect(describeReturn({ restored: [], skipped: [] })).toMatchObject({
      complete: true,
      headline: "This order has been cancelled.",
    });
  });
});

describe("a refused return-to-cart", () => {
  const refusal = (code: string, status: number, message = "server sentence") =>
    Object.assign(new Error(message), { code, status });

  it("treats ORDER_NOT_PENDING as the screen being behind, not an error", () => {
    expect(classifyReturnFailure(refusal(ORDER_NOT_PENDING, 409))).toEqual({
      kind: "stale",
      message: "This order was already handled — refreshing.",
    });
  });

  it("keeps the order and shows the server's sentence for PAYMENT_IN_FLIGHT", () => {
    const failure = classifyReturnFailure(refusal(PAYMENT_IN_FLIGHT, 409, "A payment may still be going through"));
    expect(failure.kind).toBe("in-flight");
    expect(failure.message).toBe("A payment may still be going through");
  });

  it("falls back to its own sentence when the server sent none", () => {
    const failure = classifyReturnFailure({ code: PAYMENT_IN_FLIGHT, status: 409 });
    expect(failure.message).toBe("A payment for this order may still be going through — check your orders in a minute.");
  });

  it("recognises cash on delivery", () => {
    expect(classifyReturnFailure(refusal(RETURN_TO_CART_UNSUPPORTED, 400)).kind).toBe("unsupported");
  });

  it("branches on the code, never the sentence", () => {
    // Same words as the stale sentence, wrong code: must not be read as stale.
    const impostor = refusal("SOMETHING_ELSE", 409, "This order was already handled — refreshing.");
    expect(classifyReturnFailure(impostor).kind).toBe("other");
  });

  it("says the order is gone on a 404", () => {
    expect(classifyReturnFailure(refusal("NOT_FOUND", 404)).message).toBe("We couldn't find that order any more.");
  });

  it("uses the transport's own wording for anything else, and says nothing was charged when it has none", () => {
    expect(classifyReturnFailure(refusal("X", 0, "We couldn't reach the server.")).message).toBe(
      "We couldn't reach the server.",
    );
    expect(classifyReturnFailure("not an error").message).toBe(
      "That didn't go through. Try again in a moment — you haven't been charged.",
    );
  });
});
