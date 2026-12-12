/**
 * "This order still needs paying" — pay it, or hand the items back.
 *
 * The rules pinned here each have a cost attached:
 *
 * * **Calling an order off is a deliberate two-step and never automatic.**
 *   A dismissed payment sheet also fires after a decline and after a stray
 *   tap on the backdrop; cancelling on it destroys work somebody only
 *   meant to pause.
 * * **The refusals are branched on by `code`, never by sentence.** A
 *   payment in flight leaves everything as it was; a stale order is
 *   re-read, not shown as an error.
 * * **Partial success is the normal outcome of a return**, so a skipped
 *   line is read out before the buyer is taken anywhere — a cart quietly
 *   missing half an order is worse than one that says which half.
 * * **The report outlives the status it describes.** The order is
 *   cancelled by the time it is read.
 * * **While a payment is unconfirmed, both buttons wait.** Money may have
 *   moved.
 */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";
import { router } from "expo-router";

import type { Order } from "@shared/types";

import { CompletePayment } from "@/orders/CompletePayment";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn() },
}));

const mockOrders = {
  pay: jest.fn<Promise<Order>, [string, string | undefined]>(),
};
jest.mock("@shared/api/orders", () => ({
  payOrder: (id: string, key?: string) => mockOrders.pay(id, key),
}));

const mockRzp = { createOrder: jest.fn(), open: jest.fn() };
jest.mock("@shared/api/wallet", () => ({
  createRazorpayOrder: (input: unknown) => mockRzp.createOrder(input),
}));
jest.mock("@/payments/razorpay", () => {
  class PaymentsUnavailableError extends Error {}
  return {
    PaymentsUnavailableError,
    openRazorpay: (...args: unknown[]) => mockRzp.open(...args),
  };
});

const mockConfirm = jest.fn();
jest.mock("@/payments/confirm-payment", () => ({
  confirmPayment: (order: Order) => mockConfirm(order),
}));

const mockReturnToCart = jest.fn();
const mockRefreshAfterPayment = jest.fn();
jest.mock("@/query/orders", () => ({
  useReturnToCart: () => ({ mutateAsync: mockReturnToCart }),
  useRefreshAfterPayment: () => mockRefreshAfterPayment,
}));

const mockRefreshCart = jest.fn(async () => undefined);
jest.mock("@/cart/CartContext", () => ({ useCart: () => ({ refresh: mockRefreshCart }) }));
jest.mock("@/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", name: "Ananya", email: "a@x.in", phone: "+919876543210" } }),
}));
jest.mock("@/platform/reporter", () => ({ reportError: jest.fn() }));

function orderOf(over: Partial<Order> = {}): Order {
  return {
    id: "o1",
    orderNumber: "HK2050",
    status: "pending-payment",
    total: 547,
    paymentMethod: "razorpay",
    ...over,
  } as Order;
}

/** What the server answers for a clean return of two lines. */
const CLEAN = {
  orderId: "o1",
  orderNumber: "HK2050",
  restored: [
    { name: "Mango Thokku", quantity: 2 },
    { name: "Ragi Cookies", quantity: 1 },
  ],
  skipped: [],
};

function textOf(tree: ReactTestRenderer): string {
  return tree.root
    .findAllByType(RNText)
    .flatMap((node) => node.props.children)
    .filter((c): c is string | number => typeof c === "string" || typeof c === "number")
    .join(" | ");
}

/** Every pressable carrying this accessible label. */
function pressablesLabelled(tree: ReactTestRenderer, label: string) {
  return tree.root.findAll(
    (node) =>
      typeof node.type !== "string" &&
      typeof node.props.onPress === "function" &&
      (node.props.accessibilityLabel === label || node.props.children === label),
  );
}

const onUpdated = jest.fn();
const onReturned = jest.fn();

async function mount(order: Order, extra: Partial<Parameters<typeof CompletePayment>[0]> = {}) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(
      <CompletePayment order={order} onUpdated={onUpdated} onReturned={onReturned} {...extra} />,
    );
  });
  return tree;
}

async function press(tree: ReactTestRenderer, label: string) {
  const [button] = pressablesLabelled(tree, label);
  expect(button).toBeDefined();
  await act(async () => {
    button.props.onPress();
  });
}

/** Ask, then confirm — the two presses a return takes. */
async function askAndConfirmReturn(tree: ReactTestRenderer) {
  await press(tree, "Return items to cart");
  await press(tree, "Return items to cart");
}

beforeEach(() => {
  jest.clearAllMocks();
  mockReturnToCart.mockResolvedValue(CLEAN);
  mockOrders.pay.mockResolvedValue(orderOf({ status: "placed", paymentMethod: "wallet" }));
  mockRzp.createOrder.mockResolvedValue({ razorpayOrderId: "order_1", keyId: "k", mock: false });
  mockRzp.open.mockResolvedValue({ completed: true, paymentId: "pay_1" });
  mockConfirm.mockResolvedValue({ confirmed: true, order: orderOf({ status: "placed" }) });
});

test("cash on delivery is never drawn as an order to pay", async () => {
  // It sits at pending-payment by design and the server refuses to take it
  // online, so a Pay button on it is a button that can only fail — and the
  // sentence above it would call an order behaving as designed "unpaid".
  const cod = await mount(orderOf({ paymentMethod: "cod" }));
  expect(cod.toJSON()).toBeNull();
});

test("a lead is drawn while the order is still to pay, and only then", async () => {
  const tree = await mount(orderOf(), { lead: { reason: "Payment was not completed.", tone: "info" } });
  expect(textOf(tree)).toContain("Payment not finished");
  expect(textOf(tree)).toContain("Payment was not completed.");

  // A return that leaves a line behind: the report replaces the card, and the
  // lead's claim that the order is waiting to be paid goes with it.
  mockReturnToCart.mockResolvedValue({
    ...CLEAN,
    restored: [{ name: "Mango Thokku", quantity: 2 }],
    skipped: [{ name: "Ragi Cookies", reason: "Sold out" }],
  });
  await askAndConfirmReturn(tree);
  expect(textOf(tree)).toContain("Ragi Cookies — Sold out");
  expect(textOf(tree)).not.toContain("Payment not finished");
  expect(textOf(tree)).not.toContain("Payment was not completed.");
});

test("draws only for an order that is still to pay", async () => {
  // A pay button beside a paid order is how somebody pays twice.
  const paid = await mount(orderOf({ status: "placed" }));
  expect(paid.toJSON()).toBeNull();

  const cancelled = await mount(orderOf({ status: "cancelled" }));
  expect(cancelled.toJSON()).toBeNull();

  const pending = await mount(orderOf());
  expect(textOf(pending)).toContain("This order still needs paying");
});

test("a closed payment sheet never calls the order off", async () => {
  // The sheet closes the same way for a dismissal, a declined card and a
  // stray tap. Nothing here may cancel on it.
  mockRzp.open.mockResolvedValue({ completed: false, reason: "Payment cancelled by user" });
  const tree = await mount(orderOf());

  await press(tree, "Pay ₹547");

  expect(mockReturnToCart).not.toHaveBeenCalled();
  expect(textOf(tree)).toContain("No payment was taken");
  // Still there to be paid, and still there to be returned.
  expect(pressablesLabelled(tree, "Pay ₹547")).toHaveLength(1);
  expect(pressablesLabelled(tree, "Return items to cart")).toHaveLength(1);
});

test("returning is a two-step: the first press says what it does and moves nothing", async () => {
  const tree = await mount(orderOf());

  await press(tree, "Return items to cart");

  expect(mockReturnToCart).not.toHaveBeenCalled();
  expect(textOf(tree)).toContain("Your items go back to your cart and this order is cancelled");
  expect(textOf(tree)).toContain("You have not been charged");

  // "Keep this order" backs out without a request.
  await press(tree, "Keep this order");
  expect(mockReturnToCart).not.toHaveBeenCalled();
  expect(textOf(tree)).toContain("This order still needs paying");
});

test("a clean return refreshes the cart and goes to the cart screen", async () => {
  const tree = await mount(orderOf());

  await askAndConfirmReturn(tree);

  expect(mockReturnToCart).toHaveBeenCalledWith("o1");
  expect(onReturned).toHaveBeenCalledWith(CLEAN);
  // The cart is a context, not a query — the server rebuilt it and nothing
  // else would notice.
  expect(mockRefreshCart).toHaveBeenCalledTimes(1);
  expect(router.replace).toHaveBeenCalledWith("/cart");
});

test("a partial return reads out what could not come back before going anywhere", async () => {
  mockReturnToCart.mockResolvedValue({
    ...CLEAN,
    restored: [{ name: "Mango Thokku", quantity: 2 }],
    skipped: [{ name: "Ragi Cookies", reason: "Sold out" }],
  });
  const tree = await mount(orderOf());

  await askAndConfirmReturn(tree);

  const text = textOf(tree);
  // By hand: one line restored, one skipped.
  expect(text).toContain("1 item is back in your basket. One item couldn't come back:");
  // The server's own reason, verbatim.
  expect(text).toContain("Ragi Cookies — Sold out");
  expect(mockRefreshCart).toHaveBeenCalledTimes(1);
  expect(router.replace).not.toHaveBeenCalled();

  await press(tree, "Go to your cart");
  expect(router.replace).toHaveBeenCalledWith("/cart");
});

test("a return that brings nothing back says so", async () => {
  mockReturnToCart.mockResolvedValue({
    ...CLEAN,
    restored: [],
    skipped: [{ name: "Mango Thokku", reason: "Paused by the maker" }],
  });
  const tree = await mount(orderOf());

  await askAndConfirmReturn(tree);

  expect(textOf(tree)).toContain("nothing from it could go back into your basket");
  expect(router.replace).not.toHaveBeenCalled();
});

test("the report outlives the order's own status", async () => {
  // By the time the report is read the order is cancelled — the orders
  // query was invalidated the moment the server answered. A card that
  // disappeared then would take the only place skipped lines were listed.
  mockReturnToCart.mockResolvedValue({
    ...CLEAN,
    restored: [{ name: "Mango Thokku", quantity: 2 }],
    skipped: [{ name: "Ragi Cookies", reason: "Sold out" }],
  });
  const tree = await mount(orderOf());
  await askAndConfirmReturn(tree);

  await act(async () => {
    tree.update(
      <CompletePayment
        order={orderOf({ status: "cancelled" })}
        onUpdated={onUpdated}
        onReturned={onReturned}
      />,
    );
  });

  expect(textOf(tree)).toContain("Ragi Cookies — Sold out");
});

test("a supplied onFinished replaces the cart screen, and gets the result", async () => {
  // Checkout is already looking at the basket.
  const onFinished = jest.fn();
  const tree = await mount(orderOf(), { onFinished });

  await askAndConfirmReturn(tree);

  expect(onFinished).toHaveBeenCalledWith(CLEAN);
  expect(router.replace).not.toHaveBeenCalled();
});

test("a payment that may be going through leaves everything as it was", async () => {
  // The server could not rule one out and touched nothing. Branched on the
  // code; the sentence is only what is shown.
  const inFlight = Object.assign(new Error("A payment for this order may still be going through."), {
    status: 409,
    code: "PAYMENT_IN_FLIGHT",
  });
  mockReturnToCart.mockRejectedValue(inFlight);
  const tree = await mount(orderOf());

  await askAndConfirmReturn(tree);

  expect(textOf(tree)).toContain("A payment for this order may still be going through.");
  expect(mockRefreshCart).not.toHaveBeenCalled();
  expect(onReturned).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
  expect(onUpdated).not.toHaveBeenCalled();
  // Back to the two ordinary buttons, both still there.
  expect(pressablesLabelled(tree, "Pay ₹547")).toHaveLength(1);
  expect(pressablesLabelled(tree, "Return items to cart")).toHaveLength(1);
});

test("an order that has already moved on is re-read, not reported as an error", async () => {
  // ORDER_NOT_PENDING: paid in another place, or already returned. The
  // screen is behind; the caller reloads the order.
  mockReturnToCart.mockRejectedValue(
    Object.assign(new Error("Order is no longer pending"), { status: 409, code: "ORDER_NOT_PENDING" }),
  );
  const tree = await mount(orderOf());

  await askAndConfirmReturn(tree);

  expect(onUpdated).toHaveBeenCalledTimes(1);
  expect(onUpdated).toHaveBeenCalledWith();
  expect(mockRefreshCart).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
});

test("any other failure keeps the confirmation up so pressing again retries", async () => {
  // The request is keyed on the order, so a retry replays the first answer
  // rather than repeating it.
  // The transport words an unreachable API itself (`ApiError.message`), so
  // that sentence is what is shown; the generic fallback is only for an
  // error that carries none.
  mockReturnToCart.mockRejectedValueOnce(new Error("We could not reach the server."));
  const tree = await mount(orderOf());

  await askAndConfirmReturn(tree);

  expect(textOf(tree)).toContain("We could not reach the server.");
  expect(pressablesLabelled(tree, "Keep this order")).toHaveLength(1);

  await press(tree, "Return items to cart");
  expect(mockReturnToCart).toHaveBeenCalledTimes(2);
  expect(router.replace).toHaveBeenCalledWith("/cart");
});

test("cash on delivery is never offered a return", async () => {
  // A COD order legitimately sits at pending-payment until it is
  // delivered, and the server refuses to abandon one.
  const tree = await mount(orderOf({ paymentMethod: "cod" }));
  expect(pressablesLabelled(tree, "Return items to cart")).toHaveLength(0);
});

test("while a payment is unconfirmed, neither paying nor returning is offered", async () => {
  // The SDK said yes and the order has not flipped: money may have moved.
  // Paying again is how somebody pays twice, and the server would refuse a
  // return as PAYMENT_IN_FLIGHT anyway.
  mockConfirm.mockResolvedValue({ confirmed: false, order: orderOf() });
  const tree = await mount(orderOf());

  await press(tree, "Pay ₹547");

  const text = textOf(tree);
  expect(text).toContain("Confirming your payment");
  expect(text).toContain("still confirming it with the bank");
  // "Nothing has been charged" would now be false.
  expect(text).not.toContain("Nothing has been charged");
  expect(pressablesLabelled(tree, "Return items to cart")).toHaveLength(0);
  expect(pressablesLabelled(tree, "Pay ₹547")[0].props.disabled).toBe(true);
  expect(mockReturnToCart).not.toHaveBeenCalled();
});

test("a wallet order the balance cannot cover points at the way out", async () => {
  // A wallet order can only ever be paid from the wallet, so without a
  // return this is a dead end.
  mockOrders.pay.mockRejectedValue(
    Object.assign(new Error("Insufficient wallet balance"), { status: 402, code: "INSUFFICIENT_BALANCE" }),
  );
  const tree = await mount(orderOf({ paymentMethod: "wallet" }));

  await press(tree, "Pay ₹547 from your wallet");

  expect(textOf(tree)).toContain("return the items to your cart and pay another way");
  expect(pressablesLabelled(tree, "Return items to cart")).toHaveLength(1);
});

test("a wallet payment is keyed on the order and refreshes the list and the balance", async () => {
  const placed = orderOf({ status: "placed", paymentMethod: "wallet" });
  mockOrders.pay.mockResolvedValue(placed);
  const tree = await mount(orderOf({ paymentMethod: "wallet" }));

  await press(tree, "Pay ₹547 from your wallet");

  // Keyed per order rather than per press (the M26 rule).
  expect(mockOrders.pay).toHaveBeenCalledWith("o1", "order-pay-o1");
  expect(mockRefreshAfterPayment).toHaveBeenCalledTimes(1);
  expect(onUpdated).toHaveBeenCalledWith(placed);
});

test("a card payment hands the re-read order to the caller", async () => {
  const placed = orderOf({ status: "placed" });
  mockConfirm.mockResolvedValue({ confirmed: true, order: placed });
  const tree = await mount(orderOf());

  await press(tree, "Pay ₹547");

  expect(mockRzp.createOrder).toHaveBeenCalledWith({ purpose: "order", orderId: "o1" });
  expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ id: "o1" }));
  expect(mockRefreshAfterPayment).toHaveBeenCalledTimes(1);
  expect(onUpdated).toHaveBeenCalledWith(placed);
});
