/**
 * What the consent step shows and what it sends — pure, so the rules that
 * matter are testable without mounting a screen:
 *
 * 1. **No versions, no checkboxes.** Until `GET /rider/legal` has answered
 *    nothing is checked and nothing can be, because a tick recorded
 *    against a document whose version the app never obtained is a consent
 *    to nothing in particular.
 * 2. **A resumed step pre-checks a document only when the rider accepted
 *    THIS version.** One who accepted an older string keeps it as recorded
 *    (the server does not re-consent in R4), but the box they see now is
 *    for the document in force now, so it starts unticked.
 * 3. **The request carries the server's versions**, never a constant.
 */
import type { RiderConsentState, RiderLegal, SubmitConsentsRequest } from "@/api/types";

export interface ConsentChecks {
  agreement: boolean;
  privacy: boolean;
  location: boolean;
  bgv: boolean;
}

export const NO_CONSENT_CHECKS: ConsentChecks = { agreement: false, privacy: false, location: false, bgv: false };

export function initialConsentChecks(consents: RiderConsentState, legal: RiderLegal | null): ConsentChecks {
  if (!legal) return NO_CONSENT_CHECKS;
  return {
    agreement: Boolean(consents.agreementAcceptedAt) && consents.agreementVersion === legal.agreementVersion,
    privacy: Boolean(consents.privacyAcceptedAt) && consents.privacyVersion === legal.privacyVersion,
    location: Boolean(consents.locationConsentAt),
    bgv: Boolean(consents.bgvConsentAt),
  };
}

/** The identity of the pair of documents a tick was made against. */
export function legalVersionKey(legal: RiderLegal | null): string {
  return legal ? `${legal.agreementVersion}|${legal.privacyVersion}` : "";
}

export function allConsentsChecked(checks: ConsentChecks): boolean {
  return checks.agreement && checks.privacy && checks.location && checks.bgv;
}

export function buildConsentsRequest(legal: RiderLegal, checks: ConsentChecks): SubmitConsentsRequest {
  return {
    agreementVersion: legal.agreementVersion,
    privacyVersion: legal.privacyVersion,
    location: checks.location,
    bgv: checks.bgv,
  };
}
