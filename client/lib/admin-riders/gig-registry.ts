/**
 * The gig-worker registry export's date range (R4).
 *
 * `GET /admin/riders/export/gig-registry?from=YYYY-MM-DD&to=YYYY-MM-DD`
 * takes calendar days, so this deals in `YYYY-MM-DD` strings and never in
 * instants — an admin's "today" is their own calendar day and converting it
 * through UTC is how a range ends up a day short at 1 a.m. in Chandigarh.
 * Every function takes `today`; nothing here reads the clock.
 */

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** The calendar day a `Date` falls on **in the runtime's own zone**, as `YYYY-MM-DD`. */
export function toIsoDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Start of this month to today — the range a monthly filing wants. */
export function defaultRegistryRange(today: Date): { from: string; to: string } {
  return {
    from: `${today.getFullYear()}-${pad(today.getMonth() + 1)}-01`,
    to: toIsoDay(today),
  };
}

/** A real calendar day, not just the right shape: `2026-02-30` is refused. */
export function isIsoDay(text: string): boolean {
  const match = ISO_DAY.exec(text);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
  );
}

/** `null` when the range can be sent, otherwise the sentence saying what to fix. */
export function checkRegistryRange(from: string, to: string): string | null {
  if (from.trim() === "") return "Choose the first day of the range.";
  if (to.trim() === "") return "Choose the last day of the range.";
  if (!isIsoDay(from)) return "The first day isn't a real date.";
  if (!isIsoDay(to)) return "The last day isn't a real date.";
  if (from > to) return "The first day is after the last day.";
  return null;
}

/** The saved file's name, built from the range so two months never overwrite each other. */
export function registryFilename(from: string, to: string): string {
  return `gig-worker-registry_${from}_to_${to}.csv`;
}
