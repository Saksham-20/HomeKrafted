import { AADHAAR_STORAGE_NOTE, aadhaarMasked, consentRows, emergencyContact, formatDateTime, homeAddress, telHref } from "./rider-facts";

describe("telHref", () => {
  it("keeps a leading + and the digits, and drops spaces, hyphens and brackets", () => {
    expect(telHref("+91 98765 43210")).toBe("tel:+919876543210");
    expect(telHref("(0172) 555-0142")).toBe("tel:01725550142");
    expect(telHref("  +919876543210 ")).toBe("tel:+919876543210");
  });

  it("makes no link out of something that is not a number", () => {
    expect(telHref(undefined)).toBeUndefined();
    expect(telHref(null)).toBeUndefined();
    expect(telHref("")).toBeUndefined();
    expect(telHref("call me")).toBeUndefined();
    // Six digits is shorter than any dialable number; sixteen is longer than E.164 allows.
    expect(telHref("123456")).toBeUndefined();
    expect(telHref("+1234567890123456")).toBeUndefined();
  });

  it("accepts the shortest and longest lengths that can be dialled", () => {
    expect(telHref("1234567")).toBe("tel:1234567");
    expect(telHref("+123456789012345")).toBe("tel:+123456789012345");
  });
});

describe("homeAddress", () => {
  it("joins whatever exists, in reading order", () => {
    expect(
      homeAddress({ homeLine1: "12 Sector 17", homeLine2: "Near market", homeCity: "Chandigarh", homePincode: "160017" }),
    ).toBe("12 Sector 17, Near market, Chandigarh, 160017");
  });

  it("skips blanks and whitespace", () => {
    expect(homeAddress({ homeLine1: "12 Sector 17", homeLine2: "  ", homeCity: "Chandigarh" })).toBe(
      "12 Sector 17, Chandigarh",
    );
  });

  it("is undefined when nothing was given", () => {
    expect(homeAddress({})).toBeUndefined();
  });
});

describe("aadhaarMasked", () => {
  it("shows that only four digits exist", () => {
    expect(aadhaarMasked("1234")).toBe("•••• •••• 1234");
    expect(aadhaarMasked(undefined)).toBeUndefined();
  });
});

describe("emergencyContact", () => {
  it("reads name, relation in brackets, then the number", () => {
    expect(
      emergencyContact({ emergencyName: "Sunita", emergencyRelation: "Mother", emergencyPhone: "+919812345678" }),
    ).toBe("Sunita (Mother) · +919812345678");
  });

  it("copes with a missing relation or name", () => {
    expect(emergencyContact({ emergencyName: "Sunita", emergencyPhone: "+919812345678" })).toBe(
      "Sunita · +919812345678",
    );
    expect(emergencyContact({ emergencyPhone: "+919812345678" })).toBe("+919812345678");
  });

  it("is undefined when none of it is there", () => {
    expect(emergencyContact({})).toBeUndefined();
  });
});

describe("consentRows", () => {
  it("lists the four consents in the order the rider gives them, versions on the two documents only", () => {
    const rows = consentRows({
      agreementVersion: "2026-09-25.1",
      agreementAcceptedAt: "2026-09-25T09:00:00.000Z",
      privacyVersion: "2026-09-25.1",
      locationConsentAt: "2026-09-25T09:01:00.000Z",
    });
    expect(rows.map((row) => row.key)).toEqual(["agreement", "privacy", "location", "bgv"]);
    expect(rows[0]).toMatchObject({ version: "2026-09-25.1", at: "2026-09-25T09:00:00.000Z" });
    // Privacy was versioned but never timestamped, and background verification never given.
    expect(rows[1]).toMatchObject({ version: "2026-09-25.1", at: undefined });
    expect(rows[2].version).toBeUndefined();
    expect(rows[3].at).toBeUndefined();
  });
});

describe("formatDateTime", () => {
  it("prints the date and the time, so a consent or alert can be placed to the minute", () => {
    const text = formatDateTime("2026-09-25T09:30:00.000Z");
    expect(text).toContain("2026");
    // 24- or 12-hour, whichever the runtime's en-IN gives — but a clock time either way.
    expect(text).toMatch(/\d{1,2}:\d{2}/);
  });
});

describe("AADHAAR_STORAGE_NOTE", () => {
  // The panel used to say "Aadhaar is never stored in full — only the last four
  // digits exist." That is true of the typed number and false of the card
  // photographs, which are kept as the rider took them: a rider who photographed
  // the whole card had the whole number sitting in storage, readable by the desk.
  it("says the number is kept as its last four digits, and that the card photos are kept as taken", () => {
    expect(AADHAAR_STORAGE_NOTE).toContain("last four digits");
    expect(AADHAAR_STORAGE_NOTE).toContain("photos");
    expect(AADHAAR_STORAGE_NOTE).toContain("as the rider took them");
  });

  it("never claims the Aadhaar is not stored in full, or that only four digits exist", () => {
    expect(AADHAAR_STORAGE_NOTE).not.toMatch(/never stored in full/i);
    expect(AADHAAR_STORAGE_NOTE).not.toMatch(/only the last four digits exist/i);
  });
});
