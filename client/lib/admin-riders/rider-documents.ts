import type {
  AdminRiderDocument,
  RiderDocumentKind,
  RiderDocumentStatus,
  RiderVehicleType,
} from "@/lib/types/rider-admin";

/**
 * The documents checklist (R4). The detail read returns only the
 * documents a rider has *uploaded*, so a missing required one is simply
 * absent from it — and absence is the thing an admin most needs to see
 * before approving. This rebuilds the list of what is required and lays
 * each uploaded document over it.
 *
 * **Looser than the server, on purpose** (the two-parsers rule): the
 * server's `requiredDocumentKinds` is the authority and `approve` refuses
 * on it. This mirror only decides what to *print*, and it never disables
 * a button — a mirror that drifted and disabled Approve would strand an
 * admin behind a rule the server no longer has, where a hint that is
 * wrong costs one 400 with the server's own sentence.
 */

export const DOCUMENT_LABEL: Record<RiderDocumentKind, string> = {
  selfie: "Selfie",
  aadhaar_front: "Aadhaar card (front)",
  aadhaar_back: "Aadhaar card (back)",
  pan: "PAN card",
  dl_front: "Driving licence (front)",
  dl_back: "Driving licence (back)",
  vehicle_rc: "Vehicle registration (RC)",
  vehicle_insurance: "Vehicle insurance",
  vehicle_photo: "Vehicle photo with number plate",
  bank_proof: "Bank account proof",
  police_verification: "Police verification",
};

export const DOCUMENT_STATUS_LABEL: Record<RiderDocumentStatus, string> = {
  pending: "Needs review",
  approved: "Approved",
  rejected: "Rejected",
};

export const DOCUMENT_STATUS_TONE: Record<RiderDocumentStatus, "gold" | "success" | "danger"> = {
  pending: "gold",
  approved: "success",
  rejected: "danger",
};

/** Display order. The enum's own, so a checklist reads identity → vehicle → bank. */
const ORDER: RiderDocumentKind[] = [
  "selfie",
  "aadhaar_front",
  "aadhaar_back",
  "pan",
  "dl_front",
  "dl_back",
  "vehicle_rc",
  "vehicle_insurance",
  "vehicle_photo",
  "bank_proof",
  "police_verification",
];

const BASE: RiderDocumentKind[] = ["selfie", "aadhaar_front", "aadhaar_back", "pan", "bank_proof"];
const MOTOR: RiderDocumentKind[] = [
  "dl_front",
  "dl_back",
  "vehicle_rc",
  "vehicle_insurance",
  "vehicle_photo",
];

/**
 * Only a motor vehicle needs a licence, a registration, insurance and a
 * plate photo — `ev_bike` is a sub-250W electric cycle and counts as a
 * bicycle, as on the server. No vehicle type yet means the base set.
 */
export function requiredDocumentKinds(vehicleType: RiderVehicleType | undefined): RiderDocumentKind[] {
  const motor = vehicleType === "scooter" || vehicleType === "motorcycle";
  const required = new Set<RiderDocumentKind>(motor ? [...BASE, ...MOTOR] : BASE);
  return ORDER.filter((kind) => required.has(kind));
}

export interface ChecklistRow {
  kind: RiderDocumentKind;
  label: string;
  required: boolean;
  /** Absent means it has not been uploaded. */
  document?: AdminRiderDocument;
}

/** Required kinds (uploaded or not), then anything else the rider uploaded, in display order. */
export function documentChecklist(
  vehicleType: RiderVehicleType | undefined,
  documents: AdminRiderDocument[],
): ChecklistRow[] {
  const required = new Set(requiredDocumentKinds(vehicleType));
  const byKind = new Map(documents.map((doc) => [doc.kind, doc]));
  return ORDER.filter((kind) => required.has(kind) || byKind.has(kind)).map((kind) => ({
    kind,
    label: DOCUMENT_LABEL[kind],
    required: required.has(kind),
    document: byKind.get(kind),
  }));
}

/** Required documents that are missing, pending or rejected — what `approve` will refuse on. */
export function unapprovedRequired(
  vehicleType: RiderVehicleType | undefined,
  documents: AdminRiderDocument[],
): RiderDocumentKind[] {
  const byKind = new Map(documents.map((doc) => [doc.kind, doc]));
  return requiredDocumentKinds(vehicleType).filter((kind) => byKind.get(kind)?.status !== "approved");
}

/** The line above Approve. `null` when nothing stands in the way. */
export function approvalHint(
  vehicleType: RiderVehicleType | undefined,
  documents: AdminRiderDocument[],
): string | null {
  const missing = unapprovedRequired(vehicleType, documents);
  if (missing.length === 0) return null;
  return `Not approved yet: ${missing.map((kind) => DOCUMENT_LABEL[kind]).join(", ")}. Approval is refused until every required document is approved.`;
}

/**
 * What a reviewer checks on an Aadhaar photograph before approving it.
 *
 * **Nothing masks the card.** The rider app asks for the first 8 digits to be
 * covered (D12), and the server only re-encodes the image — no redaction — so a
 * rider who photographs the whole card has the whole number stored, readable by
 * anybody holding the riders scope. The reviewer is the only check there is, and
 * the privacy policy tells the rider a photo showing more may be sent back.
 * Other documents carry no such line.
 */
export function documentReviewHint(kind: RiderDocumentKind): string | undefined {
  return kind === "aadhaar_front" || kind === "aadhaar_back"
    ? "Check that the first 8 digits of the Aadhaar number are covered. If the whole number shows, reject the photo and ask the rider to cover them and take it again."
    : undefined;
}

/** The `alt` for a shown KYC image — names the document and the person, since the picture alone says neither. */
export function documentImageAlt(kind: RiderDocumentKind, riderName: string): string {
  return `${DOCUMENT_LABEL[kind]} uploaded by ${riderName}`;
}
