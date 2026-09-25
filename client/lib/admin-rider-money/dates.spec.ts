import { formatDateTime, formatDay, formatPeriod } from "./dates";

/*
  July is used on purpose: `en-IN` abbreviates September as "Sept" in
  newer ICU builds and "Sep" in older ones, and a spec that pins one is a
  spec about the Node version. Expectations are hand-derived from the rule
  (UTC date for a date-only value, India time for an instant).
*/

describe("formatDay", () => {
  it("prints the date the server reported, whatever zone the browser is in", () => {
    expect(formatDay("2026-07-14")).toBe("14 Jul 2026");
    expect(formatDay("2026-07-01")).toBe("01 Jul 2026");
  });

  it("reads an ISO instant as UTC", () => {
    // 23:30 UTC on the 14th is still the 14th in UTC (it is 05:00 on the 15th in India).
    expect(formatDay("2026-07-14T23:30:00.000Z")).toBe("14 Jul 2026");
  });

  it("hands back a value it cannot parse instead of printing Invalid Date", () => {
    expect(formatDay("not a date")).toBe("not a date");
  });
});

describe("formatDateTime", () => {
  it("shows India time with a 24-hour clock", () => {
    // 04:30 UTC + 5:30 = 10:00 IST, same day.
    expect(formatDateTime("2026-07-19T04:30:00.000Z")).toBe("19 Jul 2026, 10:00");
  });

  it("rolls the date forward when India is already in the next day", () => {
    // 20:45 UTC on the 19th + 5:30 = 02:15 on the 20th IST.
    expect(formatDateTime("2026-07-19T20:45:00.000Z")).toBe("20 Jul 2026, 02:15");
  });

  it("writes midnight as 00:00, never 24:00", () => {
    // 18:30 UTC on the 19th = 00:00 on the 20th IST.
    expect(formatDateTime("2026-07-19T18:30:00.000Z")).toBe("20 Jul 2026, 00:00");
  });

  it("hands back a value it cannot parse", () => {
    expect(formatDateTime("nope")).toBe("nope");
  });
});

describe("formatPeriod", () => {
  it("joins the two ends with an en dash", () => {
    expect(formatPeriod("2026-07-13", "2026-07-19")).toBe("13 Jul 2026 – 19 Jul 2026");
  });
});
