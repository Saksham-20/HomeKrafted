/**
 * The pure half of `POST /rider/me/deletion-request` (R4) — turning "what
 * is still open on this account" into the one sentence a refusal carries.
 *
 * Nothing here reads the database or the clock. The service gathers the
 * four facts and this decides what to say, so `deletion-request.spec.ts`
 * can pin every wording with hand-computed values.
 *
 * **Why a rider is refused at all.** A deletion request is the start of
 * closing an account that may hold Homekrafted's money (cash a rider
 * collected from buyers and has not handed over) and somebody else's
 * (a payout the rider is owed, a deposit they made that nobody has yet
 * matched to a bank line). Letting the request through while any of those
 * is open would leave an admin unable to finish it, and would tell the
 * rider "we're on it" about something that cannot proceed. So the refusal
 * **names the specific thing** — the rupee amount, the delivery — because
 * "you cannot delete your account right now" gives a person nothing to do.
 */

export interface DeletionBlockers {
  /** `SUM(RiderCashEntry.amount)`. Positive: the rider owes us. Negative: we owe them (a deposit or deduction overshot). */
  cashBalance: number;
  /** Jobs in `accepted | at_pickup | picked_up | at_drop`. */
  jobsInFlight: number;
  /** `RiderPayout` rows still `pending`. */
  pendingPayouts: number;
  /** `RiderDeposit` rows still `pending` verification. */
  pendingDeposits: number;
}

/** Rupees to two places, with the symbol — the form every other rider money sentence uses. */
export function rupees(amount: number): string {
  return `₹${(Math.round(Math.abs(amount) * 100) / 100).toFixed(2)}`;
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/**
 * The refusal sentence, or `null` when nothing is in the way.
 *
 * Every open item gets its own clause, in the order a rider can act on
 * them (finish the delivery first, then settle money), so a person with
 * two problems is told about both at once instead of fixing one and being
 * refused again for the other.
 */
export function deletionRefusalSentence(blockers: DeletionBlockers): string | null {
  const clauses: string[] = [];

  if (blockers.jobsInFlight > 0) {
    clauses.push(
      blockers.jobsInFlight === 1
        ? 'You have a delivery in progress — finish it, or ask support to reassign it.'
        : `You have ${blockers.jobsInFlight} deliveries in progress — finish them, or ask support to reassign them.`,
    );
  }

  const balance = Math.round(blockers.cashBalance * 100) / 100;
  if (balance > 0) {
    clauses.push(
      `You still owe Homekrafted ${rupees(balance)} in cash you collected — deposit it, or let it come out of your next payout, so your balance is ₹0.00.`,
    );
  } else if (balance < 0) {
    clauses.push(
      `Your cash account is ${rupees(balance)} in credit after a deposit or deduction — ask support to settle it so your balance is ₹0.00.`,
    );
  }

  if (blockers.pendingDeposits > 0) {
    clauses.push(
      `${plural(blockers.pendingDeposits, 'A cash deposit you sent is', `${blockers.pendingDeposits} cash deposits you sent are`)} still being checked — wait for ${plural(blockers.pendingDeposits, 'it', 'them')} to be confirmed.`,
    );
  }

  if (blockers.pendingPayouts > 0) {
    clauses.push(
      `${plural(blockers.pendingPayouts, 'A payout is', `${blockers.pendingPayouts} payouts are`)} still waiting to be paid to you — wait until ${plural(blockers.pendingPayouts, 'it has', 'they have')} been sent.`,
    );
  }

  if (clauses.length === 0) return null;
  return `We can’t start closing your account yet. ${clauses.join(' ')} Then ask again.`;
}
