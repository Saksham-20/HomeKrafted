import type {
  AdminRiderDeposit,
  AdminRiderPayout,
  AdminRiderRef,
  GenerateRiderPayoutsResult,
  RiderDepositFilter,
  RiderPayoutFilter,
  SkippedPayoutReason,
  SkippedPayoutRider,
} from "@/lib/types/rider-money";
import { formatDay, formatPeriod } from "./dates";
import { formatPaise, formatRupees, isZeroAmount, sumPaise } from "./money";
import type { PeriodCheck } from "./period";

/**
 * The words on the rider deposit and payout screens, and the small pure
 * decisions behind them (which filter opens first, what a count reads,
 * which failures mean "reload").
 *
 * **Plain copy, on purpose** (`lib/kitchen-copy.ts`): an operator is here
 * because money is waiting on a decision. **Every confirmation sentence
 * says what the button does and what it does not** — a settlement here
 * *records* a transfer that happened elsewhere, it never performs one
 * (CLAUDE.md "Trust & money loops": there is no payout provider).
 */

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------

/**
 * **There is an "All" chip since round 2 (contract S-3)**: `?status=all` is a
 * real filter value on both list endpoints, paged by the server like any
 * other, so it has an honest page count. The default is still `pending` — the
 * one with work in it — and the server's default has not moved.
 */
export const DEPOSIT_FILTERS: ReadonlyArray<{ value: RiderDepositFilter; label: string }> = [
  { value: "pending", label: "Pending" },
  { value: "verified", label: "Verified" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

export const PAYOUT_FILTERS: ReadonlyArray<{ value: RiderPayoutFilter; label: string }> = [
  { value: "pending", label: "Pending" },
  { value: "paid", label: "Paid" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

/** The filter with work in it (portal-kit rule): the queue opens on it. */
export const DEFAULT_DEPOSIT_FILTER: RiderDepositFilter = "pending";
export const DEFAULT_PAYOUT_FILTER: RiderPayoutFilter = "pending";

export interface CountedOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

/**
 * Filter options with the server's counts on them.
 *
 * `counts` is the server's own `summary` (rows counted on the server and
 * unaffected by the filter — S-3), never tallied from the rows in hand. The
 * active filter's count is overridden by the total on the page that is
 * actually on screen, which is the freshest number there is; if the server
 * sent no summary, only that one is shown rather than a guess for the rest.
 */
export function withCounts<T extends string>(
  filters: ReadonlyArray<{ value: T; label: string }>,
  counts: Partial<Record<T, number>> | null | undefined,
  active: T,
  activeTotal: number | undefined,
): CountedOption<T>[] {
  return filters.map((filter) => {
    const fromCounts = counts?.[filter.value];
    const count = filter.value === active && activeTotal !== undefined ? activeTotal : fromCounts;
    return count === undefined ? { ...filter } : { ...filter, count };
  });
}

/**
 * The chips' counts from a list's `summary`, with the **All** chip's count
 * added: the sum of the three per-status counts the server gave, which is
 * exactly what `status=all` pages through. `null` when there was no summary,
 * so the chips print no numbers rather than zeros.
 */
export function summaryCounts<S extends string>(
  summary: Record<S, number> | undefined,
): (Record<S, number> & { all: number }) | null {
  if (!summary) return null;
  const all = (Object.values(summary) as number[]).reduce((sum, count) => sum + count, 0);
  return { ...summary, all };
}

/** Number of pages for a server total, never below one. */
export function lastPageOf(total: number, pageSize: number): number {
  return pageSize > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 1;
}

// ---------------------------------------------------------------------------
// Rider identity
// ---------------------------------------------------------------------------

/**
 * The last eight characters of a rider's id — what tells two riders with the
 * same name apart, and what an admin can read out to a colleague. It is the
 * **end** of the id, not the start: ids are `cuid`s whose leading characters
 * are a timestamp shared by everything created the same day.
 */
export function shortRiderId(riderId: string): string {
  return riderId.length <= 8 ? riderId : riderId.slice(-8);
}

/**
 * The name a row leads with: the rider's name if the server sent one, else
 * their phone number, else `undefined` (a server older than round 2, or a
 * rider with neither) — and the row then leads with the end of the id alone.
 * Trimmed, because a whitespace name would render as a link with no words.
 */
export function riderRefName(rider: AdminRiderRef | null | undefined): string | undefined {
  return rider?.fullName?.trim() || rider?.phone?.trim() || undefined;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

function statusOf(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === "number" ? status : undefined;
  }
  return undefined;
}

function messageOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === "string" && message ? message : undefined;
  }
  return undefined;
}

/** A 403: the account does not hold the section. A state of the product, not an error to shout about. */
export function isForbiddenError(error: unknown): boolean {
  return statusOf(error) === 403;
}

/**
 * The row someone acted on is not what this screen thought it was — already
 * decided by another admin (409), or gone (404). The right response is to
 * say so and re-read the list, not to leave a stale row with a dead button.
 */
export function isStaleRowError(error: unknown): boolean {
  const status = statusOf(error);
  return status === 404 || status === 409;
}

/**
 * The sentence for a refused or failed write.
 *
 * A refusal the server worded (400/403/404/409) is shown **verbatim** — it
 * is the whole of what says what to do next (M36). A failure where we
 * cannot know whether the write landed (no response at all, or a 5xx)
 * says exactly that, and says whether pressing the button again is safe:
 * for a keyed operation it is (the same request is never applied twice);
 * for the reject routes, which are not keyed, the guarded update makes a
 * second attempt a 409, so the honest advice is to look first.
 */
export function failureSentence(error: unknown, retryIsSafe: boolean): string {
  const status = statusOf(error);
  const message = messageOf(error);
  if (status === undefined) return message ?? "That did not go through.";
  if (status === 0 || status >= 500) {
    const what = message ?? "The server could not be reached.";
    const advice = retryIsSafe
      ? "Trying again is safe: the same request is never applied twice."
      : "Reload the list to check before trying again.";
    return `${what} We can’t tell whether this was recorded. ${advice}`;
  }
  return message ?? "The server refused that.";
}

// ---------------------------------------------------------------------------
// Deposits
// ---------------------------------------------------------------------------

export const UTR_CHECK_NOTE =
  "Match each UTR against the company UPI account statement before you verify it.";

export const MOCK_MODE_NOTE =
  "Rider deposits and payouts only exist on the live API. Mock mode has no rider records, so there is nothing to show here.";

export const FORBIDDEN_NOTE =
  "Your admin account doesn’t include the Wallet & payouts section, which this screen belongs to. An admin who can grant access can add it.";

/**
 * Printed **before** the Verify button. It has to say the amount, what
 * happens to the rider's balance, that the UTR should already have been
 * checked, and that this screen cannot take it back.
 */
export function verifyDepositSentence(amount: number): string {
  return `Verifying records ${formatRupees(amount)} as received against this rider’s cash balance: it comes off what they owe. Check the 12-digit UTR against the company UPI statement first. This can’t be undone from this screen — a mistake has to be corrected as a cash adjustment on the rider’s record.`;
}

/** Printed **before** the Reject button. */
export function rejectDepositSentence(amount: number): string {
  return `Rejecting records nothing against this rider’s cash balance, so the ${formatRupees(amount)} stays owed. The rider is sent your reason word for word. This can’t be undone from this screen.`;
}

export function depositVerifiedOutcome(deposit: Pick<AdminRiderDeposit, "amount" | "utr">): string {
  return `Verified ${formatRupees(deposit.amount)} (UTR ${deposit.utr}). It has been taken off this rider’s cash balance.`;
}

export function depositRejectedOutcome(deposit: Pick<AdminRiderDeposit, "amount" | "utr">): string {
  return `Rejected ${formatRupees(deposit.amount)} (UTR ${deposit.utr}). It is recorded with your reason and the balance is unchanged.`;
}

export function depositsEmpty(filter: RiderDepositFilter): { title: string; body: string } {
  switch (filter) {
    case "all":
      return { title: "No deposits yet.", body: "A deposit appears here as soon as a rider enters a UTR." };
    case "pending":
      return {
        title: "Nothing waiting.",
        body: "Every deposit a rider has submitted has been verified or rejected. A new one lands here as soon as a rider enters a UTR.",
      };
    case "verified":
      return { title: "No verified deposits yet.", body: "A deposit appears here once you verify it." };
    case "rejected":
      return { title: "No rejected deposits.", body: "A deposit appears here, with your reason, once you reject it." };
  }
}

/** The one-line "when" under a row: submitted, and how it was decided. */
export function depositTimeline(
  deposit: Pick<AdminRiderDeposit, "status" | "createdAt" | "decidedAt">,
  formatDateTime: (iso: string) => string,
): string {
  const submitted = `Submitted ${formatDateTime(deposit.createdAt)}`;
  if (deposit.status === "pending" || !deposit.decidedAt) return submitted;
  const verb = deposit.status === "verified" ? "Verified" : "Rejected";
  return `${submitted} · ${verb} ${formatDateTime(deposit.decidedAt)}`;
}

// ---------------------------------------------------------------------------
// Payouts
// ---------------------------------------------------------------------------

export const REASON_MIN = 3;
export const REASON_MAX = 500;
/** `PayPayoutDto.reference` is `@MaxLength(200)`. */
export const REFERENCE_MAX = 200;

/** Whether a rejection reason is long enough to send a rider, and short enough for `ReasonDto` (`@MaxLength(500)`). */
export function isUsableReason(reason: string): boolean {
  const trimmed = reason.trim();
  return trimmed.length >= REASON_MIN && trimmed.length <= REASON_MAX;
}

/**
 * Whether a payout may be recorded as paid with this reference.
 *
 * A real transfer needs a real reference — it is the only link between the
 * row and the bank, and the brief for this screen makes it required. The
 * exception is a payout whose **net is exactly zero**: the whole amount was
 * set against cash the rider owed, no transfer exists, and there is no
 * reference to give. `generate` really does produce these (a rider whose
 * cash debt exceeds a week's earnings), and recording it is the only way
 * out of `pending` — rejecting would put the cash debt back and never frees
 * the period — so it is allowed without one.
 */
export function canRecordPayout(net: number, reference: string): boolean {
  if (isZeroAmount(net)) return true;
  const trimmed = reference.trim();
  return trimmed.length > 0 && trimmed.length <= REFERENCE_MAX;
}

/** Printed **before** the "record as paid" button. */
export function payPayoutSentence(net: number): string {
  if (isZeroAmount(net)) {
    return "Nothing is left to transfer: the whole payout was set against cash this rider owed. Recording it closes it. This can’t be undone from this screen.";
  }
  return `Recording this payout notes that ${formatRupees(net)} was sent to the rider outside the app. It does not send any money. Pay the bank account or UPI ID on the rider’s record first, then enter the transfer’s reference. This can’t be undone from this screen.`;
}

/** Printed **before** the "reject payout" button. */
export function rejectPayoutSentence(cashDeducted: number): string {
  const restored = isZeroAmount(cashDeducted)
    ? "No cash was taken out of it, so the rider’s cash balance is unchanged."
    : `The ${formatRupees(cashDeducted)} taken out of it for cash owed goes back on the rider’s cash balance.`;
  return `Rejecting closes this payout and sends the rider your reason word for word. ${restored} It does not free that exact period: Generate skips a rider who already has a payout for exactly those dates, rejected ones included. This can’t be undone from this screen.`;
}

export function payoutPaidOutcome(payout: Pick<AdminRiderPayout, "net" | "reference">): string {
  const ref = payout.reference ? ` (reference ${payout.reference})` : "";
  return `Recorded ${formatRupees(payout.net)} as paid${ref}. This screen sent nothing — the transfer was made outside the app.`;
}

export function payoutRejectedOutcome(payout: Pick<AdminRiderPayout, "cashDeducted">): string {
  return isZeroAmount(payout.cashDeducted)
    ? "Payout rejected. It is recorded with your reason."
    : `Payout rejected. ${formatRupees(payout.cashDeducted)} was put back on the rider’s cash balance.`;
}

export function payoutsEmpty(filter: RiderPayoutFilter): { title: string; body: string } {
  switch (filter) {
    case "all":
      return { title: "No payouts yet.", body: "Generate the first period above once it has ended." };
    case "pending":
      return {
        title: "Nothing waiting.",
        body: "Every payout has been paid or rejected. Generate the next period above once it has ended.",
      };
    case "paid":
      return { title: "No paid payouts yet.", body: "A payout appears here once you record it as paid." };
    case "rejected":
      return { title: "No rejected payouts.", body: "A payout appears here once you reject it." };
  }
}

/** "Earned, cash deducted, to transfer" as the row's breakdown; adjustments only when there are some. */
export function payoutBreakdown(
  payout: Pick<AdminRiderPayout, "earnings" | "cashDeducted" | "adjustments" | "net">,
): Array<{ label: string; value: string }> {
  const rows = [
    { label: "Earned", value: formatRupees(payout.earnings) },
    { label: "Cash deducted", value: formatRupees(payout.cashDeducted) },
  ];
  if (!isZeroAmount(payout.adjustments)) {
    rows.push({ label: "Adjustments", value: formatRupees(payout.adjustments) });
  }
  rows.push({ label: "To transfer", value: formatRupees(payout.net) });
  return rows;
}

// ---------------------------------------------------------------------------
// Generating payouts
// ---------------------------------------------------------------------------

/** What the panel learned before the run — what was found, or that nothing could be. */
export interface PeriodLook {
  /** `null` when earlier payouts could not be read at all. */
  check: PeriodCheck | null;
  /** False when more payouts exist than the look could read. */
  checkedEverything: boolean;
}

/**
 * Printed **before** the Generate button.
 *
 * **There is no dry run.** `POST /admin/rider-payouts/generate` writes the
 * payouts as it computes them, so nothing is quoted about how many riders
 * or how much money *before* pressing it — a number here would be a guess
 * made up on the client. What is stated is the rule the server applies
 * (read from `payouts.service.ts#generate` and contract S-4) and what the
 * panel could learn in advance from the list: whether payouts already exist
 * for this exact period. The figures come afterwards, from what the endpoint
 * returns (`generateOutcome`), and so does the list of who was skipped.
 *
 * **"Every rider who delivered", not "every approved rider" (R4 round 4).** The
 * server reads riders who are `approved`, `suspended` or `deactivated`
 * (`RIDDEN_STATUSES` in `payouts.service.ts`): a payout is settled for the days
 * a rider worked, so one suspended on the 19th or deactivated after the week
 * closed still earned what their delivered jobs say and still owes the cash on
 * their ledger. An applicant, a rider under review or a rejected one never held
 * a job, so cannot have earned anything and is not read. The sentence used to
 * say "approved" and was true of fewer riders than the run pays.
 *
 * **The days are IST days.** "Whole days in India time — midnight to
 * midnight IST", the same days a rider's own Earnings screen counts.
 *
 * **It never says this screen is the guard.** An overlap the panel could see
 * stops the run earlier (`overlapSentence`); what it could not see — a look
 * that failed, a look that read only the newest 100 — is said here, together
 * with the fact that the server checks every rider again and lists anyone it
 * skips.
 */
export function generateConfirmSentence(from: string, to: string, look: PeriodLook): string {
  const parts = [
    `This creates a pending payout for every rider who delivered something between ${formatDay(from)} and ${formatDay(to)}, both days included, counted as whole days in India time (midnight to midnight IST). That includes a rider who has since been suspended or deactivated: a payout is for the days a rider worked, not for their status today.`,
    "Cash a rider owes is taken out of their payout according to their settlement setting.",
    "A rider who earned nothing in the period gets no payout and is not listed. A rider who already has a payout for exactly this period, or a pending or paid one that overlaps it, is skipped — the server names each skipped rider and the reason afterwards.",
    "Nothing is sent to anyone — each payout is paid or rejected separately afterwards.",
  ];
  if (look.check === null) {
    parts.push(
      "Earlier payouts couldn’t be read, so this period wasn’t checked for an overlap here. The server checks every rider again.",
    );
  } else {
    if (look.check.identical) {
      parts.push("Payouts already exist for this exact period, so only riders who don’t have one yet will get a new payout.");
    }
    if (!look.checkedEverything) {
      parts.push("Only the 100 most recent payouts were checked here for an overlapping period; the server checks every rider.");
    }
  }
  return parts.join(" ");
}

/** Each reason a rider can be skipped for, in the operator's words (contract S-4). */
export const SKIP_REASON_LABEL: Record<SkippedPayoutReason, string> = {
  already_generated: "already has a payout for exactly this period",
  overlaps_existing: "already has a pending or paid payout that overlaps these dates",
};

/**
 * One skipped rider's reason. A reason this build has never heard of (the
 * server may add one) is shown as words, not as an enum value.
 */
export function skipReasonSentence(reason: string): string {
  const known = (SKIP_REASON_LABEL as Record<string, string>)[reason];
  if (known) return known;
  const spaced = reason.replace(/[_-]+/g, " ").trim();
  return spaced ? `was skipped (${spaced})` : "was skipped";
}

/** "3 riders were skipped" — the heading of the skipped list. */
export function skippedHeading(skipped: readonly SkippedPayoutRider[]): string {
  return skipped.length === 1 ? "1 rider was skipped" : `${skipped.length} riders were skipped`;
}

/**
 * What a generate run did, **built only from what the endpoint returned**:
 * how many payouts it made and the sum of each figure over exactly those
 * rows, added as whole paise; and how many riders it skipped, whose names and
 * reasons are listed beside it. A rider who earned nothing is in neither list.
 */
export function generateOutcome(result: GenerateRiderPayoutsResult, from: string, to: string): string {
  const { items: created, skipped } = result;
  const period = formatPeriod(from, to);
  const skippedNote =
    skipped.length === 0
      ? ""
      : ` ${skipped.length === 1 ? "1 rider was" : `${skipped.length} riders were`} skipped — the reason for each is listed below.`;

  if (created.length === 0) {
    return skipped.length === 0
      ? `No payouts were created for ${period}: no rider delivered anything billable in it, and nobody was skipped.`
      : `No new payouts were created for ${period}.${skippedNote}`;
  }
  const earned = formatPaise(sumPaise(created.map((p) => p.earnings)));
  const deducted = formatPaise(sumPaise(created.map((p) => p.cashDeducted)));
  const net = formatPaise(sumPaise(created.map((p) => p.net)));
  const noun = created.length === 1 ? "payout" : "payouts";
  return `Created ${created.length} pending ${noun} for ${period}: ${earned} earned, ${deducted} deducted for cash owed, ${net} to transfer.${skippedNote}`;
}
