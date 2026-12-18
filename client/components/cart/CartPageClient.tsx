"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { StickySummary } from "@/components/ui/StickySummary";
import { CartLineRow } from "@/components/cart/CartLineRow";
import { CartSuggestions } from "@/components/cart/CartSuggestions";
import { useCart } from "@/lib/cart/CartContext";
import { computeShipping, freeDeliveryHint } from "@/lib/cart/pricing";
import { usePublicSettings } from "@/components/settings/usePublicSettings";
import { cartUpdateErrorMessage } from "@/lib/cart/add-error";
import { formatCurrency } from "@/lib/format";
import { deriveItemsKind } from "@/lib/kitchen-copy";
import styles from "@/app/cart/Cart.module.css";

/**
 * Cart (M3) — reads straight from `useCart()`; there is no unique server
 * data to fetch, since the cart store already resolves line pricing from
 * the catalog it loads internally.
 *
 * Split out of `app/cart/page.tsx` in M15: a `"use client"` route file
 * can't export `metadata`, and the cart needs a `noindex` and a real tab
 * title. This is the same server-wrapper/client-component split
 * `Header.tsx` → `HeaderClient.tsx` uses everywhere else.
 */
export function CartPageClient() {
  const router = useRouter();
  const { items, ready, loadFailed, retryLoad, updateQty, removeItem, lineInfo, subtotal, count } =
    useCart();
  const [error, setError] = useState<string | null>(null);

  // A refused quantity change used to move the number on screen anyway —
  // the mutations were fire-and-forget until 2026-09-06. Await them, and
  // say what the server said.
  function run(action: () => Promise<void>) {
    setError(null);
    void action().catch((err: unknown) => setError(cartUpdateErrorMessage(err)));
  }

  // From `/admin/settings`; unknown until read, and never guessed as free.
  const deliveryRule = usePublicSettings();
  const shipping = deliveryRule ? computeShipping(subtotal, deliveryRule) : 0;
  const freeOver = freeDeliveryHint(deliveryRule, shipping);
  const total = subtotal + shipping;
  const cartKind = deriveItemsKind(
    items.map((item) => {
      const info = lineInfo(item);
      return { kind: info.kind, isHamper: info.isHamper };
    }),
  );
  const countNoun =
    cartKind === "craft"
      ? count === 1
        ? "gift"
        : "gifts"
      : cartKind === "food"
        ? count === 1
          ? "dish"
          : "dishes"
        : count === 1
          ? "item"
          : "items";

  return (
    <section className={clsx("container", styles.page)}>
      <div className={styles.header}>
        <h1 className={styles.title}>Your cart</h1>
        <span className={styles.count}>
          {count} {countNoun}
        </span>
      </div>

      {!ready ? (
        <p className={styles.loading}>Loading your cart…</p>
      ) : loadFailed && items.length === 0 ? (
        /*
          Never the empty state. "Your cart is empty" over a basket
          somebody filled is the most expensive version of the mistake
          this codebase keeps making, and until 2026-09-06 the read had no
          rejection handler at all — so this screen sat on "Loading your
          cart…" for ever instead.
        */
        <div className={styles.empty} role="alert">
          <ShoppingBag size={40} strokeWidth={1.4} />
          <p className={styles.emptyTitle}>We couldn&rsquo;t open your cart</p>
          <p className={styles.emptyCopy}>
            That&rsquo;s on us, not your connection. Nothing has been removed — anything you
            added is still there.
          </p>
          <div className={styles.emptyActions}>
            <Button variant="primary" onClick={retryLoad}>
              Try again
            </Button>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className={styles.emptyContainer}>
          <div className={styles.empty}>
            <ShoppingBag size={40} strokeWidth={1.4} />
            <p className={styles.emptyTitle}>Your cart is empty</p>
            <p className={styles.emptyCopy}>
              Browse handcrafted gifts, homemade food and ready-made gift hampers to get started.
            </p>
            <div className={styles.emptyActions}>
              <Button variant="primary" onClick={() => router.push("/gifts")}>
                Browse gifts
              </Button>
              <Button variant="secondary" onClick={() => router.push("/shop")}>
                Browse food
              </Button>
              <Button variant="secondary" onClick={() => router.push("/hamper")}>
                Gift hampers
              </Button>
            </div>
          </div>
          <div className={styles.emptySuggestions}>
            <CartSuggestions />
          </div>
        </div>
      ) : (
        <div className={styles.layout}>
          <div className={styles.mainCol}>
            <div className={styles.lines}>
              {error && (
                <p className={styles.error} role="alert">
                  {error}
                </p>
              )}
              {items.map((item) => {
                const info = lineInfo(item);
                return (
                  <CartLineRow
                    key={item.id}
                    info={info}
                    onQtyChange={(quantity) => run(() => updateQty(item.id, quantity))}
                    onRemove={() => run(() => removeItem(item.id))}
                  />
                );
              })}
            </div>

            <div className={styles.suggestionsWrap}>
              <CartSuggestions />
            </div>
          </div>

          <aside className={styles.aside}>
            <StickySummary
              title="Order summary"
              stickyOnMobile
              lines={[
                { label: "Subtotal", value: formatCurrency(subtotal) },
                {
                  label: "Shipping",
                  value: !deliveryRule ? "…" : shipping === 0 ? "Free" : formatCurrency(shipping),
                },
                { label: "Total", value: formatCurrency(total), emphasis: true },
              ]}
              footnote={
                freeOver !== undefined
                  ? `Free shipping on orders over ${formatCurrency(freeOver)}`
                  : undefined
              }
            >
              <Button variant="primary" onClick={() => router.push("/checkout")}>
                Proceed to checkout →
              </Button>
            </StickySummary>
            <Link
              href={cartKind === "food" ? "/shop" : cartKind === "craft" ? "/gifts" : "/"}
              className={styles.continueLink}
            >
              {cartKind === "food"
                ? "← Browse more food"
                : cartKind === "craft"
                  ? "← Browse more gifts"
                  : "← Continue shopping"}
            </Link>
          </aside>
        </div>
      )}
    </section>
  );
}
