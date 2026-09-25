/**
 * Rupee formatting. `rider/` does not compile `client/lib` (docs/RIDER-APP.md
 * D2), so this is a standalone copy of `client/lib/format/currency.ts`'s
 * shape — `Intl.NumberFormat` gives Indian digit grouping (₹1,00,000) for
 * free, and Hermes (the engine every Expo SDK 57 build ships) has full
 * ICU-backed `Intl` support, same as the web.
 */

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** "₹1,250". Amounts in this app are always rupees, never paise — see each API module's own doc. */
export function formatCurrency(amount: number): string {
  return inrFormatter.format(amount);
}

/**
 * "25 September 2026". A bare `YYYY-MM-DD` (the server's date-only fields:
 * a legal effective date, a payout period) is read as that calendar day in
 * the phone's own zone — `new Date("2026-09-25")` is midnight UTC, which
 * prints as the 24th west of Greenwich. A full timestamp is read as the
 * instant it is. Anything unparseable comes back unchanged rather than as
 * "Invalid Date".
 */
export function formatDate(value: string): string {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}
