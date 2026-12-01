import { nextMoment, timeLeft } from "./countdown";

const MOMENTS = [
  { label: "New Year", at: "2027-01-01T00:00:00+05:30" },
  { label: "Christmas", at: "2026-12-25T00:00:00+05:30" },
];

describe("season countdown", () => {
  it("picks the soonest moment still ahead, in any order", () => {
    expect(nextMoment(MOMENTS, new Date("2026-11-29T10:00:00+05:30"))?.label).toBe("Christmas");
    expect(nextMoment(MOMENTS, new Date("2026-12-25T00:00:01+05:30"))?.label).toBe("New Year");
    expect(nextMoment(MOMENTS, new Date("2027-01-02T00:00:00+05:30"))).toBeUndefined();
  });

  it("splits the time left and stops at zero", () => {
    expect(timeLeft("2026-12-25T00:00:00+05:30", new Date("2026-12-23T22:58:30+05:30"))).toEqual({
      days: 1,
      hours: 1,
      minutes: 1,
      seconds: 30,
    });
    expect(timeLeft("2026-12-25T00:00:00+05:30", new Date("2026-12-26T00:00:00+05:30"))).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
    });
  });
});
