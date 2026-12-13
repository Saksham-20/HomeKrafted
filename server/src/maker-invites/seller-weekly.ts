const IST_OFFSET_MS = 330 * 60 * 1000;

/** The hour (IST) on Monday from which the week's email may go. */
export const WEEKLY_SEND_HOUR_IST = 10;

/** Monday of `now`'s week in India, `YYYY-MM-DD`. */
export function istWeekKey(now: Date): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const back = (ist.getUTCDay() + 6) % 7; // days since Monday
  const monday = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - back));
  return monday.toISOString().slice(0, 10);
}

/**
 * The week key to send for, or `null` when this is not the moment: only on
 * a Monday from `WEEKLY_SEND_HOUR_IST`, and only once per week. A server
 * that was down on Monday morning sends at its first sweep after, still on
 * Monday; it does not send late on Tuesday.
 */
export function weeklyEmailDue(now: Date, lastSentWeek: string | undefined): string | null {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  if (ist.getUTCDay() !== 1 || ist.getUTCHours() < WEEKLY_SEND_HOUR_IST) return null;
  const week = istWeekKey(now);
  return week === lastSentWeek ? null : week;
}
