/**
 * The three rider settings on `/admin/settings` (R4 round 2, contract S-6) —
 * the number the rider app's Help and SOS screens call for support, the
 * emergency number the SOS screen dials, and the UPI id riders send cash
 * deposits to — and the rules for typing them.
 *
 * **They travel under their `PlatformSetting` names.** `GET`/`PATCH
 * /admin/settings` carry them as the flat keys `"rider.supportPhone"`,
 * `"rider.emergencyPhone"` and `"rider.companyUpiId"` (the server names the
 * request field after the row it writes, so there is no mapping to get wrong
 * on its side). This file is the one place that knows those spellings; the
 * screen speaks `supportPhone`, `emergencyPhone`, `companyUpiId`.
 *
 * **A blank value means "not set", and "not set" is a state the app
 * handles** — no support phone hides the call button, no emergency number
 * falls back to 112, no company UPI id hides the pay button and says "ask
 * support". Storing `""` is the way to remove one, so blank is a real value
 * that is sent, not an omitted field.
 *
 * **Validation here is looser than the server's, in the same direction as
 * the two identifier parsers (M17).** A false positive costs one request and
 * the server's own sentence, shown as written; a false negative strands an
 * admin at a refused Save with a valid number typed in. So this refuses only
 * what can never be right (letters, a length no phone has, a UPI id with no
 * `@`) and leaves the exact shape — E.164 with a country code, the UPI
 * handle's character set — to the server. Pure: no clock, no network.
 */

export interface RiderContactSettings {
  supportPhone: string;
  emergencyPhone: string;
  companyUpiId: string;
}

export type RiderSettingField = keyof RiderContactSettings;

/** In the order the form asks them — which is the order a failed save focuses the first problem in. */
export const RIDER_SETTING_FIELDS: readonly RiderSettingField[] = ["supportPhone", "emergencyPhone", "companyUpiId"];

/** The spellings on the wire. */
export const RIDER_SETTING_WIRE: Record<RiderSettingField, string> = {
  supportPhone: "rider.supportPhone",
  emergencyPhone: "rider.emergencyPhone",
  companyUpiId: "rider.companyUpiId",
};

/** The server's caps on the request fields (`UpdateSettingsDto`): a phone 40 characters, a UPI id 320. */
export const PHONE_MAX = 40;
export const UPI_MAX = 320;

function stringOr(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * The three settings out of a `GET`/`PATCH /admin/settings` body, or
 * `undefined` when the body carries **none** of the three keys — a server older
 * than S-6, which the screen says plainly rather than showing three blank
 * fields an admin might fill in and save into nothing. A key that is missing
 * or not a string alongside one that is present reads blank ("not set").
 */
export function riderSettingsFromWire(raw: unknown): RiderContactSettings | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const body = raw as Record<string, unknown>;
  if (!RIDER_SETTING_FIELDS.some((field) => RIDER_SETTING_WIRE[field] in body)) return undefined;
  return {
    supportPhone: stringOr(body[RIDER_SETTING_WIRE.supportPhone]),
    emergencyPhone: stringOr(body[RIDER_SETTING_WIRE.emergencyPhone]),
    companyUpiId: stringOr(body[RIDER_SETTING_WIRE.companyUpiId]),
  };
}

/** A `PATCH` body carrying only the fields in `patch`, under their wire names. */
export function riderSettingsToWire(patch: Partial<RiderContactSettings>): Record<string, string> {
  const body: Record<string, string> = {};
  for (const field of RIDER_SETTING_FIELDS) {
    const value = patch[field];
    if (value !== undefined) body[RIDER_SETTING_WIRE[field]] = value;
  }
  return body;
}

/** A phone as the server stores it: spaces, hyphens and brackets removed. */
export function compactPhone(raw: string): string {
  return raw.replace(/[\s\-()]/g, "");
}

/**
 * `null` when a phone box is usable (blank is — it removes the number),
 * otherwise the sentence saying what to fix. Refuses only what is never a
 * phone number.
 */
export function checkRiderPhone(raw: string): string | null {
  const compact = compactPhone(raw);
  if (compact === "") return null;
  if (compact.length > PHONE_MAX) return `Keep it under ${PHONE_MAX} characters.`;
  if (!/^\+?\d+$/.test(compact)) {
    return "Use digits, with the country code first, like +911800123456. Spaces, hyphens and brackets are fine; letters aren’t.";
  }
  const digits = compact.replace(/\D/g, "").length;
  if (digits < 7 || digits > 15) {
    return `A phone number has between 7 and 15 digits, country code included — this has ${digits}.`;
  }
  return null;
}

/**
 * A nudge, not a refusal, for a number typed without the country code: the
 * server refuses it (a bare 9876543210 dials differently from every country
 * and the rider's own phone is the one that must place the call), and saying
 * so while somebody types is kinder than saying it after Save. `null` when
 * there is nothing to say.
 */
export function phoneAdvice(raw: string): string | null {
  const compact = compactPhone(raw);
  if (compact === "" || compact.startsWith("+")) return null;
  if (checkRiderPhone(raw) !== null) return null;
  return "Start with a + and the country code — for India, +91. A number without one is refused.";
}

/** `null` when the UPI box is usable (blank is), otherwise the sentence saying what to fix. */
export function checkCompanyUpiId(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  if (trimmed.length > UPI_MAX) return `Keep it under ${UPI_MAX} characters.`;
  if (!/^[^\s@]+@[^\s@]+$/.test(trimmed)) {
    return "A UPI id looks like name@bank — one @, with no spaces.";
  }
  return null;
}

export type RiderSettingErrors = Partial<Record<RiderSettingField, string>>;

/** Every field's problem at once, so a save can mark them all and focus the first. */
export function validateRiderSettings(draft: RiderContactSettings): RiderSettingErrors {
  const errors: RiderSettingErrors = {};
  const support = checkRiderPhone(draft.supportPhone);
  const emergency = checkRiderPhone(draft.emergencyPhone);
  const upi = checkCompanyUpiId(draft.companyUpiId);
  if (support) errors.supportPhone = support;
  if (emergency) errors.emergencyPhone = emergency;
  if (upi) errors.companyUpiId = upi;
  return errors;
}

/** The first field with a problem, in the order the form asks them. */
export function firstProblemField(errors: RiderSettingErrors): RiderSettingField | undefined {
  return RIDER_SETTING_FIELDS.find((field) => errors[field] !== undefined);
}

/** What one field would be sent as: a phone compacted, a UPI id trimmed. */
function sendable(field: RiderSettingField, value: string): string {
  return field === "companyUpiId" ? value.trim() : compactPhone(value);
}

/**
 * The fields that differ from what is stored, in the form they would be sent.
 * **Only what changed goes on the wire**, so saving a new UPI id does not
 * rewrite (and re-audit) two phone numbers nobody touched — and a blank that
 * was already blank is not a change. Typing the same number with different
 * spaces is not one either.
 */
export function changedRiderSettings(initial: RiderContactSettings, draft: RiderContactSettings): Partial<RiderContactSettings> {
  const changed: Partial<RiderContactSettings> = {};
  for (const field of RIDER_SETTING_FIELDS) {
    const next = sendable(field, draft[field]);
    if (next !== sendable(field, initial[field])) changed[field] = next;
  }
  return changed;
}

export function hasRiderSettingChanges(initial: RiderContactSettings, draft: RiderContactSettings): boolean {
  return Object.keys(changedRiderSettings(initial, draft)).length > 0;
}

/**
 * What the rider app cannot do yet because a setting is blank — the reason a
 * blank matters, in the words an admin acts on. The emergency number is never
 * a gap: blank means the default (112), which the SOS screen always has.
 */
export function riderSettingGaps(settings: RiderContactSettings): string[] {
  const gaps: string[] = [];
  if (settings.supportPhone.trim() === "") gaps.push("The rider app’s call-support button is hidden.");
  if (settings.companyUpiId.trim() === "") {
    gaps.push("The rider app’s pay-by-UPI button is hidden, and riders are told to ask support how to deposit cash.");
  }
  return gaps;
}
