/**
 * One order — and the four rules that decide whether somebody can get
 * their money back, and whether a home cook eats a cancellation.
 */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

import { router } from "expo-router";

import type { Consignment, Order } from "@shared/types";

// Above the `jest.mock` calls: babel hoists them over the imports, so
// lexical order here is readability and `import/first` is right.
import OrderScreen from "../app/order/[id]";

// The screen's bottom padding depends on the route and on whether the
// cart bar is up (`useDockPadding`). Neither is what these cases are
// about, and the real hook needs a router and a cart provider to answer.
jest.mock("@/components/dock", () => ({ useDockPadding: () => 0 }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({ id: "o1" }),
}));

const mockState = {
  order: undefined as Order | undefined,
  orderError: false,
  parcels: [] as Consignment[],
  parcelsError: false,
};
const mockCancel = jest.fn();
const mockReturnToCart = jest.fn();
const mockReturn = jest.fn();
const mockReorder = jest.fn();
const mockRefetchOrder = jest.fn();

jest.mock("@/query/orders", () => ({
  useOrder: () => ({
    data: mockState.order,
    isPending: false,
    isError: mockState.orderError,
    refetch: mockRefetchOrder,
  }),
  useConsignments: () => ({
    data: mockState.parcels,
    isPending: false,
    isError: mockState.parcelsError,
    refetch: jest.fn(),
  }),
  useCancelOrder: () => ({ mutateAsync: mockCancel, isPending: false, isError: false }),
  useRequestReturn: () => ({ mutateAsync: mockReturn, isPending: false, isError: false }),
  useReorder: () => ({ mutateAsync: mockReorder, isPending: false }),
  // Read by `CompletePayment` (an unpaid order's Pay / Return card). Its own
  // behaviour is pinned in complete-payment.spec.tsx; here it only has to
  // be present on the screen that hosts it.
  useReturnToCart: () => ({ mutateAsync: mockReturnToCart }),
  useRefreshAfterPayment: () => jest.fn(),
}));

const mockRefreshCart = jest.fn();
jest.mock("@/cart/CartContext", () => ({ useCart: () => ({ refresh: mockRefreshCart }) }));
// The order detail carries `CompletePayment`, which prefills the payment
// sheet from the signed-in buyer.
jest.mock("@/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", name: "Ananya", email: "a@x.in", phone: "+919876543210" } }),
}));
jest.mock("@shared/api/wallet", () => ({ createRazorpayOrder: jest.fn() }));
jest.mock("@/payments/razorpay", () => ({
  openRazorpay: jest.fn(),
  PaymentsUnavailableError: class extends Error {},
}));
jest.mock("@/payments/confirm-payment", () => ({ confirmPayment: jest.fn() }));
jest.mock("@/platform/reporter", () => ({ reportError: jest.fn() }));

function orderOf(over: Partial<Order> = {}): Order {
  return {
    id: "o1",
    orderNumber: "HK2050",
    userId: "u1",
    status: "placed",
    items: [{ id: "oi1", name: "Mango Thokku", quantity: 2, price: 249 }],
    shippingAddressIds: ["a1"],
    shipments: [],
    placedAt: "2026-09-01T10:00:00.000Z",
    subtotal: 498,
    shippingFee: 49,
    total: 547,
    walletApplied: 0,
    cashbackEarned: 25,
    refundStatus: "none",
    paymentMethod: "razorpay",
    ...over,
  } as Order;
}

function textOf(tree: ReactTestRenderer): string {
  return tree.root
    .findAllByType(RNText)
    .flatMap((n) => n.props.children)
    .filter((c): c is string | number => typeof c === "string" || typeof c === "number")
    .join(" | ");
}

function pressablesLabelled(tree: ReactTestRenderer, label: string) {
  return tree.root.findAll(
    (node) =>
      typeof node.type !== "string" &&
      typeof node.props.onPress === "function" &&
      (node.props.accessibilityLabel === label || node.props.children === label),
  );
}

async function mount(): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<OrderScreen />);
  });
  return tree;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockState.order = orderOf();
  mockState.orderError = false;
  mockState.parcels = [];
  mockState.parcelsError = false;
  mockCancel.mockResolvedValue(orderOf({ status: "cancelled" }));
  mockReturn.mockResolvedValue(orderOf({ refundStatus: "requested" }));
  mockReorder.mockResolvedValue({ added: [], skipped: [] });
});

test("does not print the cashback figure an older order still carries", async () => {
  // `cashbackEarned` stays on the order (25 in this fixture — a legacy
  // figure, or an older build's response); order cashback was removed on
  // 2026-09-19, so a delivered order that once earned some must not read
  // "₹25 cashback on this order" now.
  mockState.order = orderOf({ status: "delivered", deliveredAt: new Date().toISOString() });
  const tree = await mount();
  const text = textOf(tree);
  expect(text).toContain("Total");
  expect(text).not.toMatch(/cashback/i);
});

test("offers a cancel while nothing is packed, and stops offering it after", async () => {
  // After packing, the cost of a cancellation lands on the home cook —
  // the path from there is a return.
  const tree = await mount();
  expect(textOf(tree)).toContain("nothing has been packed yet");

  mockState.order = orderOf({ status: "packed" });
  const packed = await mount();
  expect(pressablesLabelled(packed, "Cancel this order")).toHaveLength(0);
  expect(pressablesLabelled(packed, "Request a return")).toHaveLength(0);
});

test("a return says it moves no money, and refuses to send without a reason", async () => {
  // Auto-refunding would make the most abusable path the most
  // frictionless, and the loss lands on a home cook.
  mockState.order = orderOf({
    status: "delivered",
    deliveredAt: new Date().toISOString(),
  });
  const tree = await mount();
  await act(async () => pressablesLabelled(tree, "Request a return")[0].props.onPress());

  const text = textOf(tree);
  expect(text).toContain("does not move any money");

  const [send] = pressablesLabelled(tree, "Send the request");
  expect(send.props.disabled).toBe(true);
  await act(async () => send.props.onPress());
  expect(mockReturn).not.toHaveBeenCalled();
});

test("a cancellation may carry no reason at all", async () => {
  // Somebody calling off an order a minute after checkout has usually
  // just changed their mind.
  const tree = await mount();
  await act(async () => pressablesLabelled(tree, "Cancel this order")[0].props.onPress());
  await act(async () => pressablesLabelled(tree, "Cancel the order")[0].props.onPress());

  expect(mockCancel).toHaveBeenCalledWith({ id: "o1", reason: undefined });
});

test("an order already resolved is never also offered a cancel", async () => {
  // Checking the resolved state before either window is what stops a
  // refund-in-flight order growing a second control that moves money.
  mockState.order = orderOf({ status: "placed", refundStatus: "requested", refundReason: "Never arrived" });
  const tree = await mount();

  expect(pressablesLabelled(tree, "Cancel this order")).toHaveLength(0);
  const text = textOf(tree);
  expect(text).toContain("somebody is looking at it");
  expect(text).toContain("You told us: Never arrived");
});

test("no parcels means the kitchen delivers it — the screen says nothing at all", async () => {
  // A courier carries GIFTS only, so an empty list is the common case.
  // "No tracking available" would read as something missing.
  const tree = await mount();
  const text = textOf(tree);
  expect(text).not.toContain("Parcel");
  expect(text).not.toContain("tracking");
});

test("a failed parcel read leaves the order's own stages standing", async () => {
  mockState.parcelsError = true;
  const tree = await mount();
  const text = textOf(tree);
  expect(text).toContain("The stages above are still right");
  // The timeline is still there.
  expect(text).toContain("Order received");
});

test("shows no map, no ETA and no rider — because there is no rider GPS", async () => {
  mockState.order = orderOf({ status: "shipped" });
  mockState.parcels = [{ id: "c1", awbNumber: "SF123", status: "in_transit" } as unknown as Consignment];
  const tree = await mount();
  const text = textOf(tree).toLowerCase();
  expect(text).toContain("awb sf123");
  for (const word of ["map", "eta", "arriving in", "minutes away"]) {
    expect(text).not.toContain(word);
  }
});

test("reorder reports what could NOT be added, not just what could", async () => {
  // Partial success is the normal outcome — a kitchen pauses items and
  // retires weights between one order and the next. A reorder that
  // quietly drops half the order is worse than one that says which half.
  mockReorder.mockResolvedValue({
    added: [{ name: "Mango Thokku", quantity: 2 }],
    skipped: [{ name: "Ragi Cookies", reason: "sold out" }],
  });
  const tree = await mount();
  await act(async () => pressablesLabelled(tree, "Order this again")[0].props.onPress());

  const text = textOf(tree);
  expect(text).toContain("Ragi Cookies (sold out)");
  // The cart is a context, not a query — reorder wrote to the server cart
  // and nothing else would have noticed.
  expect(mockRefreshCart).toHaveBeenCalled();
});

test("a reorder that added nothing says so rather than looking successful", async () => {
  mockReorder.mockResolvedValue({ added: [], skipped: [{ name: "Mango Thokku", reason: "delisted" }] });
  const tree = await mount();
  await act(async () => pressablesLabelled(tree, "Order this again")[0].props.onPress());
  expect(textOf(tree)).toContain("Nothing could be added");
});

test("an unreadable order offers a retry, never a made-up 404", async () => {
  // The shared reader answers `undefined` for a 500, a dropped connection
  // and a missing order alike, so claiming "no such order" would be a
  // guess on the screen somebody opened to check their money.
  mockState.orderError = true;
  mockState.order = undefined;
  const tree = await mount();
  const text = textOf(tree);
  expect(text).toContain("We could not open that order");
  expect(pressablesLabelled(tree, "Try again")).toHaveLength(1);
});

test("an unpaid order offers to pay it or return its items, and calls nothing off on its own", async () => {
  // Checkout writes the order before it is paid and empties the cart in
  // the same transaction, so this card is how a buyer gets either back.
  mockState.order = orderOf({ status: "pending-payment" });
  const tree = await mount();

  expect(textOf(tree)).toContain("This order still needs paying");
  expect(pressablesLabelled(tree, "Pay ₹547")).toHaveLength(1);
  expect(pressablesLabelled(tree, "Return items to cart")).toHaveLength(1);
  // Hosting the card must not have called anything off.
  expect(mockReturnToCart).not.toHaveBeenCalled();
  expect(mockCancel).not.toHaveBeenCalled();
});

test("returning an unpaid order's items refreshes the cart and leaves for it", async () => {
  mockState.order = orderOf({ status: "pending-payment" });
  mockReturnToCart.mockResolvedValue({
    orderId: "o1",
    orderNumber: "HK2050",
    restored: [{ name: "Mango Thokku", quantity: 2 }],
    skipped: [],
  });
  const tree = await mount();

  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());
  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());

  expect(mockReturnToCart).toHaveBeenCalledWith("o1");
  expect(mockRefreshCart).toHaveBeenCalled();
  expect(router.replace).toHaveBeenCalledWith("/cart");
});

test("a paid order is never offered the pay card", async () => {
  const tree = await mount();
  expect(textOf(tree)).not.toContain("This order still needs paying");
  expect(pressablesLabelled(tree, "Return items to cart")).toHaveLength(0);
});

test("an order that was never paid does not claim a refund is being processed", async () => {
  // Every order returned to the cart lands here as cancelled with
  // refundStatus "none". "This refund is being processed." promised money
  // nobody took.
  mockState.order = orderOf({ status: "cancelled", refundStatus: "none" });
  const tree = await mount();

  const text = textOf(tree);
  expect(text).not.toContain("refund is being processed");
  expect(text).toContain("This order was cancelled");
  expect(text).toContain("If anything was charged for it");
});

test("a paid cancellation still says the money is back in the wallet", async () => {
  mockState.order = orderOf({ status: "cancelled", refundStatus: "refunded" });
  const tree = await mount();
  expect(textOf(tree)).toContain("The amount is back in your wallet.");
});

test("cancelling an unpaid order says there is nothing to refund", async () => {
  mockState.order = orderOf({ status: "pending-payment" });
  const tree = await mount();
  await act(async () => pressablesLabelled(tree, "Cancel this order")[0].props.onPress());

  const text = textOf(tree);
  expect(text).toContain("nothing was charged and there is nothing to refund");
  expect(text).not.toContain("anything you paid goes back to your wallet");
});
