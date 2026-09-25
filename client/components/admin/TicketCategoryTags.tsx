import { StatusPill } from "./StatusPill";
import { ticketCategoryLabel, ticketCategoryTone } from "@/lib/support/ticket-category";
import styles from "./TicketCategoryTags.module.css";

export interface TicketCategoryTagsProps {
  /** `SupportTicket.category` — present only on a rider's ticket. */
  category?: string | null;
}

/**
 * "Rider" and what the ticket is about (R4), on the support queue's row and on
 * the open ticket. Draws nothing for a ticket without a category, so a
 * shopper's row is exactly what it was. Words, not colour alone: the danger tone
 * on Safety or accident is a second signal, never the only one.
 */
export function TicketCategoryTags({ category }: TicketCategoryTagsProps) {
  const label = ticketCategoryLabel(category);
  if (!label) return null;
  return (
    <span className={styles.tags}>
      <StatusPill status="rider" label="Rider" tone="pine" />
      <StatusPill status={category ?? ""} label={label} tone={ticketCategoryTone(category)} />
    </span>
  );
}
