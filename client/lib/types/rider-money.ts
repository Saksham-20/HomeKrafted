/**
 * Rider deposits and rider payouts — the two `finance` queues R3 added
 * (`/admin/rider-deposits`, `/admin/rider-payouts`).
 *
 * **Every amount is a JS number in rupees.** The server stores
 * `Decimal(12,2)` and its mappers answer `Number(decimal)`
 * (`server/src/admin/riders/deposits.service.ts#mapDeposit`,
 * `payouts.service.ts#mapPayout`), so a figure here carries at most two
 * decimal places. Nothing on the client does arithmetic on these beyond
 * converting to whole paise for a sum or a display — see
 * `lib/admin-rider-money/money.ts`.
 *
 * Mirrors the two mappers field for field, including which fields are
 * optional: the server writes `undefined` for a null column, so an absent
 * key on the wire means "not set", never zero.
 *
 * **What is not here, because the mappers do not send it:** who made a
 * decision, and a payout's rejection reason (it is written into the rider's
 * cash entry and message, not onto the row).
 *
 * **Round 2 (contract S-3) added the rider** to every deposit and payout row
 * — name and phone, so a row says who it is about — and the rider's current
 * cash balance to every deposit, so the admin verifying a UTR can see what
 * that rider owes. All additive, so each is optional here: a server older
 * than round 2 omits them and the row falls back to the end of the id.
 */

export type RiderDepositStatus = "pending" | "verified" | "rejected";
export type RiderPayoutStatus = "pending" | "paid" | "rejected";

/** `all` is the list filter that is not a status: every row, newest first (S-3). */
export type RiderDepositFilter = RiderDepositStatus | "all";
export type RiderPayoutFilter = RiderPayoutStatus | "all";

/**
 * Who a row is about. `fullName` and `phone` are what the server has on the
 * rider's record, which a rider mid-application may not have filled in —
 * so both are treated as possibly blank.
 */
export interface AdminRiderRef {
  id: string;
  fullName?: string | null;
  phone?: string | null;
}

export interface AdminRiderDeposit {
  id: string;
  riderId: string;
  rider?: AdminRiderRef;
  /**
   * The rider's cash balance **now**, in rupees (`SUM` of ledger rows;
   * positive = they owe Homekrafted, negative = they are in credit). Not the
   * balance when the deposit was submitted.
   */
  riderCashBalance?: number;
  /** Rupees, at most two decimals. */
  amount: number;
  /** The 12-digit UPI reference the rider typed — what an admin matches against the bank statement. */
  utr: string;
  status: RiderDepositStatus;
  /** The rejection reason, when rejected. Sent to the rider word for word. */
  note?: string;
  decidedAt?: string;
  createdAt: string;
}

/** Rows per status, counted on the server and unaffected by the filter — the chips print these. */
export interface RiderDepositSummary {
  pending: number;
  verified: number;
  rejected: number;
}

export interface AdminRiderDepositPage {
  items: AdminRiderDeposit[];
  page: number;
  pageSize: number;
  /** Rows matching the requested filter, across every page. */
  total: number;
  summary?: RiderDepositSummary;
}

export interface AdminRiderPayout {
  id: string;
  riderId: string;
  rider?: AdminRiderRef;
  /**
   * `YYYY-MM-DD` — the UTC calendar date of the stored instant
   * (`toISOString().slice(0, 10)`). The generate panel stores a period as
   * `<from>T00:00:00.000Z` and `<to>T23:59:59.999Z`, so this is exactly the
   * day the operator typed; the *deliveries* a period covers are those days
   * read in IST (`server/src/rider/earnings-range.ts`).
   */
  periodStart: string;
  periodEnd: string;
  /** Gross: the sum of `totalPay` over the rider's jobs delivered in the period. */
  earnings: number;
  /** Cash the rider owed, taken out of this payout. */
  cashDeducted: number;
  adjustments: number;
  /** What is left to transfer. Can be exactly zero. */
  net: number;
  status: RiderPayoutStatus;
  /** The bank / UPI transfer reference an admin recorded when paying. */
  reference?: string;
  paidAt?: string;
  createdAt: string;
}

/** Rows per status, counted on the server and unaffected by the filter. */
export interface RiderPayoutSummary {
  pending: number;
  paid: number;
  rejected: number;
}

export interface AdminRiderPayoutPage {
  items: AdminRiderPayout[];
  page: number;
  pageSize: number;
  total: number;
  summary?: RiderPayoutSummary;
}

/**
 * The body of `POST /admin/rider-payouts/generate`. Both are ISO-8601
 * instants, and the server reads them as **whole IST days** (S-4): the panel
 * sends `<from>T00:00:00.000Z` and `<to>T23:59:59.999Z`, whose dates name
 * the days, and that payload has not changed.
 */
export interface GenerateRiderPayoutsInput {
  periodStart: string;
  periodEnd: string;
}

/** Why the server did not cut a payout for a rider it would otherwise have considered (S-4). */
export type SkippedPayoutReason = "already_generated" | "overlaps_existing";

export interface SkippedPayoutRider {
  riderId: string;
  riderName: string;
  reason: SkippedPayoutReason;
}

/**
 * `POST /admin/rider-payouts/generate` answers 201 with the payouts it
 * **created** and, separately, every rider it skipped and why. A rider who
 * earned nothing in the period is in neither list: there is no payout to
 * write and nothing to explain.
 */
export interface GenerateRiderPayoutsResult {
  items: AdminRiderPayout[];
  skipped: SkippedPayoutRider[];
}

/**
 * A payout's period as the list reports it — enough to test two periods for
 * overlap. `status` is there because the server counts only **pending and
 * paid** payouts as overlapping (a rejected one frees the money it covered),
 * though it still blocks the exact same period by the unique key.
 */
export interface RiderPayoutPeriod {
  periodStart: string;
  periodEnd: string;
  status?: RiderPayoutStatus;
}
