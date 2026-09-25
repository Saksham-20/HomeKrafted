import type { AdminDeliveryDetail, AdminDeliverySummary, DeliveryJobStatus } from "@/lib/types/rider-fleet";

/**
 * What a delivery's status is called on the admin screens, why a row "needs a
 * hand", and which buttons a status offers.
 *
 * Plain words (`lib/kitchen-copy.ts`'s rule): an operator opens this page
 * because something needs deciding, and a job that is "picked_up" reads
 * as a database column, not as a rider on the road.
 */

export const DELIVERY_STATUS_LABELS: Record<DeliveryJobStatus, string> = {
  unassigned: "Waiting for a rider",
  offered: "Offered to a rider",
  accepted: "Accepted",
  at_pickup: "At the kitchen",
  picked_up: "On the way",
  at_drop: "At the door",
  delivered: "Delivered",
  failed: "Delivery failed",
  returned: "Returned to the kitchen",
  cancelled: "Cancelled",
};

function sentenceCase(raw: string): string {
  const spaced = raw.replace(/[_-]+/g, " ").trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : "";
}

/** A status the server may add later renders as readable words rather than a raw enum value. */
export function deliveryStatusLabel(status: string): string {
  return (DELIVERY_STATUS_LABELS as Record<string, string>)[status] ?? sentenceCase(status);
}

/** The `StatusPill` tones, spelled here because `lib/` may not import a component. */
export type DeliveryTone = "neutral" | "pine" | "gold" | "success" | "danger" | "solid";

const TONES: Record<DeliveryJobStatus, DeliveryTone> = {
  unassigned: "gold",
  offered: "gold",
  accepted: "pine",
  at_pickup: "pine",
  picked_up: "solid",
  at_drop: "solid",
  delivered: "success",
  failed: "danger",
  returned: "danger",
  cancelled: "neutral",
};

export function deliveryStatusTone(status: string): DeliveryTone {
  return (TONES as Record<string, DeliveryTone>)[status] ?? "neutral";
}

/**
 * The plain words for why a row is in "Needs a hand" — printed on the row
 * beside the fact that it needs one, so the reason is never carried by colour
 * alone.
 *
 * **Whether a row needs a hand is the server's answer** (`needsHand`,
 * round-2 contract S-5), not derived here: it is `unassigned`, `failed`, or
 * `at_drop` with the delivery code locked, and the last is a fact about the
 * code's attempts that the row does not carry. This only says *why*, from the
 * one thing the row does carry — its status:
 *
 * - `unassigned` — nobody holds it. With dispatch off it stays this way until
 *   an operator assigns it; with dispatch on it means no eligible rider yet.
 * - `failed` — the rider reached the door and could not hand it over. Reassign
 *   is refused from `failed`, so cancelling it or marking it delivered is the
 *   only way out.
 * - `at_drop` — the rider is at the door and the app has locked the delivery
 *   after too many wrong codes; marking it delivered is the way through.
 *
 * `offered` is deliberately never here: an offer lasts seconds and either
 * turns into `accepted` or falls back to `unassigned` by itself.
 */
export function needsHandReason(row: Pick<AdminDeliverySummary, "status">): string {
  switch (row.status) {
    case "unassigned":
      return "nobody holds it yet";
    case "failed":
      return "the rider couldn’t hand it over at the door";
    case "at_drop":
      return "the delivery code is locked after too many wrong tries";
    default:
      return "a person has to look at it";
  }
}

/**
 * A delivery the rider could not finish the last step of: it is still `at_drop`
 * and carries a failure reason, which only the delivery-code lockout writes
 * (five wrong codes). `failed` has its own status. Read from the reason the
 * server wrote rather than a mirrored attempt limit, so a change to the limit
 * cannot leave this screen quietly wrong.
 */
export function isCodeLocked(delivery: Pick<AdminDeliveryDetail, "status" | "failureReason">): boolean {
  return delivery.status === "at_drop" && Boolean(delivery.failureReason);
}

export interface DeliveryActions {
  reassign: boolean;
  cancel: boolean;
  override: boolean;
}

const REASSIGNABLE: readonly string[] = ["unassigned", "offered", "accepted", "at_pickup"];

/**
 * Which of the three operator actions a status offers — a mirror of the
 * refusals in `server/src/admin/riders/deliveries.service.ts` (`reassign`,
 * `cancel`, `overrideDeliver`). The server stays the authority and still
 * answers with its own sentence; this only stops the screen offering a
 * button that is certain to be refused.
 */
export function deliveryActionsFor(status: string): DeliveryActions {
  return {
    reassign: REASSIGNABLE.includes(status),
    cancel: status !== "delivered" && status !== "cancelled",
    override: status !== "delivered" && status !== "cancelled" && status !== "returned",
  };
}

/**
 * Whether "put it back in the queue" means anything: somebody holds the
 * delivery or an offer for it is out. An `unassigned` job is already there.
 * (`reassign` with no rider is the server's route for it.)
 */
export function canReturnToQueue(status: string): boolean {
  return status === "offered" || status === "accepted" || status === "at_pickup";
}
