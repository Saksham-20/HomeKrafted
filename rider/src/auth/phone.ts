/**
 * A loose Indian mobile shape — deliberately looser than the server's
 * `libphonenumber-js` parser (`server/src/auth/identifier.util.ts`), the
 * same "client stays looser" rule `client/lib/auth/identifier.ts`
 * documents: a false positive here costs one request and a clear server
 * 400; a false negative strands somebody at a dead "Send code" button
 * with a valid number typed in and nothing to fix. Never tighten this to
 * match the server.
 */
export function looksLikeIndianMobile(value: string): boolean {
  const digits = value.replace(/[\s-]/g, "");
  return /^(\+?91)?[6-9]\d{9}$/.test(digits);
}

/**
 * Strips spaces/dashes and a leading country-code `+91`/`91`, for
 * comparing two numbers regardless of how each was typed.
 *
 * The bare-`91` strip only fires when the digit count says a country
 * code is actually present (12 digits) — a plain 10-digit mobile number
 * that happens to start with 9 and 1, like `9123456780`, is a real
 * number and stripping its first two digits would silently compare the
 * wrong 8 digits.
 */
export function normalizePhone(value: string): string {
  const digits = value.replace(/[\s-]/g, "");
  if (digits.startsWith("+91") && digits.length === 13) return digits.slice(3);
  if (digits.startsWith("91") && digits.length === 12) return digits.slice(2);
  return digits.replace(/^\+/, "");
}
