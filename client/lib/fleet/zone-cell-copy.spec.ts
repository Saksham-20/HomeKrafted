import type { ZoneCoverage } from "@/lib/types/rider-fleet";
import {
  cellCountLabel,
  cellsSavedSentence,
  cellSummary,
  coverageFigures,
  droppedCellsNote,
  heldByOtherNote,
  honestyBanner,
  isOpenDeliveryStatus,
  leaveSentence,
  MAX_ZONE_CELLS,
  moreKitchensLine,
  NO_ZONE_COVERS_PICKUP,
  NO_ZONE_COVERS_PICKUP_DETAIL,
  noZoneCoversKitchen,
  outsideKitchensSentence,
  overCapAdvisory,
  unzonedJobsSentence,
  zoneCreatedSentence,
} from "./zone-cell-copy";

describe("the cell count on a zone's row", () => {
  it("says nothing when the server did not send one — unknown is not zero", () => {
    expect(cellCountLabel(undefined)).toBeUndefined();
  });

  it("says 'No cells yet' for zero, and counts otherwise", () => {
    expect(cellCountLabel(0)).toBe("No cells yet");
    expect(cellCountLabel(1)).toBe("1 cell");
    expect(cellCountLabel(14)).toBe("14 cells");
  });
});

describe("the live count under the map", () => {
  it("is just the count when nothing is unsaved", () => {
    expect(cellSummary(12, 0, 0)).toBe("12 cells");
    expect(cellSummary(1, 0, 0)).toBe("1 cell");
  });

  it("prints only the parts that are not zero, with a true minus sign", () => {
    expect(cellSummary(14, 3, 1)).toBe("14 cells · +3 −1 unsaved");
    expect(cellSummary(14, 3, 0)).toBe("14 cells · +3 unsaved");
    expect(cellSummary(9, 0, 2)).toBe("9 cells · −2 unsaved");
  });
});

describe("the honesty banner", () => {
  it("says dispatch still uses circles, in the contract's words, while cells are off — and warns, so nobody misses that painting changes nothing yet", () => {
    expect(honestyBanner(false)).toEqual({
      tone: "warning",
      text: "Dispatch still uses the circles. Painting cells is saved and shadow-checked but does not change who gets offers until cells are switched on.",
    });
  });

  it("says cells decide once they are switched on", () => {
    expect(honestyBanner(true)).toEqual({ tone: "info", text: "Cells decide who gets offers." });
  });
});

describe("refusals and follow-ups name zones, never cells", () => {
  it("tells somebody who pressed a held cell whose it is and what to do", () => {
    expect(heldByOtherNote("Manimajra")).toBe("That cell belongs to Manimajra. Take it out of Manimajra first, then it can be added here.");
  });

  it("puts the sentence before the button when going back would lose work, in the singular and the plural", () => {
    expect(leaveSentence(1, 0)).toBe("You have 1 unsaved change to this zone's cells. Going back drops it.");
    expect(leaveSentence(3, 2)).toBe("You have 5 unsaved changes to this zone's cells. Going back drops them.");
  });

  it("warns above the server's cap and says what the cap is", () => {
    expect(MAX_ZONE_CELLS).toBe(250);
    expect(overCapAdvisory(261)).toBe("This zone would hold 261 cells. The server accepts at most 250 in one zone, so saving will be refused.");
  });

  it("says how many cells a re-read took out of the selection, and that the rest stayed", () => {
    expect(droppedCellsNote(1)).toBe("1 cell you had added now belongs to another zone, so it was taken out of your selection. Your other changes are still here.");
    expect(droppedCellsNote(4)).toBe("4 cells you had added now belong to another zone, so they were taken out of your selection. Your other changes are still here.");
  });

  it("confirms a save with the zone's new size", () => {
    expect(cellsSavedSentence("Manimajra", 1)).toBe("Manimajra now holds 1 cell.");
    expect(cellsSavedSentence("Manimajra", 22)).toBe("Manimajra now holds 22 cells.");
  });
});

describe("after Add a zone", () => {
  it("says nothing about cells for a server that did not report a count", () => {
    expect(zoneCreatedSentence("Kharar", undefined)).toBe("Kharar is created. Riders can choose it now.");
  });

  it("says how many the circle gave it, or that nothing was free", () => {
    expect(zoneCreatedSentence("Kharar", 7)).toBe("Kharar is created. Riders can choose it now. It starts with 7 cells from its circle. Adjust them with Edit cells.");
    expect(zoneCreatedSentence("Kharar", 1)).toBe("Kharar is created. Riders can choose it now. It starts with 1 cell from its circle. Adjust them with Edit cells.");
    expect(zoneCreatedSentence("Kharar", 0)).toBe(
      "Kharar is created. Riders can choose it now. No cells were free inside its circle, so it starts with none. Add some with Edit cells.",
    );
  });
});

describe("the coverage panel", () => {
  it("names the kitchen and its coarse area, and drops the area when there is none", () => {
    expect(noZoneCoversKitchen("Sharma Kitchen", "Sector 22, Chandigarh")).toBe("No zone covers Sharma Kitchen, Sector 22, Chandigarh.");
    expect(noZoneCoversKitchen("Sharma Kitchen", "")).toBe("No zone covers Sharma Kitchen.");
    expect(noZoneCoversKitchen("Sharma Kitchen", undefined)).toBe("No zone covers Sharma Kitchen.");
  });

  it("says 'and N more' only when the server capped the list", () => {
    expect(moreKitchensLine(50, 63)).toBe("and 13 more");
    expect(moreKitchensLine(3, 3)).toBeUndefined();
  });

  it("says whether every kitchen with live listings is inside a zone, singular and plural", () => {
    expect(outsideKitchensSentence(0)).toBe("Every kitchen with live listings sits inside an open zone.");
    expect(outsideKitchensSentence(1)).toBe("1 kitchen with live listings sits outside every open zone. Deliveries from it are not held to a zone.");
    expect(outsideKitchensSentence(2)).toBe("2 kitchens with live listings sit outside every open zone. Deliveries from them are not held to a zone.");
  });

  it("says what a delivery with no zone means: no rider is ruled out by zone", () => {
    expect(unzonedJobsSentence(0)).toBe("Every open delivery is tagged with a zone.");
    expect(unzonedJobsSentence(1)).toBe("1 open delivery has no zone, so no rider is ruled out by zone for it.");
    expect(unzonedJobsSentence(5)).toBe("5 open deliveries have no zone, so no rider is ruled out by zone for them.");
  });

  it("lists the four figures in reading order, straight off the server's counts", () => {
    const coverage: ZoneCoverage = {
      cellsDecide: false,
      activeZones: 3,
      cellsHeld: 41,
      kitchensOutside: [],
      kitchensOutsideTotal: 6,
      unzonedOpenJobs: 2,
    };
    expect(coverageFigures(coverage)).toEqual([
      { label: "Open zones", value: 3 },
      { label: "Cells in open zones", value: 41 },
      { label: "Kitchens outside every zone", value: 6 },
      { label: "Open deliveries with no zone", value: 2 },
    ]);
  });
});

describe("the delivery queue's missing-zone lines", () => {
  it("uses the contract's words, and the detail line adds what it means", () => {
    expect(NO_ZONE_COVERS_PICKUP).toBe("No zone covers this pickup");
    expect(NO_ZONE_COVERS_PICKUP_DETAIL).toBe("No zone covers this pickup, so no rider is ruled out by zone.");
    expect(NO_ZONE_COVERS_PICKUP_DETAIL.startsWith(NO_ZONE_COVERS_PICKUP)).toBe(true);
  });
});

describe("which deliveries a missing zone matters for", () => {
  it("is every status except the four that end a delivery", () => {
    for (const open of ["unassigned", "offered", "accepted", "at_pickup", "picked_up", "at_drop"]) {
      expect(isOpenDeliveryStatus(open)).toBe(true);
    }
    for (const closed of ["delivered", "failed", "cancelled", "returned"]) {
      expect(isOpenDeliveryStatus(closed)).toBe(false);
    }
  });

  it("treats a status the server adds later as open, so a new state is never quietly muted", () => {
    expect(isOpenDeliveryStatus("something_new")).toBe(true);
  });
});
