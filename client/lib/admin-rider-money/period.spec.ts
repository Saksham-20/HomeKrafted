import {
  checkPeriod,
  isCalendarDate,
  istToday,
  lastFullWeek,
  overlapSentence,
  periodToInstants,
  validatePeriod,
} from "./period";

/*
  Calendar facts used below (checked by hand): 2026-09-01 is a Tuesday
  (243 days after 1 Jan 2026, a Thursday; 243 mod 7 = 5), so Monday 14 Sep,
  Sunday 20 Sep, Monday 21 Sep and Friday 25 Sep 2026 are as named.
*/

describe("isCalendarDate", () => {
  it("accepts a real date and refuses one that only looks like a date", () => {
    expect(isCalendarDate("2026-09-14")).toBe(true);
    expect(isCalendarDate("2026-02-30")).toBe(false);
    expect(isCalendarDate("2026-9-14")).toBe(false);
    expect(isCalendarDate("")).toBe(false);
  });
});

describe("istToday — the day the server counts as today", () => {
  it("is the UTC date for most of the day", () => {
    // 2026-09-25T10:00:00Z is 15:30 IST on the 25th.
    expect(istToday(Date.UTC(2026, 8, 25, 10, 0, 0))).toBe("2026-09-25");
  });

  it("is already tomorrow from 18:30 UTC, when it is midnight in India", () => {
    // 2026-09-24T18:29:59Z is 23:59:59 IST on the 24th; one second later it is the 25th in India.
    expect(istToday(Date.UTC(2026, 8, 24, 18, 29, 59))).toBe("2026-09-24");
    expect(istToday(Date.UTC(2026, 8, 24, 18, 30, 0))).toBe("2026-09-25");
    expect(istToday(Date.UTC(2026, 8, 24, 23, 59, 59))).toBe("2026-09-25");
  });

  it("crosses a month end the way the calendar does", () => {
    // 2026-09-30T20:00:00Z is 01:30 IST on 1 October.
    expect(istToday(Date.UTC(2026, 8, 30, 20, 0, 0))).toBe("2026-10-01");
  });

  it("is what makes a period that ended at midnight IST payable that same evening", () => {
    // 20:00 UTC on the 24th: in India the 25th has begun, so a period ending
    // on the 24th is finished. The UTC date (the 24th) would have refused it.
    const now = Date.UTC(2026, 8, 24, 20, 0, 0);
    expect(validatePeriod("2026-09-18", "2026-09-24", istToday(now))).toBeNull();
    expect(validatePeriod("2026-09-18", "2026-09-24", "2026-09-24")).not.toBeNull();
  });
});

describe("periodToInstants", () => {
  it("names whole days: the end date's last millisecond is inside the period", () => {
    // The server reads the *dates* in these two instants as whole IST days
    // (`payoutDeliveredAtWindow`), and the last millisecond of the end date
    // keeps a date-only end ("2026-09-20" = 00:00Z) from dropping the 20th.
    expect(periodToInstants("2026-09-14", "2026-09-20")).toEqual({
      periodStart: "2026-09-14T00:00:00.000Z",
      periodEnd: "2026-09-20T23:59:59.999Z",
    });
  });

  it("gives a single-day period a positive length", () => {
    const { periodStart, periodEnd } = periodToInstants("2026-09-14", "2026-09-14");
    expect(new Date(periodEnd).getTime() - new Date(periodStart).getTime()).toBe(86_400_000 - 1);
  });

  it("tiles: the next period starts one millisecond after this one ends", () => {
    const first = periodToInstants("2026-09-14", "2026-09-20");
    const next = periodToInstants("2026-09-21", "2026-09-27");
    expect(new Date(next.periodStart).getTime() - new Date(first.periodEnd).getTime()).toBe(1);
  });
});

describe("lastFullWeek", () => {
  it("on a Friday is the Monday–Sunday that ended five days ago", () => {
    // Friday 25 Sep → most recent Sunday is 20 Sep → week is 14–20.
    expect(lastFullWeek("2026-09-25")).toEqual({ from: "2026-09-14", to: "2026-09-20" });
  });

  it("on a Monday is the week that ended yesterday", () => {
    expect(lastFullWeek("2026-09-21")).toEqual({ from: "2026-09-14", to: "2026-09-20" });
  });

  it("on a Sunday is still the previous week, because today has not finished", () => {
    // Sunday 27 Sep: the week 21–27 is not over, so the answer is 14–20.
    expect(lastFullWeek("2026-09-27")).toEqual({ from: "2026-09-14", to: "2026-09-20" });
  });

  it("crosses a month boundary", () => {
    // Thursday 1 Oct 2026 → most recent Sunday is 27 Sep → week 21–27 Sep.
    expect(lastFullWeek("2026-10-01")).toEqual({ from: "2026-09-21", to: "2026-09-27" });
  });
});

describe("validatePeriod", () => {
  const today = "2026-09-25";

  it("accepts a finished period", () => {
    expect(validatePeriod("2026-09-14", "2026-09-20", today)).toBeNull();
  });

  it("accepts a period that ended yesterday", () => {
    expect(validatePeriod("2026-09-24", "2026-09-24", today)).toBeNull();
  });

  it("asks for both dates", () => {
    expect(validatePeriod("", "2026-09-20", today)).toMatch(/both a start date and an end date/i);
    expect(validatePeriod("2026-09-14", "", today)).toMatch(/both a start date and an end date/i);
  });

  it("refuses a date that is not on the calendar", () => {
    expect(validatePeriod("2026-02-30", "2026-03-05", today)).toMatch(/real calendar dates/i);
  });

  it("refuses an end before the start", () => {
    expect(validatePeriod("2026-09-20", "2026-09-14", today)).toMatch(/end date can’t be before/i);
  });

  it("refuses a period that includes today or the future, and says why", () => {
    const refusal = validatePeriod("2026-09-19", today, today);
    expect(refusal).toMatch(/hasn’t ended yet/i);
    expect(refusal).toMatch(/can’t be generated again/i);
    expect(validatePeriod("2026-09-14", "2026-10-02", today)).toMatch(/hasn’t ended yet/i);
  });

  it("speaks of India time, not UTC — the server counts IST days", () => {
    const refusal = validatePeriod("2026-09-19", today, today) ?? "";
    expect(refusal).toContain("India time");
    expect(refusal).not.toMatch(/UTC/);
  });
});

describe("checkPeriod", () => {
  const week1 = { periodStart: "2026-09-07", periodEnd: "2026-09-13" };
  const week2 = { periodStart: "2026-09-14", periodEnd: "2026-09-20" };

  it("finds nothing when the chosen period follows on from the last", () => {
    expect(checkPeriod([week1, week2], "2026-09-21", "2026-09-27")).toEqual({ overlapping: [], identical: false });
  });

  it("treats a period that touches only on an adjacent day as no overlap", () => {
    // week2 ends on the 20th; a period starting on the 21st shares no day with it.
    expect(checkPeriod([week2], "2026-09-21", "2026-09-27").overlapping).toEqual([]);
  });

  it("flags a period that shares even one day with an existing one", () => {
    // 20 Sep is the last day of week2 and the first of the chosen period.
    expect(checkPeriod([week2], "2026-09-20", "2026-09-26").overlapping).toEqual([week2]);
  });

  it("flags a longer period that swallows an existing week — the double-pay case", () => {
    const check = checkPeriod([week2], "2026-09-14", "2026-09-21");
    expect(check.overlapping).toEqual([week2]);
    expect(check.identical).toBe(false);
  });

  it("recognises the exact same period as a re-run, not a clash", () => {
    // The server skips riders who already have a payout for exactly this
    // period, so this is the safe, idempotent case.
    expect(checkPeriod([week2], "2026-09-14", "2026-09-20")).toEqual({ overlapping: [], identical: true });
  });

  // The server counts only pending and paid payouts as overlapping: a
  // rejected one freed the money it covered. The exact same period is still
  // blocked by the unique key, so it is "identical" whatever its status.
  it("does not count a rejected payout as overlapping a different period", () => {
    const rejected = { ...week2, status: "rejected" as const };
    expect(checkPeriod([rejected], "2026-09-14", "2026-09-21")).toEqual({ overlapping: [], identical: false });
  });

  it("still calls a rejected payout for the exact same period identical", () => {
    const rejected = { ...week2, status: "rejected" as const };
    expect(checkPeriod([rejected], "2026-09-14", "2026-09-20")).toEqual({ overlapping: [], identical: true });
  });

  it("counts pending and paid payouts as overlapping", () => {
    for (const status of ["pending", "paid"] as const) {
      expect(checkPeriod([{ ...week2, status }], "2026-09-14", "2026-09-21").overlapping).toEqual([week2]);
    }
  });

  it("reads a period with no status as one that blocks — unknown is the safe side", () => {
    expect(checkPeriod([week2], "2026-09-14", "2026-09-21").overlapping).toEqual([week2]);
  });

  it("hands back dates only, so a status never leaks into the sentence", () => {
    const [clash] = checkPeriod([{ ...week2, status: "paid" as const }], "2026-09-14", "2026-09-21").overlapping;
    expect(Object.keys(clash).sort()).toEqual(["periodEnd", "periodStart"]);
  });

  it("reports one clashing period once however many riders have a payout in it", () => {
    const check = checkPeriod([week2, week2, week2, week1], "2026-09-10", "2026-09-16");
    expect(check.overlapping).toEqual([week1, week2]); // oldest first, no duplicates
  });
});

describe("overlapSentence", () => {
  it("names the clashing period and says why it matters", () => {
    const text = overlapSentence([{ periodStart: "2026-07-13", periodEnd: "2026-07-19" }]);
    expect(text).toContain("13 Jul 2026 – 19 Jul 2026");
    expect(text).toMatch(/pay the same deliveries twice/i);
  });

  it("does not claim to be the only guard — the server skips a rider who already has a payout", () => {
    const text = overlapSentence([{ periodStart: "2026-07-13", periodEnd: "2026-07-19" }]);
    expect(text).toContain("The server skips any rider who already has one");
    expect(text).toContain("stops you here first");
  });

  it("names three and counts the rest", () => {
    const four = [
      { periodStart: "2026-07-06", periodEnd: "2026-07-12" },
      { periodStart: "2026-07-13", periodEnd: "2026-07-19" },
      { periodStart: "2026-07-20", periodEnd: "2026-07-26" },
      { periodStart: "2026-07-27", periodEnd: "2026-08-02" },
    ];
    expect(overlapSentence(four)).toContain("and 1 more");
  });
});
