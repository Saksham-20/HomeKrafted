/**
 * The version of each rider legal document, and the date they took effect.
 *
 * **These three literals are mirrored by hand in
 * `server/src/rider/legal-versions.ts`**, which is what
 * `POST /rider/me/consents` validates a rider's acceptance against and what
 * `GET /rider/legal` reports to the app. `client/` and `server/` are
 * separate packages, so nothing imports one from the other; a parity spec
 * holds the two in step, and reads them with a regex — which is why each is
 * one line of the exact shape `export const NAME = "value";`. Keep it that
 * way: a wrapped line or an `as const` makes the parity check read nothing.
 *
 * **Bump the version whenever the wording of the document changes** (and
 * `RIDER_LEGAL_EFFECTIVE_DATE` when the new wording takes effect). The
 * format is `YYYY-MM-DD.N` — the date it took effect, then a counter for a
 * second change on the same day.
 */
export const RIDER_AGREEMENT_VERSION = "2026-09-26.1";
export const RIDER_PRIVACY_VERSION = "2026-09-26.1";
export const RIDER_LEGAL_EFFECTIVE_DATE = "2026-09-26";
