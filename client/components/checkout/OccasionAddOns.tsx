"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { ImageSlot } from "@/components/placeholder/ImageSlot";
import { getCollection, getProducts } from "@/lib/api";
import { useCart } from "@/lib/cart/CartContext";
import { addToCartErrorMessage } from "@/lib/cart/add-error";
import { purchasableSku } from "@/lib/cart/purchasable-sku";
import { isPurchasable } from "@/lib/catalog-availability";
import { formatCurrency } from "@/lib/format";
import type { Product } from "@/lib/types";
import styles from "./OccasionAddOns.module.css";

/** The admin's collection of add-ons — flowers, chocolates, balloons, soft toys (2026-11-29). */
export const ADD_ONS_COLLECTION = "add-ons";

/**
 * "Add a little extra" on a scheduled-delivery checkout.
 *
 * **Only the basket's own maker's add-ons.** A cart holds one maker
 * (`CART_OTHER_MAKER`, orders-and-money.md), so a balloon from somebody
 * else could not join this order — offering it would be a button that
 * refuses. What counts as an add-on is the admin's `add-ons` collection,
 * not a guess from product names; with none from this maker the section
 * is not drawn at all.
 *
 * Each add is a real cart line at its real price, so the bill, the
 * commission split and the payout need nothing new. "Added" waits for the
 * cart to accept it (the `addItem` rule).
 */
export function OccasionAddOns() {
  const { items, addItem } = useCart();
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [addOnIds, setAddOnIds] = useState<ReadonlySet<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // A failed read draws nothing: this is an extra, and the order is
    // whole without it.
    Promise.all([getProducts(), getCollection(ADD_ONS_COLLECTION)])
      .then(([products, collection]) => {
        if (cancelled) return;
        setCatalog(products);
        setAddOnIds(new Set(collection?.productIds ?? []));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const offers = useMemo(() => {
    const inCart = new Set(items.map((item) => item.productId).filter(Boolean));
    const makers = new Set(catalog.filter((p) => inCart.has(p.id)).map((p) => p.vendorId));
    return catalog
      .filter((p) => addOnIds.has(p.id) && makers.has(p.vendorId) && !inCart.has(p.id) && isPurchasable(p))
      .filter((p) => purchasableSku(p))
      .slice(0, 6);
  }, [catalog, addOnIds, items]);

  if (offers.length === 0) return null;

  async function add(product: Product) {
    const sku = purchasableSku(product);
    if (!sku) return;
    setError(null);
    setBusyId(product.id);
    try {
      await addItem(product.id, sku, 1);
    } catch (err) {
      setError(addToCartErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className={styles.root}>
      <p className={styles.title}>Add a little extra</p>
      <p className={styles.hint}>Flowers, chocolates, balloons or a soft toy — delivered with this order.</p>
      <ul className={styles.list}>
        {offers.map((product) => {
          const sku = purchasableSku(product);
          const weight = product.weightOptions.find((w) => w.sku === sku);
          return (
            <li key={product.id} className={styles.item}>
              <ImageSlot
                ratio="1/1"
                label={product.images[0]?.placeholder ?? product.name}
                src={product.images[0]?.src}
                alt=""
                sizes="56px"
                compact
                className={styles.thumb}
              />
              <span className={styles.name}>{product.name}</span>
              <span className={styles.price}>{formatCurrency(weight?.price ?? 0)}</span>
              <button
                type="button"
                className={styles.add}
                onClick={() => void add(product)}
                disabled={busyId !== null}
                aria-label={`Add ${product.name}, ${formatCurrency(weight?.price ?? 0)}`}
              >
                {busyId === product.id ? "…" : <Plus size={16} strokeWidth={2.2} aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

