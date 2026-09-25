/**
 * Support contact info for the rider app. Mirrors `client/lib/support/
 * contact.ts`'s shape (a display string for reading, a digits-only `tel:`
 * target for dialling) — `rider/` doesn't compile `client/lib` (D2), so
 * this is a standalone copy rather than an import.
 *
 * **Placeholder, same number as the web support line.** Flagged in the
 * build report: confirm whether riders should reach a dedicated line
 * (their questions — cash limits, a stuck offer, a document rejection —
 * are a different queue from a buyer's) before this ships past a
 * developer's machine.
 */
export const SUPPORT_PHONE_DISPLAY = "+91 80 4718 2020";
export const SUPPORT_PHONE_TEL = "+918047182020";

/** `docs/RIDER-APP.md` R4 publishes these; drafted-but-not-yet-live per that milestone's own brief (they don't 404 today — R4 hasn't shipped `client/app/rider/terms|privacy`), same "placeholder, will change" status as `src/onboarding/legal-versions.ts`. */
export const RIDER_TERMS_URL = "https://homekrafted.in/rider/terms";
export const RIDER_PRIVACY_URL = "https://homekrafted.in/rider/privacy";
