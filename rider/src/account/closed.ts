/**
 * Is this rider's account closed?
 *
 * `deactivated` is the status an admin sets (`POST /admin/riders/:id/
 * deactivate`), which also stamps `exitedAt`. Either one means the same
 * thing to the app: no go-online control, no offers, a plain screen saying
 * so and pointing at support. Reading BOTH is deliberate — the status is
 * what the gate has always routed on, `exitedAt` is the durable fact the
 * gig-worker registry export is built from, and a rider in one and not the
 * other is a server inconsistency the app should still resolve toward
 * "closed" rather than toward letting somebody keep taking orders.
 *
 * `suspended` is NOT closed: it is a pause, with its own copy and a way
 * back.
 */
import type { RiderMe } from "@/api/types";

export function isAccountClosed(me: Pick<RiderMe, "status" | "exitedAt">): boolean {
  return me.status === "deactivated" || Boolean(me.exitedAt);
}
