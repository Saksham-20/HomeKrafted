import { listingKindLabel } from "@/lib/sell/kind-copy";
import Link from "next/link";
import clsx from "clsx";
import { ArrowRight, Copy, Pencil, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { ImageSlot } from "@/components/placeholder/ImageSlot";
import { formatCurrency } from "@/lib/format";
import { moderationNotice } from "@/lib/moderation-copy";
import {
  resolveCanonicalListingState,
  getCanonicalStateBadge,
} from "@/lib/sell/canonical-listing";
import type { Product } from "@/lib/types";
import styles from "./ListingRow.module.css";

export interface ListingRowProps {
  product: Product;
  categoryName?: string;
  onDelete?: (productId: string) => void;
}

/** Stock status is derived — `Product` has no lifecycle `status` field (that's a real gap the M8 schema would want a dedicated column for); this reads the lowest weight-tier stock instead. */
function stockStatus(product: Product): { label: string; className: string } {
  const stocks = product.weightOptions.map((w) => w.stock);
  const min = stocks.length > 0 ? Math.min(...stocks) : 0;
  if (min <= 0) return { label: "Out of stock", className: styles.outOfStock };
  if (min <= 2) return { label: "Low stock", className: styles.lowStock };
  return { label: "In stock", className: styles.inStock };
}

/**
 * Where a HomeKrafter finds out what happened to a listing (M22).
 *
 * The four states and their wording now come from
 * `lib/moderation-copy.ts`. This file held a private `reviewState()` that
 * said "Waiting for review" while `MealPlanRow` said the same thing in its
 * own map and `SnackMenuRow` said nothing at all — the drift
 * `moderationNotice` was extracted to prevent, reproduced one component
 * out. `moderation-copy.spec.ts` now fails the build on a fourth copy.
 *
 * This row keeps the **long form** rather than the pill the other two use:
 * a product listing carries the rejection reason inline, next to the edit
 * button that is the way out of it, because a refusal with no route back is
 * a dead listing.
 */

/** One row on `/seller/listings` — thumbnail, name + category, price, derived stock pill, edit/delete actions. */
export function ListingRow({ product, categoryName, onDelete }: ListingRowProps) {
  const weight = product.weightOptions.find((w) => w.sku === product.defaultWeightSku) ?? product.weightOptions[0];
  const image = product.images[0];
  const stock = stockStatus(product);
  const review = moderationNotice(product.moderationStatus, product.moderationNote);
  const totalStock = product.weightOptions.reduce((acc, w) => acc + w.stock, 0);

  const canonicalState = resolveCanonicalListingState({
    moderationStatus: product.moderationStatus,
    isAvailable: product.isAvailable,
    stock: totalStock,
  });
  const canonicalBadge = getCanonicalStateBadge(canonicalState);

  return (
    <Card padding="none" className={styles.row}>
      <div className={styles.thumb}>
        <ImageSlot
          ratio="1/1"
          label={image?.placeholder ?? product.name}
          alt={product.name}
          src={image?.src}
          sizes="64px"
          compact
        />
      </div>
      <div className={styles.body}>
        <span className={styles.name}>{product.name}</span>
        <span className={styles.meta}>
          {listingKindLabel(product.kind)} · {categoryName ?? "Uncategorised"} · {totalStock} unit{totalStock === 1 ? "" : "s"} available ({product.weightOptions.length} SKU{product.weightOptions.length === 1 ? "" : "s"})
        </span>
        {review && (
          <div className={styles.reviewRow}>
            <span
              className={clsx(
                styles.reviewNote,
                review.tone === "pending" ? styles.reviewPending : styles.reviewRejected,
              )}
            >
              {review.text}
            </span>
            {review.tone === "attention" && (
              <Link href={`/seller/listings/${product.id}`} className={styles.reviewFixLink}>
                Fix and resubmit
                <ArrowRight size={13} strokeWidth={2} aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </div>
      <span className={styles.price}>{weight ? formatCurrency(weight.price) : "—"}</span>
      <div className={styles.priceCol}>
        <span className={clsx(styles.stockPill, stock.className)}>{stock.label}</span>
        {canonicalState !== "live" && (
          <span
            className={clsx(
              styles.canonicalBadge,
              canonicalBadge.variant === "warning" && styles.canonicalWarning,
              canonicalBadge.variant === "error" && styles.canonicalError,
              canonicalBadge.variant === "neutral" && styles.canonicalNeutral,
              canonicalBadge.variant === "success" && styles.canonicalSuccess,
            )}
          >
            {canonicalBadge.label}
          </span>
        )}
      </div>
      <div className={styles.actions}>
        <Link
          href={`/seller/listings/${product.id}`}
          className={styles.iconLink}
          aria-label={`Edit ${product.name}`}
        >
          <Pencil size={15} strokeWidth={1.7} />
        </Link>
        {/* Repeat makers list the same thing in another colour or size; this
            starts a new listing pre-answered from this one (GIFTING-REWORK §7.4). */}
        <Link
          href={`/seller/listings/new?from=${encodeURIComponent(product.id)}`}
          className={styles.iconLink}
          aria-label={`Duplicate ${product.name}`}
          title="Duplicate"
        >
          <Copy size={15} strokeWidth={1.7} />
        </Link>
        <button
          type="button"
          className={clsx(styles.iconLink, styles.deleteButton)}
          onClick={() => onDelete?.(product.id)}
          aria-label={`Delete ${product.name}`}
        >
          <Trash2 size={15} strokeWidth={1.7} />
        </button>
      </div>
    </Card>
  );
}
