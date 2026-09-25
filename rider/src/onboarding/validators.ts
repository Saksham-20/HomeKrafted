/**
 * Client-side pre-validation mirroring the server DTO rules named in
 * `docs/RIDER-APP.md` R1 (`server/src/rider/dto/*` does not exist yet —
 * these are written from the brief's own regex list so a rider gets an
 * inline error before a round trip, not instead of one).
 *
 * Every function is pure and, per the CLAUDE.md M12 rule repeated in the
 * R2 cross-cutting rules ("no clock reads inside pure functions"),
 * `isAdult` takes `now` rather than reading `Date.now()` itself — the
 * screen that uses it supplies the clock once.
 */
import { normalizePhone } from "@/auth/phone";

/** 18+ from a `YYYY-MM-DD` date of birth. */
export function isAdult(dateOfBirth: string, now: Date): boolean {
  const dob = parseIsoDate(dateOfBirth);
  if (!dob) return false;
  const eighteenthBirthday = new Date(dob.getFullYear() + 18, dob.getMonth(), dob.getDate());
  return eighteenthBirthday.getTime() <= now.getTime();
}

function parseIsoDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d));
  if (Number.isNaN(date.getTime())) return null;
  // Reject a rolled-over date like 2026-02-30 -> 2026-03-02.
  if (date.getMonth() !== Number(mo) - 1 || date.getDate() !== Number(d)) return null;
  return date;
}

export function isValidPincode(value: string): boolean {
  return /^\d{6}$/.test(value.trim());
}

/** After uppercase + strip-spaces, matching the server's `^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$`. */
export function normalizeVehicleNumber(value: string): string {
  return value.toUpperCase().replace(/\s+/g, "");
}

export function isValidVehicleNumber(value: string): boolean {
  return /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(normalizeVehicleNumber(value));
}

export function isValidPan(value: string): boolean {
  return /^[A-Z]{5}\d{4}[A-Z]$/.test(value.trim().toUpperCase());
}

export function isValidIfsc(value: string): boolean {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(value.trim().toUpperCase());
}

/** Exactly 4 digits — a 12-digit Aadhaar is refused with a specific sentence, not silently trimmed. */
export function isValidAadhaarLast4(value: string): boolean {
  return /^\d{4}$/.test(value.trim());
}

export const AADHAAR_FULL_NUMBER_ERROR = "Only the last 4 digits — never the full Aadhaar number.";

export { looksLikeIndianMobile } from "@/auth/phone";

/** The emergency contact must be a different number from the rider's own signed-in phone. */
export function isDistinctFromOwnPhone(emergencyPhone: string, ownPhone: string | undefined): boolean {
  if (!ownPhone) return true;
  return normalizePhone(emergencyPhone) !== normalizePhone(ownPhone);
}

export function accountNumbersMatch(a: string, b: string): boolean {
  return a.trim().length > 0 && a.trim() === b.trim();
}
