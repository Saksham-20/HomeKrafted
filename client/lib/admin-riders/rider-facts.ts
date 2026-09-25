import { formatDate } from "@/lib/format";
import type { AdminRiderDetail, AdminRiderConsents } from "@/lib/types/rider-admin";

/**
 * Small read-only formatters for the rider detail page. Each returns
 * `undefined` for "the rider has not given this", which the screen prints
 * as "Not provided" — an empty string would read as a blank the admin has
 * to wonder about.
 */

/**
 * A `tel:` link for a phone number, or `undefined` when it is not one — so a
 * row that carries a rider's number can be tapped to call them, and a value
 * that only looks like a number is printed as text instead of a dead link.
 *
 * Keeps digits and a leading `+`, drops spaces, hyphens and brackets. Seven to
 * fifteen digits is the shortest local number to the longest E.164 one.
 */
export function telHref(phone: string | null | undefined): string | undefined {
  if (!phone) return undefined;
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return undefined;
  return `tel:${trimmed.startsWith("+") ? "+" : ""}${digits}`;
}

/** One line: line 1, line 2, city, pincode — whatever of it exists. */
export function homeAddress(
  rider: Pick<AdminRiderDetail, "homeLine1" | "homeLine2" | "homeCity" | "homePincode">,
): string | undefined {
  const parts = [rider.homeLine1, rider.homeLine2, rider.homeCity, rider.homePincode]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(", ") : undefined;
}

/**
 * Only the last four Aadhaar digits are ever stored (D12), so this is
 * what "the number" looks like — the masked form makes that visible
 * instead of leaving an admin to wonder whether four digits is a bug.
 */
export function aadhaarMasked(last4: string | undefined): string | undefined {
  return last4 ? `•••• •••• ${last4}` : undefined;
}

/**
 * What the application section says about an Aadhaar. **True of the typed number
 * and not of the photographs**: it was "never stored in full — only the last
 * four digits exist", which a rider who photographed the whole card made false —
 * the app never asks them to cover it in the picture and the server does not
 * redact it. The reviewer is told what the photos are and what to check
 * (`documentReviewHint`, on each Aadhaar document row).
 */
export const AADHAAR_STORAGE_NOTE =
  "The Aadhaar number is stored only as its last four digits. The photos of the card, under Documents, are kept as the rider took them — so check each one covers the rest of the number.";

export function emergencyContact(
  rider: Pick<AdminRiderDetail, "emergencyName" | "emergencyRelation" | "emergencyPhone">,
): string | undefined {
  const who = [rider.emergencyName?.trim(), rider.emergencyRelation?.trim() && `(${rider.emergencyRelation.trim()})`]
    .filter(Boolean)
    .join(" ");
  const line = [who, rider.emergencyPhone?.trim()].filter(Boolean).join(" · ");
  return line || undefined;
}

export interface ConsentRow {
  key: string;
  label: string;
  version?: string;
  at?: string;
}

/** The four consents, in the order the rider gave them, each with its version where it has one. */
export function consentRows(consents: AdminRiderConsents): ConsentRow[] {
  return [
    {
      key: "agreement",
      label: "Rider agreement",
      version: consents.agreementVersion,
      at: consents.agreementAcceptedAt,
    },
    {
      key: "privacy",
      label: "Privacy policy",
      version: consents.privacyVersion,
      at: consents.privacyAcceptedAt,
    },
    { key: "location", label: "Location while on duty", at: consents.locationConsentAt },
    { key: "bgv", label: "Background verification", at: consents.bgvConsentAt },
  ];
}

/** "25 Sep 2026, 09:00" — the date with the time, for a consent or an SOS. Runtime zone, so only ever call it after mount. */
export function formatDateTime(iso: string): string {
  return formatDate(iso, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
