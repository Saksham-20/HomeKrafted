import { isExpired, progressFraction, remainingMs, remainingSeconds } from "@/offers/countdown";

const OFFERED = "2026-09-14T12:00:00.000Z";
const EXPIRES = "2026-09-14T12:00:45.000Z"; // 45s window, matching D6's placeholder

describe("remainingMs / remainingSeconds", () => {
  test("full window at the moment of offer", () => {
    const now = Date.parse(OFFERED);
    expect(remainingMs(EXPIRES, now)).toBe(45_000);
    expect(remainingSeconds(EXPIRES, now)).toBe(45);
  });

  test("partway through", () => {
    const now = Date.parse(OFFERED) + 30_000;
    expect(remainingMs(EXPIRES, now)).toBe(15_000);
    expect(remainingSeconds(EXPIRES, now)).toBe(15);
  });

  test("never negative once past expiry", () => {
    const now = Date.parse(EXPIRES) + 10_000;
    expect(remainingMs(EXPIRES, now)).toBe(0);
    expect(remainingSeconds(EXPIRES, now)).toBe(0);
  });

  test("rounds UP so '1 second left' doesn't read as 0 while time remains", () => {
    const now = Date.parse(EXPIRES) - 100; // 100ms left
    expect(remainingSeconds(EXPIRES, now)).toBe(1);
  });
});

describe("isExpired", () => {
  test("false before expiry, true at and after", () => {
    expect(isExpired(EXPIRES, Date.parse(EXPIRES) - 1)).toBe(false);
    expect(isExpired(EXPIRES, Date.parse(EXPIRES))).toBe(true);
    expect(isExpired(EXPIRES, Date.parse(EXPIRES) + 1)).toBe(true);
  });
});

describe("progressFraction", () => {
  test("0 at the moment of offer, 1 at expiry", () => {
    expect(progressFraction(OFFERED, EXPIRES, Date.parse(OFFERED))).toBe(0);
    expect(progressFraction(OFFERED, EXPIRES, Date.parse(EXPIRES))).toBe(1);
  });

  test("0.5 at the midpoint", () => {
    const mid = Date.parse(OFFERED) + 22_500;
    expect(progressFraction(OFFERED, EXPIRES, mid)).toBeCloseTo(0.5, 5);
  });

  test("clamps to 1 past expiry rather than exceeding it", () => {
    expect(progressFraction(OFFERED, EXPIRES, Date.parse(EXPIRES) + 60_000)).toBe(1);
  });

  test("clamps to 0 for a `now` before offeredAt (clock skew)", () => {
    expect(progressFraction(OFFERED, EXPIRES, Date.parse(OFFERED) - 5_000)).toBe(0);
  });

  test("a non-positive window (bad data) reads as already expired, not NaN", () => {
    expect(progressFraction(EXPIRES, OFFERED, Date.parse(OFFERED))).toBe(1);
    expect(progressFraction(OFFERED, OFFERED, Date.parse(OFFERED))).toBe(1);
  });
});
