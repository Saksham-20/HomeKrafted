/**
 * "Is this rider on duty?" as the SERVER means it, and so as the phone must.
 *
 * The server keeps a rider's position only for a rider who is **approved,
 * online and not asking to leave** (`RiderDutyService#recordLocation`: any
 * other batch is dropped and answered `accepted: 0`), and dispatch offers
 * work under the same three conditions (`DispatchService`: `status:
 * 'approved', isOnline: true, deletionRequestedAt: null`). Suspending a
 * rider or filing a deletion request also flips `isOnline` on the server —
 * but the phone must not depend on that: a read that says `suspended` while
 * `isOnline` is still `true` is a read that says this rider is not on duty,
 * and a phone that keeps a foreground service and its "You're online"
 * notification running for one is tracking somebody the server will not
 * keep a position for.
 *
 * `useDuty` is handed this, not `RiderMe.isOnline` alone, so what Home says
 * ("You're online", SOS, offers) and what the phone does (track, or not)
 * come from one answer. Pure, and it reads only the fields the server's own
 * rule reads: `deletionRequestedAt` is optional-nullable on the client (the
 * mapper may omit a null), and absent means no request.
 */
import type { RiderMe } from "@/api/types";

export type DutyFacts = Pick<RiderMe, "status" | "isOnline" | "deletionRequestedAt">;

export function isOnDuty(me: DutyFacts): boolean {
  return me.status === "approved" && me.isOnline && !me.deletionRequestedAt;
}
