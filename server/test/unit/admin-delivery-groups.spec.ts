import { DeliveryJobStatus, Prisma } from '@prisma/client';
import {
  DELIVERY_GROUPS,
  DeliveryGroup,
  deliveryGroupWhere,
  jobNeedsHand,
  summariseDeliveries,
} from '../../src/admin/riders/delivery-groups';
import { MAX_OTP_ATTEMPTS } from '../../src/rider/otp-lock';

/**
 * `/admin/deliveries` sorts jobs into four tabs. Two things can go quietly
 * wrong and neither shows in a single request: a job that sits in two tabs
 * (the counts add up to more than the list holds) or in none (unreachable
 * from the screen), and a row flag that says "needs a hand" while its tab
 * says otherwise. So the partition is checked by evaluating the very
 * `where` the list sends against every combination that could exist.
 */

const ALL_STATUSES = Object.values(DeliveryJobStatus);

/** Just enough of Prisma's `where` to evaluate the shapes `deliveryGroupWhere` builds: `OR`, `status` (equals or `in`), `otpAttempts` (`gte`/`lt`). */
function matches(where: Prisma.DeliveryJobWhereInput, job: { status: DeliveryJobStatus; otpAttempts: number }): boolean {
  if (where.OR) return (where.OR as Prisma.DeliveryJobWhereInput[]).some((clause) => matches(clause, job));

  if (where.status !== undefined) {
    const status = where.status as DeliveryJobStatus | { in: DeliveryJobStatus[] };
    const ok = typeof status === 'string' ? job.status === status : status.in.includes(job.status);
    if (!ok) return false;
  }
  if (where.otpAttempts !== undefined) {
    const attempts = where.otpAttempts as { gte?: number; lt?: number };
    if (attempts.gte !== undefined && !(job.otpAttempts >= attempts.gte)) return false;
    if (attempts.lt !== undefined && !(job.otpAttempts < attempts.lt)) return false;
  }
  return true;
}

const combinations = ALL_STATUSES.flatMap((status) =>
  [0, MAX_OTP_ATTEMPTS - 1, MAX_OTP_ATTEMPTS, MAX_OTP_ATTEMPTS + 3].map((otpAttempts) => ({ status, otpAttempts })),
);

describe('jobNeedsHand — a row asks for a person', () => {
  it.each([
    ['unassigned', 0],
    ['failed', 0],
  ] as const)('%s needs a hand (%i wrong codes)', (status, otpAttempts) => {
    expect(jobNeedsHand({ status, otpAttempts })).toBe(true);
  });

  it.each(['offered', 'accepted', 'at_pickup', 'picked_up', 'delivered', 'cancelled', 'returned'] as const)(
    '%s does not, even after five wrong codes (only a job at the door can be code-locked)',
    (status) => {
      expect(jobNeedsHand({ status, otpAttempts: MAX_OTP_ATTEMPTS })).toBe(false);
    },
  );

  it('a job at the drop needs a hand exactly when the delivery code is locked: 4 wrong guesses no, 5 yes', () => {
    expect(jobNeedsHand({ status: 'at_drop', otpAttempts: 0 })).toBe(false);
    expect(jobNeedsHand({ status: 'at_drop', otpAttempts: 4 })).toBe(false);
    expect(jobNeedsHand({ status: 'at_drop', otpAttempts: 5 })).toBe(true);
    expect(jobNeedsHand({ status: 'at_drop', otpAttempts: 6 })).toBe(true);
  });
});

describe('deliveryGroupWhere — the four tabs are a partition', () => {
  it('every status, with the code open and locked, is in exactly one tab', () => {
    for (const job of combinations) {
      const inGroups = DELIVERY_GROUPS.filter((group) => matches(deliveryGroupWhere(group), job));
      expect({ job, inGroups: inGroups.length }).toEqual({ job, inGroups: 1 });
    }
  });

  it('the "needs a hand" tab holds exactly the rows `jobNeedsHand` flags — a row and its tab cannot disagree', () => {
    for (const job of combinations) {
      expect({ job, inTab: matches(deliveryGroupWhere('needs_hand'), job) }).toEqual({ job, inTab: jobNeedsHand(job) });
    }
  });

  it.each<[DeliveryGroup, DeliveryJobStatus[]]>([
    ['delivered', ['delivered']],
    // `returned` (the parcel went back to the kitchen) ended without a delivery, so it lives with the cancelled ones rather than in no tab at all.
    ['cancelled', ['cancelled', 'returned']],
  ])('the %s tab is those statuses whatever the code counter says', (group, statuses) => {
    for (const status of ALL_STATUSES) {
      expect(matches(deliveryGroupWhere(group), { status, otpAttempts: MAX_OTP_ATTEMPTS })).toBe(statuses.includes(status));
    }
  });

  it('a code-locked job at the drop is under "needs a hand" and NOT under "active"', () => {
    const locked = { status: 'at_drop' as const, otpAttempts: 5 };
    expect(matches(deliveryGroupWhere('needs_hand'), locked)).toBe(true);
    expect(matches(deliveryGroupWhere('active'), locked)).toBe(false);
  });
});

describe('summariseDeliveries — the four counts from a per-status tally', () => {
  // 2+1+3+1+2+4+5+1+2+3 = 24 jobs in all.
  const tally = { unassigned: 2, offered: 1, accepted: 3, at_pickup: 1, picked_up: 2, at_drop: 4, delivered: 5, failed: 1, returned: 2, cancelled: 3 };

  it('needs a hand = unassigned 2 + failed 1 + the 1 code-locked = 4; active = offered 1 + accepted 3 + at_pickup 1 + picked_up 2 + the 3 unlocked at the drop = 10; delivered 5; cancelled = cancelled 3 + returned 2 = 5', () => {
    expect(summariseDeliveries(tally, 1)).toEqual({ needsHand: 4, active: 10, delivered: 5, cancelled: 5 });
  });

  it('adds up to every job, so the tabs never disagree with the list (4 + 10 + 5 + 5 = 24)', () => {
    const summary = summariseDeliveries(tally, 1);
    expect(summary.needsHand + summary.active + summary.delivered + summary.cancelled).toBe(24);
  });

  it('an empty table is four zeros, not undefined', () => {
    expect(summariseDeliveries({}, 0)).toEqual({ needsHand: 0, active: 0, delivered: 0, cancelled: 0 });
  });
});
