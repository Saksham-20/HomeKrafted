/**
 * How an Indian phone number is recognised in this app — the login box and
 * the emergency-contact field, both of which end at the server's
 * `parseIdentifier` (`server/src/auth/identifier.util.ts`,
 * `libphonenumber-js`, region `IN`).
 *
 * **The client stays looser than the server, never stricter** — the same
 * rule `client/lib/auth/identifier.ts` documents: a false positive costs
 * one request and a clear server 400; a false negative strands somebody at
 * a dead "Send code" / "Continue" button with a valid number typed in and
 * nothing to fix. Contract mismatch 6 (`npm run contract`) was exactly
 * that: the server takes `098450 12345` (the 0 trunk prefix Indians type
 * from a landline habit), `0091 98450 12345` and a landline-shaped number
 * with a leading 1-5, and this file's old `(\+?91)?[6-9]\d{9}` refused all
 * three.
 *
 * What is recognised, once spaces, dashes, dots and brackets are dropped:
 * ten digits (first digit 1-9 — the server's national pattern is
 * `[2-9]\d{9}`, and an STD-coded landline like `0172 270 0000` is
 * `1722700000`), optionally preceded by any of `+91`, `91`, `0091`, and/or a
 * single `0` (the server also takes `+91 0…`). Checked against the server's
 * parser over prefix x number x separator combinations, this is never
 * stricter for any Indian ten-digit number.
 *
 * Deliberately NOT chased, because none of it is an Indian personal number
 * and this is the Indian-number check: the server also accepts a valid
 * number of ANOTHER country typed with its own `+` (`+95…`, `+92…`), the
 * 9-digit `1…` service numbers and 11-digit toll-free `1800…`. The app has
 * always refused those; widening it is a product call (an emergency contact
 * abroad), not a fix for the dead button this file closes.
 *
 * The bare-`91` prefix only fires when ten digits follow it, so a plain
 * mobile number that happens to start 9-1, like `9123456780`, is read as
 * itself (the regex backtracks) — stripping its first two digits would
 * compare the wrong eight.
 */
const SEPARATORS = /[\s\-().]/g;
const INDIAN_NUMBER = /^(?:(?:\+|00)?91)?0?([1-9]\d{9})$/;

/** Whether this looks like an Indian phone number the server would parse. The name is the field's question ("your mobile number"); the shape is deliberately wider than it — see the file doc. */
export function looksLikeIndianMobile(value: string): boolean {
  return INDIAN_NUMBER.test(value.replace(SEPARATORS, ""));
}

/**
 * The ten national digits, however the number was typed (`+91`, `91`,
 * `0091`, a leading `0`, spaces, dashes) — for comparing two numbers
 * regardless of how each was written. Anything that is not recognisably an
 * Indian number is returned as its bare digits (a leading `+` dropped), so
 * two identical garbage strings still compare equal.
 */
export function normalizePhone(value: string): string {
  const digits = value.replace(SEPARATORS, "");
  const match = INDIAN_NUMBER.exec(digits);
  return match ? match[1] : digits.replace(/^\+/, "");
}
