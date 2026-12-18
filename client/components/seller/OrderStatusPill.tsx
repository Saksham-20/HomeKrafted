import { makerOrderStatus } from "@/lib/sell/kind-copy";
import clsx from "clsx";
import type { OrderStatus, ProductKind } from "@/lib/types";
import styles from "./OrderStatusPill.module.css";

const VARIANT_CLASS: Record<OrderStatus, string> = {
  "pending-payment": styles.placed,
  placed: styles.placed,
  confirmed: styles.confirmed,
  packed: styles.packed,
  shipped: styles.shipped,
  delivered: styles.delivered,
  cancelled: styles.cancelled,
  returned: styles.returned,
};

export function OrderStatusPill({ status, kind, campus, className }: { status: OrderStatus; kind?: ProductKind; campus?: boolean; className?: string }) {
  return <span className={clsx(styles.pill, VARIANT_CLASS[status], className)}>{makerOrderStatus(status, kind, campus)}</span>;
}
