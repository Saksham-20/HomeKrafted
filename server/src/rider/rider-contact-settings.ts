import type { AdminScope } from '@prisma/client';

/**
 * The three rider settings an admin edits on `/admin/settings` (R4 round
 * 2) — the two numbers a rider's Help and SOS screens dial and the UPI id
 * a deposit is sent to — and the rules for what may be stored in them.
 *
 * **They are `PlatformSetting` rows under the `rider.` prefix, and the
 * key is the request field.** `PATCH /admin/settings` writes whatever key
 * it was given straight to the row (`AdminSettingsService.update`), and
 * `RiderSettingsService` reads the same three rows, so there is one name
 * for each thing all the way down and no mapping to get wrong.
 *
 * **A blank value means "not set", and "not set" is a state the app
 * handles**: no support phone hides the call button, no emergency number
 * falls back to 112, no company UPI id hides the pay button and says "ask
 * support". Storing `''` therefore *is* the way to remove one — nothing here
 * ever stores a placeholder that somebody might dial or pay.
 *
 * Pure: no clock, no database.
 */
export const RIDER_SETTING_KEYS = ['rider.supportPhone', 'rider.emergencyPhone', 'rider.companyUpiId'] as const;
export type RiderSettingKey = (typeof RIDER_SETTING_KEYS)[number];

/** E.164: a plus, a country code that does not start with 0, and 8–15 digits in all. */
const E164 = /^\+[1-9]\d{7,14}$/;

/**
 * A phone number as it will be stored — spaces, hyphens and brackets
 * removed — or `''` for blank (unset), or `null` when it is not a number
 * that can be dialled from anywhere. Nobody types `+919876543210` without
 * spaces, so those are cleaned rather than refused; a number with no `+` is
 * refused, because a bare `9876543210` dials differently from every country
 * and the rider's phone is the one that has to place the call.
 */
export function normaliseRiderPhone(raw: string): string | null {
  const compact = raw.replace(/[\s\-()]/g, '');
  if (compact === '') return '';
  return E164.test(compact) ? compact : null;
}

/**
 * A UPI virtual payment address (`name@handle`), trimmed, or `''` for
 * blank, or `null` when it is not the shape of one. Shape only — whether
 * the address exists is something only the bank knows, which is why the rider
 * app shows it for a person to check before paying.
 */
const UPI_VPA = /^[a-z0-9._-]{2,256}@[a-z][a-z0-9]{1,63}$/i;

export function normaliseUpiId(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === '') return '';
  return UPI_VPA.test(trimmed) ? trimmed : null;
}

/**
 * **Two of the three are not the settings section's alone (R4 round 3).**
 * `PATCH /admin/settings` is gated by `settings`, and a `settings`-only
 * sub-admin could therefore type their own UPI id into `rider.companyUpiId`:
 * the rider app builds `upi://pay?pa=<that id>` and every cash deposit after
 * it goes to them — the finance boundary, crossed from a screen that is not
 * finance's. The same admin could repoint the number the SOS button dials.
 * So *changing* one of these also needs the section that owns the thing it
 * controls: deposits are `finance` (as `/admin/rider-deposits` and
 * `/admin/rider-payouts` are), the SOS queue is `riders` (as `/admin/sos` is).
 * The support phone stays on `settings` alone — it is a help-desk number, and
 * a wrong one costs a rider a phone call, not their money or their safety.
 *
 * The extra scope is asked only when the value actually changes, so a screen
 * that resends all three on every save does not lock a `settings` admin out of
 * the commission rate. One PATCH route serving two sections would be the
 * "belongs to two sections, belongs to neither" shape M47 warns about; this
 * keeps the route and adds the check, rather than moving the endpoint under a
 * client that already calls it.
 */
export const RIDER_SETTING_OWNING_SCOPE = {
  'rider.companyUpiId': 'finance',
  'rider.emergencyPhone': 'riders',
} as const satisfies Partial<Record<RiderSettingKey, AdminScope>>;

/** The keys whose change needs a section beyond `settings`. */
export type ScopedRiderSettingKey = keyof typeof RIDER_SETTING_OWNING_SCOPE;

/** Whether a change to `key` needs a section beyond `settings`. */
export function isScopedRiderSetting(key: RiderSettingKey): key is ScopedRiderSettingKey {
  return key in RIDER_SETTING_OWNING_SCOPE;
}

/** The sentence for a change the caller's sections do not cover — says which one to ask for. */
export function riderSettingScopeRefusal(key: ScopedRiderSettingKey): string {
  switch (key) {
    case 'rider.companyUpiId':
      return 'The company UPI id is where riders send their cash deposits, so changing it needs the finance section as well as settings. Ask an admin with the users scope to add it.';
    case 'rider.emergencyPhone':
      return 'The emergency number is what a rider’s SOS button dials, so changing it needs the riders section as well as settings. Ask an admin with the users scope to add it.';
  }
}

/** The sentence for a refused value — says what a good one looks like and that blank removes it. */
export function riderSettingRefusal(key: RiderSettingKey): string {
  switch (key) {
    case 'rider.supportPhone':
      return 'The rider support phone must be an international number such as +911800123456 (leave it blank to remove it).';
    case 'rider.emergencyPhone':
      return 'The rider emergency phone must be an international number such as +911800123456 (leave it blank to use 112).';
    case 'rider.companyUpiId':
      return 'The company UPI id must look like name@bank (leave it blank to remove it).';
  }
}

/** Normalises one setting's value, or `null` when it is refused. */
export function normaliseRiderSetting(key: RiderSettingKey, raw: string): string | null {
  return key === 'rider.companyUpiId' ? normaliseUpiId(raw) : normaliseRiderPhone(raw);
}
