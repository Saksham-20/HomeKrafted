/**
 * The current Rider Agreement and Rider Privacy Policy, by version string
 * (R4, docs/RIDER-APP.md §7).
 *
 * **These three constants are the server's half of a two-sided fact.** The
 * documents themselves are pages on the website (`/rider/terms`,
 * `/rider/privacy`); what a rider accepts is a *version string*, recorded
 * on `Rider.agreementVersion` / `Rider.privacyVersion` with the instant
 * they accepted it. That is what makes "which wording did this person
 * agree to" answerable a year on: not by guessing from `updatedAt`, but by
 * reading a string that names a published text.
 *
 * `POST /rider/me/consents` refuses any version that is not the current
 * one (`staleConsentSentence` below), so an app build that shipped before
 * the text changed cannot quietly record an acceptance of words the rider
 * was never shown. The app reads the current values from
 * `GET /rider/legal` rather than hardcoding them for the same reason.
 *
 * **Changing the wording means changing the version here, in the same
 * commit as the website page.** There is no re-consent flow in R4: a rider
 * who accepted an older (or the pre-R4 draft) string keeps it as recorded,
 * and only a *new* acceptance is held to the current one.
 *
 * Format: `<effective date>.<revision within that day>`.
 */
export const RIDER_AGREEMENT_VERSION = '2026-09-26.1';
export const RIDER_PRIVACY_VERSION = '2026-09-26.1';

/** The date both documents took effect, shown on the pages and returned by `GET /rider/legal`. */
export const RIDER_LEGAL_EFFECTIVE_DATE = '2026-09-26';

/** India's single emergency number — used until a platform-specific one is configured. */
export const DEFAULT_EMERGENCY_PHONE = '112';

/**
 * The sentence for an out-of-date consent, or `null` when whatever was
 * sent is current (or nothing was sent).
 *
 * Pure: it takes the two versions the caller sent and reads the constants
 * above. A field the request left out is not checked — the consents route
 * treats each of its four inputs as independent (`RiderConsentsDto`), and a
 * rider who accepts only the privacy policy today must not be refused for
 * an agreement they did not send.
 *
 * The wording says what to do next ("reopen it") and names the likeliest
 * cause ("the app may be out of date"), because the person reading it is
 * standing in an onboarding screen that just refused a checkbox.
 */
export function staleConsentSentence(sent: {
  agreementVersion?: string;
  privacyVersion?: string;
}): string | null {
  const stale: string[] = [];
  if (sent.agreementVersion !== undefined && sent.agreementVersion !== RIDER_AGREEMENT_VERSION) {
    stale.push('Rider Agreement');
  }
  if (sent.privacyVersion !== undefined && sent.privacyVersion !== RIDER_PRIVACY_VERSION) {
    stale.push('Privacy Policy');
  }
  if (stale.length === 0) return null;

  const which = stale.join(' and ');
  const verb = stale.length === 1 ? 'has' : 'have';
  return (
    `The ${which} ${verb} changed since this screen was loaded, so your acceptance was not recorded. ` +
    `Reopen the ${which.toLowerCase()} and accept it again — your app may also be out of date, so update it if the problem continues.`
  );
}

export interface RiderLegalResponse {
  agreementVersion: string;
  privacyVersion: string;
  effectiveDate: string;
  agreementUrl: string;
  privacyUrl: string;
  supportPhone: string | null;
  emergencyPhone: string;
}

/**
 * `GET /rider/legal`'s body. Pure — the controller reads the settings and
 * the site origin and hands them in. The URLs are absolute because the
 * rider app is not on the website's origin and has nothing to resolve a
 * relative path against; the origin is the server's own `siteUrl` (the one
 * canonical public origin every emailed link already uses), so a staging
 * box never links production's pages.
 */
export function buildRiderLegal(input: {
  siteUrl: string;
  supportPhone: string | null;
  emergencyPhone: string;
}): RiderLegalResponse {
  const site = input.siteUrl.replace(/\/+$/, '');
  return {
    agreementVersion: RIDER_AGREEMENT_VERSION,
    privacyVersion: RIDER_PRIVACY_VERSION,
    effectiveDate: RIDER_LEGAL_EFFECTIVE_DATE,
    agreementUrl: `${site}/rider/terms`,
    privacyUrl: `${site}/rider/privacy`,
    supportPhone: input.supportPhone,
    emergencyPhone: input.emergencyPhone,
  };
}
