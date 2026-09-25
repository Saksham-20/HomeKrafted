/**
 * `src/onboarding/steps.ts` — required documents by vehicle type, and
 * "a rider who quit mid-application resumes at the first incomplete
 * step" (docs/RIDER-APP.md R5a's own DoD line). Every `RiderMe` fixture
 * below is built by hand so each test is legible as exactly one field
 * short of the next step, never a full record with one thing changed.
 */
import type { RiderMe } from "@/api/types";
import { firstIncompleteStep, incompleteSteps, requiredDocuments } from "@/onboarding/steps";

const BASE: RiderMe = {
  id: "r1",
  status: "applied",
  consents: {},
  documents: [],
  missingDocuments: [],
  cash: { balance: 0, limit: 1500, settlementMode: "deduct_from_payout" },
  deliveredCount: 0,
  isOnline: false,
  deletionRequestedAt: null,
  exitedAt: null,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

function withConsents(me: RiderMe): RiderMe {
  return {
    ...me,
    consents: {
      agreementAcceptedAt: "2026-09-01T00:00:00.000Z",
      privacyAcceptedAt: "2026-09-01T00:00:00.000Z",
      locationConsentAt: "2026-09-01T00:00:00.000Z",
      bgvConsentAt: "2026-09-01T00:00:00.000Z",
    },
  };
}

function withPersonal(me: RiderMe): RiderMe {
  return {
    ...me,
    fullName: "Ravi Kumar",
    dateOfBirth: "1998-01-01",
    homeLine1: "12 Sector 22",
    homeCity: "Chandigarh",
    homePincode: "160022",
    languages: ["Hindi", "Punjabi"],
  };
}

function withEmergency(me: RiderMe): RiderMe {
  return { ...me, emergencyName: "Suresh Kumar", emergencyRelation: "Father", emergencyPhone: "9123456780" };
}

function withBicycle(me: RiderMe): RiderMe {
  return { ...me, vehicleType: "bicycle" };
}

function withMotorcycle(me: RiderMe): RiderMe {
  return { ...me, vehicleType: "motorcycle", vehicleNumber: "CH01AB1234", dlNumber: "DL12345", dlExpiry: "2030-01-01" };
}

function withIdentity(me: RiderMe): RiderMe {
  return { ...me, aadhaarLast4: "1234", panNumber: "ABCDE1234F" };
}

function withBank(me: RiderMe): RiderMe {
  return { ...me, upiId: "ravi@upi" };
}

function withZone(me: RiderMe): RiderMe {
  return { ...me, homeZoneId: "zn1" };
}

function withKit(me: RiderMe): RiderMe {
  return { ...me, tshirtSize: "M" };
}

function withRequiredDocs(me: RiderMe): RiderMe {
  return {
    ...me,
    documents: requiredDocuments(me.vehicleType).map((kind) => ({
      kind,
      status: "pending" as const,
      uploadedAt: "2026-09-01T00:00:00.000Z",
    })),
  };
}

describe("requiredDocuments", () => {
  test("a bicycle needs only the base five — no DL, no RC", () => {
    expect(requiredDocuments("bicycle").sort()).toEqual(
      ["selfie", "aadhaar_front", "aadhaar_back", "pan", "bank_proof"].sort(),
    );
  });

  test("an e-bike under 250W is treated exactly like a bicycle", () => {
    expect(requiredDocuments("ev_bike").sort()).toEqual(requiredDocuments("bicycle").sort());
  });

  test("a scooter or motorcycle also needs DL, RC, insurance and a vehicle photo", () => {
    for (const type of ["scooter", "motorcycle"] as const) {
      const docs = requiredDocuments(type);
      expect(docs).toEqual(
        expect.arrayContaining(["dl_front", "dl_back", "vehicle_rc", "vehicle_insurance", "vehicle_photo"]),
      );
      expect(docs).toHaveLength(10);
    }
  });

  test("no vehicle chosen yet answers the base set, never crashes", () => {
    expect(requiredDocuments(undefined)).toHaveLength(5);
  });
});

describe("firstIncompleteStep — resumes exactly where a rider left off", () => {
  test("a brand-new application starts at consents", () => {
    expect(firstIncompleteStep(BASE)).toBe("consents");
  });

  test("consents done, personal is next", () => {
    expect(firstIncompleteStep(withConsents(BASE))).toBe("personal");
  });

  test("personal done but languages is an empty array — still personal, not emergency", () => {
    const me = { ...withPersonal(withConsents(BASE)), languages: [] };
    expect(firstIncompleteStep(me)).toBe("personal");
  });

  test("consents + personal done, emergency is next", () => {
    const me = withPersonal(withConsents(BASE));
    expect(firstIncompleteStep(me)).toBe("emergency");
  });

  test("a bicycle rider skips straight past vehicle registration to identity", () => {
    const me = withBicycle(withEmergency(withPersonal(withConsents(BASE))));
    expect(firstIncompleteStep(me)).toBe("identity");
  });

  test("a motorcycle rider is held at vehicle until registration + DL are filled", () => {
    const me = { ...withEmergency(withPersonal(withConsents(BASE))), vehicleType: "motorcycle" as const };
    expect(firstIncompleteStep(me)).toBe("vehicle");
    expect(firstIncompleteStep(withMotorcycle({ ...me, vehicleType: undefined }))).toBe("identity");
  });

  test("bank is done by EITHER a UPI id or a full bank account — UPI alone is enough", () => {
    const me = withBank(withIdentity(withBicycle(withEmergency(withPersonal(withConsents(BASE))))));
    expect(firstIncompleteStep(me)).toBe("documents");
  });

  test("a bicycle rider with no photos yet is held at documents, not zone", () => {
    const me = withBank(withIdentity(withBicycle(withEmergency(withPersonal(withConsents(BASE))))));
    expect(firstIncompleteStep(me)).toBe("documents");
    expect(firstIncompleteStep(withRequiredDocs(me))).toBe("zone");
  });

  test("everything filled in, including all required documents, lands on review", () => {
    const me = withKit(
      withZone(withRequiredDocs(withBank(withIdentity(withBicycle(withEmergency(withPersonal(withConsents(BASE)))))))),
    );
    expect(firstIncompleteStep(me)).toBe("review");
  });
});

test("incompleteSteps lists every unfinished step in order, for the review screen", () => {
  const me = withPersonal(withConsents(BASE));
  expect(incompleteSteps(me)).toEqual(["emergency", "vehicle", "identity", "bank", "documents", "zone", "kit"]);
});
