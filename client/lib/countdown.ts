/**
 * The season's countdown (2026-11-29): which moment is next, and how long
 * until it. Pure — every function takes `now`, so the page can render the
 * moment's name on the server and tick the digits only after mount (the M12
 * React #418 rule: never read the clock during SSR).
 */

export interface SeasonMoment {
  /** "Christmas" — read as "Christmas in 12 days". */
  label: string;
  /** An absolute instant with its offset, e.g. `2026-12-25T00:00:00+05:30`. */
  at: string;
}

export interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

/** The first moment still ahead of `now`, or undefined once all have passed. */
export function nextMoment(moments: readonly SeasonMoment[], now: Date): SeasonMoment | undefined {
  return [...moments]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .find((moment) => Date.parse(moment.at) > now.getTime());
}

/** Whole days, hours, minutes and seconds until `target`; all zero once it has passed. */
export function timeLeft(target: string, now: Date): TimeLeft {
  const total = Math.max(0, Math.floor((Date.parse(target) - now.getTime()) / 1000));
  return {
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3_600),
    minutes: Math.floor((total % 3_600) / 60),
    seconds: total % 60,
  };
}
