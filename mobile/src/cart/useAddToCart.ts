/**
 * One-press add from a grid, and the four things it owes.
 *
 * * **"Added ✓" waits for the server.** `addItem` rejects; `added` is set
 *   only after it resolves. The web said "Added ✓" over a cart that had
 *   not changed on every listing whose only size had `stock: 0` — sixteen
 *   of them, live.
 * * **The refusal is shown, per card.** Keyed by product id so one card's
 *   error does not appear under another's.
 * * **A concurrent press is dropped, not queued.** `ProductGridCard`
 *   guards with `if (!sku || adding) return`, and a double-tap on a phone
 *   is the normal case rather than the odd one — without the lock it
 *   posts twice.
 * * **The tick is sticky for the card's lifetime**, deliberately: it does
 *   not clear itself. A ✓ that faded would make somebody who added
 *   something and looked away wonder whether it worked, and the cart bar
 *   is right there carrying the count.
 *
 * The size is `purchasableSku` — the default when it has stock, otherwise
 * the first that does, otherwise `null` and the card says sold out rather
 * than pressing a "+" that 400s with a SKU in the message.
 */
import { useCallback, useState } from "react";

import { addToCartErrorMessage } from "@shared/cart/add-error";
import { purchasableSku } from "@shared/cart/purchasable-sku";
import type { Product } from "@shared/types";

import { useCart } from "./CartContext";

export function useAddToCart() {
  const cart = useCart();
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});

  const add = useCallback(
    async (product: Product) => {
      const sku = purchasableSku(product);
      // Nothing to add. The card is already showing "Sold out"; this is
      // the guard for the case where stock ran out between the render and
      // the press.
      if (!sku || adding) return;
      setAdding(product.id);
      setErrors((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      try {
        await cart.addItem(product.id, sku, 1);
        setAdded((prev) => new Set(prev).add(product.id));
      } catch (cause) {
        setErrors((prev) => ({ ...prev, [product.id]: addToCartErrorMessage(cause) }));
      } finally {
        setAdding(null);
      }
    },
    [cart, adding],
  );

  return {
    add,
    /** Every size is out — the card renders a plain mark, not a button that 400s. */
    soldOut: (product: Product) => purchasableSku(product) === null,
    isAdded: (product: Product) => added.has(product.id),
    errorFor: (product: Product) => errors[product.id] ?? null,
  };
}
