/**
 * The payment sheet, and the four things it must not do.
 *
 * It is the one place in the app where a wrong branch costs real money,
 * and every case here is a rule from the plan rather than a recording of
 * the SDK's behaviour.
 */
import RazorpayCheckout from "react-native-razorpay";

import type { RazorpayOrderResult } from "@shared/api/wallet";

import { PaymentsUnavailableError, openRazorpay } from "@/payments/razorpay";

const open = RazorpayCheckout.open as jest.Mock;

function rzpOrder(over: Partial<RazorpayOrderResult> = {}): RazorpayOrderResult {
  return {
    razorpayOrderId: "order_Rzp1",
    amount: 498,
    amountPaise: 49800,
    currency: "INR",
    keyId: "rzp_test_fromtheserver",
    mock: false,
    ...over,
  };
}

beforeEach(() => open.mockReset());

test("takes the key from the API response, so a live switch needs no app release", async () => {
  // The whole reason there is no EXPO_PUBLIC_RAZORPAY_KEY_ID: on the web a
  // stale key is a deploy away from fixed, and here it is a store review.
  open.mockResolvedValue({ razorpay_payment_id: "pay_1" });

  await openRazorpay(rzpOrder({ keyId: "rzp_live_switchedonthebox" }), "Order #HK2050");

  expect(open).toHaveBeenCalledWith(
    expect.objectContaining({ key: "rzp_live_switchedonthebox", order_id: "order_Rzp1" }),
  );
});

test("charges paise, not rupees", async () => {
  // Razorpay's amount is in the smallest unit. A rupee figure here charges
  // one hundredth of the order, and it looks like a success.
  open.mockResolvedValue({ razorpay_payment_id: "pay_1" });

  await openRazorpay(rzpOrder(), "Order #HK2050");

  expect(open).toHaveBeenCalledWith(expect.objectContaining({ amount: 49800 }));
});

test("refuses a mock order rather than opening a sheet against it", async () => {
  // The server mints one when its keys are still the .env.example
  // placeholders. Opening a real sheet against an order Razorpay has never
  // heard of strands a real order at pending-payment.
  await expect(openRazorpay(rzpOrder({ mock: true }), "Order #HK2050")).rejects.toBeInstanceOf(
    PaymentsUnavailableError,
  );
  expect(open).not.toHaveBeenCalled();
});

test("refuses an empty key the same way", async () => {
  await expect(openRazorpay(rzpOrder({ keyId: "" }), "Order #HK2050")).rejects.toBeInstanceOf(
    PaymentsUnavailableError,
  );
  expect(open).not.toHaveBeenCalled();
});

test("a dismissed sheet is an outcome, not an exception", async () => {
  // The caller has an order to explain; a throw would send it to a catch
  // that says nothing was created.
  open.mockRejectedValue({ code: 2, description: "Payment cancelled by user" });

  const result = await openRazorpay(rzpOrder(), "Order #HK2050");

  expect(result).toEqual({ completed: false, reason: "Payment cancelled by user (code 2)" });
});

test("survives a rejection that is not the SDK's shape", async () => {
  // A native crash arrives as a plain Error, and a `describe` on undefined
  // would take down the screen holding the order number.
  open.mockRejectedValue(new Error("RNRazorpay is null"));
  await expect(openRazorpay(rzpOrder(), "Order #HK2050")).resolves.toEqual({
    completed: false,
    reason: "RNRazorpay is null",
  });

  open.mockRejectedValue(undefined);
  await expect(openRazorpay(rzpOrder(), "Order #HK2050")).resolves.toEqual({
    completed: false,
    reason: "The payment sheet closed without completing.",
  });
});

test("carries the payment id, which is what somebody quotes when a capture is slow", async () => {
  open.mockResolvedValue({ razorpay_payment_id: "pay_ABC123" });
  await expect(openRazorpay(rzpOrder(), "Order #HK2050")).resolves.toEqual({
    completed: true,
    paymentId: "pay_ABC123",
  });
});
