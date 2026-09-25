/**
 * Free text a rider typed — their name, the reason they gave for closing an
 * account — on its way into a message an admin receives (R4).
 *
 * **Why it is cleaned.** An SOS and a deletion notice are sent from the
 * platform's own sender, by SMS and WhatsApp as plain text and into the
 * in-app inbox with no escaping at all (only the email path escapes HTML).
 * A rider's name is only length-checked at the application form, so it
 * could read "X. Call +91… now. Open http://evil.example", and an admin who
 * trusts an SOS from the platform's own number would read it as an
 * instruction from the platform. Nothing here can make text safe to *obey*;
 * it removes the things that let a sentence pose as something else — a line
 * break that starts a fake message of its own, a link, a control or
 * direction-override character — and caps how much a single field can say.
 *
 * **What it deliberately does not do.** It does not try to spot bare
 * domains or phone numbers: "Mr.Singh" and "St.Mary" are people, and an SOS
 * that lost the rider's name to a guess is worse than one that kept an odd
 * one. The phone number an admin is told to call always comes from the
 * rider's account, never from this text.
 *
 * Pure: no clock, no database.
 */

/** A scheme URL (`https://…`), `www.…`, or a scheme that acts without slashes (`tel:`, `mailto:`, `javascript:`…). */
const LINK = /\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.|(?:mailto|tel|sms|whatsapp|javascript|data):)\S*/gi;

/**
 * Code point ranges that are never part of a name or a sentence: C0/C1
 * controls (newline and tab included), the line and paragraph separators,
 * zero-width characters, the bidi embeddings/overrides/isolates and the
 * byte-order mark. Held as numbers rather than a pattern so the source has
 * no invisible characters in it and no control-character regex to excuse.
 */
const INVISIBLE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x2028, 0x2029],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2066, 0x2069],
  [0xfeff, 0xfeff],
];

function isInvisible(character: string): boolean {
  const codePoint = character.codePointAt(0) ?? 0;
  return INVISIBLE_RANGES.some(([low, high]) => codePoint >= low && codePoint <= high);
}

/** What a name is shown as in an alert. A display name is short; anything longer is somebody saying something else. */
export const ALERT_NAME_MAX = 40;

/** What of a rider's own reason reaches an admin's notice. The form allows 500; a notice is not the place for a letter. */
export const ALERT_REASON_MAX = 300;

/**
 * `input` as one line of plain text, at most `max` characters (counted in
 * whole characters, so an emoji is never cut in half). Empty when nothing
 * is left — the caller supplies its own fallback ("A rider").
 */
export function plainLabel(input: string | null | undefined, max: number): string {
  // Invisible characters first, so one hidden inside a link cannot keep the
  // link from being recognised; links next; whitespace last, once everything
  // that was removed has left a gap to collapse.
  const cleaned = Array.from(String(input ?? ''))
    .map((character) => (isInvisible(character) ? ' ' : character))
    .join('')
    .replace(LINK, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const characters = Array.from(cleaned);
  if (characters.length <= max) return cleaned;
  return `${characters.slice(0, Math.max(0, max - 1)).join('').trimEnd()}…`;
}
