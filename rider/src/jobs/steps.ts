/**
 * The job stepper's one rule: `job.status` plus what's been photographed
 * so far decides exactly one primary action — never two competing calls
 * to action on screen at once (docs/RIDER-APP.md §5: "one primary action
 * per screen"). `app/(app)/job/[id].tsx` renders whatever this returns and
 * nothing else as the big button; "Navigate" and "Call" are utilities
 * beside it, not alternatives to it.
 *
 * Proof-then-confirm is two taps at `at_pickup` and `at_drop` (a photo,
 * then the status-changing call) but the *server* status doesn't move
 * between them — so `hasPickupProof`/`hasDropProof` are local booleans
 * the screen tracks itself (an upload that succeeded this session, or a
 * proof already present on `ActiveDeliveryJob.proofs` on load), not a
 * fifth job status.
 */
import type { DeliveryJobStatus } from "@/api/types";

export type PrimaryAction =
  | "arrive_pickup"
  | "pickup_photo"
  | "confirm_picked_up"
  | "arrive_drop"
  | "drop_photo"
  | "deliver"
  | "none";

export interface JobProgress {
  hasPickupProof: boolean;
  hasDropProof: boolean;
}

/**
 * `status` is read as `DeliveryJobStatus | string` on purpose: the R2
 * contract is not live yet (see `src/api/types.ts`'s R2 block), so an
 * unrecognised value from a server that has since added a status must
 * fall through to `"none"` rather than throwing mid-delivery.
 */
export function primaryActionFor(status: DeliveryJobStatus | (string & {}), progress: JobProgress): PrimaryAction {
  switch (status) {
    case "accepted":
      return "arrive_pickup";
    case "at_pickup":
      return progress.hasPickupProof ? "confirm_picked_up" : "pickup_photo";
    case "picked_up":
      return "arrive_drop";
    case "at_drop":
      return progress.hasDropProof ? "deliver" : "drop_photo";
    default:
      // unassigned, offered (shouldn't reach this screen), delivered,
      // failed, returned, cancelled — every terminal or pre-assignment
      // state has nothing left for the rider to do here.
      return "none";
  }
}
