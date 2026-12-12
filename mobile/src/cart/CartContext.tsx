/**
 * The cart — a fork of `client/lib/cart/CartContext.tsx`, and a much
 * smaller one than the web's.
 *
 * The web context is dual-mode: a `localStorage` cart for
 * `NEXT_PUBLIC_USE_MOCK=true` offline frontend work, and the server cart
 * for everything else, kept in step. `isMockMode()` is a hardcoded
 * `false` here (`src/platform/env.ts`) and Metro stubs `client/lib/data`
 * outright, so the mock half has nothing behind it. What is left is the
 * honest shape: **the server owns the cart, and this holds the last
 * response**.
 *
 * That is not a simplification for its own sake. `count`, `subtotal`,
 * `shippingFee` and `total` are all computed server-side by
 * `resolveCartLine`, precisely so a card, a cart and a checkout cannot
 * disagree about a price — and a local mirror is the thing that eventually
 * does. Nothing here adds a number. (`cashbackEstimate` still rides along
 * because the server's response type carries it, but it is 0 since order
 * cashback was removed on 2026-09-19 and no screen prints it.)
 *
 * **Every mutation rejects, and callers show the refusal.** Until
 * 2026-09-03 `addItem` was `void addCartItem(...).then(...)` with no
 * `catch`, so a refusal vanished while the button said "Added ✓" over a
 * cart that had not changed — measured against sixteen live listings
 * whose only size had `stock: 0`. The other three mutations were the
 * same shape until 2026-09-06. Both mappers (`addToCartErrorMessage`,
 * `cartUpdateErrorMessage`) are shared and pure, and the copy is
 * deliberately different: "sign in to add things to your cart" is the
 * wrong sentence for somebody removing one.
 *
 * **A signed-out visitor has no cart, and that is a supported state.**
 * Auth is asked for at the point of a write, not at the door: browsing
 * is complete without an account. `addItem` on a signed-out session is a
 * 401, which `addToCartErrorMessage` turns into "Sign in to add things
 * to your cart" — the caller decides whether to say it or to open the
 * sign-in screen.
 *
 * **Nothing is persisted to disk.** A cart is per-user server state, not
 * public catalogue, so it is outside `PERSISTED_ROOTS` for the same
 * reason the query cache's allowlist exists: AsyncStorage on Android is
 * a plaintext file. The cost is a fetch on cold start; the alternative is
 * somebody's basket readable on a shared device.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  addCartItem,
  assignCartItemAddress,
  clearServerCart,
  getServerCart,
  removeCartItem,
  updateCartItemQty,
} from "@shared/api/cart";
import type { ID, ServerCart, ServerCartLine } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { reportError } from "@/platform/reporter";

const EMPTY: ServerCart = {
  id: "",
  userId: "",
  updatedAt: "",
  items: [],
  count: 0,
  subtotal: 0,
  shippingFee: 0,
  total: 0,
  cashbackEstimate: 0,
};

export interface CartValue {
  items: ServerCartLine[];
  count: number;
  subtotal: number;
  shippingFee: number;
  total: number;
  cashbackEstimate: number;
  /** True once the first read has settled either way. Screens wait on it. */
  ready: boolean;
  /** The last read failed. Distinct from "the cart is empty" — see `Notice`, never the empty state. */
  loadFailed: boolean;
  /** Resolves when the server has the line; **rejects when it refuses**. */
  /** `personalisation` (G4): the words for a personalisable listing — its own line. */
  addItem: (productId: ID, sku: string, quantity?: number, personalisation?: string) => Promise<void>;
  updateQty: (itemId: ID, quantity: number) => Promise<void>;
  removeItem: (itemId: ID) => Promise<void>;
  assignAddress: (itemId: ID, addressId: ID | undefined) => Promise<void>;
  clear: () => Promise<void>;
  refresh: () => Promise<void>;
}

const CartContext = createContext<CartValue | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [cart, setCart] = useState<ServerCart>(EMPTY);
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const signedIn = Boolean(user);

  const refresh = useCallback(async () => {
    if (!signedIn) {
      // Not an error and not a failed read — a signed-out visitor has no
      // cart, and every screen renders correctly against an empty one.
      setCart(EMPTY);
      setLoadFailed(false);
      setReady(true);
      return;
    }
    try {
      setCart(await getServerCart());
      setLoadFailed(false);
    } catch (cause) {
      // Kept apart from "empty" on purpose. A failed read that fell
      // through to the empty state is the portal-kit defect: the screen
      // says "nothing here yet" over a cart that has things in it.
      reportError(cause, { where: "cart.read" });
      setLoadFailed(true);
    } finally {
      setReady(true);
    }
  }, [signedIn]);

  useEffect(() => {
    // Inside the async callback rather than called straight from the
    // effect body: `refresh` sets state synchronously on its signed-out
    // branch, and a synchronous setState in an effect is a cascading
    // render. `live` drops a response that arrives after a sign-out —
    // otherwise the previous account's cart lands in the new session.
    let live = true;
    void (async () => {
      if (!live) return;
      await refresh();
    })();
    return () => {
      live = false;
    };
  }, [refresh]);

  /**
   * Every mutation returns the whole new cart, so nothing here merges.
   *
   * A local merge is how a client's idea of a line drifts from the
   * server's — and the drift is invisible until a checkout charges a
   * different number from the one on screen.
   */
  const run = useCallback(async (op: () => Promise<ServerCart>) => {
    const next = await op();
    setCart(next);
    setLoadFailed(false);
  }, []);

  const value = useMemo<CartValue>(
    () => ({
      items: cart.items,
      count: cart.count,
      subtotal: cart.subtotal,
      shippingFee: cart.shippingFee,
      total: cart.total,
      cashbackEstimate: cart.cashbackEstimate,
      ready,
      loadFailed,
      addItem: (productId, sku, quantity = 1, personalisation) =>
        run(() => addCartItem(productId, sku, quantity, personalisation)),
      updateQty: (itemId, quantity) => run(() => updateCartItemQty(itemId, quantity)),
      removeItem: (itemId) => run(() => removeCartItem(itemId)),
      assignAddress: (itemId, addressId) => run(() => assignCartItemAddress(itemId, addressId)),
      clear: async () => {
        // `DELETE /cart` answers no body, so this is the one mutation
        // that cannot set state from its own response.
        await clearServerCart();
        await refresh();
      },
      refresh,
    }),
    [cart, ready, loadFailed, run, refresh],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartValue {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used inside <CartProvider>");
  return value;
}
