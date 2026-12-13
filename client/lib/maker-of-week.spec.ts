import { mondayOf, parseMakerOfTheWeek, socialCaption } from "./maker-of-week";

describe("maker of the week", () => {
  it("finds the Monday of any day's week", () => {
    expect(mondayOf(new Date(2026, 11, 13))).toBe("2026-12-07"); // Sunday
    expect(mondayOf(new Date(2026, 11, 14))).toBe("2026-12-14"); // Monday
    expect(mondayOf(new Date(2026, 11, 16))).toBe("2026-12-14"); // Wednesday
  });

  it("reads only a full pick", () => {
    expect(parseMakerOfTheWeek(null)).toBeNull();
    expect(parseMakerOfTheWeek({})).toBeNull();
    expect(parseMakerOfTheWeek({ vendorId: "vd1", blurb: "Hi", weekOf: "2026-12-14" })).toEqual({
      vendorId: "vd1",
      blurb: "Hi",
      weekOf: "2026-12-14",
    });
  });

  it("writes a caption with the maker, the words and the link", () => {
    const caption = socialCaption("Amber Studio", " Candles poured by hand. ", "https://homekrafted.in/storefront/amber");
    expect(caption).toContain("Maker of the week: Amber Studio");
    expect(caption).toContain("\nCandles poured by hand.\n");
    expect(caption).toContain("https://homekrafted.in/storefront/amber");
  });
});
