/**
 * `GET /rider/legal` (docs/RIDER-APP.md R4) — the current agreement and
 * privacy versions, their public URLs, the effective date and the two
 * phone numbers the app shows.
 *
 * **The app has no version constants of its own.** It used to (a
 * `draft-2026-09-14` placeholder, and `homekrafted.in/rider/...` links
 * guessed before the pages existed); a consent posted against a version
 * string the app made up is a record of agreement to a document nobody
 * showed the rider. Whatever `POST /rider/me/consents` sends, it sends
 * from what this returned.
 *
 * The answer is checked rather than trusted: a body with no usable version
 * or URL is refused here, so a proxy page or a half-deployed server
 * cannot turn into a consent step that appears to work and records
 * `undefined`.
 */
import { EMERGENCY_NUMBER } from "@/sos/triggerSos";
import { ApiError, http } from "./http";
import type { RiderLegal } from "./types";

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Pure, so a spec can hand it the shapes a broken server produces. Only
 * the fields a consent or a document link cannot work without are
 * required; the two phone numbers degrade (`supportPhone` to `null`,
 * which hides the call button; `emergencyPhone` to `112`).
 */
export function parseRiderLegal(raw: unknown): RiderLegal {
  const body = (raw ?? {}) as Record<string, unknown>;
  if (
    !nonEmptyString(body.agreementVersion) ||
    !nonEmptyString(body.privacyVersion) ||
    !nonEmptyString(body.agreementUrl) ||
    !nonEmptyString(body.privacyUrl)
  ) {
    throw new ApiError(200, "BAD_RESPONSE", "We couldn't read the latest Rider Agreement details. Please try again.");
  }
  return {
    agreementVersion: body.agreementVersion,
    privacyVersion: body.privacyVersion,
    effectiveDate: nonEmptyString(body.effectiveDate) ? body.effectiveDate : "",
    agreementUrl: body.agreementUrl,
    privacyUrl: body.privacyUrl,
    supportPhone: nonEmptyString(body.supportPhone) ? body.supportPhone.trim() : null,
    emergencyPhone: nonEmptyString(body.emergencyPhone) ? body.emergencyPhone.trim() : EMERGENCY_NUMBER,
  };
}

export async function getRiderLegal(): Promise<RiderLegal> {
  return parseRiderLegal(await http.get<unknown>("/rider/legal"));
}
