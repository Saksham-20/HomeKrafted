/**
 * Delivery slots for a scheduled-delivery basket (2026-11-29) — cakes,
 * flowers, gift combos: a listing on a shelf an admin marked
 * `Category.scheduledDelivery`.
 *
 * **Mirror of `server/src/common/delivery/slots.ts`; keep the two in step.**
 * The server is the authority and refuses what it does not know, so a slot
 * only this file offers is a checkout that fails for no visible reason.
 *
 * Plain data and pure functions: `client/lib` is shared with the native app.
 */

export const DELIVERY_SLOTS = [
  { id: "morning", label: "9 AM – 12 PM" },
  { id: "afternoon", label: "12 PM – 3 PM" },
  { id: "evening", label: "3 PM – 6 PM" },
  { id: "night", label: "6 PM – 9 PM" },
] as const;

export type DeliverySlotId = (typeof DELIVERY_SLOTS)[number]["id"];

export const EXPRESS_SLOT = "express";

/** Express is same-day and closes at this IST hour. */
export const EXPRESS_CUTOFF_HOUR_IST = 17;

/** How many days ahead a scheduled date may be (tomorrow → +7). */
export const SCHEDULED_HORIZON_DAYS = 7;

const IST_OFFSET_MINUTES = 330;

/** Whether express can still be bought today — the server's rule, read on the buyer's clock. */
export function expressOpen(now: Date): boolean {
  return new Date(now.getTime() + IST_OFFSET_MINUTES * 60_000).getUTCHours() < EXPRESS_CUTOFF_HOUR_IST;
}

/** "9 AM – 12 PM", "Express (today)", or undefined for no slot / an id this build does not know. */
export function deliverySlotLabel(id: string | undefined): string | undefined {
  if (!id) return undefined;
  if (id === EXPRESS_SLOT) return "Express (today)";
  return DELIVERY_SLOTS.find((slot) => slot.id === id)?.label;
}

/**
 * "Sat, 5 Dec · 3 PM – 6 PM" / "Express · today by 9 PM (5 Dec)" for an
 * order whose shipments carry a slot — the line the buyer, the maker and the
 * admin all read. Undefined when no shipment asked for a time, which is every
 * order but a scheduled-delivery one: those screens say nothing rather than
 * invent a promise.
 */
export function orderDeliveryWhen(order: {
  shipments: { deliveryDate?: string; deliverySlot?: string }[];
}): string | undefined {
  const shipment = order.shipments.find((s) => s.deliverySlot);
  if (!shipment?.deliverySlot) return undefined;
  // `deliveryDate` is a UTC-midnight instant for an IST calendar day — read the day back in UTC.
  const day = shipment.deliveryDate
    ? new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
        new Date(shipment.deliveryDate),
      )
    : undefined;
  if (shipment.deliverySlot === EXPRESS_SLOT) return `Express · today by 9 PM${day ? ` (${day})` : ""}`;
  const slot = deliverySlotLabel(shipment.deliverySlot) ?? shipment.deliverySlot;
  return day ? `${day} · ${slot}` : slot;
}
