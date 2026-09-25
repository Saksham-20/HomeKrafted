/**
 * Dates for the rider money screens.
 *
 * `lib/format/date.ts` formats in the **browser's** zone, which is right
 * for a buyer's own order and wrong here for two different reasons:
 *
 * - A payout period arrives as `YYYY-MM-DD` (the UTC date of a stored
 *   instant). Parsing that with `new Date("2026-09-14")` and printing it in
 *   a zone west of UTC shows the 13th. `formatDay` pins UTC, so the date
 *   the server reported is the date on screen.
 * - A submitted-at or paid-at is a moment a person may need to find in a
 *   bank statement, so it is shown in India time with the clock, whatever
 *   zone the operator's laptop is set to.
 *
 * No clock is read here; every function formats the value it is given.
 */

const dayFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const istDayFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

const istTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Kolkata",
});

/** "14 Jul 2026" from a `YYYY-MM-DD` date (or any ISO string, read as UTC). A value that will not parse is returned as it came. */
export function formatDay(isoDate: string): string {
  const parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? `${isoDate}T00:00:00.000Z` : isoDate);
  return Number.isNaN(parsed.getTime()) ? isoDate : dayFormatter.format(parsed);
}

/** "19 Jul 2026, 10:00" in India time (24-hour). A value that will not parse is returned as it came. */
export function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return `${istDayFormatter.format(parsed)}, ${istTimeFormatter.format(parsed)}`;
}

/** "14 Jul 2026 – 20 Jul 2026" — a payout period, both ends inclusive. */
export function formatPeriod(periodStart: string, periodEnd: string): string {
  return `${formatDay(periodStart)} – ${formatDay(periodEnd)}`;
}
