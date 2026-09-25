/**
 * The offer modal's countdown arithmetic — pure, and `now` is always a
 * parameter, never `Date.now()` read inside these (CLAUDE.md M12: "no
 * clock reads inside pure functions", repeated for this milestone in
 * docs/RIDER-APP.md's cross-cutting rules). The component ticks a local
 * `now` in state via `setInterval` and calls these each render; the math
 * itself stays testable with hand-picked timestamps.
 */

/** Milliseconds left before `expiresAt`, floored at 0 — never negative. */
export function remainingMs(expiresAt: string, now: number): number {
  return Math.max(0, Date.parse(expiresAt) - now);
}

/** Whole seconds left, rounded up so "1 second left" doesn't read as 0 while time remains. */
export function remainingSeconds(expiresAt: string, now: number): number {
  return Math.ceil(remainingMs(expiresAt, now) / 1000);
}

export function isExpired(expiresAt: string, now: number): boolean {
  return remainingMs(expiresAt, now) <= 0;
}

/**
 * How much of the offer window has elapsed, 0 (just offered) to 1
 * (expires now) — what the countdown ring's stroke offset reads. A
 * malformed or already-past `offeredAt`/`expiresAt` pair (clock skew,
 * a stale cached offer) clamps to the ends rather than producing NaN or a
 * ring that spins backwards.
 */
export function progressFraction(offeredAt: string, expiresAt: string, now: number): number {
  const start = Date.parse(offeredAt);
  const end = Date.parse(expiresAt);
  const total = end - start;
  if (!(total > 0)) return 1;
  const elapsed = now - start;
  return Math.min(1, Math.max(0, elapsed / total));
}
