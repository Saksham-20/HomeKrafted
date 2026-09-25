/**
 * The onboarding step order, what makes each step "done," and which
 * documents each vehicle type owes — the logic behind "a rider can quit
 * and resume" (docs/RIDER-APP.md R5a) and behind `POST /rider/me/submit`
 * refusing an incomplete application.
 *
 * `language` (the UI display language, `src/i18n`) is deliberately NOT
 * one of these steps — it has no server field, is asked once via a local
 * flag, and is gated separately in `app/(onboarding)/_layout.tsx`. These
 * are the ten steps that read and write `RiderMe`.
 */
import type { RiderDocumentKind, RiderMe, VehicleType } from "@/api/types";

export const ONBOARDING_STEPS = [
  "consents",
  "personal",
  "emergency",
  "vehicle",
  "identity",
  "bank",
  "documents",
  "zone",
  "kit",
  "review",
] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** Every vehicle type's required documents (R1: "ev_bike under 250W needs no DL/RC — treat ev_bike like bicycle"). */
export function requiredDocuments(vehicleType: VehicleType | undefined): RiderDocumentKind[] {
  const base: RiderDocumentKind[] = ["selfie", "aadhaar_front", "aadhaar_back", "pan", "bank_proof"];
  if (vehicleType === "scooter" || vehicleType === "motorcycle") {
    return [...base, "dl_front", "dl_back", "vehicle_rc", "vehicle_insurance", "vehicle_photo"];
  }
  // bicycle, ev_bike, and "not chosen yet" all get the base set — a step
  // that hasn't been reached yet must not report itself complete.
  return base;
}

function isMotorVehicle(vehicleType: VehicleType | undefined): boolean {
  return vehicleType === "scooter" || vehicleType === "motorcycle";
}

function hasDocument(me: Pick<RiderMe, "documents">, kind: RiderDocumentKind): boolean {
  return me.documents.some((d) => d.kind === kind);
}

function consentsComplete(me: RiderMe): boolean {
  return Boolean(
    me.consents.agreementAcceptedAt && me.consents.privacyAcceptedAt && me.consents.locationConsentAt && me.consents.bgvConsentAt,
  );
}

function personalComplete(me: RiderMe): boolean {
  return Boolean(
    me.fullName &&
      me.dateOfBirth &&
      me.homeLine1 &&
      me.homeCity &&
      me.homePincode &&
      me.languages &&
      me.languages.length > 0,
  );
}

function emergencyComplete(me: RiderMe): boolean {
  return Boolean(me.emergencyName && me.emergencyRelation && me.emergencyPhone);
}

function vehicleComplete(me: RiderMe): boolean {
  if (!me.vehicleType) return false;
  if (!isMotorVehicle(me.vehicleType)) return true;
  return Boolean(me.vehicleNumber && me.dlNumber && me.dlExpiry);
}

function identityComplete(me: RiderMe): boolean {
  return Boolean(me.aadhaarLast4 && me.panNumber);
}

function bankComplete(me: RiderMe): boolean {
  const hasUpi = Boolean(me.upiId);
  const hasAccount = Boolean(me.bankAccountName && me.bankAccountNumber && me.bankIfsc);
  return hasUpi || hasAccount;
}

function documentsComplete(me: RiderMe): boolean {
  return requiredDocuments(me.vehicleType).every((kind) => hasDocument(me, kind));
}

function zoneComplete(me: RiderMe): boolean {
  return Boolean(me.homeZoneId);
}

function kitComplete(me: RiderMe): boolean {
  return Boolean(me.tshirtSize);
}

const STEP_COMPLETE: Record<Exclude<OnboardingStep, "review">, (me: RiderMe) => boolean> = {
  consents: consentsComplete,
  personal: personalComplete,
  emergency: emergencyComplete,
  vehicle: vehicleComplete,
  identity: identityComplete,
  bank: bankComplete,
  documents: documentsComplete,
  zone: zoneComplete,
  kit: kitComplete,
};

/**
 * Where a rider who quit mid-application should land. Checks the steps in
 * order and returns the first one that is not yet complete, or
 * `"review"` once everything ahead of it is — so re-opening the app never
 * loses a rider's place, and never sends someone who finished every field
 * back to the start.
 */
export function firstIncompleteStep(me: RiderMe): OnboardingStep {
  for (const step of ONBOARDING_STEPS) {
    if (step === "review") return "review";
    if (!STEP_COMPLETE[step](me)) return step;
  }
  return "review";
}

/** For the review screen's "a few things are still needed" list, in step order — not the server's `missing` strings, which arrive only after a submit attempt. */
export function incompleteSteps(me: RiderMe): OnboardingStep[] {
  return ONBOARDING_STEPS.filter((step) => step !== "review" && !STEP_COMPLETE[step](me));
}
