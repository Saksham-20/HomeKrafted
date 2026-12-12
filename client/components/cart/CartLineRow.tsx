import { X } from "lucide-react";
import { ImageSlot } from "@/components/placeholder/ImageSlot";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { formatCurrency } from "@/lib/format";
import type { CartLineInfo } from "@/lib/cart/CartContext";
import styles from "./CartLineRow.module.css";

export interface CartLineRowProps {
  info: CartLineInfo;
  onQtyChange: (quantity: number) => void;
  onRemove: () => void;
}

/** One cart line — image, name, weight/hamper label, unit price, qty stepper, remove, line total. */
export function CartLineRow({ info, onQtyChange, onRemove }: CartLineRowProps) {
  return (
    <div className={styles.row}>
      <div className={styles.image}>
        <ImageSlot
          ratio={info.imageRatio}
          label={info.imageLabel}
          alt={info.name}
          src={info.imageSrc}
          sizes="72px"
          compact
        />
      </div>

      <div className={styles.body}>
        <span className={styles.name}>{info.name}</span>
        {info.weightLabel && <span className={styles.meta}>{info.weightLabel}</span>}
        {info.personalisation && <span className={styles.meta}>{`Personalised: “${info.personalisation}”`}</span>}
        <span className={styles.unitPrice}>
          {formatCurrency(info.unitPrice)} each
          {/* M46 — what it was, and why it is less. Without the second
              half a struck-through price reads as a mistake. */}
          {info.listUnitPrice !== undefined && info.listUnitPrice > info.unitPrice && (
            <>
              {" "}
              <s className={styles.wasPrice}>{formatCurrency(info.listUnitPrice)}</s>
              {info.discountPct !== undefined && (
                <span className={styles.saleNote}>maker&rsquo;s {info.discountPct}% sale</span>
              )}
            </>
          )}
        </span>
      </div>

      <div className={styles.qtyCol}>
        {info.isHamper ? (
          <span className={styles.hamperQty}>Qty 1</span>
        ) : (
          <QuantityStepper
            value={info.quantity}
            onChange={onQtyChange}
            max={info.maxQuantity ?? 99}
            itemName={info.name}
          />
        )}
      </div>

      <div className={styles.totalCol}>
        <span className={styles.lineTotal}>{formatCurrency(info.lineTotal)}</span>
        <button type="button" className={styles.remove} onClick={onRemove} aria-label={`Remove ${info.name} from cart`}>
          <X size={13} aria-hidden="true" />
          Remove
        </button>
      </div>
    </div>
  );
}
