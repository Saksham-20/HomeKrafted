import { distributeOtpPaste, isCompleteOtp, joinOtp, sanitizeOtpChar } from "@/jobs/otp";

describe("sanitizeOtpChar", () => {
  test("keeps a single digit", () => {
    expect(sanitizeOtpChar("7")).toBe("7");
  });

  test("strips non-digits", () => {
    expect(sanitizeOtpChar("a")).toBe("");
    expect(sanitizeOtpChar("-")).toBe("");
    expect(sanitizeOtpChar(" ")).toBe("");
  });

  test("a multi-character input (fast typing, autofill landing in one box) keeps only the LAST digit typed", () => {
    expect(sanitizeOtpChar("12")).toBe("2");
    expect(sanitizeOtpChar("1a2")).toBe("2");
  });

  test("empty stays empty (backspace)", () => {
    expect(sanitizeOtpChar("")).toBe("");
  });
});

describe("distributeOtpPaste", () => {
  test("a full 4-digit paste at box 0 fills every box", () => {
    expect(distributeOtpPaste(["", "", "", ""], 0, "4821")).toEqual(["4", "8", "2", "1"]);
  });

  test("a paste starting partway through fills only the remaining boxes", () => {
    expect(distributeOtpPaste(["4", "", "", ""], 1, "821")).toEqual(["4", "8", "2", "1"]);
  });

  test("extra digits past the 4th box are dropped, not overflowed or thrown", () => {
    expect(distributeOtpPaste(["", "", "", ""], 0, "482199")).toEqual(["4", "8", "2", "1"]);
  });

  test("non-digit characters in the pasted text are ignored", () => {
    expect(distributeOtpPaste(["", "", "", ""], 0, "4-8 2.1")).toEqual(["4", "8", "2", "1"]);
  });

  test("does not mutate the input array", () => {
    const boxes = ["", "", "", ""];
    distributeOtpPaste(boxes, 0, "1234");
    expect(boxes).toEqual(["", "", "", ""]);
  });
});

describe("isCompleteOtp / joinOtp", () => {
  test("four digits is complete", () => {
    expect(isCompleteOtp(["4", "8", "2", "1"])).toBe(true);
    expect(joinOtp(["4", "8", "2", "1"])).toBe("4821");
  });

  test("any empty box is incomplete", () => {
    expect(isCompleteOtp(["4", "", "2", "1"])).toBe(false);
    expect(isCompleteOtp(["", "", "", ""])).toBe(false);
  });

  test("fewer or more than 4 boxes is incomplete", () => {
    expect(isCompleteOtp(["4", "8", "2"])).toBe(false);
    expect(isCompleteOtp(["4", "8", "2", "1", "9"])).toBe(false);
  });
});
