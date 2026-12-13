import { MAX_RECENTLY_VIEWED, parseRecentlyViewed, rememberViewed } from "./recently-viewed";

describe("recently viewed", () => {
  it("puts the latest first without duplicates", () => {
    expect(rememberViewed(["a", "b", "c"], "b")).toEqual(["b", "a", "c"]);
    expect(rememberViewed([], "a")).toEqual(["a"]);
  });

  it("forgets the oldest past the cap", () => {
    const full = Array.from({ length: MAX_RECENTLY_VIEWED }, (_, i) => `p${i}`);
    const next = rememberViewed(full, "new");
    expect(next).toHaveLength(MAX_RECENTLY_VIEWED);
    expect(next[0]).toBe("new");
    expect(next).not.toContain(`p${MAX_RECENTLY_VIEWED - 1}`);
  });

  it("reads anything odd as empty", () => {
    expect(parseRecentlyViewed(null)).toEqual([]);
    expect(parseRecentlyViewed("not json")).toEqual([]);
    expect(parseRecentlyViewed('{"a":1}')).toEqual([]);
    expect(parseRecentlyViewed('["a", 2, "", "b"]')).toEqual(["a", "b"]);
  });
});
