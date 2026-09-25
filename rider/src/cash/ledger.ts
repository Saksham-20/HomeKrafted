/**
 * Pure cash-tab arithmetic and validation (docs/RIDER-APP.md R5c). The
 * server is the authority on the real balance/limit; this is what a
 * screen renders and validates before — and independent of — a network
 * round trip, so it's directly unit-testable with hand-picked numbers.
 */

/**
 * 0-100, for the balance-vs-limit bar. A limit that is zero or negative
 * (shouldn't happen — `PATCH /admin/riders/:id/cash-limit` refuses outside
 * 0-20000 — but a screen must never divide by it) reads as fully at
 * capacity rather than producing `NaN`/`Infinity`.
 */
export function cashBarPercent(balance: number, limit: number): number {
  if (!(limit > 0)) return balance > 0 ? 100 : 0;
  return Math.min(100, Math.max(0, Math.round((balance / limit) * 100)));
}

/**
 * Strips everything but digits and caps at 12 — what the UTR entry field
 * feeds every keystroke through, the same shape as
 * `jobs/otp.ts#sanitizeOtpChar` for a longer code.
 */
export function sanitizeUtrInput(input: string): string {
  return input.replace(/[^0-9]/g, "").slice(0, 12);
}

/** A UPI RRN is exactly 12 digits (docs/RIDER-APP.md §10 R3's brief). */
export function isValidUtr(value: string): boolean {
  return /^[0-9]{12}$/.test(value);
}

/**
 * A positive deposit amount, no more than what's owed. Matches the
 * confirmed server rule exactly — `CreateDepositDto`: `@Min(0.01)`, no
 * integer requirement, so a two-decimal amount is genuinely valid — this
 * refuses depositing more than the current balance, which the server
 * would refuse anyway, but a client-side refusal doesn't cost a round
 * trip. (The deposit sheet's own text input only accepts whole rupees —
 * a UI simplification for typing an amount of physical cash, not this
 * function pretending fractions are invalid.)
 */
export function isValidDepositAmount(amount: number, balance: number): boolean {
  return amount > 0 && amount <= balance;
}

export interface UpiDepositIntentParams {
  companyUpiId: string;
  /** Rupees, a positive integer (see `isValidDepositAmount`). */
  amount: number;
}

/**
 * `upi://pay?pa=…&pn=Homekrafted&am=…&cu=INR&tn=Cash%20deposit` — the exact
 * intent docs/RIDER-APP.md §2.4/R5c specifies. Every value goes through
 * `encodeURIComponent`, not only `tn`: a UPI ID contains `@`, which is
 * reserved in a query string, and some UPI apps refuse a raw one.
 */
export function buildUpiDepositIntentUrl({ companyUpiId, amount }: UpiDepositIntentParams): string {
  const params = [
    ["pa", companyUpiId],
    ["pn", "Homekrafted"],
    ["am", String(amount)],
    ["cu", "INR"],
    ["tn", "Cash deposit"],
  ]
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
  return `upi://pay?${params}`;
}
