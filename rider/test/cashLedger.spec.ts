import {
  buildUpiDepositIntentUrl,
  cashBarPercent,
  isValidDepositAmount,
  isValidUtr,
  sanitizeUtrInput,
} from "@/cash/ledger";

describe("cashBarPercent", () => {
  test("halfway to the limit is 50", () => {
    expect(cashBarPercent(750, 1500)).toBe(50);
  });

  test("clamps at 100 when balance exceeds the limit", () => {
    expect(cashBarPercent(2000, 1500)).toBe(100);
  });

  test("clamps at 0 for a negative balance (an adjustment could produce one)", () => {
    expect(cashBarPercent(-50, 1500)).toBe(0);
  });

  test("a zero or negative limit never divides by zero — reads as full when there's a balance, empty otherwise", () => {
    expect(cashBarPercent(100, 0)).toBe(100);
    expect(cashBarPercent(0, 0)).toBe(0);
    expect(cashBarPercent(100, -5)).toBe(100);
  });

  test("zero balance against a real limit is 0, not NaN", () => {
    expect(cashBarPercent(0, 1500)).toBe(0);
  });
});

describe("sanitizeUtrInput", () => {
  test("strips non-digits", () => {
    expect(sanitizeUtrInput("123-456 789.012")).toBe("123456789012");
  });

  test("caps at 12 digits, dropping anything typed past it", () => {
    expect(sanitizeUtrInput("1234567890123456")).toBe("123456789012");
  });

  test("empty stays empty", () => {
    expect(sanitizeUtrInput("")).toBe("");
  });
});

describe("isValidUtr", () => {
  test("exactly 12 digits passes", () => {
    expect(isValidUtr("123456789012")).toBe(true);
  });

  test("11 or 13 digits fails", () => {
    expect(isValidUtr("12345678901")).toBe(false);
    expect(isValidUtr("1234567890123")).toBe(false);
  });

  test("any non-digit fails", () => {
    expect(isValidUtr("12345678901a")).toBe(false);
  });
});

describe("isValidDepositAmount", () => {
  test("a positive amount no more than the balance is valid", () => {
    expect(isValidDepositAmount(500, 1500)).toBe(true);
    expect(isValidDepositAmount(1500, 1500)).toBe(true);
  });

  test("a decimal amount is valid — the server's own DTO allows two decimal places (`@Min(0.01)`, no integer rule)", () => {
    expect(isValidDepositAmount(50.5, 1500)).toBe(true);
    expect(isValidDepositAmount(0.01, 1500)).toBe(true);
  });

  test("zero or negative is invalid", () => {
    expect(isValidDepositAmount(0, 1500)).toBe(false);
    expect(isValidDepositAmount(-1, 1500)).toBe(false);
  });

  test("more than the current balance is invalid", () => {
    expect(isValidDepositAmount(1600, 1500)).toBe(false);
  });
});

describe("buildUpiDepositIntentUrl", () => {
  test("matches the exact intent docs/RIDER-APP.md specifies, param for param", () => {
    const url = buildUpiDepositIntentUrl({ companyUpiId: "homekrafted@upi", amount: 500 });
    expect(url).toBe("upi://pay?pa=homekrafted%40upi&pn=Homekrafted&am=500&cu=INR&tn=Cash%20deposit");
  });

  test("the UPI id's `@` is percent-encoded, not sent raw", () => {
    const url = buildUpiDepositIntentUrl({ companyUpiId: "hk-ops@okicici", amount: 100 });
    expect(url).toContain("pa=hk-ops%40okicici");
    expect(url).not.toContain("pa=hk-ops@okicici");
  });

  test("the amount is a whole number, no decimal places", () => {
    const url = buildUpiDepositIntentUrl({ companyUpiId: "homekrafted@upi", amount: 1250 });
    expect(url).toContain("am=1250");
  });
});
