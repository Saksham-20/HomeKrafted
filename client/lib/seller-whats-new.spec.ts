import { SELLER_WHATS_NEW, unseenWhatsNew, type WhatsNewEntry } from "./seller-whats-new";

const entry = (id: string, date: string): WhatsNewEntry => ({
  id,
  date,
  title: id,
  summary: "",
  steps: [],
});

describe("SELLER_WHATS_NEW", () => {
  it("has unique ids, newest first, each with steps and a portal link", () => {
    const ids = SELLER_WHATS_NEW.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const dates = SELLER_WHATS_NEW.map((e) => e.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    for (const e of SELLER_WHATS_NEW) {
      expect(e.id.startsWith(e.date)).toBe(true);
      expect(e.steps.length).toBeGreaterThan(0);
      if (e.link) expect(e.link.href.startsWith("/seller")).toBe(true);
    }
  });
});

describe("unseenWhatsNew", () => {
  const list = [entry("c", "2026-12-03"), entry("b", "2026-12-02"), entry("a", "2026-12-01")];

  it("shows only what is newer than the last one dismissed", () => {
    expect(unseenWhatsNew(list, "b").map((e) => e.id)).toEqual(["c"]);
    expect(unseenWhatsNew(list, "c")).toEqual([]);
  });

  it("caps a first visit, and treats an unknown id as one", () => {
    expect(unseenWhatsNew(list, null).map((e) => e.id)).toEqual(["c", "b"]);
    expect(unseenWhatsNew(list, "gone").map((e) => e.id)).toEqual(["c", "b"]);
  });
});
