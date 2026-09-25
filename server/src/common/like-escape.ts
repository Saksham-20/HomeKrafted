/**
 * Makes a string safe to hand to Prisma's `contains` / `startsWith` /
 * `endsWith` / case-insensitive `equals`, all of which compile to `LIKE` or
 * `ILIKE` with the value spliced in as the pattern.
 *
 * **Prisma does not escape the value for you.** `{ contains: '%' }` is
 * `LIKE '%%%'` — every row — and `{ equals: 'HK20_2', mode: 'insensitive' }`
 * is `ILIKE 'HK20_2'`, where the `_` matches any one character, so a typo
 * (or a deliberate probe) can resolve to a different, real order. Neither is
 * SQL injection (the value is a bound parameter); both are wrong answers.
 *
 * Backslash is PostgreSQL's default `LIKE` escape character, so a backslash
 * before `%`, `_` or another backslash makes each one literal. The backslash
 * itself is escaped first (in the same pass) so an input that already
 * contains one cannot smuggle a wildcard back in.
 *
 * Pure: no clock, no database.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
