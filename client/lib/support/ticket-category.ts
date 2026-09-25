/**
 * What a rider's support ticket is about, as the admin desk reads it (R4).
 *
 * The rider app's help screen files a ticket under one of a closed list; the
 * server (`CreateSupportTicketDto`, `RIDER_SUPPORT_CATEGORIES`) checks it and
 * stores it on `SupportTicket.category` **for a rider only** — a shopper's or a
 * HomeKrafter's ticket carries `null`, so a category is also the one thing on
 * the ticket that says a rider wrote it. Before this the desk never read the
 * field: every rider ticket, a "Safety or an accident" one included, sat in the
 * shopper queue looking like any other.
 *
 * **Not an enum, and not exhaustive.** The list is a code change on the server
 * with no migration, so a category added there reaches this screen before the
 * screen has a label for it. An unlabelled one is named from its own value
 * (`vehicle_breakdown` → "Vehicle breakdown") rather than dropped — dropping it
 * would also drop the tag saying a rider wrote it.
 * `lib/support/ticket-category.spec.ts` reads the server's list and fails the
 * build when this map falls behind it.
 *
 * Pure, and free of `react`/`next` — `client/lib` is compiled by the native app
 * too.
 */

/** The desk's words. The rider app's own labels ("The app isn't working") are written to the rider. */
export const RIDER_TICKET_CATEGORY_LABEL: Record<string, string> = {
  payout: "Payout",
  cash_deposit: "Cash or deposit",
  order_problem: "Order problem",
  app_problem: "App problem",
  safety_accident: "Safety or accident",
  account_documents: "Account or documents",
  other: "Other",
};

/** "vehicle_breakdown" → "Vehicle breakdown". */
function humanise(value: string): string {
  const spaced = value.replace(/[_-]+/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** The label for a ticket's category, or `undefined` when it has none (nothing to show). */
export function ticketCategoryLabel(category: string | null | undefined): string | undefined {
  const raw = category?.trim();
  if (!raw) return undefined;
  return Object.prototype.hasOwnProperty.call(RIDER_TICKET_CATEGORY_LABEL, raw)
    ? RIDER_TICKET_CATEGORY_LABEL[raw]
    : humanise(raw);
}

/**
 * Whether a rider wrote it. The server writes `category` for nobody else, so
 * its presence is the marker. A rider who skipped the question files a ticket
 * with no category, and this cannot see them — the server would have to send the
 * author's role for that.
 */
export function isRiderTicket(ticket: { category?: string | null }): boolean {
  return ticketCategoryLabel(ticket.category) !== undefined;
}

/**
 * `safety_accident` is drawn in the danger tone so a reader's eye finds it in a
 * queue sorted by recency. That is all it does: tickets are not re-ordered (the
 * server sorts them), and the rider app tells the rider a ticket is not SOS and
 * is read on the desk's schedule.
 */
export function ticketCategoryTone(category: string | null | undefined): "danger" | "neutral" {
  return category?.trim() === "safety_accident" ? "danger" : "neutral";
}
