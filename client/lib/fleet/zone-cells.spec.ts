import type { TricityArea } from "@/lib/geo";
import type { AdminZone, ZoneGridCell } from "@/lib/types/rider-fleet";
import {
  buildGeometry,
  buildViews,
  canToggle,
  cellAccessibleName,
  cellCaption,
  cellsHeldBy,
  cellState,
  compassWord,
  describeCellLocation,
  diffCells,
  holdersSummary,
  initialActiveCell,
  normaliseCells,
  reconcileWorking,
  stateCounts,
  toggleCell,
  zoneLabelAnchors,
  zoneRefs,
  type CellGeometry,
} from "./zone-cells";
import { fitProjection, project } from "./zone-plot";

/*
  Expectations are worked out by hand. The few that need a calculator — a
  haversine distance, a compass bearing — were computed independently of this
  code (a separate script over the same formula) and each says so.

  The ids below are deliberately recognisable, so a test can look for one in
  every sentence the editor builds and fail if it finds it.
*/

const ID = {
  a1: "861aaaaa1ffffff",
  a2: "861aaaaa2ffffff",
  b1: "861bbbbb1ffffff",
  c1: "861ccccc1ffffff",
  f1: "861fffff1ffffff",
  f2: "861fffff2ffffff",
};

const tri = (lat: number, lng: number) => [
  { lat: lat + 0.01, lng },
  { lat: lat - 0.005, lng: lng + 0.01 },
  { lat: lat - 0.005, lng: lng - 0.01 },
];

function cell(id: string, lat: number, lng: number, zoneId: string | null): ZoneGridCell {
  return { cell: id, center: { lat, lng }, boundary: tri(lat, lng), zoneId };
}

const GRID: ZoneGridCell[] = [
  cell(ID.a1, 30.7, 76.7, "zA"),
  cell(ID.a2, 30.7, 76.72, "zA"),
  cell(ID.b1, 30.72, 76.7, "zB"),
  cell(ID.c1, 30.72, 76.72, "zC"),
  cell(ID.f1, 30.68, 76.7, null),
  cell(ID.f2, 30.68, 76.72, null),
];

const zone = (id: string, name: string, isActive = true): AdminZone => ({
  id,
  name,
  city: "Mohali",
  centerLat: 30.7,
  centerLng: 76.7,
  radiusKm: 6,
  isActive,
  createdAt: "2026-09-26T00:00:00.000Z",
  updatedAt: "2026-09-26T00:00:00.000Z",
});

const ZONES = [zone("zA", "Phase Five"), zone("zB", "Manimajra"), zone("zC", "Old Kharar", false)];

const AREAS: TricityArea[] = [
  { id: "p5", label: "Phase 5", city: "Mohali", lat: 30.702, lng: 76.71 },
  { id: "s17", label: "Sector 17", city: "Chandigarh", lat: 30.7418, lng: 76.7822 },
];

describe("the working set", () => {
  it("is always distinct and sorted, so the same cells are the same set whatever order they were clicked in", () => {
    expect(normaliseCells(["c", "a", "b", "a"])).toEqual(["a", "b", "c"]);
  });

  it("toggles: adds a cell that is not there and removes one that is, without touching the input", () => {
    const before = ["a", "c"];
    expect(toggleCell(before, "b")).toEqual(["a", "b", "c"]);
    expect(toggleCell(before, "a")).toEqual(["c"]);
    expect(before).toEqual(["a", "c"]);
  });

  it("reads a zone's cells off the grid — the server's answer, and the baseline the save bar compares to", () => {
    expect(cellsHeldBy(GRID, "zA")).toEqual([ID.a1, ID.a2]);
    expect(cellsHeldBy(GRID, "zC")).toEqual([ID.c1]);
    expect(cellsHeldBy(GRID, "nobody")).toEqual([]);
  });

  it("counts what is unsaved: baseline a, b, c against working b, c, d, e is +2 (d, e) and −1 (a)", () => {
    expect(diffCells(["a", "b", "c"], ["b", "c", "d", "e"])).toEqual({ added: ["d", "e"], removed: ["a"] });
    expect(diffCells(["a", "b"], ["b", "a"])).toEqual({ added: [], removed: [] });
    expect(diffCells([], [])).toEqual({ added: [], removed: [] });
  });
});

describe("cellState", () => {
  const baseline = new Set([ID.a1, ID.a2]);

  it("draws each of the five states from the working set, the baseline and who holds the cell", () => {
    const working = new Set([ID.a1, ID.f1]); // a1 kept, a2 taken out, f1 added
    expect(cellState(GRID[0], "zA", working, baseline)).toBe("mine");
    expect(cellState(GRID[1], "zA", working, baseline)).toBe("removed");
    expect(cellState(GRID[4], "zA", working, baseline)).toBe("added");
    expect(cellState(GRID[5], "zA", working, baseline)).toBe("free");
    expect(cellState(GRID[2], "zA", working, baseline)).toBe("other");
  });

  it("holds that a cell another zone owns is theirs even if a stale selection still lists it — a closed zone's included", () => {
    const stale = new Set([ID.b1, ID.c1]);
    expect(cellState(GRID[2], "zA", stale, baseline)).toBe("other");
    expect(cellState(GRID[3], "zA", stale, baseline)).toBe("other");
  });

  it("lets everything but another zone's cell be toggled", () => {
    expect(canToggle("mine")).toBe(true);
    expect(canToggle("added")).toBe(true);
    expect(canToggle("removed")).toBe(true);
    expect(canToggle("free")).toBe(true);
    expect(canToggle("other")).toBe(false);
  });
});

describe("reconcileWorking", () => {
  it("keeps the admin's work and drops only what can no longer be theirs: a cell now held by another zone, or gone from the grid", () => {
    // working: a1 (still ours), b1 (zB holds it now), f1 (free), and one the grid no longer has.
    const result = reconcileWorking([ID.a1, ID.b1, ID.f1, "861gone00ffffff"], GRID, "zA");
    expect(result).toEqual({ working: [ID.a1, ID.f1], dropped: 2 });
  });

  it("drops nothing when nothing changed under them", () => {
    expect(reconcileWorking([ID.a1, ID.f2], GRID, "zA")).toEqual({ working: [ID.a1, ID.f2], dropped: 0 });
  });
});

describe("holdersSummary", () => {
  it("lists the other zones that hold cells, by name, with how many — never the zone being edited, never a zone with none", () => {
    // zB (Manimajra) 1, zC (Old Kharar) 1; zA is the zone being edited.
    expect(holdersSummary(GRID, zoneRefs(ZONES), "zA")).toEqual([
      { zoneId: "zB", name: "Manimajra", isActive: true, count: 1 },
      { zoneId: "zC", name: "Old Kharar", isActive: false, count: 1 },
    ]);
  });

  it("still lists a holder the zone list does not know, by a plain name, as open", () => {
    const grid = [cell("861ddddd1ffffff", 30.7, 76.7, "zNew"), cell("861ddddd2ffffff", 30.7, 76.72, "zNew")];
    expect(holdersSummary(grid, zoneRefs(ZONES), "zA")).toEqual([{ zoneId: "zNew", name: "another zone", isActive: true, count: 2 }]);
  });
});

describe("where a cell is, in words", () => {
  const from = { lat: 30.7, lng: 76.7 };

  it("names the eight compass points from the bearing between two places", () => {
    // Bearings, computed separately: N 0°, E 90°, NE 40.69° (rounds to 45), SW 220.69° (to 225), W 270°, S 180°.
    expect(compassWord(from, { lat: 30.72, lng: 76.7 })).toBe("north");
    expect(compassWord(from, { lat: 30.7, lng: 76.72 })).toBe("east");
    expect(compassWord(from, { lat: 30.71, lng: 76.71 })).toBe("north-east");
    expect(compassWord(from, { lat: 30.69, lng: 76.69 })).toBe("south-west");
    expect(compassWord(from, { lat: 30.7, lng: 76.68 })).toBe("west");
    expect(compassWord(from, { lat: 30.68, lng: 76.7 })).toBe("south");
  });

  it("wraps at north: a bearing of 352.65° is closer to north than to north-west", () => {
    expect(compassWord(from, { lat: 30.71, lng: 76.6985 })).toBe("north");
  });

  it("says 'at' a landmark when the cell is within half a kilometre of it", () => {
    // (30.705, 76.71) is 0.334 km from Phase 5 (haversine, computed separately).
    expect(describeCellLocation({ lat: 30.705, lng: 76.71 }, AREAS)).toBe("at Phase 5, Mohali");
    expect(describeCellLocation({ lat: 30.702, lng: 76.71 }, AREAS)).toBe("at Phase 5, Mohali");
  });

  it("otherwise says how far and which way from the nearest landmark, to a tenth of a kilometre", () => {
    // Haversine, computed separately: 0.02° of longitude at 30.7° = 1.912 km; 0.02° of latitude = 2.224 km; the SW point 1.467 km.
    expect(describeCellLocation({ lat: 30.702, lng: 76.73 }, AREAS)).toBe("1.9 km east of Phase 5, Mohali");
    expect(describeCellLocation({ lat: 30.722, lng: 76.71 }, AREAS)).toBe("2.2 km north of Phase 5, Mohali");
    expect(describeCellLocation({ lat: 30.692, lng: 76.7 }, AREAS)).toBe("1.5 km south-west of Phase 5, Mohali");
  });

  it("uses the nearest landmark, not the first, and says nothing when there are none", () => {
    // A cell centred exactly on Sector 17 is at Sector 17 (Phase 5 is about 9 km away), so the nearest wins, not the first listed.
    expect(describeCellLocation({ lat: 30.7418, lng: 76.7822 }, AREAS)).toBe("at Sector 17, Chandigarh");
    expect(describeCellLocation({ lat: 30.7, lng: 76.7 }, [])).toBe("");
  });
});

describe("what a cell says about itself", () => {
  const base = { zoneName: "Phase Five", location: "1.9 km east of Phase 5, Mohali" };

  it("names the location first, then whose it is, then what pressing does", () => {
    expect(cellAccessibleName({ ...base, state: "mine" })).toBe("1.9 km east of Phase 5, Mohali. In Phase Five, press to remove.");
    expect(cellAccessibleName({ ...base, state: "added" })).toBe("1.9 km east of Phase 5, Mohali. Added to Phase Five, not saved. Press to remove.");
    expect(cellAccessibleName({ ...base, state: "removed" })).toBe("1.9 km east of Phase 5, Mohali. Removed from Phase Five, not saved. Press to add it back.");
    expect(cellAccessibleName({ ...base, state: "free" })).toBe("1.9 km east of Phase 5, Mohali. In no zone, press to add.");
  });

  it("says who holds a cell that is not ours, and that a closed zone is closed", () => {
    expect(cellAccessibleName({ ...base, state: "other", holderName: "Manimajra" })).toBe(
      "1.9 km east of Phase 5, Mohali. Held by Manimajra. Take it out of that zone first.",
    );
    expect(cellAccessibleName({ ...base, state: "other", holderName: "Old Kharar", holderClosed: true })).toBe(
      "1.9 km east of Phase 5, Mohali. Held by Old Kharar (closed). Take it out of that zone first.",
    );
  });

  it("drops the location cleanly when there is none, and never invents a holder", () => {
    expect(cellAccessibleName({ state: "free", zoneName: "Phase Five", location: "" })).toBe("In no zone, press to add.");
    expect(cellAccessibleName({ state: "other", zoneName: "Phase Five", location: "" })).toBe("Held by another zone. Take it out of that zone first.");
  });

  it("captions the same cell in one short line for the pointer and the focus ring", () => {
    expect(cellCaption({ ...base, state: "mine" })).toBe("1.9 km east of Phase 5, Mohali — in Phase Five");
    expect(cellCaption({ ...base, state: "free" })).toBe("1.9 km east of Phase 5, Mohali — in no zone");
    expect(cellCaption({ ...base, state: "other", holderName: "Old Kharar", holderClosed: true })).toBe(
      "1.9 km east of Phase 5, Mohali — held by Old Kharar (closed)",
    );
    expect(cellCaption({ state: "added", zoneName: "Phase Five", location: "" })).toBe("Added to Phase Five (not saved)");
  });
});

describe("the view model the plot draws", () => {
  const projection = fitProjection(GRID.flatMap((c) => c.boundary), { width: 1000, padding: 0 });
  const geometry = buildGeometry(GRID, AREAS, projection);
  const zonesById = zoneRefs(ZONES);
  const editing = zonesById.get("zA")!;

  it("puts every cell where the projection says its centre is, with an outline path and a location", () => {
    expect(geometry).toHaveLength(GRID.length);
    const first = geometry[0];
    const at = project(GRID[0].center, projection);
    expect(first.cell).toBe(ID.a1);
    expect(first.x).toBeCloseTo(at.x, 9);
    expect(first.y).toBeCloseTo(at.y, 9);
    expect(first.d.startsWith("M")).toBe(true);
    expect(first.d.endsWith("Z")).toBe(true);
    expect(first.r).toBeGreaterThan(0);
    expect(first.location).not.toBe("");
  });

  it("gives every cell a state, a holder where it has one, and a name that says whose it is", () => {
    const working = new Set([ID.a1, ID.f1]);
    const views = buildViews(geometry, { zone: editing, zonesById, working, baseline: new Set([ID.a1, ID.a2]) });
    const byId = new Map(views.map((v) => [v.cell, v]));

    expect(byId.get(ID.a1)?.state).toBe("mine");
    expect(byId.get(ID.a2)?.state).toBe("removed");
    expect(byId.get(ID.f1)?.state).toBe("added");
    expect(byId.get(ID.f2)?.state).toBe("free");
    expect(byId.get(ID.b1)?.state).toBe("other");
    expect(byId.get(ID.b1)?.holderId).toBe("zB");
    expect(byId.get(ID.b1)?.name).toContain("Held by Manimajra.");
    expect(byId.get(ID.c1)?.name).toContain("Held by Old Kharar (closed).");
    expect(byId.get(ID.a1)?.holderId).toBeNull();
  });

  it("counts the states, for the legend", () => {
    const views = buildViews(geometry, {
      zone: editing,
      zonesById,
      working: new Set([ID.a1, ID.f1]),
      baseline: new Set([ID.a1, ID.a2]),
    });
    expect(stateCounts(views)).toEqual({ mine: 1, added: 1, removed: 1, other: 2, free: 1 });
  });

  it("puts NO cell id in any name, caption, location or path — a cell is a key, never a word", () => {
    const views = buildViews(geometry, {
      zone: editing,
      zonesById,
      working: new Set([ID.a1, ID.f1]),
      baseline: new Set([ID.a1, ID.a2]),
    });
    const ids = Object.values(ID);
    for (const view of views) {
      for (const text of [view.name, view.caption, view.location, view.d]) {
        for (const id of ids) expect(text).not.toContain(id);
      }
    }
  });
});

describe("where the keyboard starts and what the map labels", () => {
  const geometry: CellGeometry[] = [
    { cell: "own-far", zoneId: "zA", x: 100, y: 0, r: 10, d: "", location: "" },
    { cell: "own-near", zoneId: "zA", x: 20, y: 0, r: 10, d: "", location: "" },
    { cell: "free-nearest", zoneId: null, x: 1, y: 0, r: 10, d: "", location: "" },
    { cell: "other", zoneId: "zB", x: 40, y: 20, r: 10, d: "", location: "" },
  ];

  it("starts on the zone's own cell nearest where the map opens, even when a free cell is nearer", () => {
    expect(initialActiveCell(geometry, new Set(["own-far", "own-near"]), { x: 0, y: 0 })).toBe("own-near");
  });

  it("falls back to the nearest cell of all for a zone with no cells yet, and to null for an empty grid", () => {
    expect(initialActiveCell(geometry, new Set(), { x: 0, y: 0 })).toBe("free-nearest");
    expect(initialActiveCell([], new Set(), { x: 0, y: 0 })).toBeNull();
  });

  it("labels each zone at the mean of its cells, the zone being edited first and the rest by name", () => {
    const anchors = zoneLabelAnchors(
      [
        { cell: "a", zoneId: "zA", x: 0, y: 0, r: 1, d: "", location: "" },
        { cell: "b", zoneId: "zA", x: 10, y: 20, r: 1, d: "", location: "" },
        { cell: "c", zoneId: "zB", x: 50, y: 50, r: 1, d: "", location: "" },
        { cell: "d", zoneId: "zC", x: 70, y: 10, r: 1, d: "", location: "" },
        { cell: "e", zoneId: "zMystery", x: 5, y: 5, r: 1, d: "", location: "" },
        { cell: "f", zoneId: null, x: 9, y: 9, r: 1, d: "", location: "" },
      ],
      zoneRefs(ZONES),
      "zC",
    );
    // zC is being edited → first. Then Manimajra (zB), then Phase Five (zA). The unknown holder and the unheld cell get no label.
    expect(anchors).toEqual([
      { zoneId: "zC", name: "Old Kharar", x: 70, y: 10 },
      { zoneId: "zB", name: "Manimajra", x: 50, y: 50 },
      { zoneId: "zA", name: "Phase Five", x: 5, y: 10 },
    ]);
  });
});
