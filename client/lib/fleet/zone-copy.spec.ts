import { closeZoneCopy, reopenZoneCopy, zoneCircleLine, zoneDetailsDescription, zoneRules } from "./zone-copy";

describe("the zone explainer", () => {
  const joined = (cellsDecide: boolean | undefined) => zoneRules(cellsDecide).join("\n");

  it("describes circles while circles decide, and says cells change nothing yet", () => {
    const text = joined(false);
    expect(text).toContain("Dispatch still uses each zone’s circle");
    expect(text).toContain("change nothing until they are switched on");
    expect(text).not.toContain("in one of that zone’s cells");
  });

  it("describes cells and the ring around them once cells decide, and no longer says a circle decides", () => {
    const text = joined(true);
    expect(text).toContain("holds the cell its kitchen is in");
    expect(text).toContain("one ring by default");
    expect(text).toContain("always after every rider inside");
    expect(text).not.toContain("Dispatch still uses each zone’s circle");
    expect(text).not.toContain("inside that zone’s circle");
  });

  it("says only what is true either way while it does not know which decides — no circle, no ring", () => {
    const text = joined(undefined);
    expect(text).not.toMatch(/circle/i);
    expect(text).not.toMatch(/ring/i);
    expect(zoneRules(undefined)).toHaveLength(4);
  });

  it("always says a hole in the map fails open, that closing keeps the cells, and that offers need dispatch switched on", () => {
    for (const cellsDecide of [true, false, undefined]) {
      const text = joined(cellsDecide);
      expect(text).toContain("no rider is ruled out by zone for it");
      expect(text).toContain("Closing a zone keeps its cells");
      expect(text).toContain("Automatic offers run only while dispatch is switched on");
      expect(text).toContain("A cell belongs to at most one zone");
    }
  });
});

describe("closing and reopening", () => {
  it("names the shape as far as it is known: circle, cells, or area", () => {
    expect(closeZoneCopy("Manimajra", false)).toContain("only standing inside its circle");
    expect(closeZoneCopy("Manimajra", true)).toContain("only standing in its cells");
    expect(closeZoneCopy("Manimajra", undefined)).toContain("only standing in its area");
    expect(reopenZoneCopy("Manimajra", false)).toBe("Manimajra is open again: new riders can choose it and new deliveries inside its circle are tagged with it.");
    expect(reopenZoneCopy("Manimajra", true)).toBe("Manimajra is open again: new riders can choose it and new deliveries in its cells are tagged with it.");
  });

  it("says closing is not a delete, riders keep their home zone, and the cells stay held", () => {
    const text = closeZoneCopy("Manimajra", true);
    expect(text).toContain("Riders who already have it as their home zone keep it and can still work.");
    expect(text).toContain("Its cells are kept, and no other zone can take them until they are removed from Manimajra.");
  });
});

describe("the circle line on a zone's row", () => {
  const zone = { centerLat: 30.7333, centerLng: 76.7794, radiusKm: 6 };

  it("is the geometry in force while circles decide, and only where the map opens once cells do", () => {
    expect(zoneCircleLine(zone, false)).toBe("Circle used for dispatch today: centre 30.7333, 76.7794 · radius 6 km");
    expect(zoneCircleLine(zone, true)).toBe("Map opens at centre 30.7333, 76.7794 · radius 6 km");
    expect(zoneCircleLine(zone, undefined)).toBe("Circle: centre 30.7333, 76.7794 · radius 6 km");
  });
});

describe("the details form's description", () => {
  it("says on create that the circle gives the new zone its starter cells, and that they can be adjusted", () => {
    const text = zoneDetailsDescription(false, undefined);
    expect(text).toContain("the cells inside the circle that no other zone holds are added for you");
    expect(text).toContain("Edit cells");
  });

  it("says on an edit that changing the circle never changes the cells, in every mode", () => {
    for (const cellsDecide of [true, false, undefined]) {
      expect(zoneDetailsDescription(true, cellsDecide)).toContain("Changing it does not change the cells.");
      expect(zoneDetailsDescription(true, cellsDecide)).toContain("Deliveries already tagged with this zone keep it.");
    }
  });

  it("says the circle still decides only while circles decide, and no longer does once cells do", () => {
    expect(zoneDetailsDescription(true, false)).toContain("still decides who is offered work today");
    expect(zoneDetailsDescription(true, true)).toContain("no longer decides who is offered work");
    expect(zoneDetailsDescription(true, undefined)).not.toMatch(/decides/);
  });
});
