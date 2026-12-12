/**
 * What the two order-payment hooks invalidate, and on which outcomes.
 *
 * The order list is `staleTime` 15s, so a row that still says "Needs
 * payment" after it was paid or returned is what a buyer sees for a quarter
 * of a minute — long enough to press Pay now on it. The invalidation is
 * the whole point of these two hooks, so it is what is pinned.
 */
import { act, create } from "react-test-renderer";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";

import { ApiError } from "@/platform/http";
import { createQueryClient } from "@/query/client";
import { useRefreshAfterPayment, useReturnToCart } from "@/query/orders";

const mockReturnOrderToCart = jest.fn();
jest.mock("@shared/api/orders", () => ({
  cancelOrder: jest.fn(),
  getOrder: jest.fn(),
  getPlacedOrders: jest.fn(),
  reorder: jest.fn(),
  requestReturn: jest.fn(),
  returnOrderToCart: (id: string) => mockReturnOrderToCart(id),
}));
jest.mock("@shared/api/shipping", () => ({ getOrderConsignments: jest.fn() }));

function harness(client: QueryClient = new QueryClient()) {
  const invalidate = jest.spyOn(client, "invalidateQueries");
  const out: {
    returnToCart?: ReturnType<typeof useReturnToCart>;
    refreshAfterPayment?: () => void;
  } = {};
  function Probe() {
    out.returnToCart = useReturnToCart();
    out.refreshAfterPayment = useRefreshAfterPayment();
    return null;
  }
  act(() => {
    create(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
  });
  return { out, invalidate };
}

/** The query keys `invalidateQueries` was called with, in order. */
function keysOf(invalidate: jest.SpyInstance): unknown[] {
  return invalidate.mock.calls.map((call) => (call[0] as { queryKey: unknown }).queryKey);
}

beforeEach(() => jest.clearAllMocks());

test("a return calls the shared wrapper and refreshes the order list — and only that", async () => {
  mockReturnOrderToCart.mockResolvedValue({ orderId: "o1", orderNumber: "HK1", restored: [], skipped: [] });
  const { out, invalidate } = harness();

  await act(async () => {
    await out.returnToCart!.mutateAsync("o1");
  });

  expect(mockReturnOrderToCart).toHaveBeenCalledWith("o1");
  // Nothing was charged for an unpaid order, so the wallet did not move.
  expect(keysOf(invalidate)).toEqual([["orders"]]);
});

test("a refused return refreshes the order list too", async () => {
  // ORDER_NOT_PENDING means the list on screen is behind the server; the
  // refetch is what corrects it.
  mockReturnOrderToCart.mockRejectedValue(
    Object.assign(new Error("Order is no longer pending"), { status: 409, code: "ORDER_NOT_PENDING" }),
  );
  const { out, invalidate } = harness();

  await act(async () => {
    await expect(out.returnToCart!.mutateAsync("o1")).rejects.toThrow("Order is no longer pending");
  });

  expect(keysOf(invalidate)).toEqual([["orders"]]);
});

test("after a payment the list and the wallet are both refreshed", () => {
  // A wallet payment moved the balance and the ledger under `["wallet"]`;
  // the row is no longer "Needs payment".
  const { out, invalidate } = harness();

  act(() => out.refreshAfterPayment!());

  expect(keysOf(invalidate)).toEqual([["orders"], ["wallet"]]);
});

describe("with no connection", () => {
  afterEach(() => onlineManager.setOnline(true));

  test("a return is sent and fails through the transport, never paused", async () => {
    // TanStack pauses a mutation while `onlineManager` reads offline: the
    // promise neither resolves nor rejects, the screen sits on its busy state
    // with every button disabled, and the request fires unattended the moment
    // the connection returns — cancelling the order and rebuilding the basket
    // with no screen left to hear the answer. It must fail now, as `payOrder`
    // does, so the confirm step can show the sentence and let the buyer retry.
    onlineManager.setOnline(false);
    mockReturnOrderToCart.mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "You appear to be offline."));
    const { out } = harness(createQueryClient());

    await act(async () => {
      await expect(out.returnToCart!.mutateAsync("o1")).rejects.toThrow("You appear to be offline.");
      // TanStack batches its observer notifications on a zero-delay timer;
      // let that land inside `act` rather than after the test has ended.
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(mockReturnOrderToCart).toHaveBeenCalledWith("o1");
  });
});
