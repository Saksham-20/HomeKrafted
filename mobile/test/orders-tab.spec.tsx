/**
 * The Orders tab — which rows ask the buyer to pay.
 *
 * Cash on delivery sits at `pending-payment` by design, and the server
 * refuses to take it online (`createRazorpayOrder` 400s for a `cod` order).
 * A row that says "Needs payment" with a "Pay now" button on it is a
 * button that can only fail, over an order that is behaving exactly as
 * intended — which is what `needsPayment` (shared with the web) exists to
 * stop, and this tab had gated on the bare status.
 */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

import type { Order } from "@shared/types";

import OrdersTab from "../app/(tabs)/orders";

jest.mock("@/components/dock", () => ({ useDockPadding: () => 0 }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));

const mockState = { orders: [] as Order[] };
jest.mock("@/query/orders", () => ({
  useOrders: () => ({
    data: mockState.orders,
    isPending: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
}));

function orderOf(over: Partial<Order>): Order {
  return {
    id: "o1",
    orderNumber: "HK2050",
    status: "pending-payment",
    paymentMethod: "razorpay",
    total: 547,
    placedAt: "2026-09-19T10:00:00.000Z",
    items: [{ id: "i1", name: "Mango Thokku", quantity: 1 }],
    shipments: [],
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

async function mount(orders: Order[]) {
  mockState.orders = orders;
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<OrdersTab />);
  });
  return tree;
}

test("an unpaid card order says it needs payment and offers Pay now", async () => {
  const tree = await mount([orderOf({})]);
  expect(textOf(tree)).toContain("Needs payment");
  expect(textOf(tree)).toContain("Pay now");
});

test("a cash-on-delivery order at pending-payment is not asked for payment", async () => {
  const tree = await mount([orderOf({ paymentMethod: "cod" })]);
  expect(textOf(tree)).not.toContain("Needs payment");
  expect(textOf(tree)).not.toContain("Pay now");
});
