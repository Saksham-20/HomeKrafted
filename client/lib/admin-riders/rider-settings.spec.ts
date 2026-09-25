import {
  PHONE_MAX,
  UPI_MAX,
  changedRiderSettings,
  checkCompanyUpiId,
  checkRiderPhone,
  compactPhone,
  firstProblemField,
  hasRiderSettingChanges,
  phoneAdvice,
  riderSettingGaps,
  riderSettingsFromWire,
  riderSettingsToWire,
  validateRiderSettings,
  type RiderContactSettings,
} from "./rider-settings";

const BLANK: RiderContactSettings = { supportPhone: "", emergencyPhone: "", companyUpiId: "" };
const SET: RiderContactSettings = {
  supportPhone: "+911800123456",
  emergencyPhone: "+911122334455",
  companyUpiId: "homekrafted@okbank",
};

describe("the wire names (contract S-6)", () => {
  it("reads the three flat rider.* keys out of the settings body", () => {
    expect(
      riderSettingsFromWire({
        commissionPct: 10,
        "rider.supportPhone": "+911800123456",
        "rider.emergencyPhone": "",
        "rider.companyUpiId": "homekrafted@okbank",
      }),
    ).toEqual({ supportPhone: "+911800123456", emergencyPhone: "", companyUpiId: "homekrafted@okbank" });
  });

  it("is undefined for a server that sends none of the three — older than S-6 — never three blank boxes", () => {
    expect(riderSettingsFromWire({ commissionPct: 10, foodOrdersOpen: true })).toBeUndefined();
    expect(riderSettingsFromWire(null)).toBeUndefined();
    expect(riderSettingsFromWire("nope")).toBeUndefined();
    expect(riderSettingsFromWire(undefined)).toBeUndefined();
  });

  it("reads a missing or non-string key beside a present one as not set", () => {
    expect(riderSettingsFromWire({ "rider.supportPhone": "+911800123456", "rider.companyUpiId": 5 })).toEqual({
      supportPhone: "+911800123456",
      emergencyPhone: "",
      companyUpiId: "",
    });
  });

  it("trims what it reads, so a stored space is not shown as a value", () => {
    expect(riderSettingsFromWire({ "rider.supportPhone": "  +911800123456 " })?.supportPhone).toBe("+911800123456");
  });

  it("writes only the fields it is given, under their wire names — and a blank is a value, not an omission", () => {
    expect(riderSettingsToWire({ companyUpiId: "x@y" })).toEqual({ "rider.companyUpiId": "x@y" });
    expect(riderSettingsToWire({ supportPhone: "" })).toEqual({ "rider.supportPhone": "" });
    expect(riderSettingsToWire({})).toEqual({});
  });
});

describe("a phone box", () => {
  it("accepts blank — that removes the number", () => {
    expect(checkRiderPhone("")).toBeNull();
    expect(checkRiderPhone("   ")).toBeNull();
  });

  it("accepts a number however it is spaced", () => {
    expect(checkRiderPhone("+91 1800 123 456")).toBeNull();
    expect(checkRiderPhone("+91-1800-123-456")).toBeNull();
    expect(checkRiderPhone("(+91) 1800123456")).toBeNull();
  });

  it("is looser than the server: a number with no + still passes here, and the server says what is missing", () => {
    // The server's E.164 rule needs the plus and a non-zero country code; this does not.
    expect(checkRiderPhone("9876543210")).toBeNull();
    expect(checkRiderPhone("+0123456789")).toBeNull();
  });

  it("refuses letters and stray punctuation, which no phone number has", () => {
    expect(checkRiderPhone("call us")).toMatch(/digits/);
    expect(checkRiderPhone("+91 1800 CALL NOW")).toMatch(/digits/);
    expect(checkRiderPhone("+91.1800.123.456")).toMatch(/digits/);
  });

  it("counts digits: 7 to 15, country code included, and says how many it saw", () => {
    expect(checkRiderPhone("+911234")).toBe("A phone number has between 7 and 15 digits, country code included — this has 6.");
    expect(checkRiderPhone("+1234567")).toBeNull(); // exactly 7
    expect(checkRiderPhone("+123456789012345")).toBeNull(); // exactly 15
    expect(checkRiderPhone("+1234567890123456")).toBe(
      "A phone number has between 7 and 15 digits, country code included — this has 16.",
    );
  });

  it("caps the length at what the server accepts", () => {
    expect(PHONE_MAX).toBe(40);
    expect(checkRiderPhone(`+${"1".repeat(PHONE_MAX)}`)).toMatch(/under 40 characters/);
  });

  it("compacts spaces, hyphens and brackets exactly as the server does", () => {
    expect(compactPhone(" +91 (1800) 123-456 ")).toBe("+911800123456");
  });
});

describe("advice for a number with no country code", () => {
  it("nudges a number with no plus", () => {
    expect(phoneAdvice("9876543210")).toContain("Start with a + and the country code");
  });

  it("says nothing for a number that has one, or for blank", () => {
    expect(phoneAdvice("+919876543210")).toBeNull();
    expect(phoneAdvice("")).toBeNull();
  });

  it("does not pile a nudge on top of a real refusal", () => {
    expect(phoneAdvice("call us")).toBeNull();
    expect(phoneAdvice("123")).toBeNull();
  });
});

describe("the company UPI id", () => {
  it("accepts blank and a name@bank", () => {
    expect(checkCompanyUpiId("")).toBeNull();
    expect(checkCompanyUpiId("homekrafted@okbank")).toBeNull();
    expect(checkCompanyUpiId("  homekrafted.pay@ybl ")).toBeNull();
  });

  it("refuses what has no @, two @s, or a space", () => {
    for (const bad of ["homekrafted", "@okbank", "homekrafted@", "a@b@c", "home krafted@okbank"]) {
      expect(checkCompanyUpiId(bad)).toBe("A UPI id looks like name@bank — one @, with no spaces.");
    }
  });

  it("is looser than the server, which also checks the handle's characters", () => {
    // The server's `^[a-z0-9._-]{2,256}@[a-z][a-z0-9]{1,63}$`i refuses this; the client leaves it to the server.
    expect(checkCompanyUpiId("a@1")).toBeNull();
  });

  it("caps the length at what the server accepts", () => {
    expect(UPI_MAX).toBe(320);
    expect(checkCompanyUpiId(`${"a".repeat(UPI_MAX)}@bank`)).toMatch(/under 320 characters/);
  });
});

describe("validating the whole section", () => {
  it("passes a full and a blank section alike — blank is allowed everywhere", () => {
    expect(validateRiderSettings(SET)).toEqual({});
    expect(validateRiderSettings(BLANK)).toEqual({});
  });

  it("reports every problem at once, keyed by field", () => {
    const errors = validateRiderSettings({ supportPhone: "abc", emergencyPhone: "+911800123456", companyUpiId: "nope" });
    expect(Object.keys(errors).sort()).toEqual(["companyUpiId", "supportPhone"]);
  });

  it("names the first problem in the order the form asks, for focus", () => {
    const errors = validateRiderSettings({ supportPhone: "abc", emergencyPhone: "xyz", companyUpiId: "nope" });
    expect(firstProblemField(errors)).toBe("supportPhone");
    expect(firstProblemField({ companyUpiId: "x" })).toBe("companyUpiId");
    expect(firstProblemField({})).toBeUndefined();
  });
});

describe("what a save sends", () => {
  it("is only what changed", () => {
    expect(changedRiderSettings(SET, { ...SET, companyUpiId: "new@okbank" })).toEqual({ companyUpiId: "new@okbank" });
  });

  it("is nothing when nothing changed — and that is not dirty", () => {
    expect(changedRiderSettings(SET, { ...SET })).toEqual({});
    expect(hasRiderSettingChanges(SET, { ...SET })).toBe(false);
  });

  it("does not count different spacing of the same number as a change, and sends the compact form", () => {
    expect(changedRiderSettings(SET, { ...SET, supportPhone: "+91 1800 123 456" })).toEqual({});
    expect(changedRiderSettings(SET, { ...SET, supportPhone: "+91 1800 999 999" })).toEqual({ supportPhone: "+911800999999" });
  });

  it("sends a blank when a value is cleared — that is how a setting is removed", () => {
    expect(changedRiderSettings(SET, { ...SET, supportPhone: "" })).toEqual({ supportPhone: "" });
    expect(hasRiderSettingChanges(SET, { ...SET, supportPhone: "  " })).toBe(true);
  });

  it("does not send a blank that was already blank", () => {
    expect(changedRiderSettings(BLANK, { ...BLANK, emergencyPhone: "  " })).toEqual({});
  });

  it("trims a UPI id and leaves its case alone", () => {
    expect(changedRiderSettings(BLANK, { ...BLANK, companyUpiId: "  HomeKrafted@OkBank " })).toEqual({
      companyUpiId: "HomeKrafted@OkBank",
    });
  });
});

describe("what a blank setting costs the rider app", () => {
  it("names the hidden call button and the hidden pay button", () => {
    const gaps = riderSettingGaps(BLANK);
    expect(gaps).toHaveLength(2);
    expect(gaps[0]).toContain("call-support button is hidden");
    expect(gaps[1]).toContain("pay-by-UPI button is hidden");
  });

  it("never counts the emergency number as a gap — blank means 112", () => {
    expect(riderSettingGaps({ ...SET, emergencyPhone: "" })).toEqual([]);
  });

  it("has no gaps once support and UPI are set", () => {
    expect(riderSettingGaps(SET)).toEqual([]);
    expect(riderSettingGaps({ ...SET, supportPhone: "   " })).toHaveLength(1);
  });
});
