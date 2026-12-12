/**
 * The cart, and the rule that cost sixteen listings a working "+".
 */
import { useEffect } from "react";
import { act, create } from "react-test-renderer";

import type { Product, ServerCart, ServerCartLine } from "@shared/types";

// Above the `jest.mock` calls: babel hoists every one of them over the
// imports, so lexical order here is readability and `import/first` is
// right to insist on it.
import { setReporter } from "@/platform/reporter";
import { CartProvider, useCart, type CartValue } from "@/cart/CartContext";
import { useAddToCart } from "@/cart/useAddToCart";

const mockApi = {
  get: jest.fn<Promise<ServerCart>, []>(),
  add: jest.fn<Promise<ServerCart>, [string, string, number]>(),
  update: jest.fn<Promise<ServerCart>, [string, number]>(),
  remove: jest.fn<Promise<ServerCart>, [string]>(),
  assign: jest.fn<Promise<ServerCart>, [string, string | undefined]>(),
  clear: jest.fn<Promise<void>, []>(),
};

jest.mock("@shared/api/cart", () => ({
  getServerCart: () => mockApi.get(),
  addCartItem: (p: string, s: string, q: number) => mockApi.add(p, s, q),
  updateCartItemQty: (i: string, q: number) => mockApi.update(i, q),
  removeCartItem: (i: string) => mockApi.remove(i),
  assignCartItemAddress: (i: string, a: string | undefined) => mockApi.assign(i, a),
  clearServerCart: () => mockApi.clear(),
}));

const mockAuth = { user: undefined as { id: string } | undefined };
jest.mock("@/auth/AuthContext", () => ({ useAuth: () => mockAuth }));


function cartOf(over: Partial<ServerCart> = {}): ServerCart {
  return {
    id: "c1",
    userId: "u1",
    updatedAt: "2026-09-06",
    items: [],
    count: 0,
    subtotal: 0,
    shippingFee: 0,
    total: 0,
    cashbackEstimate: 0,
    ...over,
  };
}

const line = {
  id: "ln1",
  productId: "pr1",
  sku: "s1",
  quantity: 1,
  name: "Mango Thokku",
  unitPrice: 200,
  lineTotal: 200,
  isHamper: false,
} as unknown as ServerCartLine;

const product = {
  id: "pr1",
  defaultWeightSku: "s1",
  weightOptions: [{ sku: "s1", label: "250 g", price: 200, mrp: 200, stock: 4 }],
} as unknown as Product;

let cart: CartValue;
let adder: ReturnType<typeof useAddToCart>;

function Probe() {
  const value = useCart();
  const add = useAddToCart();
  useEffect(() => {
    cart = value;
    adder = add;
  });
  return null;
}

async function mount() {
  await act(async () => {
    create(
      <CartProvider>
        <Probe />
      </CartProvider>,
    );
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.user = { id: "u1" };
  mockApi.get.mockResolvedValue(cartOf());
});

test("a signed-out visitor has an empty cart and no failed read", async () => {
  // Browsing is complete without an account; auth is asked for at the
  // point of a write. "No cart" must not read as "we could not load it".
  mockAuth.user = undefined;
  await mount();
  expect(mockApi.get).not.toHaveBeenCalled();
  expect(cart.ready).toBe(true);
  expect(cart.loadFailed).toBe(false);
  expect(cart.count).toBe(0);
});

test("a failed read is kept apart from an empty cart", async () => {
  // The portal-kit rule: a screen saying "nothing here yet" over a cart
  // that has things in it. On a phone a flaky connection makes this far
  // more frequent than a reload ever did.
  // The throw is the subject, so the report is expected. Captured rather
  // than left to console.warn: a passing suite that prints a warning
  // teaches everybody to ignore warnings.
  const reported: unknown[] = [];
  setReporter((err) => void reported.push(err));
  mockApi.get.mockRejectedValue(Object.assign(new Error("boom"), { status: 500 }));
  await mount();
  expect(cart.ready).toBe(true);
  expect(cart.loadFailed).toBe(true);
  expect(reported).toHaveLength(1);
});

test("every number comes off the server's response", async () => {
  // `resolveCartLine` computes them, precisely so a card, a cart and a
  // checkout cannot disagree. A local mirror is the thing that drifts.
  mockApi.get.mockResolvedValue(
    cartOf({ items: [line], count: 1, subtotal: 200, shippingFee: 49, total: 249, cashbackEstimate: 10 }),
  );
  await mount();
  expect(cart.subtotal).toBe(200);
  expect(cart.shippingFee).toBe(49);
  expect(cart.total).toBe(249);
  expect(cart.cashbackEstimate).toBe(10);
});

test("a refusal rejects at the caller — it is never swallowed", async () => {
  mockApi.add.mockRejectedValue(Object.assign(new Error("Only 0 in stock for x"), { status: 400 }));
  await mount();
  await expect(
    act(async () => {
      await cart.addItem("pr1", "s1", 1);
    }),
  ).rejects.toBeTruthy();
});

describe("one-press add", () => {
  test("'Added ✓' waits for the server", async () => {
    let release!: (value: ServerCart) => void;
    mockApi.add.mockReturnValue(
      new Promise<ServerCart>((resolve) => {
        release = resolve;
      }),
    );
    await mount();
    expect(adder.isAdded(product)).toBe(false);

    let pending!: Promise<void>;
    await act(async () => {
      pending = adder.add(product);
    });
    // In flight — the server has not agreed yet.
    expect(adder.isAdded(product)).toBe(false);

    await act(async () => {
      release(cartOf({ items: [line], count: 1 }));
      await pending;
    });
    expect(adder.isAdded(product)).toBe(true);
  });

  test("a refusal shows on that card and never as a tick", async () => {
    mockApi.add.mockRejectedValue(Object.assign(new Error("nope"), { status: 401 }));
    await mount();
    await act(async () => {
      await adder.add(product);
    });
    expect(adder.isAdded(product)).toBe(false);
    // The server's own wording names a SKU, which is a database key.
    expect(adder.errorFor(product)).toBe("Sign in to add things to your cart.");
  });

  test("a listing with no purchasable size is sold out, not a button that 400s", async () => {
    await mount();
    const gone = {
      ...product,
      weightOptions: [{ sku: "s1", label: "250 g", price: 200, mrp: 200, stock: 0 }],
    } as unknown as Product;
    expect(adder.soldOut(gone)).toBe(true);
    await act(async () => {
      await adder.add(gone);
    });
    expect(mockApi.add).not.toHaveBeenCalled();
  });

  test("a second press while one is in flight is dropped, not queued", async () => {
    // A double-tap on a phone is the normal case, not the odd one.
    let release!: (value: ServerCart) => void;
    mockApi.add.mockReturnValue(
      new Promise<ServerCart>((resolve) => {
        release = resolve;
      }),
    );
    await mount();
    let first!: Promise<void>;
    await act(async () => {
      first = adder.add(product);
    });
    await act(async () => {
      await adder.add(product);
    });
    expect(mockApi.add).toHaveBeenCalledTimes(1);
    await act(async () => {
      release(cartOf());
      await first;
    });
  });
});
