import { formatRupees, toPaise } from "@/lib/admin-rider-money/money";

/**
 * How a rider's cash position reads in words — the rider's own page, the
 * deposits queue and the notice above a deletion request all say it through
 * here, so the sign convention is stated once.
 *
 * **The convention is the ledger's** (`server/src/rider/cash-ledger.ts`,
 * `balanceOf` = `SUM(RiderCashEntry.amount)`):
 *
 * - **Positive** — cash the rider collected on delivery that has not been
 *   deducted from a payout or deposited. It belongs to Homekrafted, so they
 *   *owe* it.
 * - **Zero** — nothing owed.
 * - **Negative** — they have paid in (a verified deposit) or had more
 *   deducted than they ever collected. They are *in credit*: the surplus is
 *   set against cash they collect later, and **nothing pays it back to them
 *   automatically** (`deductionFor` never goes below zero, so a surplus only
 *   lowers future deductions). It is a balance an operator may have to settle
 *   by hand, which is why it is worth saying rather than printing as a
 *   negative number.
 *
 * Money is compared and subtracted as whole paise (`toPaise`), never as
 * floats: `0.1 + 0.2 !== 0.3` is exactly how a ledger figure drifts.
 *
 * Pure: no clock, nothing read from the page.
 */

/** What the rider's own record says about cash. Every part may be absent (a server older than round 2). */
export interface CashPosition {
  /** Signed rupees, the ledger's sum. */
  cashBalance?: number;
  /** Rupees submitted as deposits and not yet verified. */
  pendingDepositsAmount?: number;
  /** Payouts generated and not yet paid or rejected. */
  pendingPayoutsCount?: number;
}

/** "owes ₹1,200.00", "owes nothing" or "in credit ₹50.00" — for the middle of a sentence. */
export function cashBalanceClause(balance: number): string {
  const paise = toPaise(balance);
  if (paise > 0) return `owes ${formatRupees(balance)}`;
  if (paise < 0) return `in credit ${formatRupees(Math.abs(balance))}`;
  return "owes nothing";
}

/** "Owes ₹1,200.00", "Owes nothing" or "In credit ₹50.00". */
export function cashBalanceLine(balance: number): string {
  const clause = cashBalanceClause(balance);
  return clause.charAt(0).toUpperCase() + clause.slice(1);
}

/** One sentence saying what a negative balance means; empty for a balance that is not negative. */
export function creditExplanation(balance: number): string {
  if (toPaise(balance) >= 0) return "";
  return "In credit means they have paid in more than they collected. It is set against cash they collect later; nothing pays it back to them automatically.";
}

/**
 * What a *pending* deposit would do to the balance if it were verified now —
 * verifying writes a negative ledger row of exactly its amount. Said on the
 * row, because a deposit bigger than what the rider owes is the sign of a
 * mistyped amount or a UTR that belongs to something else.
 */
export function afterVerifyLine(balance: number, depositAmount: number): string {
  const after = toPaise(balance) - toPaise(depositAmount);
  if (after > 0) return `Verifying leaves them owing ${formatRupees(after / 100)}.`;
  if (after < 0) return `Verifying puts them ${formatRupees(Math.abs(after) / 100)} in credit — more than they owe.`;
  return "Verifying clears what they owe.";
}

/**
 * The line under a deposit: the rider's balance now, and — while it is still
 * pending — what verifying it would do. The balance excludes a pending
 * deposit (verifying is what writes the ledger row), so the two read together
 * as "owes 1,200; verifying leaves them owing 700".
 */
export function depositBalanceLine(balance: number, depositAmount: number, pending: boolean): string {
  const now = `Cash balance now: ${cashBalanceClause(balance)}.`;
  return pending ? `${now} ${afterVerifyLine(balance, depositAmount)}` : now;
}

/** Payouts still to be paid, in words. */
export function pendingPayoutsLine(count: number): string {
  if (count <= 0) return "None waiting to be paid";
  return count === 1 ? "1 waiting to be paid" : `${count} waiting to be paid`;
}

/** What is waiting to be verified, in words. */
export function pendingDepositsLine(amount: number): string {
  return toPaise(amount) > 0
    ? `${formatRupees(amount)} — already paid in; verifying takes it off what they owe`
    : "None waiting to be verified";
}

/**
 * What stands between this rider and a clean close, one sentence each.
 * An empty list means **nothing is outstanding** — but only when every part
 * of the position is known; the caller checks `isCashPositionKnown` before it
 * says that, because "we were not told" is not "nothing".
 */
export function closureBlockers(position: CashPosition): string[] {
  const out: string[] = [];
  const balance = position.cashBalance;
  const pending = position.pendingDepositsAmount ?? 0;

  if (balance !== undefined) {
    const owedPaise = toPaise(balance);
    const pendingPaise = toPaise(pending);
    if (owedPaise > 0) {
      out.push(
        pendingPaise > 0
          ? `They owe ${formatRupees(balance)} in cash. ${formatRupees(pending)} of that is a deposit waiting to be verified; once it is, they owe ${formatRupees(Math.max(0, owedPaise - pendingPaise) / 100)}.`
          : `They owe ${formatRupees(balance)} in cash.`,
      );
    } else if (owedPaise < 0) {
      out.push(
        `They are in credit by ${formatRupees(Math.abs(balance))}: they have paid in more than they collected, and nothing pays it back to them automatically.`,
      );
    }
    if (owedPaise <= 0 && pendingPaise > 0) {
      out.push(`A deposit of ${formatRupees(pending)} is waiting to be verified.`);
    }
  } else if (toPaise(pending) > 0) {
    out.push(`A deposit of ${formatRupees(pending)} is waiting to be verified.`);
  }

  const payouts = position.pendingPayoutsCount ?? 0;
  if (payouts > 0) {
    out.push(
      payouts === 1
        ? "1 payout has been generated and not yet paid — money owed to them."
        : `${payouts} payouts have been generated and not yet paid — money owed to them.`,
    );
  }
  return out;
}

/** True when the server sent every part of the position, so "nothing outstanding" can be said honestly. */
export function isCashPositionKnown(position: CashPosition): boolean {
  return (
    position.cashBalance !== undefined &&
    position.pendingDepositsAmount !== undefined &&
    position.pendingPayoutsCount !== undefined
  );
}

export interface CashFact {
  label: string;
  value: string;
  wide?: boolean;
}

/** The facts the cash panel prints from what the server sent — a fact the server did not send is not printed at all. */
export function cashPositionFacts(position: CashPosition): CashFact[] {
  const facts: CashFact[] = [];
  if (position.cashBalance !== undefined) {
    facts.push({ label: "Cash balance", value: cashBalanceLine(position.cashBalance) });
  }
  if (position.pendingDepositsAmount !== undefined) {
    facts.push({ label: "Deposits awaiting verification", value: pendingDepositsLine(position.pendingDepositsAmount) });
  }
  if (position.pendingPayoutsCount !== undefined) {
    facts.push({ label: "Payouts not yet paid", value: pendingPayoutsLine(position.pendingPayoutsCount) });
  }
  return facts;
}
