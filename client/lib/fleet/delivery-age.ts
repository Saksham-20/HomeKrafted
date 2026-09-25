/**
 * How long ago something happened, for a queue row — "12 min", "2 h 5 min",
 * "3 d 4 h".
 *
 * Takes `nowMs` rather than reading the clock: the M12 rule, and it is what
 * lets the screen stamp "now" once per answer so every row on the page ages
 * from the same instant. A timestamp from the future (a clock a minute off)
 * reads as "under a minute" rather than a negative number.
 */
export function formatAge(fromIso: string, nowMs: number): string {
  const from = Date.parse(fromIso);
  if (Number.isNaN(from) || Number.isNaN(nowMs)) return "";

  const minutes = Math.max(0, Math.floor((nowMs - from) / 60_000));
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
  }

  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours === 0 ? `${days} d` : `${days} d ${restHours} h`;
}
