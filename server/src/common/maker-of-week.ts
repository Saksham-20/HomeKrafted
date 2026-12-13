/**
 * "Maker of the week" (2026-12-13): one HomeKrafter an admin picks to lead
 * the home page and the week's social posts. Stored as the JSON setting
 * `makerOfTheWeek`; `{}` (or nothing) means no maker is picked.
 */
export interface MakerOfTheWeek {
  vendorId: string;
  /** One or two sentences in the admin's words, shown on the home page. */
  blurb: string;
  /** The Monday it was picked for, `YYYY-MM-DD`. */
  weekOf: string;
}

export const MAKER_BLURB_MAX = 280;

type Result = { ok: true; value: MakerOfTheWeek | null } | { ok: false; error: string };

/** The admin's input, checked: shape and length here; that the vendor exists is the caller's check. */
export function sanitiseMakerOfTheWeek(input: unknown): Result {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Maker of the week must be an object' };
  }
  const raw = input as Record<string, unknown>;
  if (raw.vendorId === undefined || raw.vendorId === '') return { ok: true, value: null };
  if (typeof raw.vendorId !== 'string' || raw.vendorId.length > 64) {
    return { ok: false, error: 'Choose a HomeKrafter for Maker of the week' };
  }
  const blurb = typeof raw.blurb === 'string' ? raw.blurb.trim() : '';
  if (blurb.length === 0) return { ok: false, error: 'Write a line or two about this maker' };
  if (blurb.length > MAKER_BLURB_MAX) {
    return { ok: false, error: `Keep the line about the maker under ${MAKER_BLURB_MAX} characters` };
  }
  const weekOf = typeof raw.weekOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.weekOf) ? raw.weekOf : '';
  if (!weekOf) return { ok: false, error: 'Give the week as a date' };
  return { ok: true, value: { vendorId: raw.vendorId, blurb, weekOf } };
}

/** What is stored, read defensively: anything unreadable is "nobody picked". */
export function parseStoredMakerOfTheWeek(raw: string | undefined): MakerOfTheWeek | null {
  if (!raw) return null;
  try {
    const result = sanitiseMakerOfTheWeek(JSON.parse(raw));
    return result.ok ? result.value : null;
  } catch {
    return null;
  }
}
