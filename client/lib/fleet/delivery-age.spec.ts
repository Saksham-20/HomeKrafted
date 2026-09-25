import { formatAge } from "./delivery-age";

const FROM = "2026-09-25T10:00:00.000Z";
const at = (ms: number) => Date.parse(FROM) + ms;
const MIN = 60_000;
const HOUR = 60 * MIN;

describe("how old a delivery is", () => {
  it("says 'under a minute' until a whole minute has passed", () => {
    expect(formatAge(FROM, at(0))).toBe("under a minute");
    expect(formatAge(FROM, at(59_999))).toBe("under a minute");
  });

  it("counts whole minutes up to an hour", () => {
    expect(formatAge(FROM, at(60_000))).toBe("1 min");
    expect(formatAge(FROM, at(12 * MIN))).toBe("12 min");
    expect(formatAge(FROM, at(59 * MIN + 59_000))).toBe("59 min");
  });

  it("switches to hours, with the minutes only when there are some", () => {
    expect(formatAge(FROM, at(HOUR))).toBe("1 h");
    expect(formatAge(FROM, at(2 * HOUR + 5 * MIN))).toBe("2 h 5 min");
    expect(formatAge(FROM, at(23 * HOUR + 59 * MIN))).toBe("23 h 59 min");
  });

  it("switches to days at 24 hours, with the hours only when there are some", () => {
    expect(formatAge(FROM, at(24 * HOUR))).toBe("1 d");
    expect(formatAge(FROM, at(3 * 24 * HOUR + 4 * HOUR))).toBe("3 d 4 h");
  });

  it("never prints a negative age for a timestamp from the future", () => {
    expect(formatAge(FROM, at(-5 * MIN))).toBe("under a minute");
  });

  it("answers an empty string for a time it cannot read, rather than 'NaN min'", () => {
    expect(formatAge("not a date", at(MIN))).toBe("");
    expect(formatAge(FROM, Number.NaN)).toBe("");
  });
});
