/**
 * The wishlist — a fork of `client/lib/wishlist/WishlistContext.tsx`, and
 * a much smaller one, for the same reason the cart's fork is.
 *
 * The web context is dual-mode: a `localStorage` list for
 * `NEXT_PUBLIC_USE_MOCK=true` offline work, and the server wishlist for
 * everything else. `isMockMode()` is a hardcoded `false` here and Metro
 * stubs `client/lib/data` outright, so the mock half has nothing behind
 * it. What is left is the honest shape: **the server owns the list, and
 * this holds the last response.**
 *
 * **Every mutation rejects, and callers show the refusal.** The web's
 * `toggle`/`remove` were `void promise.then(...)` with no `catch` until
 * 2026-09-06 — the fourth instance of one defect, after `addItem` and the
 * three other cart mutations. The heart never *lied* (it flips off the
 * response) but a refused press did nothing and said nothing, which reads
 * as a broken control. Both packages now map the rejection through the
 * shared `wishlistErrorMessage`.
 *
 * **A failed read is kept apart from an empty list.** The web's rejected
 * read never set `ready` at all, so `/account/wishlist` waited for ever;
 * fixing that without `loadFailed` would have traded a hang for "0 saved
 * items" over a wishlist with things in it.
 *
 * **A signed-out visitor has an empty wishlist, and that is a supported
 * state.** Saving something is a write, and auth is asked for at the
 * point of a write — browsing is complete without an account.
 *
 * **Nothing is persisted to disk.** Per-user server state, so it is
 * outside `PERSISTED_ROOTS` for the same reason the cart is: AsyncStorage
 * on Android is a plaintext file, and what somebody saves is as personal
 * as what they bought.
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
  addWishlistItem,
  getServerWishlist,
  removeWishlistItem,
} from "@shared/api/wishlist";
import type { ID, WishlistItem } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { reportError } from "@/platform/reporter";

export interface WishlistValue {
  productIds: ID[];
  count: number;
  /** True once the first read has settled either way. */
  ready: boolean;
  /** The read failed. Distinct from "nothing saved" — a Notice, never the empty state. */
  loadFailed: boolean;
  has: (productId: ID) => boolean;
  /** Resolves when the server has it; **rejects when it refuses**. */
  toggle: (productId: ID) => Promise<void>;
  remove: (productId: ID) => Promise<void>;
  refresh: () => Promise<void>;
}

const WishlistContext = createContext<WishlistValue | undefined>(undefined);

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const signedIn = Boolean(user);

  const refresh = useCallback(async () => {
    if (!signedIn) {
      setItems([]);
      setLoadFailed(false);
      setReady(true);
      return;
    }
    try {
      const wishlist = await getServerWishlist();
      setItems(wishlist.items);
      setLoadFailed(false);
    } catch (cause) {
      reportError(cause, { where: "wishlist.read" });
      setLoadFailed(true);
    } finally {
      // Either way. The web's version set this only on success, so a
      // rejected read left the page waiting for ever.
      setReady(true);
    }
  }, [signedIn]);

  useEffect(() => {
    // Inside an async IIFE rather than called from the effect body:
    // `refresh` sets state synchronously on its signed-out branch, and a
    // synchronous setState in an effect is a cascading render. `live`
    // drops a response arriving after a sign-out.
    let live = true;
    void (async () => {
      if (!live) return;
      await refresh();
    })();
    return () => {
      live = false;
    };
  }, [refresh]);

  const has = useCallback(
    (productId: ID) => items.some((item) => item.productId === productId),
    [items],
  );

  const value = useMemo<WishlistValue>(() => {
    /**
     * The whole list comes back from every mutation, so nothing here
     * merges. A local merge is how a client's idea of a list drifts from
     * the server's — invisible until the two disagree in front of
     * somebody.
     */
    const apply = async (op: () => Promise<{ items: WishlistItem[] }>) => {
      const wishlist = await op();
      setItems(wishlist.items);
      setLoadFailed(false);
    };

    return {
      productIds: items.map((item) => item.productId),
      count: items.length,
      ready,
      loadFailed,
      has,
      toggle: (productId) =>
        apply(() =>
          items.some((item) => item.productId === productId)
            ? removeWishlistItem(productId)
            : addWishlistItem(productId),
        ),
      remove: (productId) => apply(() => removeWishlistItem(productId)),
      refresh,
    };
  }, [items, ready, loadFailed, has, refresh]);

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist(): WishlistValue {
  const value = useContext(WishlistContext);
  if (!value) throw new Error("useWishlist must be used inside <WishlistProvider>");
  return value;
}
