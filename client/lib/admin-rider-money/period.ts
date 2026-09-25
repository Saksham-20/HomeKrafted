import { formatPeriod } from "./dates";
import type { RiderPayoutPeriod } from "@/lib/types/rider-money";

/**
 * The period a rider payout run covers, and the two ways it can go wrong.
 *
 * **The server owns period semantics** (round-2 contract S-4;
 * `payouts.service.ts#generate`, `earnings-range.ts#payoutDeliveredAtWindow`),
 * and this file is an early, courteous copy of two of its rules — written so
 * an operator hears about a mistake before pressing the button, never so that
 * the button is safe. Whatever this lets through, the server decides again.
 *
 * **What a period is.** Two calendar dates, read as **whole days in India
 * time**: Monday 00:00 to Sunday 24:00 IST for a week, both ends included —
 * the same days the rider's own Earnings screen counts, so a rider sees one
 * figure for the same week in both places. The request still carries them as
 * `<from>T00:00:00.000Z` and `<to>T23:59:59.999Z` (that payload has not
 * changed); the server reads the *dates* in those instants as the IST days
 * they name. The dates the list prints back are the UTC dates of the stored
 * instants, which are exactly the dates typed, so what is on screen after a
 * run matches what was asked for.
 *
 * The server sums each rider's `totalPay` over jobs delivered in the window —
 * for every rider who has ridden (approved, suspended or deactivated), since a
 * payout is for the days worked, not for who they are today — writes one
 * `RiderPayout`, and treats `(rider, periodStart,
 * periodEnd)` as the unique key. Two hazards follow, and the server closes
 * both:
 *
 * 1. **A period that is still running** — its last IST day is today or later.
 *    Generating on Wednesday for a week that ends Sunday pays only what was
 *    delivered so far, and the exact same period can never be generated again
 *    for those riders. The server answers 400 with a sentence.
 *    `validatePeriod` says so first.
 * 2. **Overlapping periods.** Nothing marks a delivery as already paid — a
 *    payout is a sum over a date window — so 14–20 and later 14–21 would pay
 *    the 14–20 deliveries twice. The server skips, rider by rider, anybody who
 *    already has a *pending or paid* payout overlapping the new one and lists
 *    them (`overlaps_existing`); a **rejected** payout does not block an
 *    overlapping different period, though the exact same period stays blocked
 *    by the unique key (`already_generated`). `checkPeriod` warns first, and
 *    counts only what the server counts.
 *
 * No clock is read here: every function takes today's IST date, and
 * `istToday` takes the instant.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` that is also a real calendar date (2026-02-30 is not). */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * The two ISO instants the endpoint takes for a run over the days `from`..`to`
 * inclusive. They spell the dates; the server reads the dates as IST days.
 */
export function periodToInstants(from: string, to: string): { periodStart: string; periodEnd: string } {
  return { periodStart: `${from}T00:00:00.000Z`, periodEnd: `${to}T23:59:59.999Z` };
}

function addDays(isoDate: string, days: number): string {
  return new Date(new Date(`${isoDate}T00:00:00.000Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** India Standard Time is UTC+05:30 all year — no daylight saving. */
const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;

/**
 * The calendar date in India right now, `YYYY-MM-DD`, for an instant in
 * milliseconds. "Today" for a payout period is an IST day (the server counts
 * days that way), so between 18:30 and 24:00 UTC — after midnight in India —
 * a UTC date would still be yesterday, and the panel would call a finished
 * day unfinished and refuse a period the server accepts.
 */
export function istToday(nowMs: number): string {
  return new Date(nowMs + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * The most recent Monday–Sunday week that has fully ended before `todayIst`.
 * The plan's cadence (docs/RIDER-APP.md §2.4: "Weekly payout (Mon–Sun …)");
 * only ever a prefilled suggestion the operator can overwrite.
 */
export function lastFullWeek(todayIst: string): { from: string; to: string } {
  const dayOfWeek = new Date(`${todayIst}T00:00:00.000Z`).getUTCDay(); // Sunday = 0
  const daysBackToSunday = dayOfWeek === 0 ? 7 : dayOfWeek;
  const to = addDays(todayIst, -daysBackToSunday);
  return { from: addDays(to, -6), to };
}

/**
 * The reason a period may not be generated, or `null` when it may. One
 * sentence, worded for the operator. `todayIst` is today's date in India.
 *
 * This is a courtesy: the server refuses an unfinished period too, with its
 * own sentence, which the panel shows as written if it ever comes back.
 */
export function validatePeriod(from: string, to: string, todayIst: string): string | null {
  if (!from || !to) return "Choose both a start date and an end date.";
  if (!isCalendarDate(from) || !isCalendarDate(to)) return "Both dates must be real calendar dates.";
  if (to < from) return "The end date can’t be before the start date.";
  if (to >= todayIst) {
    return "That period hasn’t ended yet. Choose an end date before today (India time): generating early pays only what has been delivered so far, and the same period can’t be generated again for a rider who already has a payout.";
  }
  return null;
}

export interface PeriodCheck {
  /**
   * Existing pending or paid periods that overlap the chosen one without being
   * identical to it. Distinct, oldest first, dates only.
   */
  overlapping: Array<{ periodStart: string; periodEnd: string }>;
  /** True when payouts of any status already exist for exactly this period. */
  identical: boolean;
}

/**
 * Compares the chosen period with the periods of payouts that already exist.
 * Inclusive on both ends, on `YYYY-MM-DD`.
 *
 * **Counts what the server counts.** A *rejected* payout freed the money it
 * covered, so an overlapping different period is not a clash with it — but
 * the exact same period is, by the unique key, whatever the status. A period
 * with no `status` is counted as pending: unknown reads as the safe side.
 */
export function checkPeriod(existing: readonly RiderPayoutPeriod[], from: string, to: string): PeriodCheck {
  const seen = new Set<string>();
  const overlapping: Array<{ periodStart: string; periodEnd: string }> = [];
  let identical = false;

  for (const period of existing) {
    const key = `${period.periodStart}|${period.periodEnd}`;
    if (period.periodStart === from && period.periodEnd === to) {
      identical = true;
      continue;
    }
    if (period.status === "rejected") continue;
    const overlaps = period.periodStart <= to && period.periodEnd >= from;
    if (overlaps && !seen.has(key)) {
      seen.add(key);
      overlapping.push({ periodStart: period.periodStart, periodEnd: period.periodEnd });
    }
  }

  overlapping.sort((a, b) => (a.periodStart < b.periodStart ? -1 : a.periodStart > b.periodStart ? 1 : 0));
  return { overlapping, identical };
}

/** Longest list of clashing periods named in a sentence; the rest are counted. */
const NAMED_OVERLAPS = 3;

/**
 * The refusal shown when a chosen period overlaps pending or paid payouts.
 * It says the server checks too, because it does — this stops the mistake
 * early; it is not what keeps a delivery from being paid twice.
 */
export function overlapSentence(overlapping: readonly { periodStart: string; periodEnd: string }[]): string {
  const named = overlapping.slice(0, NAMED_OVERLAPS).map((p) => formatPeriod(p.periodStart, p.periodEnd));
  const rest = overlapping.length - named.length;
  const list = rest > 0 ? `${named.join("; ")} and ${rest} more` : named.join("; ");
  return `That period overlaps payouts already generated for ${list}. A payout is worked out from delivery dates and nothing marks a delivery as already paid, so overlapping periods would pay the same deliveries twice. The server skips any rider who already has one, rather than pay them twice — but overlapping dates are almost always a slip, so this stops you here first. Choose dates that follow on from the last period.`;
}
