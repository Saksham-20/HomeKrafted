/**
 * The documents a rider uploads: the app's `RiderDocumentKind`, its labels
 * and the lists `requiredDocuments` builds must agree with the server's
 * `SELF_UPLOADABLE_DOCUMENT_KINDS` (`server/src/rider/required-documents.ts`).
 *
 * The server's Prisma enum ALSO holds `police_verification`, and the app used
 * to carry it — a type member and a label for a document that
 * `POST /rider/documents/:kind` refuses, that no required list asks for and
 * that no admin route writes (its owner is an open question, R4 / §8 Q10). The
 * contract story proves the refusal against the real server; this is the
 * app-side half, with the ten kinds written out by hand.
 */
import type { RiderDocumentKind, VehicleType } from "@/api/types";
import { STRINGS } from "@/i18n/strings";
import { requiredDocuments } from "@/onboarding/steps";

/**
 * A `Record` over the union, so `tsc` (this file is inside its `include`)
 * refuses a kind added to `RiderDocumentKind` and missing here — and one
 * listed here that the type no longer has.
 */
const SELF_UPLOADABLE: Record<RiderDocumentKind, true> = {
  selfie: true,
  aadhaar_front: true,
  aadhaar_back: true,
  pan: true,
  dl_front: true,
  dl_back: true,
  vehicle_rc: true,
  vehicle_insurance: true,
  vehicle_photo: true,
  bank_proof: true,
};

const TEN = Object.keys(SELF_UPLOADABLE).sort();

test("the type has exactly the ten kinds the server lets a rider upload", () => {
  expect(TEN).toEqual([
    "aadhaar_back",
    "aadhaar_front",
    "bank_proof",
    "dl_back",
    "dl_front",
    "pan",
    "selfie",
    "vehicle_insurance",
    "vehicle_photo",
    "vehicle_rc",
  ]);
  expect(TEN).not.toContain("police_verification");
});

test("there is a label for exactly those ten — none for police_verification, which nothing in the app can show", () => {
  const labelled = Object.keys(STRINGS)
    .filter((key) => key.startsWith("documents.kind."))
    .map((key) => key.slice("documents.kind.".length))
    .sort();

  expect(labelled).toEqual(TEN);
});

test.each<VehicleType>(["bicycle", "ev_bike", "scooter", "motorcycle"])(
  "%s: every document the upload screens ask for is one the server accepts, each has a label, and police_verification is never asked for",
  (vehicle) => {
    const kinds = requiredDocuments(vehicle);

    for (const kind of kinds) {
      expect(TEN).toContain(kind);
      expect(`documents.kind.${kind}` in STRINGS).toBe(true);
    }
    expect(kinds as string[]).not.toContain("police_verification");
  },
);
