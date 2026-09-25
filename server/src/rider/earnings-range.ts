/**
 * The `deliveredAt` window `GET /rider/earnings?from&to` asks for.
 *
 * **A date is a calendar day, and the last day is included.** The rider app
 * builds these two values from the device's own calendar
 * (`rider/src/earnings/grouping.ts#currentWeekRange`: Monday and Sunday of
 * this week, as `YYYY-MM-DD`). Read as an instant, `to=2026-09-20` is
 * midnight UTC at the START of that Sunday, so every delivery made on the
 * Sunday was left out of the week's earnings — found by `npm run contract`
 * in `rider/`, which delivers a job on a Sunday afternoon and asks the way
 * the app asks. `from` had the mirror-image problem: `from=2026-09-14` began
 * at 05:30 IST on the Monday, so a delivery at 02:00 IST that morning fell
 * into the previous week.
 *
 * So a bare date is read as the whole of that day **in IST** — the platform
 * serves the Chandigarh tricity, the rider's device calendar is IST, and
 * every other day-bounded figure here already counts days that way
 * (`dashboard.service.ts#istDayStart`, the gig-worker registry export). IST
 * has no daylight saving, so a day is always exactly 24 hours.
 *
 * A full timestamp (`2026-09-20T09:30:00Z`) is still an instant and keeps
 * its old meaning: `from` inclusive, `to` inclusive.
 *
 * Pure: no clock, no database.
 */

const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export interface DeliveredAtWindow {
  gte?: Date;
  /** Exclusive — used for a bare `to` date, where "the end of the day" is the start of the next one. */
  lt?: Date;
  /** Inclusive — used for a `to` that is a full timestamp. */
  lte?: Date;
}

/** Midnight IST at the start of the given `YYYY-MM-DD`, as an instant. */
function istDayStart(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) - IST_OFFSET_MS);
}

export function earningsWindow(from?: string, to?: string): DeliveredAtWindow {
  const window: DeliveredAtWindow = {};
  if (from) window.gte = DATE_ONLY.test(from) ? istDayStart(from) : new Date(from);
  if (to) {
    if (DATE_ONLY.test(to)) window.lt = new Date(istDayStart(to).getTime() + DAY_MS);
    else window.lte = new Date(to);
  }
  return window;
}

/**
 * The `deliveredAt` window a **payout period** covers — the same IST days
 * the rider's own Earnings screen counts, so the two describe the same jobs.
 *
 * The admin panel names a period by two calendar dates and sends them as
 * `<from>T00:00:00.000Z` and `<to>T23:59:59.999Z` (`GeneratePayoutsPanel`);
 * an API caller may send bare `YYYY-MM-DD` dates. Read as the UTC instants
 * they spell, a delivery at 02:00 IST on the Monday belongs to the *previous*
 * week's payout, while the rider's app — which asks `earningsWindow` for
 * Monday to Sunday in IST — shows it in the new week. The rider then sees
 * one figure on Earnings and another on the payout for the same week.
 *
 * So when **both** ends are whole UTC days (a bare date, a UTC midnight, or
 * the last millisecond of a UTC day), their dates name the days and the
 * window is those days in IST, the last one included. Anything else — an
 * explicit instant such as `2026-09-14T10:30:00Z` — is an instant, and keeps
 * its exact meaning, `to` inclusive. The stored `periodStart`/`periodEnd`
 * are untouched: they stay the labels the rows have always carried.
 *
 * Pure: no clock, no database.
 */
export function payoutDeliveredAtWindow(periodStart: string, periodEnd: string): { gte: Date; lte: Date } {
  const start = new Date(periodStart);
  const end = new Date(periodEnd);

  const startsOnAUtcDay = DATE_ONLY.test(periodStart) || start.getTime() % DAY_MS === 0;
  const endsOnAUtcDay = DATE_ONLY.test(periodEnd) || (end.getTime() + 1) % DAY_MS === 0;
  if (!startsOnAUtcDay || !endsOnAUtcDay) return { gte: start, lte: end };

  // The date of `end` is the UTC date of the *day it closes*: `…T23:59:59.999Z` is that day, and a bare `…T00:00:00.000Z` end is too.
  const endDate = end.toISOString().slice(0, 10);
  return {
    gte: istDayStart(start.toISOString().slice(0, 10)),
    lte: new Date(istDayStart(endDate).getTime() + DAY_MS - 1),
  };
}

// ---------------------------------------------------------------------------
// Payout periods: when one may be cut, and when two of them cover the same days
// ---------------------------------------------------------------------------

/** `YYYY-MM-DD` of an instant on the IST calendar. */
export function istDateOf(instant: Date): string {
  return new Date(instant.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Whether a payout period is over: its **last IST day is before today**.
 *
 * A payout is a figure for a set of days, and a day that is still running
 * can still gain a delivery. Cut it at 4 pm on the Sunday and the rider is
 * paid for the week without the evening's deliveries — and the next week's
 * window starts on Monday, so those deliveries belong to nobody. So a
 * period whose last day is today (or later) is refused, whichever way the
 * end was written: `2026-09-20`, `2026-09-20T23:59:59.999Z` or an explicit
 * instant in the afternoon of the 20th all have the 20th as their last IST
 * day.
 *
 * `window` is what `payoutDeliveredAtWindow` returned for the request.
 * Pure: `now` is an argument.
 */
export function isPayoutPeriodOver(window: { lte: Date }, now: Date): boolean {
  return istDateOf(window.lte) < istDateOf(now);
}

/**
 * The window a payout row that is **already stored** covered.
 *
 * `payoutDeliveredAtWindow` needs the strings the admin sent, and the row
 * keeps only the two instants they parsed to — a bare `to` of `2026-09-20`
 * is stored as `2026-09-20T00:00:00.000Z`, which on its own reads as an
 * instant at midnight UTC. So a stored end at exactly a UTC midnight is
 * read back as the whole day it names (the same reading the bare date got
 * when the payout was cut). That is exact for every whole-day request, and
 * for the one shape it could get wrong — an instant range that really did
 * end at 00:00Z, i.e. 05:30 IST — it errs toward a **larger** window, which
 * makes the overlap check below refuse a little more, never pay a day twice.
 *
 * Pure: no clock, no database.
 */
export function storedPayoutWindow(periodStart: Date, periodEnd: Date): { gte: Date; lte: Date } {
  const end = periodEnd.getTime() % DAY_MS === 0 ? periodEnd.toISOString().slice(0, 10) : periodEnd.toISOString();
  return payoutDeliveredAtWindow(periodStart.toISOString(), end);
}

/** Whether two closed windows share an instant. Adjacent whole-day windows (a week and the week after) do not. */
export function payoutWindowsOverlap(a: { gte: Date; lte: Date }, b: { gte: Date; lte: Date }): boolean {
  return a.gte.getTime() <= b.lte.getTime() && b.gte.getTime() <= a.lte.getTime();
}
