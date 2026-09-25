import type { AdminRiderDocument, RiderDocumentKind } from "@/lib/types/rider-admin";
import {
  DOCUMENT_LABEL,
  DOCUMENT_STATUS_LABEL,
  approvalHint,
  documentChecklist,
  documentImageAlt,
  documentReviewHint,
  requiredDocumentKinds,
  unapprovedRequired,
} from "./rider-documents";

const ALL_KINDS: RiderDocumentKind[] = [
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

function doc(kind: RiderDocumentKind, status: AdminRiderDocument["status"] = "approved"): AdminRiderDocument {
  return { kind, status, uploadedAt: "2026-09-20T10:00:00.000Z" };
}

const BASE = ["selfie", "aadhaar_front", "aadhaar_back", "pan", "bank_proof"];

describe("labels", () => {
  it("names every document kind and status in words, never the enum", () => {
    for (const kind of ALL_KINDS) {
      expect(DOCUMENT_LABEL[kind].length).toBeGreaterThan(0);
      expect(DOCUMENT_LABEL[kind]).not.toContain("_");
    }
    for (const status of ["pending", "approved", "rejected"] as const) {
      expect(DOCUMENT_STATUS_LABEL[status]).not.toBe(status);
    }
  });
});

describe("requiredDocumentKinds mirrors the server's rule", () => {
  it("asks a bicycle rider for the five identity-and-bank documents", () => {
    expect(requiredDocumentKinds("bicycle")).toEqual(BASE);
  });

  it("treats an electric cycle as a bicycle — no licence, no RC", () => {
    expect(requiredDocumentKinds("ev_bike")).toEqual(BASE);
  });

  it("asks for the base set before a vehicle is chosen", () => {
    expect(requiredDocumentKinds(undefined)).toEqual(BASE);
  });

  it("adds licence, registration, insurance and a plate photo for a scooter or motorcycle", () => {
    const motor = [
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
    ];
    expect(requiredDocumentKinds("scooter")).toEqual(motor);
    expect(requiredDocumentKinds("motorcycle")).toEqual(motor);
  });
});

describe("documentChecklist", () => {
  it("lists a required document nobody uploaded, so absence is visible", () => {
    const rows = documentChecklist("bicycle", [doc("selfie")]);
    expect(rows.map((row) => row.kind)).toEqual(BASE);
    expect(rows[0].document?.kind).toBe("selfie");
    expect(rows[1].document).toBeUndefined();
    expect(rows.every((row) => row.required)).toBe(true);
  });

  it("appends an uploaded document that is not required, marked as optional", () => {
    const rows = documentChecklist("bicycle", [doc("police_verification", "pending")]);
    expect(rows).toHaveLength(6);
    expect(rows[5]).toMatchObject({ kind: "police_verification", required: false });
    expect(rows[5].document?.status).toBe("pending");
  });

  it("shows a licence a bicycle rider uploaded anyway, as not required", () => {
    const rows = documentChecklist("bicycle", [doc("dl_front")]);
    const licence = rows.find((row) => row.kind === "dl_front");
    expect(licence).toMatchObject({ required: false });
    expect(licence?.document).toBeDefined();
  });

  it("reads identity, then vehicle, then bank for a motorcycle", () => {
    const kinds = documentChecklist("motorcycle", []).map((row) => row.kind);
    expect(kinds.indexOf("pan")).toBeLessThan(kinds.indexOf("dl_front"));
    expect(kinds.indexOf("vehicle_photo")).toBeLessThan(kinds.indexOf("bank_proof"));
  });
});

describe("what stands between a rider and approval", () => {
  it("is nothing when every required document is approved", () => {
    const all = BASE.map((kind) => doc(kind as RiderDocumentKind));
    expect(unapprovedRequired("bicycle", all)).toEqual([]);
    expect(approvalHint("bicycle", all)).toBeNull();
  });

  it("counts a pending or rejected document as not approved", () => {
    const docs = [
      doc("selfie"),
      doc("aadhaar_front"),
      doc("aadhaar_back"),
      doc("pan", "pending"),
      doc("bank_proof", "rejected"),
    ];
    expect(unapprovedRequired("bicycle", docs)).toEqual(["pan", "bank_proof"]);
  });

  it("counts a document nobody uploaded", () => {
    expect(unapprovedRequired("bicycle", [])).toEqual(BASE);
  });

  it("does not count a non-required document, approved or not", () => {
    const docs = [...BASE.map((kind) => doc(kind as RiderDocumentKind)), doc("police_verification", "pending")];
    expect(unapprovedRequired("bicycle", docs)).toEqual([]);
  });

  it("names the missing ones in words, joined, and says approval is refused", () => {
    const hint = approvalHint("bicycle", [
      doc("selfie"),
      doc("aadhaar_front"),
      doc("aadhaar_back"),
      doc("pan", "pending"),
      doc("bank_proof", "rejected"),
    ]);
    expect(hint).toBe(
      "Not approved yet: PAN card, Bank account proof. Approval is refused until every required document is approved.",
    );
  });
});

describe("documentImageAlt", () => {
  it("names the document and the person, since the picture alone says neither", () => {
    expect(documentImageAlt("aadhaar_front", "Ravi Kumar")).toBe(
      "Aadhaar card (front) uploaded by Ravi Kumar",
    );
  });
});

describe("documentReviewHint", () => {
  // Nothing masks an Aadhaar photograph — the app asks the rider to cover the
  // first 8 digits and the server only re-encodes the image — so the person
  // reviewing it is the only check, and is told to be.
  it("tells the reviewer to check the first 8 digits are covered, on both sides of the Aadhaar card", () => {
    for (const kind of ["aadhaar_front", "aadhaar_back"] as const) {
      const hint = documentReviewHint(kind);
      expect(hint).toContain("first 8 digits");
      expect(hint).toContain("reject");
      expect(hint).toBe(documentReviewHint("aadhaar_front"));
    }
  });

  it("says nothing on any other document", () => {
    for (const kind of ALL_KINDS.filter((k) => k !== "aadhaar_front" && k !== "aadhaar_back")) {
      expect(documentReviewHint(kind)).toBeUndefined();
    }
  });
});
