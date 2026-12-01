/**
 * The mock branch of the unpaid-order calls (2026-09-19).
 *
 * Mock mode is what a frontend developer runs offline, and it is the only
 * place the "Finish paying" row, the complete-payment dialog and the detail
 * panel can be seen without a live server — mock `createOrder` places
 * straight at `placed`, so nothing else ever produces an unpaid order. It
 * must therefore refuse the way the server does: a mock branch that skips a
 * rule is a rule the only people who can test it never see.
 *
 * Each case takes a fresh copy of the module (`isolateModules`) because the
 * fixture is mutated by paying or returning it and the state would otherwise
 * carry from one case into the next.
 */
type OrdersApi = typeof import("./orders");
type HistoryApi = typeof import("./history");

function fresh(): { orders: OrdersApi; history: HistoryApi } {
  let loaded: { orders: OrdersApi; history: HistoryApi } | undefined;
  jest.isolateModules(() => {
    process.env.NEXT_PUBLIC_USE_MOCK = "true";
    loaded = {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      orders: require("./orders") as OrdersApi,
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      history: require("./history") as HistoryApi,
    };
  });
  return loaded!;
}

const FIXTURE_ID = "ord-seed-2042";

afterEach(() => {
  delete process.env.NEXT_PUBLIC_USE_MOCK;
});

describe("the mock's one unpaid order", () => {
  it("is a wallet order for 2 × ₹220 + 1 × ₹189 + ₹49 delivery = ₹678", async () => {
    const { orders } = fresh();
    const order = await orders.getOrder(FIXTURE_ID);
    expect(order?.status).toBe("pending-payment");
    expect(order?.paymentMethod).toBe("wallet");
    // 2 * 220 = 440; 440 + 189 = 629; 629 + 49 = 678.
    expect(order?.subtotal).toBe(629);
    expect(order?.total).toBe(678);
    // Inside the mock wallet's ₹1,250, so "Pay from wallet" can be walked end to end.
    expect(order!.total).toBeLessThan(1250);
  });

  it("is in the buyer's history, and only there", async () => {
    const { orders, history } = fresh();
    const entries = await history.getOrderHistory();
    const row = entries.find((entry) => entry.id === FIXTURE_ID);
    expect(row?.number).toBe("HK2042");
    expect(row?.order?.status).toBe("pending-payment");
    // Not in `getPlacedOrders()`, which the seller and admin mock modules
    // read: an unpaid order is on neither a maker's queue nor the admin's GMV.
    expect((await orders.getPlacedOrders()).some((o) => o.id === FIXTURE_ID)).toBe(false);
  });

  it("is not offered in real mode, where the server is the list", () => {
    const { orders } = fresh();
    delete process.env.NEXT_PUBLIC_USE_MOCK;
    expect(orders.getMockBuyerFixtureOrders()).toEqual([]);
  });
});

describe("paying it", () => {
  it("flips a pending wallet order to placed and returns a copy", async () => {
    const { orders } = fresh();
    const paid = await orders.payOrder(FIXTURE_ID, "order-pay-x");
    expect(paid.status).toBe("placed");
    expect((await orders.getOrder(FIXTURE_ID))?.status).toBe("placed");
  });

  it("refuses a second payment with a 409, like the server", async () => {
    const { orders } = fresh();
    await orders.payOrder(FIXTURE_ID);
    await expect(orders.payOrder(FIXTURE_ID)).rejects.toMatchObject({ status: 409 });
  });

  it("refuses an unknown order with a 404", async () => {
    const { orders } = fresh();
    await expect(orders.payOrder("nope")).rejects.toMatchObject({ status: 404 });
  });
});

describe("returning it to the basket", () => {
  it("cancels it and reports every line as restored", async () => {
    const { orders } = fresh();
    const result = await orders.returnOrderToCart(FIXTURE_ID);
    expect(result.orderNumber).toBe("HK2042");
    expect(result.restored).toEqual([
      { name: "Ragi Almond Cookies", quantity: 2 },
      { name: "Green Chilli Chutney", quantity: 1 },
    ]);
    expect(result.skipped).toEqual([]);
    expect((await orders.getOrder(FIXTURE_ID))?.status).toBe("cancelled");
  });

  it("drops out of the buyer's list but still resolves by id, so a shared link does not 404", async () => {
    const { orders, history } = fresh();
    await orders.returnOrderToCart(FIXTURE_ID);
    const entries = await history.getOrderHistory();
    expect(entries.some((entry) => entry.id === FIXTURE_ID)).toBe(false);
    expect(await orders.getOrder(FIXTURE_ID)).toBeDefined();
  });

  it("still opens on the detail route, as cancelled — a kept link must not say the order does not exist", async () => {
    const { orders, history } = fresh();
    await orders.returnOrderToCart(FIXTURE_ID);
    const entry = await history.getOrderHistoryEntry(FIXTURE_ID);
    expect(entry?.order?.status).toBe("cancelled");
    expect(entry?.statusLabel).toBe("Cancelled");
    expect(entry?.cancelled).toBe(true);
    // And an id nothing knows about is still just not found.
    expect(await history.getOrderHistoryEntry("nope")).toBeUndefined();
  });

  it("refuses an order that is no longer pending with ORDER_NOT_PENDING", async () => {
    const { orders } = fresh();
    await orders.payOrder(FIXTURE_ID);
    await expect(orders.returnOrderToCart(FIXTURE_ID)).rejects.toMatchObject({
      status: 409,
      code: "ORDER_NOT_PENDING",
    });
  });

  it("cannot be done twice", async () => {
    const { orders } = fresh();
    await orders.returnOrderToCart(FIXTURE_ID);
    await expect(orders.returnOrderToCart(FIXTURE_ID)).rejects.toMatchObject({ code: "ORDER_NOT_PENDING" });
  });

  it("refuses an unknown order with a 404", async () => {
    const { orders } = fresh();
    await expect(orders.returnOrderToCart("nope")).rejects.toMatchObject({ status: 404 });
  });
});
