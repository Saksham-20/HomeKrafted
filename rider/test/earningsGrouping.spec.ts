/**
 * `src/earnings/grouping.ts`. Every fixture uses `new Date(y, m, d, h)` —
 * LOCAL-time constructors, never an ISO `Z` string — so these assertions
 * hold on any machine's timezone, not only one that happens to match the
 * dev box's Asia/Kolkata. A `deliveredAt` fixture that DOES need to look
 * like a real server timestamp uses `.toISOString()` on one of these local
 * Dates, which is the correct direction to convert in (the reverse —
 * reading a UTC string's date via `.toISOString().slice(0,10)` — is
 * exactly the bug `toLocalIsoDate`'s own doc comment explains).
 */
import {
  currentWeekRange,
  groupEarnings,
  isInCurrentWeek,
  isSameCalendarDay,
  startOfWeek,
  sumPay,
  toLocalIsoDate,
} from "@/earnings/grouping";
import type { EarningsJobRow } from "@/api/types";

// Wednesday 2026-09-16, local time — so the week's Monday (14th) and
// Sunday (20th) both fall on either side of it.
const WEDNESDAY = new Date(2026, 8, 16, 10, 0, 0);

// `EarningsJobRow` carries no `id` — `jobNumber` is the only identifier a
// rider-facing earnings row has (confirmed against
// `rider-jobs.mapper.ts#mapEarningsJobForRider`), so it doubles as this
// fixture's identity too.
function job(jobNumber: string, deliveredAt: Date, totalPay: number): EarningsJobRow {
  return {
    jobNumber,
    pickupArea: "Sector 17",
    dropArea: "Sector 22",
    basePay: 0,
    distancePay: 0,
    waitPay: 0,
    incentivePay: 0,
    deliveredAt: deliveredAt.toISOString(),
    totalPay,
  };
}

describe("startOfWeek", () => {
  test("a Wednesday resolves to that week's Monday", () => {
    expect(toLocalIsoDate(startOfWeek(WEDNESDAY))).toBe("2026-09-14");
  });

  test("a Sunday resolves to the PRECEDING Monday — it's the last day of that week, not the start of a new one", () => {
    const sunday = new Date(2026, 8, 20, 10, 0, 0);
    expect(toLocalIsoDate(startOfWeek(sunday))).toBe("2026-09-14");
  });

  test("a Monday resolves to itself", () => {
    const monday = new Date(2026, 8, 14, 5, 0, 0);
    expect(toLocalIsoDate(startOfWeek(monday))).toBe("2026-09-14");
  });
});

describe("isSameCalendarDay", () => {
  test("same date is true regardless of time of day", () => {
    const lateSameDay = new Date(2026, 8, 16, 23, 30, 0);
    expect(isSameCalendarDay(lateSameDay.toISOString(), WEDNESDAY)).toBe(true);
  });

  test("a different day is false", () => {
    const dayBefore = new Date(2026, 8, 15, 10, 0, 0);
    expect(isSameCalendarDay(dayBefore.toISOString(), WEDNESDAY)).toBe(false);
  });
});

describe("isInCurrentWeek", () => {
  test("Monday through Sunday of the same week are all included", () => {
    const monday = new Date(2026, 8, 14, 0, 0, 0);
    const sundayLate = new Date(2026, 8, 20, 23, 30, 0);
    expect(isInCurrentWeek(monday.toISOString(), WEDNESDAY)).toBe(true);
    expect(isInCurrentWeek(sundayLate.toISOString(), WEDNESDAY)).toBe(true);
  });

  test("the following Monday is excluded", () => {
    const nextMonday = new Date(2026, 8, 21, 0, 0, 0);
    expect(isInCurrentWeek(nextMonday.toISOString(), WEDNESDAY)).toBe(false);
  });

  test("the preceding Sunday is excluded", () => {
    const precedingSunday = new Date(2026, 8, 13, 23, 0, 0);
    expect(isInCurrentWeek(precedingSunday.toISOString(), WEDNESDAY)).toBe(false);
  });
});

describe("groupEarnings", () => {
  const jobs = [
    job("j1", new Date(2026, 8, 16, 9, 0, 0), 100), // today
    job("j2", new Date(2026, 8, 16, 18, 0, 0), 150), // today
    job("j3", new Date(2026, 8, 14, 9, 0, 0), 200), // earlier this week
    job("j4", new Date(2026, 8, 7, 9, 0, 0), 300), // last week
  ];

  test("today is a strict subset of the week", () => {
    const { today, week } = groupEarnings(jobs, WEDNESDAY);
    expect(today.map((j) => j.jobNumber)).toEqual(["j1", "j2"]);
    expect(week.map((j) => j.jobNumber)).toEqual(["j1", "j2", "j3"]);
  });

  test("totals sum only the grouped rows", () => {
    const { todayTotal, weekTotal } = groupEarnings(jobs, WEDNESDAY);
    expect(todayTotal).toBe(250);
    expect(weekTotal).toBe(450);
  });

  test("no jobs at all groups to two empty lists and zero totals, never throwing", () => {
    expect(groupEarnings([], WEDNESDAY)).toEqual({ today: [], week: [], todayTotal: 0, weekTotal: 0 });
  });
});

test("sumPay adds every row's totalPay", () => {
  const at = WEDNESDAY.toISOString();
  expect(sumPay([job("a", new Date(at), 100), job("b", new Date(at), 250)])).toBe(350);
});

test("currentWeekRange returns the Monday-Sunday span containing `now`, as local calendar dates", () => {
  expect(currentWeekRange(WEDNESDAY)).toEqual({ from: "2026-09-14", to: "2026-09-20" });
});

test("toLocalIsoDate reads LOCAL fields, not toISOString's UTC date", () => {
  // Local midnight on the 14th — on a machine east of UTC this is still
  // the 13th in UTC, which is exactly the bug this helper exists to avoid.
  const localMidnight = new Date(2026, 8, 14, 0, 0, 0);
  expect(toLocalIsoDate(localMidnight)).toBe("2026-09-14");
});
