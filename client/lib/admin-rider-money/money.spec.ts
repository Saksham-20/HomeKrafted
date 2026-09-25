import { formatPaise, formatRupees, isZeroAmount, sumPaise, toPaise } from "./money";

/*
  Every expectation below is worked out by hand from the rule, not read off
  a run. The rule: an amount is whole paise, half rounds away from zero, and
  a settlement figure is shown to the paisa (`formatCurrency` would round
  ₹1,034.50 to ₹1,035).
*/

describe("toPaise", () => {
  it("turns rupees with paise into exact integer paise", () => {
    expect(toPaise(1234.5)).toBe(123450);
    expect(toPaise(47)).toBe(4700);
    expect(toPaise(0.05)).toBe(5);
  });

  it("rounds a half paisa away from zero, even where the float sits just under it", () => {
    // 1.005 → 100.5 paise → 101. Naive Math.round(1.005 * 100) gives 100
    // because 1.005 * 100 is 100.49999999999999 in binary floating point.
    expect(toPaise(1.005)).toBe(101);
    // 2.675 → 267.5 → 268 (the same trap: 2.675 * 100 is 267.49999999999994).
    expect(toPaise(2.675)).toBe(268);
    // 0.005 → 0.5 → 1
    expect(toPaise(0.005)).toBe(1);
    // just under half stays down: 0.004 → 0.4 → 0
    expect(toPaise(0.004)).toBe(0);
  });

  it("is symmetric for a negative amount", () => {
    expect(toPaise(-2.675)).toBe(-268);
    expect(toPaise(-560.5)).toBe(-56050);
  });

  it("removes the noise from a sum that was already done in floats", () => {
    // 0.1 + 0.2 is 0.30000000000000004 → 30 paise, not 30.000000000000004.
    expect(toPaise(0.1 + 0.2)).toBe(30);
  });

  it("never returns negative zero, and treats a non-number as nothing", () => {
    expect(Object.is(toPaise(-0.001), 0)).toBe(true);
    expect(toPaise(Number.NaN)).toBe(0);
    expect(toPaise(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("formatRupees", () => {
  it("always shows two decimals, so a settlement is never rounded to whole rupees", () => {
    expect(formatRupees(1250)).toBe("₹1,250.00");
    expect(formatRupees(1234.5)).toBe("₹1,234.50");
    expect(formatRupees(0.5)).toBe("₹0.50");
    expect(formatRupees(0)).toBe("₹0.00");
  });

  it("does not round ₹1,034.50 up to ₹1,035 the way the whole-rupee formatter does", () => {
    expect(formatRupees(1034.5)).toBe("₹1,034.50");
  });

  it("groups in lakhs and crores", () => {
    expect(formatRupees(100000)).toBe("₹1,00,000.00");
    expect(formatRupees(12500000.75)).toBe("₹1,25,00,000.75");
  });

  it("holds at the largest value the ledger column can store (Decimal(12,2))", () => {
    // 9,999,999,999.99 → groups of 3 then 2s: 9,99,99,99,999
    expect(formatRupees(9999999999.99)).toBe("₹9,99,99,99,999.99");
  });

  it("carries the half-paisa rounding through to the text", () => {
    expect(formatRupees(1.005)).toBe("₹1.01");
    expect(formatRupees(2.675)).toBe("₹2.68");
  });

  it("uses a real minus glyph for a negative amount", () => {
    expect(formatRupees(-560.5)).toBe("− ₹560.50");
    expect(formatRupees(-560.5)).not.toContain("-");
  });

  it("renders a value that is not a number as a dash, never ₹NaN", () => {
    expect(formatRupees(Number.NaN)).toBe("—");
  });
});

describe("formatPaise", () => {
  it("pads the paise to two digits", () => {
    expect(formatPaise(5)).toBe("₹0.05");
    expect(formatPaise(100)).toBe("₹1.00");
    expect(formatPaise(123405)).toBe("₹1,234.05");
  });
});

describe("sumPaise", () => {
  it("adds whole paise, so 1,234.50 + 0.10 + 0.20 is exactly ₹1,234.80", () => {
    // 123450 + 10 + 20 = 123480 paise. The same sum in floats is
    // 1234.8000000000002.
    const total = sumPaise([1234.5, 0.1, 0.2]);
    expect(total).toBe(123480);
    expect(formatPaise(total)).toBe("₹1,234.80");
  });

  it("is zero for nothing", () => {
    expect(sumPaise([])).toBe(0);
  });
});

describe("isZeroAmount", () => {
  it("is true only for exactly zero rupees", () => {
    expect(isZeroAmount(0)).toBe(true);
    expect(isZeroAmount(0.004)).toBe(true); // rounds to zero paise
    expect(isZeroAmount(0.01)).toBe(false);
  });
});
