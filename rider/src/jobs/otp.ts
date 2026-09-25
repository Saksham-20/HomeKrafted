/**
 * The 4-box delivery-OTP entry's pure half. `components/OtpInput.tsx` is
 * four `TextInput`s in a row; every keystroke goes through
 * `sanitizeOtpChar` before it lands in state, so a pasted 4-digit string
 * dropped into one box, a non-numeric key, or an autofill suggestion
 * can't corrupt what gets sent to `POST /rider/jobs/:id/deliver`.
 */

/** One box's value: digits only, and only the LAST one typed — a box holds one digit, not a running string. */
export function sanitizeOtpChar(input: string): string {
  const digits = input.replace(/[^0-9]/g, "");
  return digits.slice(-1);
}

/**
 * A paste (or autofill) landing the whole code in one box: split it across
 * the remaining boxes starting at `startIndex`, silently dropping
 * anything past 4 digits total rather than throwing.
 */
export function distributeOtpPaste(current: string[], startIndex: number, pasted: string): string[] {
  const digits = pasted.replace(/[^0-9]/g, "").split("");
  const next = [...current];
  let cursor = startIndex;
  for (const digit of digits) {
    if (cursor >= next.length) break;
    next[cursor] = digit;
    cursor += 1;
  }
  return next;
}

export function isCompleteOtp(boxes: string[]): boolean {
  return boxes.length === 4 && boxes.every((d) => /^[0-9]$/.test(d));
}

export function joinOtp(boxes: string[]): string {
  return boxes.join("");
}

export const EMPTY_OTP: string[] = ["", "", "", ""];
