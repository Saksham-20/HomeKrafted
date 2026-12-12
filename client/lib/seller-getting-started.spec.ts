import { gettingStartedSteps, hasStepsLeft } from "./seller-getting-started";

describe("gettingStartedSteps", () => {
  it("a brand-new HomeKrafter has every step left", () => {
    const steps = gettingStartedSteps({
      profilePercent: 40,
      listingsCount: 0,
      activeListingsCount: 0,
      pendingListingsCount: 0,
    });
    expect(steps.map((s) => [s.id, s.done])).toEqual([
      ["about", false],
      ["first-product", false],
      ["three-on-sale", false],
    ]);
    expect(steps[0].detail).toBe("40% done");
    expect(hasStepsLeft(steps)).toBe(true);
  });

  it("says how many are waiting for approval", () => {
    const [, , three] = gettingStartedSteps({
      profilePercent: 100,
      listingsCount: 4,
      activeListingsCount: 1,
      pendingListingsCount: 3,
    });
    expect(three.detail).toBe("1 on sale · 3 waiting for approval");
  });

  it("an open shop has nothing left", () => {
    const steps = gettingStartedSteps({ profilePercent: 100, listingsCount: 5, activeListingsCount: 3 });
    expect(hasStepsLeft(steps)).toBe(false);
  });

  it("leaves out a step it could not read rather than calling it undone", () => {
    const steps = gettingStartedSteps({ listingsCount: 2, activeListingsCount: 3 });
    expect(steps.map((s) => s.id)).toEqual(["first-product", "three-on-sale"]);
    expect(hasStepsLeft(gettingStartedSteps({}))).toBe(false);
  });
});
