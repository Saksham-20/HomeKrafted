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
