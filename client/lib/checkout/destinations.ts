import type { CheckoutMode } from "@/lib/cart/checkout-mode";

/**
 * Who a checkout order is for, and which of those checkout will take today
 * (2026-09-20, owner: "only enable deliver to ISB, disable the rest, and
 * add a coming soon label").
 *
 * The gift checkout's "Who is it for?" control has three choices. Only ISB
 * is open; the other two still render, disabled and tagged "Coming soon",
 * so a buyer sees what is on the way rather than a choice that vanished.
 * Reopening one is a flip in `DESTINATION_OPEN` and nothing else — with all
 * three open the screen is what it was before this file existed.
 *
 * **This is the clients' gate, not the server's.** The web and the native
 * app (`mobile/app/checkout.tsx`, 2026-12-13) both read it, but
 * `POST /orders` still takes a standard gift order, so an older app build
 * or a hand-made request gets through. Refusing it server-side is the
 * remaining step — `server/src/common/food-orders.ts` is the shape to copy.
 *
 * Pure and DOM-free: `client/lib` is compiled by the native app too.
 */
export type Destination = "me" | "gift" | "isb";

export type DestinationAvailability = Readonly<Record<Destination, boolean>>;

/** Left to right on the control, and the order a fallback is looked for in. */
export const DESTINATIONS: readonly Destination[] = ["me", "gift", "isb"];

export const DESTINATION_OPEN: DestinationAvailability = {
  me: false,
  gift: false,
  isb: true,
};

/**
 * Whether any checkout can reach a buyer's own door today (2026-11-29) —
 * the only place a delivery date, time slot, express or add-on means
 * anything. A food basket always goes to a door, so open food is enough;
 * a gift basket needs "me" or "gift" open (campus orders take no slot).
 * The home page reads this before promising any of them.
 */
export function doorstepDeliveryOpen(
  foodOrdersOpen: boolean,
  open: DestinationAvailability = DESTINATION_OPEN,
): boolean {
  return foodOrdersOpen || open.me || open.gift;
}

export function isDestinationOpen(
  destination: Destination,
  open: DestinationAvailability = DESTINATION_OPEN,
): boolean {
  return open[destination];
}

/**
 * What a buyer's pick means on the layout they are looking at.
 *
 * `chosen` is whatever `CheckoutClient` last stored, and it can be stale
 * or foreign: the initial `"me"`, a `"gift"` set by the product page's
 * "Make it a gift" block, a pick made on the other layout before the
 * basket changed shape. Reading it through here is what keeps a closed
 * destination from ever being the one an order is placed with.
 *
 * - **Gift layout:** an open pick stands; a closed one falls to the first
 *   open destination, in display order.
 * - **Food layout:** it has no campus control (a kitchen delivers its own
 *   food on its own day), so `isb` reads as `me` — a food basket must
 *   never be placed as a free campus order the screen never offered. It
 *   also ignores `open`: this switch governs the gift checkout's control,
 *   and food orders are already gated by `foodOrdersOpen`.
 */
export function resolveDestination(
  chosen: Destination,
  layout: CheckoutMode,
  open: DestinationAvailability = DESTINATION_OPEN,
): Destination {
  if (layout === "food") return chosen === "gift" ? "gift" : "me";
  if (open[chosen]) return chosen;
  return DESTINATIONS.find((destination) => open[destination]) ?? chosen;
}
