/**
 * Waiting for a payment to become true.
 *
 * Razorpay's SDK resolving means the buyer's bank said yes to *Razorpay*.
 * There is no client verify endpoint here — the webhook flips the order —
 * so this loop is the whole difference between telling somebody their
 * order is placed and telling them a payment they made did not happen.
 *
 * Every timing expectation below is the policy written down, not a
 * recording of a run: the floor exists because both server limits key on
 * client IP and Indian carrier-grade NAT puts thousands of subscribers
 * behind one address.
 */
import type { Order } from "@shared/types";

import { CONFIRM_ATTEMPTS, confirmPayment } from "@/payments/confirm-payment";
import { POLL_FLOOR_MS } from "@/query/client";

const mockGetOrder = jest.fn<Promise<Order | undefined>, [string]>();
jest.mock("@shared/api/orders", () => ({ getOrder: (id: string) => mockGetOrder(id) }));

const mockReport = jest.fn();
jest.mock("@/platform/reporter", () => ({ reportError: (...args: unknown[]) => mockReport(...args) }));

function orderOf(status: Order["status"]): Order {
  return { id: "o1", orderNumber: "HK2050", status, total: 498, cashbackEarned: 0 } as Order;
}

beforeEach(() => {
  mockGetOrder.mockReset();
  mockReport.mockReset();
});

/** Records what the loop asked to wait, without actually waiting it. */
function recordingSleep(waits: number[]) {
  return async (ms: number) => {
    waits.push(ms);
  };
}

test("reads once immediately, and confirms when the webhook has already landed", async () => {
  // The common case: the webhook usually arrives within a second or two.
  // Holding somebody on a spinner for half a minute to tell them what was
  // already true is its own defect, so the first read is not a poll.
  const waits: number[] = [];
  mockGetOrder.mockResolvedValueOnce(orderOf("placed"));

  const result = await confirmPayment(orderOf("pending-payment"), CONFIRM_ATTEMPTS, recordingSleep(waits));

  expect(result.confirmed).toBe(true);
  expect(result.order.status).toBe("placed");
  expect(mockGetOrder).toHaveBeenCalledTimes(1);
  expect(waits).toEqual([]);
});

test("never repeats faster than the carrier NAT allows", async () => {
  const waits: number[] = [];
  mockGetOrder.mockResolvedValue(orderOf("pending-payment"));

  await confirmPayment(orderOf("pending-payment"), CONFIRM_ATTEMPTS, recordingSleep(waits));

  // One read, then one wait before each repeat.
  expect(mockGetOrder).toHaveBeenCalledTimes(CONFIRM_ATTEMPTS + 1);
  expect(waits).toHaveLength(CONFIRM_ATTEMPTS);
  for (const wait of waits) expect(wait).toBeGreaterThanOrEqual(POLL_FLOOR_MS);
});

test("stops the moment the order leaves pending-payment", async () => {
  const waits: number[] = [];
  mockGetOrder
    .mockResolvedValueOnce(orderOf("pending-payment"))
    .mockResolvedValueOnce(orderOf("placed"));

  const result = await confirmPayment(orderOf("pending-payment"), CONFIRM_ATTEMPTS, recordingSleep(waits));

  expect(result.confirmed).toBe(true);
  expect(mockGetOrder).toHaveBeenCalledTimes(2);
  expect(waits).toHaveLength(1);
});

test("running out of attempts is 'we could not tell', never 'it failed'", async () => {
  // The distinction is the whole point. "Payment failed" over an order
  // that is in fact paid invites a second payment for the same basket.
  const waits: number[] = [];
  mockGetOrder.mockResolvedValue(orderOf("pending-payment"));

  const result = await confirmPayment(orderOf("pending-payment"), CONFIRM_ATTEMPTS, recordingSleep(waits));

  expect(result.confirmed).toBe(false);
  // The last snapshot we hold — the caller needs the order number.
  expect(result.order.orderNumber).toBe("HK2050");
});

test("a read that answers nothing is 'not yet', not a crash", async () => {
  // `getOrder` ends in a bare catch and answers `undefined` for a 500, a
  // dropped connection and a missing order alike. This is called after
  // money has moved: throwing here would lose the order number, which is
  // the one thing the buyer needs.
  const waits: number[] = [];
  mockGetOrder.mockResolvedValue(undefined);

  const result = await confirmPayment(orderOf("pending-payment"), CONFIRM_ATTEMPTS, recordingSleep(waits));

  expect(result.confirmed).toBe(false);
  expect(result.order.id).toBe("o1");
});

test("does not throw when the read itself rejects", async () => {
  const waits: number[] = [];
  mockGetOrder.mockRejectedValue(new Error("boom"));

  await expect(
    confirmPayment(orderOf("pending-payment"), CONFIRM_ATTEMPTS, recordingSleep(waits)),
  ).resolves.toEqual({ confirmed: false, order: expect.objectContaining({ id: "o1" }) });
  expect(mockReport).toHaveBeenCalled();
});

test("the floor is the query policy's, not a second number", () => {
  // Two constants drifting apart is how a poll ends up at 5 seconds
  // because somebody tuned the one they could find.
  expect(POLL_FLOOR_MS).toBeGreaterThanOrEqual(30_000);
});
