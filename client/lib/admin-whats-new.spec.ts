import { ADMIN_WHATS_NEW, isReleased } from "./admin-whats-new";

describe("admin what's new", () => {
  it("has unique ids that start with their date, newest first", () => {
    const ids = ADMIN_WHATS_NEW.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of ADMIN_WHATS_NEW) expect(entry.id.startsWith(entry.date)).toBe(true);
    const dates = ADMIN_WHATS_NEW.map((entry) => entry.date);
    expect([...dates].sort().reverse()).toEqual(dates);
  });

  it("says whether each one is live from one release date", () => {
    expect(isReleased({ date: "2026-12-01" }, "2026-12-01")).toBe(true);
    expect(isReleased({ date: "2026-12-02" }, "2026-12-01")).toBe(false);
  });

  it("only links inside the site", () => {
    for (const entry of ADMIN_WHATS_NEW) if (entry.link) expect(entry.link.href.startsWith("/")).toBe(true);
  });
});
