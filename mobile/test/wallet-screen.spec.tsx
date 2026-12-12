/**
 * The wallet screen — and the sentence the web says that it must not.
 */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

// Above the `jest.mock` calls: babel hoists them over the imports, so
// lexical order here is readability and `import/first` is right.
import WalletScreen from "../app/wallet";

// The screen's bottom padding depends on the route and on whether the
// cart bar is up (`useDockPadding`). Neither is what these cases are
// about, and the real hook needs a router and a cart provider to answer.
jest.mock("@/components/dock", () => ({ useDockPadding: () => 0 }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const mockRzp = { createOrder: jest.fn(), open: jest.fn() };
jest.mock("@shared/api/wallet", () => ({
  createRazorpayOrder: (input: unknown) => mockRzp.createOrder(input),
  getWallet: jest.fn(),
  getTransactions: jest.fn(),
  getPaymentsConfig: jest.fn(),
}));
jest.mock("@/payments/razorpay", () => {
  class PaymentsUnavailableError extends Error {}
  return { PaymentsUnavailableError, openRazorpay: (...a: unknown[]) => mockRzp.open(...a) };
});

const mockConfirm = jest.fn();
jest.mock("@/wallet/confirm-topup", () => ({
  confirmTopup: (before: number) => mockConfirm(before),
}));

const mockState = {
  balance: 1000,
  pendingCashback: 0,
  lifetimeSaved: 0,
  cardsEnabled: true,
  rows: [] as unknown[],
};
// `mock`-prefixed: babel-plugin-jest-hoist lifts every `jest.mock` above
// the imports, and only names beginning `mock` may be referenced from a
// factory.
const mockRefetchWallet = jest.fn();
const mockRefetchLedger = jest.fn();
jest.mock("@/query/account", () => ({
  useWalletBalance: () => ({
    data: {
      balance: mockState.balance,
      pendingCashback: mockState.pendingCashback,
      lifetimeSaved: mockState.lifetimeSaved,
    },
    isPending: false,
    isError: false,
    refetch: mockRefetchWallet,
  }),
  useTransactions: () => ({
    data: { pages: [{ items: mockState.rows, nextCursor: null }] },
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: jest.fn(),
    refetch: mockRefetchLedger,
  }),
  usePublicSettings: () => ({ data: { giftWrapFee: 40 } }),
  usePaymentsConfig: () => ({ data: { cardPaymentsEnabled: mockState.cardsEnabled } }),
}));

jest.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
jest.mock("@/platform/reporter", () => ({ reportError: jest.fn() }));

function textOf(tree: ReactTestRenderer): string {
  return tree.root
    .findAllByType(RNText)
    .flatMap((n) => n.props.children)
    .filter((c): c is string | number => typeof c === "string" || typeof c === "number")
    .join(" | ");
}

function pressableLabelled(tree: ReactTestRenderer, label: string) {
  return tree.root.find(
    (node) =>
      typeof node.type !== "string" &&
      typeof node.props.onPress === "function" &&
      (node.props.accessibilityLabel === label || node.props.children === label),
  );
}

/** `VirtualizedList`'s `updateCellsBatchingPeriod` default. */
const LIST_BATCHING_PERIOD_MS = 60;

async function mount(): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<WalletScreen />);
  });
  // `VirtualizedList` schedules its cell-render pass on a timer whose
  // default batching period is 50ms, so without letting that run inside
  // `act` every test here passes while printing an act() warning — and a
  // green suite that prints warnings is how everybody learns to ignore
  // warnings.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, LIST_BATCHING_PERIOD_MS));
  });
  return tree;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockState.balance = 1000;
  mockState.pendingCashback = 0;
  mockState.lifetimeSaved = 0;
  mockState.cardsEnabled = true;
  mockState.rows = [];
  mockRzp.createOrder.mockResolvedValue({ razorpayOrderId: "o1", keyId: "k", mock: false });
  mockRzp.open.mockResolvedValue({ completed: true, paymentId: "pay_1" });
  mockConfirm.mockResolvedValue({ credited: true, balance: 1500 });
});

test("reports the balance the server gave back, not the one it expected", async () => {
  // The web says "Added ₹500 to your wallet" the moment the SDK resolves.
  // The credit is the webhook's, so that is a claim the client cannot
  // make. This reads the balance back and quotes it.
  const tree = await mount();
  await act(async () => pressableLabelled(tree, "Add ₹500").props.onPress());

  expect(mockConfirm).toHaveBeenCalledWith(1000);
  const text = textOf(tree);
  expect(text).toContain("Your balance is now ₹1,500");
  expect(text).not.toContain("Added ₹500");
});

test("a credit the webhook has not applied yet is 'still confirming', not an error", async () => {
  mockConfirm.mockResolvedValue({ credited: false, balance: 1000 });
  const tree = await mount();
  await act(async () => pressableLabelled(tree, "Add ₹500").props.onPress());

  const text = textOf(tree);
  expect(text).toContain("still confirming");
  expect(text).not.toContain("failed");
});

test("a dismissed sheet says nothing was charged, and does not blame the buyer", async () => {
  mockRzp.open.mockResolvedValue({ completed: false, reason: "Payment cancelled by user" });
  const tree = await mount();
  await act(async () => pressableLabelled(tree, "Add ₹500").props.onPress());

  const text = textOf(tree);
  expect(text).toContain("Nothing was charged");
  expect(text).not.toContain("cancelled");
  expect(mockConfirm).not.toHaveBeenCalled();
});

test("the bonus is stated before paying and never quoted as a balance", async () => {
  const tree = await mount();
  // ₹500 earns nothing; the copy states the rule instead.
  expect(textOf(tree)).toContain("Top-ups above ₹2,000 earn 3% extra");

  await act(async () => pressableLabelled(tree, "₹5,000").props.onPress());
  // ₹5,000 × 3%, computed by the shared rule.
  expect(textOf(tree)).toContain("₹5,000 adds ₹150 extra");
});

test("an unreadable custom amount is refused before any charge", async () => {
  const tree = await mount();
  const [field] = tree.root.findAllByProps({ label: "Or another amount" });
  await act(async () => field.props.onChangeText("10.5"));
  await act(async () => pressableLabelled(tree, "Add money").props.onPress());

  expect(mockRzp.createOrder).not.toHaveBeenCalled();
  expect(textOf(tree)).toContain("whole number of rupees");
});

test("cards off hides the control instead of offering a payment that cannot complete", async () => {
  mockState.cardsEnabled = false;
  const tree = await mount();
  const text = textOf(tree);
  expect(text).toContain("online payments are still being set up");
  expect(text).not.toContain("Top-ups above");
});

test("a zero balance is a real state, and a legacy cashback figure the server still returns is not shown", async () => {
  // Order cashback was removed on 2026-09-19, but `GET /wallet` still carries
  // `pendingCashback` and `lifetimeSaved` (an installed older build reads
  // them). A wallet that had earned some must not have it surface here: the
  // figures are cashback-only and no longer grow, so printing them would
  // advertise a feature that is gone.
  mockState.balance = 0;
  mockState.pendingCashback = 75;
  mockState.lifetimeSaved = 1940;
  const tree = await mount();
  const text = textOf(tree);
  expect(text).toContain("₹0");
  expect(text).not.toMatch(/cashback/i);
  expect(text).not.toContain("saved with Homekrafted");
  expect(text).not.toContain("₹1,940");
  expect(text).not.toContain("₹75");
});
