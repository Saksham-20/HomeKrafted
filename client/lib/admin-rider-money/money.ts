/**
 * Money display for the rider deposit and payout screens.
 *
 * **Why this is not `formatCurrency`.** `lib/format/currency.ts` rounds to
 * whole rupees ("paise are noise at this price point") — true for a
 * ₹1,250 product, wrong for a settlement. A rider's pay is worked out in
 * paise (`server/src/rider/rider-pay.ts`), so a payout of ₹1,034.50 read
 * as "₹1,035" sends the rider the wrong amount if the operator types what
 * they see into a bank app, and disagrees with the message the server
 * sends the rider (`₹${net.toFixed(2)}`). Every figure on these two
 * screens is therefore shown to the paisa, always with two decimals so a
 * column of them lines up.
 *
 * **No float arithmetic on money.** An amount arrives as a JS number in
 * rupees carrying at most two decimals (the server converts a
 * `Decimal(12,2)`). It is converted to **whole paise** once, at the edge,
 * and anything added together is added as integers.
 */

const wholeRupees = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/**
 * Rupees → integer paise, rounding half away from zero.
 *
 * `Math.round(rupees * 100)` alone is wrong at the half: `1.005 * 100`
 * is `100.49999999999999`, which rounds down. Trimming to 15 significant
 * digits first drops the float noise and leaves the true `100.5`. A value
 * off the server never has a third decimal, so this only matters for a
 * figure that arrived through float arithmetic elsewhere (`0.1 + 0.2`).
 */
export function toPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  const magnitude = Math.round(Number((Math.abs(rupees) * 100).toPrecision(15)));
  return rupees < 0 && magnitude !== 0 ? -magnitude : magnitude;
}

/** Integer paise → "₹1,234.50", Indian digit grouping, a real minus glyph for a negative. */
export function formatPaise(paise: number): string {
  const whole = Math.trunc(paise);
  const magnitude = Math.abs(whole);
  const rupees = Math.floor(magnitude / 100);
  const fraction = String(magnitude % 100).padStart(2, "0");
  return `${whole < 0 ? "− " : ""}₹${wholeRupees.format(rupees)}.${fraction}`;
}

/** Rupees → "₹1,234.50". A value that is not a finite number renders as a dash, never "₹NaN". */
export function formatRupees(rupees: number): string {
  if (!Number.isFinite(rupees)) return "—";
  return formatPaise(toPaise(rupees));
}

/** Sum of rupee amounts, added as whole paise. */
export function sumPaise(rupeeAmounts: readonly number[]): number {
  return rupeeAmounts.reduce((total, amount) => total + toPaise(amount), 0);
}

/** True when an amount is exactly zero rupees — a payout with nothing left to transfer. */
export function isZeroAmount(rupees: number): boolean {
  return toPaise(rupees) === 0;
}
