/**
 * Checkout — the screen where a wrong branch costs somebody real money.
 *
 * Five rules are pinned here, and each one has a scar behind it:
 *
 * * **One `Idempotency-Key` per attempt, minted once.** Three presses on
 *   the web produced three orders and three wallet debits — ₹894 taken
 *   for a ₹298 purchase.
 * * **A card tile is offered only once the server says it can collect**,
 *   and an order the balance cannot cover is refused *before* it is
 *   created, never after.
 * * **Razorpay's success is not proof of payment** — the webhook is, and
 *   an unconfirmed order is reported as unconfirmed, never as failed.
 * * **A dismissed sheet leaves an order somebody can still pay for**, and
 *   the copy says so rather than blaming them for cancelling. The screen
 *   is then the recovery panel, not a form over a basket the server has
 *   already emptied: pay that order again, or return its items to the
 *   cart — and **nothing is ever called off on a dismissal**.
 * * **The idempotency key is replaced only when the order it created is
 *   called off**, or the next Place order would replay the cancelled one.
 * * **The gift block picks up what the product page asked for, once.**
 */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { TextInput, Text as RNText } from "react-native";
import { router } from "expo-router";

import type { Address, Order, ServerCartLine } from "@shared/types";

// Above the `jest.mock` calls: babel hoists them over the imports, so
// lexical order here is readability and `import/first` is right.
import CheckoutScreen from "../app/checkout";
import { writeGiftIntent, clearGiftIntent } from "@/checkout/gift-intent";
import { ApiError } from "@/platform/http";

// The screen's bottom padding depends on the route and on whether the
// cart bar is up (`useDockPadding`). Neither is what these cases are
// about, and the real hook needs a router and a cart provider to answer.
jest.mock("@/components/dock", () => ({ useDockPadding: () => 0 }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn() },
}));

const mockOrders = {
  create: jest.fn<Promise<Order>, [Record<string, unknown>]>(),
  pay: jest.fn<Promise<Order>, [string, string | undefined]>(),
  get: jest.fn<Promise<Order | undefined>, [string]>(),
};
jest.mock("@shared/api/orders", () => ({
  createOrder: (input: Record<string, unknown>) => mockOrders.create(input),
  payOrder: (id: string, key?: string) => mockOrders.pay(id, key),
  getOrder: (id: string) => mockOrders.get(id),
}));

// The recovery panel hosts `CompletePayment`, which reads these two. Its own
// behaviour is pinned in complete-payment.spec.tsx.
const mockReturnToCart = jest.fn();
const mockRefreshOrders = jest.fn();
jest.mock("@/query/orders", () => ({
  useReturnToCart: () => ({ mutateAsync: mockReturnToCart }),
  useRefreshAfterPayment: () => mockRefreshOrders,
}));

const mockRzp = {
  createOrder: jest.fn(),
  open: jest.fn(),
};
jest.mock("@shared/api/wallet", () => ({
  createRazorpayOrder: (input: unknown) => mockRzp.createOrder(input),
  getWallet: jest.fn(),
  getPaymentsConfig: jest.fn(),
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

jest.mock("@shared/api/addresses", () => ({
  createAddress: jest.fn(async (input: Record<string, unknown>) => ({
    id: "addr-new",
    ...input,
  })),
}));

const mockState = {
  addresses: [] as Address[],
  balance: 0,
  cardsEnabled: true,
};
jest.mock("@/query/account", () => ({
  useAddresses: () => ({
    data: mockState.addresses,
    isPending: false,
    isError: false,
    refetch: jest.fn(),
  }),
  useWalletBalance: () => ({ data: { balance: mockState.balance }, refetch: jest.fn() }),
  usePublicSettings: () => ({ data: { giftWrapFee: 40 } }),
  usePaymentsConfig: () => ({ data: { cardPaymentsEnabled: mockState.cardsEnabled } }),
}));

const mockCart = {
  ready: true,
  items: [] as ServerCartLine[],
  count: 1,
  subtotal: 498,
  shippingFee: 49,
  total: 547,
  cashbackEstimate: 25,
  loadFailed: false,
  assignAddress: jest.fn(async () => undefined),
  clear: jest.fn(async () => undefined),
  refresh: jest.fn(async () => undefined),
};
jest.mock("@/cart/CartContext", () => ({ useCart: () => mockCart }));
jest.mock("@/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", name: "Ananya", email: "a@x.in", phone: "+919876543210" } }),
}));
jest.mock("@/platform/reporter", () => ({ reportError: jest.fn() }));

const HOME: Address = {
  id: "addr1",
  userId: "u1",
  label: "Home",
  recipientName: "Ananya",
  phone: "+919876543210",
  line1: "42 Sector 15",
  city: "Chandigarh",
  state: "Chandigarh",
  pincode: "160015",
  country: "India",
  isDefault: true,
} as Address;

const LINE = {
  id: "ln1",
  productId: "pr1",
  sku: "s1",
  quantity: 2,
  name: "Mango Thokku",
  unitPrice: 249,
  lineTotal: 498,
  addressId: "addr1",
  isHamper: false,
  // Food, so these tests run the food layout: an address of the buyer's own.
  kind: "food",
} as unknown as ServerCartLine;

/** A craft line: the gift layout, where only "Deliver to ISB" is open (2026-09-20). */
const CRAFT_LINE = {
  ...LINE,
  id: "ln2",
  productId: "pr2",
  name: "Crochet Coaster Set",
  kind: "craft",
} as unknown as ServerCartLine;

function orderOf(over: Partial<Order> = {}): Order {
  return {
    id: "o1",
    orderNumber: "HK2050",
    status: "pending-payment",
    total: 547,
    cashbackEarned: 25,
    ...over,
  } as Order;
}

function textOf(tree: ReactTestRenderer): string {
  return tree.root
    .findAllByType(RNText)
    .flatMap((node) => node.props.children)
    .filter((c): c is string | number => typeof c === "string" || typeof c === "number")
    .join(" | ");
}

/** What is typed into every field on the screen. */
function fieldValues(tree: ReactTestRenderer): string {
  return tree.root
    .findAllByType(TextInput)
    .map((node) => String(node.props.value ?? ""))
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

async function mount(): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<CheckoutScreen />);
  });
  return tree;
}

async function pressPlaceOrder(tree: ReactTestRenderer) {
  const [button] = pressablesLabelled(tree, "Place order");
  await act(async () => {
    button.props.onPress();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  clearGiftIntent();
  mockState.addresses = [HOME];
  mockState.balance = 0;
  mockState.cardsEnabled = true;
  mockCart.items = [LINE];
  mockCart.ready = true;
  mockCart.loadFailed = false;
  mockOrders.create.mockResolvedValue(orderOf());
  mockOrders.pay.mockResolvedValue(orderOf({ status: "placed" }));
  mockOrders.get.mockResolvedValue(undefined);
  mockRzp.createOrder.mockResolvedValue({ razorpayOrderId: "order_1", keyId: "k", mock: false });
  mockRzp.open.mockResolvedValue({ completed: true, paymentId: "pay_1" });
  mockConfirm.mockResolvedValue({ confirmed: true, order: orderOf({ status: "placed" }) });
  mockReturnToCart.mockResolvedValue({
    orderId: "o1",
    orderNumber: "HK2050",
    restored: [{ name: "Mango Thokku", quantity: 2 }],
    skipped: [],
  });
});

test("pays from the wallet with a key minted per order, not per press", async () => {
  mockState.balance = 1000;
  const tree = await mount();
  // The wallet tile is only selectable once the balance covers the order.
  const [walletTile] = pressablesLabelled(tree, "Wallet");
  await act(async () => walletTile.props.onPress());

  await pressPlaceOrder(tree);

  expect(mockOrders.create).toHaveBeenCalledTimes(1);
  expect(mockOrders.create.mock.calls[0][0]).toMatchObject({ paymentMethod: "wallet" });
  // Keyed per order rather than per press — a per-press key does nothing
  // for the retry a timeout provokes (the M26 rule).
  expect(mockOrders.pay).toHaveBeenCalledWith("o1", "order-pay-o1");
  expect(textOf(tree)).toContain("Order #HK2050");
});

test("prints no cashback anywhere, even though the server response still carries a figure", async () => {
  // Order cashback was removed on 2026-09-19. The cart still returns a
  // `cashbackEstimate` and the order a `cashbackEarned` (25 in these
  // fixtures — an installed older build reads them), so a screen that
  // printed whatever it was handed would promise a credit nobody pays.
  const CASHBACK_COPY = /cashback|back in your wallet|to your wallet|\bearn\b/i;
  mockState.balance = 1000;
  const tree = await mount();
  expect(textOf(tree)).toContain("Balance ₹1,000");
  expect(textOf(tree)).not.toMatch(CASHBACK_COPY);

  const [walletTile] = pressablesLabelled(tree, "Wallet");
  await act(async () => walletTile.props.onPress());
  await pressPlaceOrder(tree);

  // The confirmation is showing, and it is as quiet about it as the summary.
  expect(textOf(tree)).toContain("Order #HK2050");
  expect(textOf(tree)).not.toMatch(CASHBACK_COPY);
});

test("two presses in one task place one order, under one key", async () => {
  // `setPlacing(true)` does not disable the button until React re-renders,
  // so several presses inside one task all pass a state check. Three on
  // the web took ₹894 for a ₹298 purchase.
  mockState.balance = 1000;
  const tree = await mount();
  const [walletTile] = pressablesLabelled(tree, "Wallet");
  await act(async () => walletTile.props.onPress());

  const [button] = pressablesLabelled(tree, "Place order");
  await act(async () => {
    button.props.onPress();
    button.props.onPress();
  });

  expect(mockOrders.create).toHaveBeenCalledTimes(1);
});

test("the same key is reused when a refused attempt is retried", async () => {
  // A refused attempt legitimately retries under the same key, and the
  // server does not consume a key whose work threw. A fresh key per press
  // would create a second order for the same basket.
  mockState.balance = 1000;
  mockOrders.create.mockRejectedValueOnce(Object.assign(new Error("nope"), { status: 409 }));
  const tree = await mount();
  const [walletTile] = pressablesLabelled(tree, "Wallet");
  await act(async () => walletTile.props.onPress());

  await pressPlaceOrder(tree);
  await pressPlaceOrder(tree);

  expect(mockOrders.create).toHaveBeenCalledTimes(2);
  const [first, second] = mockOrders.create.mock.calls.map((call) => call[0].idempotencyKey);
  expect(first).toBe(second);
});

test("refuses before creating anything when cards are off and the wallet cannot cover it", async () => {
  // Creating the order first and discovering there is no way to collect
  // strands it at pending-payment.
  mockState.cardsEnabled = false;
  mockState.balance = 100;
  const tree = await mount();

  expect(textOf(tree)).toContain("Card and UPI payments are not available yet");
  await pressPlaceOrder(tree);
  expect(mockOrders.create).not.toHaveBeenCalled();
});

test("a dismissed sheet leaves an order the buyer can still pay for", async () => {
  mockRzp.open.mockResolvedValue({ completed: false, reason: "Payment cancelled by user" });
  const tree = await mount();

  await pressPlaceOrder(tree);

  const text = textOf(tree);
  // Never "you cancelled": the sheet closes the same way for a dismissal,
  // a declined card and a timeout.
  expect(text).toContain("Order #HK2050 is saved and waiting");
  expect(text).not.toContain("cancelled");
  expect(mockCart.clear).not.toHaveBeenCalled();
});

test("a dismissed sheet re-reads the cart and offers pay-again or return — and calls nothing off", async () => {
  // `POST /orders` emptied the server cart in the same transaction that
  // created the order, so this device's copy is stale until it is re-read
  // (CartBar counts it). A dismissal also fires after a decline and after a
  // stray tap, so nothing here may cancel on it.
  mockRzp.open.mockResolvedValue({ completed: false, reason: "Payment cancelled by user" });
  const tree = await mount();

  await pressPlaceOrder(tree);

  expect(mockCart.refresh).toHaveBeenCalledTimes(1);
  expect(mockReturnToCart).not.toHaveBeenCalled();
  // The form is gone — Place order over a basket that no longer exists is
  // one press from replaying the same key.
  expect(pressablesLabelled(tree, "Place order")).toHaveLength(0);
  expect(pressablesLabelled(tree, "Pay ₹547")).toHaveLength(1);
  expect(pressablesLabelled(tree, "Return items to cart")).toHaveLength(1);
});

test("returning the items replaces the idempotency key, so the next order is a new one", async () => {
  // Replaying the old key would hand back the order that was just called
  // off. This is the one case the key is replaced.
  mockRzp.open.mockResolvedValue({ completed: false, reason: "Payment cancelled by user" });
  const tree = await mount();
  await pressPlaceOrder(tree);

  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());
  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());

  expect(mockReturnToCart).toHaveBeenCalledWith("o1");
  // Back on the form, with the cart re-read a second time.
  expect(mockCart.refresh).toHaveBeenCalledTimes(2);
  expect(router.replace).not.toHaveBeenCalled();

  await pressPlaceOrder(tree);

  expect(mockOrders.create).toHaveBeenCalledTimes(2);
  const [first, second] = mockOrders.create.mock.calls.map((call) => call[0].idempotencyKey);
  expect(first).toBeTruthy();
  expect(second).toBeTruthy();
  expect(second).not.toBe(first);
});

test("a refused return keeps the key: the order it belongs to still exists", async () => {
  mockRzp.open.mockResolvedValue({ completed: false, reason: "Payment cancelled by user" });
  mockReturnToCart.mockRejectedValue(
    Object.assign(new Error("A payment for this order may still be going through."), {
      status: 409,
      code: "PAYMENT_IN_FLIGHT",
    }),
  );
  const tree = await mount();
  await pressPlaceOrder(tree);

  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());
  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());

  expect(textOf(tree)).toContain("may still be going through");
  // Still the recovery panel, still nothing placed twice.
  expect(pressablesLabelled(tree, "Place order")).toHaveLength(0);
  expect(pressablesLabelled(tree, "Pay ₹547")).toHaveLength(1);
  expect(mockOrders.create).toHaveBeenCalledTimes(1);
});

test("a return that brings nothing back reads out why, then goes to the cart screen", async () => {
  // An empty checkout would say "Paid just now?" over a cart that was never
  // paid for.
  mockRzp.open.mockResolvedValue({ completed: false, reason: "Payment cancelled by user" });
  mockReturnToCart.mockResolvedValue({
    orderId: "o1",
    orderNumber: "HK2050",
    restored: [],
    skipped: [{ name: "Mango Thokku", reason: "Paused by the maker" }],
  });
  const tree = await mount();
  await pressPlaceOrder(tree);

  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());
  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());

  expect(textOf(tree)).toContain("Mango Thokku — Paused by the maker");
  expect(router.replace).not.toHaveBeenCalled();

  await act(async () => pressablesLabelled(tree, "Continue")[0].props.onPress());
  expect(router.replace).toHaveBeenCalledWith("/cart");
});

test("paying again from the recovery panel pays the same order, never a second one", async () => {
  // It does not go back through `createOrder`, so it cannot replay a stale
  // key and cannot place a second order.
  mockRzp.open.mockResolvedValueOnce({ completed: false, reason: "Payment cancelled by user" });
  const tree = await mount();
  await pressPlaceOrder(tree);

  await act(async () => pressablesLabelled(tree, "Pay ₹547")[0].props.onPress());

  expect(mockOrders.create).toHaveBeenCalledTimes(1);
  expect(mockRzp.createOrder).toHaveBeenCalledTimes(2);
  expect(mockRzp.createOrder).toHaveBeenLastCalledWith({ purpose: "order", orderId: "o1" });
  // Paid: the confirmation takes over.
  expect(textOf(tree)).toContain("Order #HK2050");
  expect(textOf(tree)).toContain("That is on its way");
  // The server cart was emptied when the order was created — it is re-read,
  // not wiped (`DELETE /cart` would also drop whatever was added elsewhere).
  expect(mockCart.clear).not.toHaveBeenCalled();
});

test("an order that moved on while the panel was open is re-read, and a paid one is confirmed", async () => {
  // ORDER_NOT_PENDING: paid from another place. The panel is behind; the
  // order is read and the confirmation takes over rather than an error
  // sitting over a settled order.
  mockRzp.open.mockResolvedValue({ completed: false, reason: "Payment cancelled by user" });
  mockReturnToCart.mockRejectedValue(
    Object.assign(new Error("Order is no longer pending"), { status: 409, code: "ORDER_NOT_PENDING" }),
  );
  mockOrders.get.mockResolvedValue(orderOf({ status: "placed" }));
  const tree = await mount();
  await pressPlaceOrder(tree);

  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());
  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());

  expect(mockOrders.get).toHaveBeenCalledWith("o1");
  expect(textOf(tree)).toContain("That is on its way");
});

test("an order called off elsewhere leaves the panel with a new key", async () => {
  // There is no order left to pay, and its key is spent.
  mockRzp.open.mockResolvedValue({ completed: false, reason: "Payment cancelled by user" });
  mockReturnToCart.mockRejectedValue(
    Object.assign(new Error("Order is no longer pending"), { status: 409, code: "ORDER_NOT_PENDING" }),
  );
  mockOrders.get.mockResolvedValue(orderOf({ status: "cancelled" }));
  const tree = await mount();
  await pressPlaceOrder(tree);

  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());
  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());

  expect(pressablesLabelled(tree, "Place order")).toHaveLength(1);
  await pressPlaceOrder(tree);
  const [first, second] = mockOrders.create.mock.calls.map((call) => call[0].idempotencyKey);
  expect(second).not.toBe(first);
});

test("a failed re-read of the order changes nothing on the panel", async () => {
  // `getOrder` answers `undefined` for a failure it cannot classify; that
  // is not an answer, so the panel keeps what it says.
  mockRzp.open.mockResolvedValue({ completed: false, reason: "Payment cancelled by user" });
  mockReturnToCart.mockRejectedValue(
    Object.assign(new Error("Order is no longer pending"), { status: 409, code: "ORDER_NOT_PENDING" }),
  );
  mockOrders.get.mockResolvedValue(undefined);
  const tree = await mount();
  await pressPlaceOrder(tree);

  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());
  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());

  expect(pressablesLabelled(tree, "Pay ₹547")).toHaveLength(1);
  expect(pressablesLabelled(tree, "Place order")).toHaveLength(0);
});

test("a failure after the order exists is a recovery panel, not 'Nothing was charged'", async () => {
  // `POST /orders/:id/pay` or `POST /payments/razorpay/order` failing
  // happens *after* the server placed the order, emptied the cart and took
  // the stock — the old sentence was wrong on its first half.
  mockRzp.createOrder.mockRejectedValue(new Error(""));
  const tree = await mount();

  await pressPlaceOrder(tree);

  const text = textOf(tree);
  expect(text).toContain("Order #HK2050 is saved and waiting");
  expect(text).not.toContain("Nothing was charged");
  expect(pressablesLabelled(tree, "Place order")).toHaveLength(0);
  expect(mockCart.refresh).toHaveBeenCalledTimes(1);
});

test("a wallet the balance no longer covers is a recovery panel with a way out", async () => {
  mockState.balance = 1000;
  // A real `ApiError`: `apiErrorMessage` only quotes the server's sentence
  // for one, and falls back to a generic line for anything else.
  mockOrders.pay.mockRejectedValue(
    new ApiError(402, "INSUFFICIENT_BALANCE", "Wallet balance is insufficient for this payment"),
  );
  const tree = await mount();
  const [walletTile] = pressablesLabelled(tree, "Wallet");
  await act(async () => walletTile.props.onPress());

  await pressPlaceOrder(tree);

  const text = textOf(tree);
  expect(text).toContain("Wallet balance is insufficient for this payment. Order #HK2050 is saved and waiting.");
  expect(pressablesLabelled(tree, "Return items to cart")).toHaveLength(1);
});

test("a failure before any order exists still says nothing was charged", async () => {
  // The address, or `POST /orders` itself: there is no order to recover.
  mockOrders.create.mockRejectedValue(new Error(""));
  const tree = await mount();

  await pressPlaceOrder(tree);

  expect(textOf(tree)).toContain("We could not place this order. Nothing was charged.");
  // And the form is still there to try again.
  expect(pressablesLabelled(tree, "Place order")).toHaveLength(1);
  expect(mockCart.refresh).not.toHaveBeenCalled();
});

test("a payment the webhook has not confirmed is reported as unconfirmed, never failed", async () => {
  // "Payment failed" over an order that is in fact paid invites a second
  // payment for the same basket.
  mockConfirm.mockResolvedValue({ confirmed: false, order: orderOf() });
  const tree = await mount();

  await pressPlaceOrder(tree);

  const text = textOf(tree);
  expect(text).toContain("still confirming your payment");
  expect(text).not.toContain("failed");
  expect(text).toContain("Order #HK2050");
});

test("the SDK's success is not written as paid — the order is re-read", async () => {
  const tree = await mount();
  await pressPlaceOrder(tree);
  expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ id: "o1" }));
});

test("picks up the product page's gift ask, once", async () => {
  writeGiftIntent({
    wrap: true,
    messageCard: true,
    shipToRecipient: false,
    message: "Happy Diwali",
  });
  const tree = await mount();

  // In the field, not in a label: the message is what the buyer typed and
  // it arrives already in the box.
  expect(fieldValues(tree)).toContain("Happy Diwali");
  // Cleared on consumption, so a gift bought on Tuesday does not pre-tick
  // Thursday's order for oneself.
  const second = await mount();
  expect(fieldValues(second)).not.toContain("Happy Diwali");
});

test("refuses a gift with an incomplete recipient before creating an order", async () => {
  writeGiftIntent({ wrap: false, messageCard: false, shipToRecipient: true, message: "" });
  const tree = await mount();

  await pressPlaceOrder(tree);

  expect(mockOrders.create).not.toHaveBeenCalled();
  expect(textOf(tree)).toContain("Fill in the recipient's full address");
});

test("an empty cart says where the money went, not just that it is empty", async () => {
  // You do not arrive at an empty checkout by browsing. The realistic way
  // is the app dying mid-payment, and nothing else would say whether
  // money moved.
  mockCart.items = [];
  const tree = await mount();
  expect(textOf(tree)).toContain("check your orders");
});

test("an order left unpaid reaches the Orders tab straight away", async () => {
  // That tab's list is cached for 15s and checkout is the only thing that
  // knows an order now exists. Without the invalidation a buyer who had
  // already opened it would come back to a list with no row for the order
  // they were just told is "saved and waiting" — and no Pay now on it.
  mockRzp.open.mockResolvedValue({ completed: false, reason: "Payment cancelled by user" });
  const tree = await mount();

  await pressPlaceOrder(tree);

  expect(mockRefreshOrders).toHaveBeenCalled();
});

test("a paid order reaches the Orders tab straight away too", async () => {
  const tree = await mount();

  await pressPlaceOrder(tree);

  expect(mockRefreshOrders).toHaveBeenCalled();
});

test("once the order is called off, the screen stops asking for payment for it", async () => {
  // A partial return: the report replaces the card, but the heading and the
  // reason sat above it saying "Payment not finished — finish paying for it
  // now". On a money screen, two statements about one order must not disagree.
  mockRzp.open.mockResolvedValue({ completed: false, reason: "Payment cancelled by user" });
  mockReturnToCart.mockResolvedValue({
    orderId: "o1",
    orderNumber: "HK2050",
    restored: [{ name: "Mango Thokku", quantity: 1 }],
    skipped: [{ name: "Ragi Cookies", reason: "Sold out" }],
  });
  const tree = await mount();
  await pressPlaceOrder(tree);
  // Before: the reason and the heading are what the buyer is told.
  expect(textOf(tree)).toContain("Payment not finished");
  expect(textOf(tree)).toContain("finish paying for it now");

  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());
  await act(async () => pressablesLabelled(tree, "Return items to cart")[0].props.onPress());

  const text = textOf(tree);
  expect(text).toContain("Ragi Cookies — Sold out");
  expect(text).not.toContain("Payment not finished");
  expect(text).not.toContain("finish paying for it now");
  // The order is still named, so the screen is not anonymous.
  expect(text).toContain("Order #HK2050");
});

test("while a payment is being confirmed the screen does not say it was not completed", async () => {
  // Dismissed first, then paid again from the panel — and the webhook has not
  // landed. The card says "Confirming your payment"; the reason above it must
  // not go on saying the payment was not completed.
  mockRzp.open.mockResolvedValueOnce({ completed: false, reason: "Payment cancelled by user" });
  mockConfirm.mockResolvedValue({ confirmed: false, order: orderOf() });
  const tree = await mount();
  await pressPlaceOrder(tree);
  expect(textOf(tree)).toContain("Payment was not completed");

  await act(async () => pressablesLabelled(tree, "Pay ₹547")[0].props.onPress());

  const text = textOf(tree);
  expect(text).toContain("Confirming your payment");
  expect(text).not.toContain("Payment was not completed");
  expect(text).not.toContain("Payment not finished");
});

test("a cart that could not be re-read is a retry, not an empty cart", async () => {
  // After a return-to-cart the server holds the restored items; if the
  // re-read drops, `refresh` keeps the stale (empty) copy and sets
  // `loadFailed`. "Your cart is empty — paid just now?" over a full basket is
  // the portal kit's own rule broken.
  mockCart.items = [];
  mockCart.loadFailed = true;
  const tree = await mount();

  const text = textOf(tree);
  expect(text).toContain("We could not load your cart");
  expect(text).not.toContain("Your cart is empty");
  expect(text).not.toContain("check your orders");
});

describe("a gift basket checks out the way the web's does", () => {
  beforeEach(() => {
    mockCart.items = [CRAFT_LINE];
  });

  test("only Deliver to ISB is open; the other two say Coming soon", async () => {
    const tree = await mount();
    const [me] = pressablesLabelled(tree, "Deliver to me");
    const [gift] = pressablesLabelled(tree, "Send as a gift");
    const [isb] = pressablesLabelled(tree, "Deliver to ISB");

    expect(me.props.disabled).toBe(true);
    expect(gift.props.disabled).toBe(true);
    expect(isb.props.disabled).toBe(false);
    expect(textOf(tree)).toContain("Coming soon");
    // No address of the buyer's own is asked for: the server writes the campus one.
    expect(textOf(tree)).not.toContain("Where it goes");
  });

  test("places a free campus order, with no address and no shipments", async () => {
    mockState.addresses = [];
    const tree = await mount();

    expect(textOf(tree)).toContain("Free");
    await pressPlaceOrder(tree);

    expect(mockOrders.create).toHaveBeenCalledTimes(1);
    expect(mockOrders.create.mock.calls[0][0]).toMatchObject({
      deliveryMode: "isb-campus",
      defaultAddressId: undefined,
      shipments: [],
    });
  });

  test("the gift wrap tick reaches the order", async () => {
    const tree = await mount();
    const [wrap] = pressablesLabelled(tree, "Gift wrap this order");
    await act(async () => wrap.props.onPress());

    // ₹40 a wrapped item, two items on the line — its own row in the summary.
    expect(textOf(tree)).toContain("Gift wrap");
    expect(textOf(tree)).toContain("₹80");

    await pressPlaceOrder(tree);

    expect(mockOrders.create.mock.calls[0][0]).toMatchObject({ giftWrap: true });
  });

  test("a gift ask from the product page cannot reopen a closed destination", async () => {
    writeGiftIntent({ wrap: false, messageCard: false, shipToRecipient: true, message: "" });
    const tree = await mount();

    await pressPlaceOrder(tree);

    expect(textOf(tree)).not.toContain("Fill in the recipient's full address");
    expect(mockOrders.create.mock.calls[0][0]).toMatchObject({ deliveryMode: "isb-campus" });
  });
});
