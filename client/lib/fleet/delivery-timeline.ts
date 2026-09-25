import type { AdminDeliveryDetail, DeliveryProofStage } from "@/lib/types/rider-fleet";

/**
 * A delivery's story in the order it happened — the job's own steps, each
 * offer and its answer, and the moments a photo was taken.
 *
 * Built only from timestamps the server recorded. Two things it does not
 * pretend to know: a **cancelled / failed / returned** job has no timestamp
 * of its own, so its closing line is placed at `updatedAt` — true because
 * nothing edits a job in a terminal state afterwards, and the only such
 * line; and a photo is listed by *that it exists*, never by its address.
 */

export interface TimelineEvent {
  /** ISO timestamp the event is placed at. */
  at: string;
  label: string;
  /** A second line — a reason, a rider, until when an offer lasts. */
  note?: string;
  /**
   * The rider the label names, so a screen can turn their name into a link to
   * their record (`/admin/riders/:id`). The name is *in* `label` — this is
   * only what to link and where.
   */
  rider?: { id: string; name: string };
}

/**
 * Splits a label around the rider's name so the name can be drawn as a link
 * and the words either side stay text: `["Offered to ", ""]` for "Offered to
 * Riya". `null` when the name is not in the label (or is empty), so the caller
 * prints the label whole rather than lose a word.
 */
export function splitAtName(label: string, name: string): [before: string, after: string] | null {
  if (!name) return null;
  const at = label.indexOf(name);
  if (at === -1) return null;
  return [label.slice(0, at), label.slice(at + name.length)];
}

const PROOF_LABELS: Record<DeliveryProofStage, string> = {
  pickup_rider: "Pickup photo taken",
  pickup_chef: "Kitchen handover photo taken",
  drop: "Drop photo taken",
  failed_attempt: "Photo of the door taken",
};

export function proofLabel(stage: string): string {
  return (PROOF_LABELS as Record<string, string>)[stage] ?? "Photo taken";
}

type TimelineSource = Pick<
  AdminDeliveryDetail,
  | "status"
  | "createdAt"
  | "updatedAt"
  | "offeredAt"
  | "acceptedAt"
  | "arrivedPickupAt"
  | "pickedUpAt"
  | "arrivedDropAt"
  | "deliveredAt"
  | "cancelReason"
  | "failureReason"
  | "rider"
  | "offers"
  | "proofs"
>;

export function buildTimeline(delivery: TimelineSource): TimelineEvent[] {
  const events: TimelineEvent[] = [{ at: delivery.createdAt, label: "Delivery created" }];

  for (const offer of delivery.offers) {
    const rider = { id: offer.riderId, name: offer.riderName };
    events.push({ at: offer.offeredAt, label: `Offered to ${offer.riderName}`, rider });
    switch (offer.status) {
      case "declined":
        events.push({ at: offer.respondedAt ?? offer.offeredAt, label: `${offer.riderName} declined the offer`, rider });
        break;
      case "expired":
        // The dispatcher stamps `respondedAt` when it expires an offer; the
        // deadline is the honest fallback if it did not.
        events.push({ at: offer.respondedAt ?? offer.expiresAt, label: `The offer to ${offer.riderName} ran out`, rider });
        break;
      case "withdrawn":
        events.push({
          at: offer.respondedAt ?? offer.offeredAt,
          label: `The offer to ${offer.riderName} was withdrawn`,
          note: "An operator reassigned or cancelled the delivery.",
          rider,
        });
        break;
      default:
        // `accepted` is the job's own `acceptedAt` below; `offered` is still
        // waiting, which is a state and not an event.
        break;
    }
  }

  const step = (at: string | undefined, label: string, note?: string, rider?: TimelineEvent["rider"]) => {
    if (at) events.push(rider ? { at, label, note, rider } : { at, label, note });
  };
  step(
    delivery.acceptedAt,
    delivery.rider ? `Accepted by ${delivery.rider.name}` : "Accepted",
    undefined,
    delivery.rider ? { id: delivery.rider.id, name: delivery.rider.name } : undefined,
  );
  step(delivery.arrivedPickupAt, "Arrived at the kitchen");
  step(delivery.pickedUpAt, "Parcel picked up");
  step(delivery.arrivedDropAt, "Arrived at the drop");
  step(delivery.deliveredAt, "Delivered");

  for (const proof of delivery.proofs) {
    events.push({ at: proof.takenAt, label: proofLabel(proof.stage) });
  }

  if (delivery.status === "cancelled") {
    events.push({ at: delivery.updatedAt, label: "Cancelled", note: delivery.cancelReason });
  } else if (delivery.status === "failed") {
    events.push({ at: delivery.updatedAt, label: "Delivery failed", note: delivery.failureReason });
  } else if (delivery.status === "returned") {
    events.push({ at: delivery.updatedAt, label: "Returned to the kitchen" });
  }

  // Array.prototype.sort is stable, so events with the same instant keep the
  // order they were pushed in. An unparseable time sorts last, not first.
  return events.sort((a, b) => {
    const left = Date.parse(a.at);
    const right = Date.parse(b.at);
    if (Number.isNaN(left) && Number.isNaN(right)) return 0;
    if (Number.isNaN(left)) return 1;
    if (Number.isNaN(right)) return -1;
    return left - right;
  });
}
