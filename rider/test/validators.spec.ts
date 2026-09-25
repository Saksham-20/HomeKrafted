/**
 * `src/onboarding/validators.ts` + `src/auth/phone.ts` — the client-side
 * pre-validation mirroring the server DTO rules named in
 * docs/RIDER-APP.md R1. Every function is pure, and `isAdult` is
 * exercised with an explicit `now` (the CLAUDE.md M12 rule: no clock
 * reads inside a pure function).
 */
import { looksLikeIndianMobile, normalizePhone } from "@/auth/phone";
import {
  AADHAAR_FULL_NUMBER_ERROR,
  accountNumbersMatch,
  isAdult,
  isDistinctFromOwnPhone,
  isValidAadhaarLast4,
  isValidIfsc,
  isValidPan,
  isValidPincode,
  isValidVehicleNumber,
  normalizeVehicleNumber,
} from "@/onboarding/validators";

describe("isAdult", () => {
  const now = new Date(2026, 8, 14); // 2026-09-14, month is 0-based

  test("exactly 18 today is adult", () => {
    expect(isAdult("2008-09-14", now)).toBe(true);
  });

  test("18 tomorrow is not yet adult", () => {
    expect(isAdult("2008-09-15", now)).toBe(false);
  });

  test("a garbled date is refused, not thrown", () => {
    expect(isAdult("not-a-date", now)).toBe(false);
  });

  test("a rolled-over date (2026-02-30) is refused, not silently corrected to March", () => {
    expect(isAdult("2008-02-30", now)).toBe(false);
  });
});

describe("isValidPincode", () => {
  test.each(["160022", "110001"])("%s is a valid 6-digit pincode", (v) => {
    expect(isValidPincode(v)).toBe(true);
  });
  test.each(["1600", "16002a", "1600221"])("%s is refused", (v) => {
    expect(isValidPincode(v)).toBe(false);
  });
});

describe("vehicle number", () => {
  test("normalizes lowercase and spaces before validating", () => {
    expect(normalizeVehicleNumber("ch 01 ab 1234")).toBe("CH01AB1234");
    expect(isValidVehicleNumber("ch 01 ab 1234")).toBe(true);
  });
  test("a two-letter no-series plate is valid too", () => {
    expect(isValidVehicleNumber("PB65A1234")).toBe(true);
  });
  test("refuses a shape that isn't a registration number", () => {
    expect(isValidVehicleNumber("12345")).toBe(false);
  });
});

describe("PAN / IFSC", () => {
  test("PAN: 5 letters, 4 digits, 1 letter", () => {
    expect(isValidPan("ABCDE1234F")).toBe(true);
    expect(isValidPan("abcde1234f")).toBe(true); // case-insensitive input
    expect(isValidPan("ABCDE1234")).toBe(false);
  });
  test("IFSC: 4 letters, a literal 0, 6 alphanumerics", () => {
    expect(isValidIfsc("HDFC0001234")).toBe(true);
    expect(isValidIfsc("HDFC1001234")).toBe(false); // 5th char must be 0
  });
});

describe("Aadhaar last 4", () => {
  test("exactly 4 digits is valid", () => {
    expect(isValidAadhaarLast4("1234")).toBe(true);
  });
  test("a full 12-digit Aadhaar is refused, not truncated", () => {
    expect(isValidAadhaarLast4("123456789012")).toBe(false);
  });
  test("the error sentence says why, not just 'invalid'", () => {
    expect(AADHAAR_FULL_NUMBER_ERROR).toMatch(/last 4 digits/i);
  });
});

describe("looksLikeIndianMobile — deliberately looser than the server", () => {
  test.each(["9876543210", "+919876543210", "98765 43210", "91-9876543210"])(
    "%s looks like a mobile number",
    (v) => {
      expect(looksLikeIndianMobile(v)).toBe(true);
    },
  );
  test.each(["12345", "5876543210", "98765432100"])("%s does not", (v) => {
    expect(looksLikeIndianMobile(v)).toBe(false);
  });
});

describe("isDistinctFromOwnPhone", () => {
  test("the same number typed two different ways is still caught", () => {
    expect(isDistinctFromOwnPhone("+91 98765 43210", "9876543210")).toBe(false);
  });
  test("a genuinely different number passes", () => {
    expect(isDistinctFromOwnPhone("9123456780", "9876543210")).toBe(true);
  });
  test("no signed-in phone on record never blocks the form", () => {
    expect(isDistinctFromOwnPhone("9876543210", undefined)).toBe(true);
  });
});

test("normalizePhone strips spaces, dashes and a leading 91", () => {
  expect(normalizePhone("+91 98765-43210")).toBe("9876543210");
});

describe("accountNumbersMatch", () => {
  test("identical, non-empty values match", () => {
    expect(accountNumbersMatch("123456789", "123456789")).toBe(true);
  });
  test("a typo does not match", () => {
    expect(accountNumbersMatch("123456789", "123456780")).toBe(false);
  });
  test("two empty fields are not a match — nothing was typed", () => {
    expect(accountNumbersMatch("", "")).toBe(false);
  });
});
