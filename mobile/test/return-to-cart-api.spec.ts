/**
 * The shared `returnOrderToCart` wrapper, reached through the app's own
 * http shim — the one path this feature takes that no screen spec covers,
 * because every screen spec mocks it.
 *
 * `client/lib/api/orders.ts` is compiled by Metro, so this asserts the
 * wrapper resolves in the app, posts where the server route is, keys the
 * request on the order, and **does not swallow a refusal**: the three
 * error codes the screens branch on have to reach them intact, or the
 * `classifyReturnFailure` branches are unreachable (the M36 rule — a
 * `lib/api` mutation must never turn a rejection into a resolution).
 */
import { returnOrderToCart } from "@shared/api/orders";
import { classifyReturnFailure } from "@shared/orders/pending-payment";
import { isMockMode } from "@shared/api/http";

type FakeResponse = {
  status: number;
  ok: boolean;
  headers: { get: (name: string) => string | null };
  text: () => Promise<string>;
};

function respond(status: number, body: unknown): FakeResponse {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => null },
    text: async () => JSON.stringify(body),
  };
}

const fetchMock = jest.fn();
const realFetch = global.fetch;

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterAll(() => {
  global.fetch = realFetch;
});

test("the app is never in mock mode, so the wrapper always calls the server", () => {
  // The wrapper's mock branch reads a fixture the app does not ship.
  expect(isMockMode()).toBe(false);
});

test("posts to the route, keyed on the order, and hands back the server's answer", async () => {
  const answer = {
    orderId: "ord 1",
    orderNumber: "HK2050",
    restored: [{ name: "Mango Thokku", quantity: 2 }],
    skipped: [{ name: "Ragi Cookies", reason: "Sold out" }],
  };
  fetchMock.mockResolvedValue(respond(200, answer));

  await expect(returnOrderToCart("ord 1")).resolves.toEqual(answer);

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as [string, { method: string; headers: Record<string, string> }];
  // The id is encoded into the path.
  expect(url.endsWith("/orders/ord%201/return-to-cart")).toBe(true);
  expect(init.method).toBe("POST");
  // Keyed on the order, not the click: a timeout that provokes a retry
  // replays the first answer instead of meeting ORDER_NOT_PENDING for a
  // call that had in fact succeeded.
  expect(init.headers["Idempotency-Key"]).toBe("return-to-cart-ord 1");
});

describe.each([
  ["ORDER_NOT_PENDING", 409, "stale"],
  ["PAYMENT_IN_FLIGHT", 409, "in-flight"],
  ["RETURN_TO_CART_UNSUPPORTED", 400, "unsupported"],
] as const)("a %s refusal", (code, status, kind) => {
  test("reaches the caller with its code, and classifies as the screen expects", async () => {
    fetchMock.mockResolvedValue(respond(status, { error: { code, message: "The server's own sentence." } }));

    const failure = await returnOrderToCart("o1").then(
      () => undefined,
      (cause: unknown) => cause,
    );

    // Rejected, not resolved to undefined — a wrapper that swallowed it
    // would make every branch below unreachable.
    expect(failure).toBeInstanceOf(Error);
    expect(failure).toMatchObject({ status, code });
    expect(classifyReturnFailure(failure).kind).toBe(kind);
  });
});
