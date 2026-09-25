import {
  checkRegistryRange,
  defaultRegistryRange,
  isIsoDay,
  registryFilename,
  toIsoDay,
} from "./gig-registry";

// Every `Date` here is built from local components, so the assertions hold
// in whichever zone the runner is in — the same zone `toIsoDay` reads.

describe("defaultRegistryRange — start of this month to today", () => {
  it("mid-month", () => {
    expect(defaultRegistryRange(new Date(2026, 8, 25, 14, 30))).toEqual({
      from: "2026-09-01",
      to: "2026-09-25",
    });
  });

  it("on the first of the month the range is that one day", () => {
    expect(defaultRegistryRange(new Date(2026, 0, 1, 0, 5))).toEqual({
      from: "2026-01-01",
      to: "2026-01-01",
    });
  });

  it("on the last day of the year", () => {
    expect(defaultRegistryRange(new Date(2026, 11, 31, 23, 59))).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });

  it("pads single-digit months and days", () => {
    expect(defaultRegistryRange(new Date(2026, 2, 5))).toEqual({ from: "2026-03-01", to: "2026-03-05" });
    expect(toIsoDay(new Date(2026, 2, 5))).toBe("2026-03-05");
  });
});

describe("isIsoDay — a real calendar day, not just the right shape", () => {
  it("accepts real days, including a leap day", () => {
    expect(isIsoDay("2026-09-25")).toBe(true);
    expect(isIsoDay("2028-02-29")).toBe(true);
  });

  it("refuses a day the month does not have", () => {
    expect(isIsoDay("2026-02-30")).toBe(false);
    expect(isIsoDay("2026-02-29")).toBe(false);
    expect(isIsoDay("2026-04-31")).toBe(false);
  });

  it("refuses a month that is not one, and the wrong shape", () => {
    expect(isIsoDay("2026-13-01")).toBe(false);
    expect(isIsoDay("2026-00-10")).toBe(false);
    expect(isIsoDay("2026-9-5")).toBe(false);
    expect(isIsoDay("25/09/2026")).toBe(false);
    expect(isIsoDay("")).toBe(false);
  });
});

describe("checkRegistryRange", () => {
  it("passes a normal range and a single day", () => {
    expect(checkRegistryRange("2026-09-01", "2026-09-25")).toBeNull();
    expect(checkRegistryRange("2026-09-25", "2026-09-25")).toBeNull();
  });

  it("asks for the missing end, naming which", () => {
    expect(checkRegistryRange("", "2026-09-25")).toBe("Choose the first day of the range.");
    expect(checkRegistryRange("2026-09-01", "")).toBe("Choose the last day of the range.");
  });

  it("refuses a range that runs backwards", () => {
    expect(checkRegistryRange("2026-09-26", "2026-09-25")).toBe("The first day is after the last day.");
  });

  it("compares across a month boundary by date, not by digits", () => {
    // "2026-10-01" > "2026-09-30" as strings and as dates; and Sept 9 vs Oct 1
    // must not be read as 9 > 1.
    expect(checkRegistryRange("2026-09-09", "2026-10-01")).toBeNull();
    expect(checkRegistryRange("2026-10-01", "2026-09-09")).not.toBeNull();
  });

  it("refuses an impossible date before it reaches the server", () => {
    expect(checkRegistryRange("2026-02-30", "2026-03-01")).toBe("The first day isn't a real date.");
    expect(checkRegistryRange("2026-03-01", "2026-02-30")).toBe("The last day isn't a real date.");
  });
});

describe("registryFilename", () => {
  it("carries the range, so two months never overwrite each other", () => {
    expect(registryFilename("2026-09-01", "2026-09-25")).toBe(
      "gig-worker-registry_2026-09-01_to_2026-09-25.csv",
    );
    expect(registryFilename("2026-08-01", "2026-08-31")).not.toBe(
      registryFilename("2026-09-01", "2026-09-30"),
    );
  });
});
