import {
  cellRadius,
  checkMarkPath,
  fitProjection,
  hexPath,
  minusMarkPath,
  nearestCellTo,
  neighbourInDirection,
  placeLabels,
  project,
  type PlotCell,
} from "./zone-plot";

/*
  Every expectation below is worked out by hand from the inputs, never recorded
  from a run. Where a number needs a calculator it says which one and why.
*/

describe("fitProjection and project", () => {
  // Latitudes -1..1 straddle the equator, so cos(mid latitude) = 1 and the
  // arithmetic is exact: 2 degrees across, 2 degrees down.
  const EQUATOR = [
    { lat: 1, lng: 10 },
    { lat: -1, lng: 12 },
  ];

  it("fits the width and lets the height follow: 2 by 2 degrees into 1000 units is 500 a degree and 1000 tall", () => {
    const p = fitProjection(EQUATOR, { width: 1000, padding: 0 });
    expect(p.cosLat).toBeCloseTo(1, 12);
    expect(p.scale).toBeCloseTo(500, 9);
    expect(p.width).toBe(1000);
    expect(p.height).toBeCloseTo(1000, 9);
  });

  it("puts the north-west corner at the origin, the south-east at the far corner and the middle in the middle, with y growing downward", () => {
    const p = fitProjection(EQUATOR, { width: 1000, padding: 0 });
    expect(project({ lat: 1, lng: 10 }, p)).toEqual({ x: 0, y: 0 });
    const far = project({ lat: -1, lng: 12 }, p);
    expect(far.x).toBeCloseTo(1000, 9);
    expect(far.y).toBeCloseTo(1000, 9);
    const mid = project({ lat: 0, lng: 11 }, p);
    expect(mid.x).toBeCloseTo(500, 9);
    expect(mid.y).toBeCloseTo(500, 9);
  });

  it("corrects for latitude: at 60° north a degree of longitude is half a degree of latitude, so 2° across is 1° of plot width and the height doubles", () => {
    // Points 59°–61° north, 10°–12° east: mid latitude 60°, cos = 0.5.
    // spanX = 2 × 0.5 = 1, so scale = 1000 / 1 = 1000; spanY = 2, so height = 2000.
    const p = fitProjection(
      [
        { lat: 61, lng: 10 },
        { lat: 59, lng: 12 },
      ],
      { width: 1000, padding: 0 },
    );
    expect(p.cosLat).toBeCloseTo(0.5, 12);
    expect(p.scale).toBeCloseTo(1000, 6);
    expect(p.height).toBeCloseTo(2000, 6);
    const corner = project({ lat: 59, lng: 12 }, p);
    expect(corner.x).toBeCloseTo(1000, 6);
    expect(corner.y).toBeCloseTo(2000, 6);
  });

  it("insets everything by the padding: 20 units each side leaves 960, so 480 a degree, and the corner sits at (20, 20)", () => {
    const p = fitProjection(EQUATOR, { width: 1000, padding: 20 });
    expect(p.scale).toBeCloseTo(480, 9);
    expect(p.height).toBeCloseTo(2 * 480 + 40, 9);
    const corner = project({ lat: 1, lng: 10 }, p);
    expect(corner.x).toBeCloseTo(20, 9);
    expect(corner.y).toBeCloseTo(20, 9);
    const far = project({ lat: -1, lng: 12 }, p);
    expect(far.x).toBeCloseTo(980, 9);
    expect(far.y).toBeCloseTo(980, 9);
  });

  it("ignores a point that is not a number rather than letting it poison every other point", () => {
    const withJunk = fitProjection([...EQUATOR, { lat: NaN, lng: 11 }, { lat: 0, lng: Infinity }], { width: 1000, padding: 0 });
    const clean = fitProjection(EQUATOR, { width: 1000, padding: 0 });
    expect(withJunk).toEqual(clean);
  });

  it("still answers something usable for no points, one point, and a north-south line", () => {
    for (const points of [[], [{ lat: 30.7, lng: 76.7 }]]) {
      const p = fitProjection(points, { width: 1000, padding: 24 });
      const at = project({ lat: 30.7, lng: 76.7 }, p);
      expect(Number.isFinite(p.scale)).toBe(true);
      expect(Number.isFinite(p.height)).toBe(true);
      expect(Number.isFinite(at.x) && Number.isFinite(at.y)).toBe(true);
    }
    // No east-west extent: fit the height. 1° of latitude into 1000 → 1000 a degree, a square plot.
    const line = fitProjection(
      [
        { lat: 0, lng: 5 },
        { lat: 1, lng: 5 },
      ],
      { width: 1000, padding: 0 },
    );
    expect(line.scale).toBeCloseTo(1000, 9);
    expect(line.height).toBeCloseTo(1000, 9);
    expect(project({ lat: 0, lng: 5 }, line).y).toBeCloseTo(1000, 9);
  });
});

describe("outlines and marks", () => {
  const p = fitProjection(
    [
      { lat: 1, lng: 10 },
      { lat: -1, lng: 12 },
    ],
    { width: 1000, padding: 0 },
  );

  it("writes an outline as a closed path, a tenth of a unit a vertex", () => {
    const d = hexPath(
      [
        { lat: 1, lng: 10 },
        { lat: 1, lng: 12 },
        { lat: -1, lng: 12 },
      ],
      p,
    );
    expect(d).toBe("M0.0 0.0 L1000.0 0.0 L1000.0 1000.0 Z");
  });

  it("writes nothing for an outline with no vertices", () => {
    expect(hexPath([], p)).toBe("");
  });

  it("sizes a cell by the mean centre-to-vertex distance — here 500·√2 to each of three corners", () => {
    // Centre (0, 11) is (500, 500); the vertices are (0,0), (1000,0), (1000,1000): each √(500²+500²) = 707.107 away.
    const r = cellRadius(
      { lat: 0, lng: 11 },
      [
        { lat: 1, lng: 10 },
        { lat: 1, lng: 12 },
        { lat: -1, lng: 12 },
      ],
      p,
    );
    expect(r).toBeCloseTo(707.107, 2);
    expect(cellRadius({ lat: 0, lng: 11 }, [], p)).toBe(0);
  });

  it("draws a tick and a dash around the centre, scaled by the radius", () => {
    // r = 10 at (100, 200): (−0.5, 0.05) → (95, 200.5); (−0.15, 0.4) → (98.5, 204); (0.5, −0.35) → (105, 196.5).
    expect(checkMarkPath(100, 200, 10)).toBe("M95.0 200.5 L98.5 204.0 L105.0 196.5");
    // ±0.4 r along the horizontal.
    expect(minusMarkPath(100, 200, 10)).toBe("M96.0 200.0 L104.0 200.0");
  });
});

describe("neighbourInDirection", () => {
  // A pointy-top hexagon's neighbours sit at 0°, 60°, 120°… so with a centre spacing of 10:
  // east/west are (±10, 0) and the four diagonals are (±5, ±8.66). y grows downward.
  const POINTY: PlotCell[] = [
    { cell: "A", x: 0, y: 0 },
    { cell: "E", x: 10, y: 0 },
    { cell: "W", x: -10, y: 0 },
    { cell: "NE", x: 5, y: -8.66 },
    { cell: "NW", x: -5, y: -8.66 },
    { cell: "SE", x: 5, y: 8.66 },
    { cell: "SW", x: -5, y: 8.66 },
    { cell: "F", x: 30, y: 0 },
  ];

  it("goes to the cell beside it, not a diagonal one: Right from A is E (score 100 against 175 for the diagonals), Left is W", () => {
    // E: along 10, across 0 → 100. NE: along 5, across 8.66 → 25 + 2 × 75 = 175.
    expect(neighbourInDirection("A", "right", POINTY)).toBe("E");
    expect(neighbourInDirection("A", "left", POINTY)).toBe("W");
  });

  it("splits a tie between the two diagonals toward the left for Up and Down, so the answer never depends on list order", () => {
    // Up: NE and NW are each along 8.66, across 5 → 75 + 50 = 125. Tie → the smaller x, NW.
    expect(neighbourInDirection("A", "up", POINTY)).toBe("NW");
    expect(neighbourInDirection("A", "down", POINTY)).toBe("SW");
    expect(neighbourInDirection("A", "up", [...POINTY].reverse())).toBe("NW");
  });

  it("breaks a Left/Right tie toward the upper cell on a flat-top grid, where the neighbours are at ±30°", () => {
    // Flat-top: N (0,−10), S (0,10), and (±8.66, ±5). Right: NE and SE are along 8.66, across 5 → 125 each → the smaller y, NE.
    const FLAT: PlotCell[] = [
      { cell: "A", x: 0, y: 0 },
      { cell: "N", x: 0, y: -10 },
      { cell: "S", x: 0, y: 10 },
      { cell: "NE", x: 8.66, y: -5 },
      { cell: "SE", x: 8.66, y: 5 },
      { cell: "NW", x: -8.66, y: -5 },
      { cell: "SW", x: -8.66, y: 5 },
    ];
    expect(neighbourInDirection("A", "right", FLAT)).toBe("NE");
    expect(neighbourInDirection("A", "left", FLAT)).toBe("NW");
    expect(neighbourInDirection("A", "up", FLAT)).toBe("N");
    expect(neighbourInDirection("A", "down", FLAT)).toBe("S");
  });

  it("takes only cells ahead: from E the one cell to the right is F (20 away); from F there is nothing, and null is the edge", () => {
    expect(neighbourInDirection("E", "right", POINTY)).toBe("F");
    expect(neighbourInDirection("F", "right", POINTY)).toBeNull();
  });

  it("refuses a cell outside the 120° cone: one unit ahead but ten across is not 'to the right'", () => {
    const cells: PlotCell[] = [
      { cell: "A", x: 0, y: 0 },
      { cell: "G", x: 1, y: -10 },
    ];
    // across 10 > along 1 × tan 60° = 1.732.
    expect(neighbourInDirection("A", "right", cells)).toBeNull();
    // …but it is squarely above.
    expect(neighbourInDirection("A", "up", cells)).toBe("G");
  });

  it("never moves onto the same cell, or onto one behind, and answers null for a cell it does not know", () => {
    expect(neighbourInDirection("A", "right", [{ cell: "A", x: 0, y: 0 }])).toBeNull();
    expect(neighbourInDirection("A", "right", [{ cell: "A", x: 0, y: 0 }, { cell: "B", x: -5, y: 0 }])).toBeNull();
    expect(neighbourInDirection("nope", "right", POINTY)).toBeNull();
  });
});

describe("nearestCellTo", () => {
  const cells: PlotCell[] = [
    { cell: "A", x: 0, y: 0 },
    { cell: "E", x: 10, y: 0 },
  ];

  it("picks the cell nearest the point: (4, 1) is √17 from A and √37 from E", () => {
    expect(nearestCellTo(cells, { x: 4, y: 1 })).toBe("A");
    expect(nearestCellTo(cells, { x: 7, y: 1 })).toBe("E");
  });

  it("answers null for an empty grid and the smaller id for an exact tie", () => {
    expect(nearestCellTo([], { x: 0, y: 0 })).toBeNull();
    expect(
      nearestCellTo(
        [
          { cell: "b", x: 5, y: 0 },
          { cell: "a", x: -5, y: 0 },
        ],
        { x: 0, y: 0 },
      ),
    ).toBe("a");
  });
});

describe("placeLabels", () => {
  // Font 10 → each character is 6 units wide, each box 12 high. Plot 200 × 100, gap 4.
  const OPTIONS = { fontSize: 10, width: 200, height: 100, gap: 4 };

  it("puts a side label to the right of its marker: 5 characters at x=20 occupy 24–54, baseline 3.5 below the marker", () => {
    const [a] = placeLabels([{ id: "a", x: 20, y: 50, text: "AAAAA", align: "side" }], OPTIONS);
    expect(a).toEqual({ id: "a", x: 24, y: 53.5, anchor: "start" });
  });

  it("falls back to the left when the right would leave the plot: 5 characters at x=190 would end at 224, so they end at 186", () => {
    const [c] = placeLabels([{ id: "c", x: 190, y: 50, text: "CCCCC", align: "side" }], OPTIONS);
    expect(c).toEqual({ id: "c", x: 186, y: 53.5, anchor: "end" });
  });

  it("leaves a label out rather than draw it over one already placed — right box 44–68 overlaps 24–54, left box 12–36 overlaps it too", () => {
    const placed = placeLabels(
      [
        { id: "a", x: 20, y: 50, text: "AAAAA", align: "side" },
        { id: "b", x: 40, y: 50, text: "BBBB", align: "side" },
      ],
      OPTIONS,
    );
    expect(placed.map((p) => p.id)).toEqual(["a"]);
  });

  it("is decided by priority order: with b first, a's right box 24–54 hits b's 44–68 and its left box starts at −14, so a is the one left out", () => {
    const placed = placeLabels(
      [
        { id: "b", x: 40, y: 50, text: "BBBB", align: "side" },
        { id: "a", x: 20, y: 50, text: "AAAAA", align: "side" },
      ],
      OPTIONS,
    );
    expect(placed.map((p) => p.id)).toEqual(["b"]);
  });

  it("centres a middle label on its point, and drops one that cannot fit: 4 characters at x=100 span 88–112; 10 at x=5 would start at −25", () => {
    const placed = placeLabels(
      [
        { id: "z", x: 100, y: 20, text: "ZONE", align: "middle" },
        { id: "edge", x: 5, y: 80, text: "0123456789", align: "middle" },
      ],
      OPTIONS,
    );
    expect(placed).toEqual([{ id: "z", x: 100, y: 23.5, anchor: "middle" }]);
  });

  it("lets a bigger plot-unit font fit fewer: at 20 each character is 12 wide, so the second label no longer clears the first", () => {
    // "AAAAA" at 20 is 60 wide: right box 24–84. "BBBB" at x=100 is 48 wide: right box 104–152 — clear.
    // But the same pair at x=70: right box 74–122 overlaps 24–84, left box 18–66 overlaps too.
    const placed = placeLabels(
      [
        { id: "a", x: 20, y: 50, text: "AAAAA", align: "side" },
        { id: "b", x: 70, y: 50, text: "BBBB", align: "side" },
      ],
      { fontSize: 20, width: 200, height: 100, gap: 4 },
    );
    expect(placed.map((p) => p.id)).toEqual(["a"]);
    const roomy = placeLabels(
      [
        { id: "a", x: 20, y: 50, text: "AAAAA", align: "side" },
        { id: "b", x: 100, y: 50, text: "BBBB", align: "side" },
      ],
      { fontSize: 20, width: 200, height: 100, gap: 4 },
    );
    expect(roomy.map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("does not draw a label across an obstacle: a dot under a centred label sends it a line up — 4 characters at (100, 20) span 88–112 × 14–26; a dot there blocks it, and one line up (y 2–14) is clear", () => {
    const placed = placeLabels([{ id: "z", x: 100, y: 20, text: "ZONE", align: "middle" }], { ...OPTIONS, avoid: [{ x: 100, y: 20, r: 3 }] });
    // One line is 12 high, so the label moves to y = 8 and its baseline is 8 + 3.5.
    expect(placed).toEqual([{ id: "z", x: 100, y: 11.5, anchor: "middle" }]);
  });

  it("tries a line down after a line up, and gives up after two lines each way: dots on every candidate leave the label out", () => {
    // Centres at y = 20, 8, 32 (0, −1, +1 lines); block the first two, and it lands on the third: y = 32, baseline 35.5.
    const two = placeLabels([{ id: "z", x: 100, y: 20, text: "ZONE", align: "middle" }], {
      ...OPTIONS,
      avoid: [
        { x: 100, y: 20, r: 3 },
        { x: 100, y: 8, r: 3 },
      ],
    });
    expect(two).toEqual([{ id: "z", x: 100, y: 35.5, anchor: "middle" }]);
    // Block all five candidate rows (y = 20, 8, 32, −4, 44): −4 is outside the plot anyway, and 44 is blocked here.
    const all = placeLabels([{ id: "z", x: 100, y: 20, text: "ZONE", align: "middle" }], {
      ...OPTIONS,
      avoid: [20, 8, 32, 44].map((y) => ({ x: 100, y, r: 3 })),
    });
    expect(all).toEqual([]);
  });

  it("sends a side label to the other side when a dot sits where its text would go, and leaves far-away obstacles alone", () => {
    // Right box for "AAAAA" at x=20 is 24–54 × 44–56. A dot at (40, 50) blocks it; the left box would start at −14, so it is left out.
    expect(placeLabels([{ id: "a", x: 20, y: 50, text: "AAAAA", align: "side" }], { ...OPTIONS, avoid: [{ x: 40, y: 50, r: 3 }] })).toEqual([]);
    // The same label with the dot far off is placed exactly as before.
    expect(placeLabels([{ id: "a", x: 20, y: 50, text: "AAAAA", align: "side" }], { ...OPTIONS, avoid: [{ x: 150, y: 90, r: 3 }] })).toEqual([
      { id: "a", x: 24, y: 53.5, anchor: "start" },
    ]);
    // Blocking the right sends a label with room on the left there: "CCCCC" at x=190 could only go left anyway; a dot at 170 blocks that too.
    expect(placeLabels([{ id: "c", x: 190, y: 50, text: "CCCCC", align: "side" }], { ...OPTIONS, avoid: [{ x: 170, y: 50, r: 3 }] })).toEqual([]);
  });
});

