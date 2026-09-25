/**
 * Placeholder version strings for `POST /rider/me/consents`.
 *
 * `docs/RIDER-APP.md` R4 (not yet built) says these become exported
 * constants the server's consent DTO validates against
 * (`RIDER_AGREEMENT_VERSION`, `RIDER_PRIVACY_VERSION`), mirrored server-
 * side, once the real Rider Agreement and Privacy Policy pages exist at
 * `/rider/terms` and `/rider/privacy`. Until then there is no legal text
 * to version — this date-stamped placeholder exists only so the consents
 * screen has something to send, and it WILL need to change to whatever
 * R4 actually publishes. Flagged in the build report.
 */
export const RIDER_AGREEMENT_VERSION = "draft-2026-09-14";
export const RIDER_PRIVACY_VERSION = "draft-2026-09-14";
