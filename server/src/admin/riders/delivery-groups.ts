import { DeliveryJobStatus, Prisma } from '@prisma/client';
import { isOtpLocked, MAX_OTP_ATTEMPTS } from '../../rider/otp-lock';

/**
 * How `/admin/deliveries` sorts its work into four tabs (R4 round 2).
 *
 * **The groups are a partition: every job is in exactly one.** Tabs whose
 * counts overlap add up to more than the list holds, and a job that falls
 * in none is unreachable from the screen — which is why `returned` is here
 * and why a code-locked job appears under "needs a hand" only:
 *
 * - `needs_hand` — a person has to do something: `unassigned` (no rider
 *   yet), `failed`, or `at_drop` with the delivery code **locked** (5 wrong
 *   guesses; the rider cannot finish it and an admin's override is the only
 *   way through — `otp-lock.ts`).
 * - `active` — moving without help: `offered`, `accepted`, `at_pickup`,
 *   `picked_up`, and `at_drop` while the code is still open.
 * - `delivered`.
 * - `cancelled` — ended without a delivery: `cancelled`, and `returned`
 *   (the parcel went back to the kitchen).
 *
 * Both the row flag and the list filter read `otp-lock.ts`'s threshold, so
 * "needs a hand" cannot mean one thing on a row and another in the tab.
 */
export const DELIVERY_GROUPS = ['needs_hand', 'active', 'delivered', 'cancelled'] as const;
export type DeliveryGroup = (typeof DELIVERY_GROUPS)[number];

const NEEDS_HAND_STATUSES: DeliveryJobStatus[] = ['unassigned', 'failed'];
const ACTIVE_STATUSES: DeliveryJobStatus[] = ['offered', 'accepted', 'at_pickup', 'picked_up'];
const ENDED_WITHOUT_DELIVERY: DeliveryJobStatus[] = ['cancelled', 'returned'];

/** Whether a job is asking for a person. Pure. */
export function jobNeedsHand(job: { status: DeliveryJobStatus; otpAttempts: number }): boolean {
  return NEEDS_HAND_STATUSES.includes(job.status) || (job.status === 'at_drop' && isOtpLocked(job.otpAttempts));
}

/** The `where` for a tab — the same partition, as a query. */
export function deliveryGroupWhere(group: DeliveryGroup): Prisma.DeliveryJobWhereInput {
  switch (group) {
    case 'needs_hand':
      return {
        OR: [{ status: { in: NEEDS_HAND_STATUSES } }, { status: 'at_drop', otpAttempts: { gte: MAX_OTP_ATTEMPTS } }],
      };
    case 'active':
      return {
        OR: [{ status: { in: ACTIVE_STATUSES } }, { status: 'at_drop', otpAttempts: { lt: MAX_OTP_ATTEMPTS } }],
      };
    case 'delivered':
      return { status: 'delivered' };
    case 'cancelled':
      return { status: { in: ENDED_WITHOUT_DELIVERY } };
  }
}

export interface DeliverySummary {
  needsHand: number;
  active: number;
  delivered: number;
  cancelled: number;
}

/**
 * The four counts from a per-status tally plus how many `at_drop` jobs are
 * code-locked (the one fact a status tally cannot carry). Pure.
 */
export function summariseDeliveries(
  countByStatus: Partial<Record<DeliveryJobStatus, number>>,
  lockedAtDrop: number,
): DeliverySummary {
  const count = (statuses: DeliveryJobStatus[]) => statuses.reduce((sum, status) => sum + (countByStatus[status] ?? 0), 0);
  const atDrop = countByStatus.at_drop ?? 0;
  return {
    needsHand: count(NEEDS_HAND_STATUSES) + lockedAtDrop,
    active: count(ACTIVE_STATUSES) + (atDrop - lockedAtDrop),
    delivered: count(['delivered']),
    cancelled: count(ENDED_WITHOUT_DELIVERY),
  };
}
