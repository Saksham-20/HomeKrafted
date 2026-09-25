/**
 * Today/week grouping for the Earnings tab — pure, `now` always a
 * parameter, never read from inside (CLAUDE.md M12 / docs/RIDER-APP.md's
 * cross-cutting rule: "No clock reads inside pure functions … take now").
 * "This week" is Monday-Sunday, the same period `RiderPayout.periodStart/
 * periodEnd` is generated over (docs/RIDER-APP.md §2.4: "Weekly payout
 * (Mon–Sun…)"), so what this screen calls "this week" is the exact span a
 * payout row will eventually cover.
 */
import type { EarningsJobRow } from "@/api/types";

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * `YYYY-MM-DD` from the Date's LOCAL calendar fields — never
 * `date.toISOString().slice(0, 10)`, which reads the UTC date instead. A
 * device set to any zone ahead of UTC (IST included: `docs/RIDER-APP.md`'s
 * courier-despatch section already has this exact lesson, one file over —
 * "the VPS is Etc/UTC") has local midnight land on the PREVIOUS UTC day,
 * so `toISOString().slice(0,10)` on a local-midnight Date silently rolls
 * the date back one. Grouping "today"/"this week" is deliberately a LOCAL
 * calendar operation — it has to match what the rider sees on their own
 * phone — so the string built from it has to stay local too.
 */
export function toLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Monday 00:00 of the week containing `date`. `getDay() === 0` is Sunday — the LAST day of the preceding Monday's week, not the start of a new one. */
export function startOfWeek(date: Date): Date {
  const d = startOfDay(date);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return d;
}

export function isSameCalendarDay(isoDate: string, now: Date): boolean {
  const d = new Date(isoDate);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}

export function isInCurrentWeek(isoDate: string, now: Date): boolean {
  const weekStart = startOfWeek(now);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const d = new Date(isoDate);
  return d >= weekStart && d < weekEnd;
}

export function sumPay(jobs: EarningsJobRow[]): number {
  return jobs.reduce((total, job) => total + job.totalPay, 0);
}

export interface EarningsGroup {
  today: EarningsJobRow[];
  week: EarningsJobRow[];
  todayTotal: number;
  weekTotal: number;
}

/**
 * `week` is a superset of `today` — "this week" includes today, the way
 * the segmented control's two tabs are meant to read (switching from
 * Today to Week never loses a row, it only adds earlier ones).
 */
export function groupEarnings(jobs: EarningsJobRow[], now: Date): EarningsGroup {
  // `deliveredAt` is typed optional on `EarningsJobRow` (the server mapper
  // itself reads `job.deliveredAt ? … : undefined` — see that type's own
  // doc) even though `GET /rider/earnings` only ever queries delivered
  // jobs, so it's always present in practice. A row with none genuinely
  // can't be placed in either group — it drops out rather than throwing.
  const withDate = jobs.filter((j): j is EarningsJobRow & { deliveredAt: string } => j.deliveredAt !== undefined);
  const today = withDate.filter((j) => isSameCalendarDay(j.deliveredAt, now));
  const week = withDate.filter((j) => isInCurrentWeek(j.deliveredAt, now));
  return { today, week, todayTotal: sumPay(today), weekTotal: sumPay(week) };
}

/** `[from, to]` (ISO date strings, LOCAL calendar dates — see `toLocalIsoDate`) for the range `GET /rider/earnings` is fetched over — the current Mon-Sun week, wide enough that `groupEarnings` above can derive both "today" and "week" from one fetched list without a second request. */
export function currentWeekRange(now: Date): { from: string; to: string } {
  const start = startOfWeek(now);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return { from: toLocalIsoDate(start), to: toLocalIsoDate(end) };
}
