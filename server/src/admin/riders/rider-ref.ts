/**
 * Who a row on a finance screen belongs to (R4 round 2).
 *
 * A deposit or a payout used to carry only `riderId`, so the finance queue
 * showed an opaque id and an admin had to open a second screen to learn
 * whose ₹500 they were verifying. This is the one place that decides what
 * "who" means, so the two queues cannot drift.
 *
 * `fullName` is the name on the rider's application; the account's own name
 * stands in for a rider who has not typed one (never for a person who has),
 * and it is `null` — not an empty string — when there is neither. `phone`
 * is the account's phone, which is what the sign-in and every admin call to
 * a rider uses. Both keys are always present so a screen branches on a
 * `null`, not on a missing key.
 *
 * Nothing sensitive: no address, no bank line, no KYC field. A finance
 * admin needs a name and a number to phone; the rider detail screen (and
 * its audited reveals) is where anything more lives.
 */
export const RIDER_REF_SELECT = {
  id: true,
  fullName: true,
  user: { select: { name: true, phone: true } },
} as const;

export interface RiderRefRow {
  id: string;
  fullName: string | null;
  user: { name: string; phone: string | null };
}

export interface RiderRef {
  id: string;
  fullName: string | null;
  phone: string | null;
}

export function mapRiderRef(rider: RiderRefRow): RiderRef {
  const applicationName = rider.fullName?.trim();
  const accountName = rider.user.name?.trim();
  return {
    id: rider.id,
    fullName: applicationName || accountName || null,
    phone: rider.user.phone ?? null,
  };
}
