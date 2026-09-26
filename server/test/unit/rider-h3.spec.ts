import {
  DEMAND_RESOLUTION,
  ZONE_RESOLUTION,
  cellBoundary,
  cellCentre,
  cellsCoveringBox,
  cellsForCircle,
  demandCellFor,
  isDemandCell,
  isPentagonCell,
  isZoneCell,
  neighbourCells,
  parentZoneCell,
  pentagonCells,
  zoneCellFor,
} from '../../src/rider/h3';
import { TRICITY_AREAS, distanceKm } from '../../src/common/geo';
import { tricityGridBox } from '../../src/admin/riders/zone-grid';

/**
 * R7's hexagon module, checked against the geometry of a hexagonal grid rather than
 * against recorded output. H3's published averages at resolution 7 are the yardstick:
 * edge ~1.41 km, area ~5.16 km2, so neighbouring centroids sit sqrt(3) x edge ~ 2.44 km
 * apart. Real tricity coordinates (`TRICITY_AREAS`) throughout.
 */

const SECTOR_17 = { lat: 30.7418, lng: 76.7822 };
const ZIRAKPUR = { lat: 30.6425, lng: 76.8173 };

/** Equirectangular km from a reference point — good to well under 1% at hexagon scale. */
function toKm(p: { lat: number; lng: number }, ref: { lat: number; lng: number }) {
  return {
    x: (p.lng - ref.lng) * 111.195 * Math.cos((ref.lat * Math.PI) / 180),
    y: (p.lat - ref.lat) * 111.195,
  };
}

describe('zoneCellFor / demandCellFor — placing a point', () => {
  it('a real tricity coordinate lands in a 15-character lowercase hex id at res 7, and that id is a string, never a number', () => {
    const cell = zoneCellFor(SECTOR_17);
    expect(typeof cell).toBe('string');
    expect(cell).toMatch(/^[0-9a-f]{15}$/);
    expect(isZoneCell(cell)).toBe(true);
    expect(ZONE_RESOLUTION).toBe(7);
  });

  it('the demand bucket is a res-9 id, and is not a zone tile', () => {
    const cell = demandCellFor(SECTOR_17);
    expect(cell).toMatch(/^[0-9a-f]{15}$/);
    expect(isDemandCell(cell)).toBe(true);
    expect(isZoneCell(cell)).toBe(false);
    expect(DEMAND_RESOLUTION).toBe(9);
  });

  it('is stable: the same point is the same cell every time (UPGRADE TRIPWIRE: the pinned literal is recorded from h3-js 4.5.0, not derived — it exists so a library upgrade that re-indexes Chandigarh fails loudly, and every geometric assertion in this file is the real test)', () => {
    expect(zoneCellFor(SECTOR_17)).toBe(zoneCellFor({ ...SECTOR_17 }));
    expect(zoneCellFor(SECTOR_17)).toBe('873d14699ffffff');
  });

  it('two points a hexagon apart are different cells and two points a few metres apart are the same one', () => {
    const cell = zoneCellFor(SECTOR_17) as string;
    const centre = cellCentre(cell);
    // ~11 m north of the centre: still inside the same ~1.4 km hexagon.
    expect(zoneCellFor({ lat: centre.lat + 0.0001, lng: centre.lng })).toBe(cell);
    // ~3.3 km away (0.03 deg of latitude): well past a 2.44 km neighbour spacing, so another cell.
    expect(zoneCellFor({ lat: centre.lat + 0.03, lng: centre.lng })).not.toBe(cell);
  });

  it.each([
    ['NaN latitude', { lat: NaN, lng: 76.78 }],
    ['NaN longitude', { lat: 30.74, lng: NaN }],
    ['Infinity', { lat: Infinity, lng: 76.78 }],
    ['latitude above 90 (the library would answer with a plausible cell, so the range is ours to check)', { lat: 91, lng: 76.78 }],
    ['latitude below -90', { lat: -90.5, lng: 76.78 }],
    ['longitude above 180', { lat: 30.74, lng: 181 }],
    ['longitude below -180', { lat: 30.74, lng: -180.01 }],
    ['strings instead of numbers', { lat: '30.74', lng: '76.78' } as never],
    ['null', null as never],
    ['undefined', undefined as never],
  ])('%s -> null, never a throw and never a made-up cell', (_label, coords) => {
    expect(zoneCellFor(coords)).toBeNull();
    expect(demandCellFor(coords)).toBeNull();
  });

  it('the exact edges of the globe are still placeable', () => {
    expect(zoneCellFor({ lat: 90, lng: 180 })).not.toBeNull();
    expect(zoneCellFor({ lat: -90, lng: -180 })).not.toBeNull();
  });
});

describe('the res-9 bucket rolls up into the res-7 tile (H3 hierarchy)', () => {
  it('the res-9 cell at a res-7 cell’s own centre rolls up to that exact cell', () => {
    // The centre point of a cell is the centre of its centre-most descendant at every finer
    // resolution, so its res-9 bucket's res-7 ancestor is the cell itself — exactly.
    const cell = zoneCellFor(SECTOR_17) as string;
    const bucket = demandCellFor(cellCentre(cell)) as string;
    expect(parentZoneCell(bucket)).toBe(cell);
  });

  it('for any landmark the parent is the tile the point is in or one directly beside it (H3 hierarchy is not perfectly containing, but never by more than a neighbour)', () => {
    for (const area of TRICITY_AREAS) {
      const tile = zoneCellFor(area) as string;
      const parent = parentZoneCell(demandCellFor(area) as string) as string;
      expect([tile, ...neighbourCells(tile, 1)]).toContain(parent);
    }
  });

  it('answers null for anything that is not a res-9 id', () => {
    const tile = zoneCellFor(SECTOR_17) as string;
    expect(parentZoneCell(tile)).toBeNull(); // res 7, not res 9
    expect(parentZoneCell('not a cell')).toBeNull();
  });
});

describe('isZoneCell — an id is a real res-7 cell, or it is not an id', () => {
  const tile = zoneCellFor(SECTOR_17) as string;

  it('accepts a real res-7 id', () => expect(isZoneCell(tile)).toBe(true));

  it.each([
    ['a number (an H3 index does not fit in a JS number, so one is never valid)', 615_509_338_374_070_000],
    ['a bigint', BigInt('0x873d14699ffffff')],
    ['null', null],
    ['an object', {}],
    ['an empty string', ''],
    ['the wrong length', '873d14699fffff'],
    ['upper case', '873D14699FFFFFF'],
    ['non-hex letters', '873d14699fffffz'],
    ['fifteen valid-looking hex digits that are not a cell', '000000000000000'],
    ['a res-9 id', demandCellFor(SECTOR_17)],
  ])('rejects %s', (_label, value) => {
    expect(isZoneCell(value)).toBe(false);
  });
});

describe('cellCentre / cellBoundary — the hexagon a tile is', () => {
  const cell = zoneCellFor(SECTOR_17) as string;
  const centre = cellCentre(cell);
  const boundary = cellBoundary(cell);

  it('the centroid is within one circumradius (= the ~1.4 km edge, so under 1.7 km) of any point inside the cell', () => {
    for (const area of TRICITY_AREAS) {
      const c = cellCentre(zoneCellFor(area) as string);
      expect(distanceKm(area, c)).toBeLessThanOrEqual(1.7);
    }
  });

  it('is a hexagon: six vertices, each about one edge (1.1-1.7 km) from the centre and in order round it', () => {
    expect(boundary).toHaveLength(6);
    for (const v of boundary) {
      const d = distanceKm(centre, v);
      expect(d).toBeGreaterThan(1.1);
      expect(d).toBeLessThan(1.7);
    }
    // In order round the centre: the bearing from the centre advances the same way at every step.
    const angles = boundary.map((v) => {
      const p = toKm(v, centre);
      return Math.atan2(p.y, p.x);
    });
    const steps = angles.map((a, i) => {
      let diff = (angles[(i + 1) % 6] as number) - a;
      while (diff <= -Math.PI) diff += 2 * Math.PI;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      return diff;
    });
    const sign = Math.sign(steps[0] as number);
    expect(steps.every((s) => Math.sign(s) === sign)).toBe(true);
    // ...and each step is about a sixth of a turn (60 degrees, allowing for the grid's slight distortion).
    for (const s of steps) expect(Math.abs(s)).toBeGreaterThan((45 * Math.PI) / 180);
    for (const s of steps) expect(Math.abs(s)).toBeLessThan((75 * Math.PI) / 180);
  });

  it('has an area near H3’s published res-7 average of 5.16 km2 (shoelace over the projected outline)', () => {
    const pts = boundary.map((v) => toKm(v, centre));
    let twice = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i] as { x: number; y: number };
      const b = pts[(i + 1) % pts.length] as { x: number; y: number };
      twice += a.x * b.y - b.x * a.y;
    }
    const area = Math.abs(twice) / 2;
    expect(area).toBeGreaterThan(4.2);
    expect(area).toBeLessThan(6.2);
  });

  it('the centre sits inside its own outline: it is the mean of the vertices to within 100 m', () => {
    const mean = boundary.reduce((acc, v) => ({ lat: acc.lat + v.lat / 6, lng: acc.lng + v.lng / 6 }), { lat: 0, lng: 0 });
    expect(distanceKm(centre, mean)).toBeLessThan(0.1);
  });
});

describe('neighbourCells — gridDisk minus the cell, never a ring walk', () => {
  const cell = zoneCellFor(SECTOR_17) as string;

  it('one ring is exactly the six edge neighbours, and never the cell itself', () => {
    const ring = neighbourCells(cell, 1);
    expect(ring).toHaveLength(6);
    expect(ring).not.toContain(cell);
    expect(new Set(ring).size).toBe(6);
  });

  it('each edge neighbour’s centroid is one lattice spacing (sqrt(3) x 1.41 ~ 2.44 km; 2.0-2.9 km allows for distortion) from the cell’s', () => {
    for (const n of neighbourCells(cell, 1)) {
      const d = distanceKm(cellCentre(cell), cellCentre(n));
      expect(d).toBeGreaterThan(2.0);
      expect(d).toBeLessThan(2.9);
    }
  });

  it('a hexagonal disk of radius k has 1 + 3k(k+1) cells, so k rings are 3k(k+1): 6, 18, 36', () => {
    expect(neighbourCells(cell, 1)).toHaveLength(6);
    expect(neighbourCells(cell, 2)).toHaveLength(18);
    expect(neighbourCells(cell, 3)).toHaveLength(36);
  });

  it('rings of 0, negative, fractional-below-one, NaN and Infinity give nothing (rings: 0 is the old hard edge)', () => {
    expect(neighbourCells(cell, 0)).toEqual([]);
    expect(neighbourCells(cell, -2)).toEqual([]);
    expect(neighbourCells(cell, 0.9)).toEqual([]);
    expect(neighbourCells(cell, NaN)).toEqual([]);
    expect(neighbourCells(cell, Infinity)).toEqual([]);
  });

  it('a fractional ring count rounds down: 1.9 rings is one ring', () => {
    expect(neighbourCells(cell, 1.9)).toHaveLength(6);
  });

  it('an absurd ring count is bounded rather than asked for (10 rings = 330 cells)', () => {
    expect(neighbourCells(cell, 1_000_000)).toHaveLength(3 * 10 * 11);
  });

  it('an id that is not a cell has no neighbours', () => {
    expect(neighbourCells('not a cell', 2)).toEqual([]);
    expect(neighbourCells('000000000000000', 2)).toEqual([]);
    expect(neighbourCells(undefined as never, 2)).toEqual([]);
  });

  it('is symmetric: if B is beside A then A is beside B', () => {
    for (const n of neighbourCells(cell, 1)) {
      expect(neighbourCells(n, 1)).toContain(cell);
    }
  });
});

describe('cellsForCircle — the cells whose centroid is inside a circle', () => {
  const origin = zoneCellFor(SECTOR_17) as string;
  const centreOfOrigin = cellCentre(origin);

  it('a 6 km circle centred on a cell’s own centre is between the 19 cells of a 2-ring disk and the 37 of a 3-ring disk, and contains that cell', () => {
    // Hand-derived: in a hex lattice with spacing d ~ 2.44 km a cell (q,r) rings out is d*sqrt(q2+qr+r2)
    // away. Every cell within two rings is at most 2d ~ 4.9 km; the nearest cell of ring three is
    // sqrt(7)d ~ 6.4 km. So the answer is the 19-cell disk, and certainly inside [19, 37].
    const cells = cellsForCircle(centreOfOrigin, 6);
    expect(cells.length).toBeGreaterThanOrEqual(19);
    expect(cells.length).toBeLessThanOrEqual(37);
    expect(cells).toContain(origin);
    const threeRings = new Set([origin, ...neighbourCells(origin, 3)]);
    for (const cell of cells) expect(threeRings.has(cell)).toBe(true);
    const twoRings = [origin, ...neighbourCells(origin, 2)];
    for (const cell of twoRings) expect(cells).toContain(cell);
  });

  it('is exactly the brute-force answer: every cell within 5 rings whose centroid is within the radius, and no other', () => {
    const radius = 6;
    const universe = [origin, ...neighbourCells(origin, 5)];
    const expected = universe.filter((cell) => distanceKm(centreOfOrigin, cellCentre(cell)) <= radius).sort();
    expect(cellsForCircle(centreOfOrigin, radius)).toEqual(expected);
  });

  it('every returned centroid is within the radius, for an off-centre circle too', () => {
    const cells = cellsForCircle(SECTOR_17, 6);
    for (const cell of cells) expect(distanceKm(SECTOR_17, cellCentre(cell))).toBeLessThanOrEqual(6);
    // A 6 km circle is ~113 km2, so about 22 tiles of 5.16 km2 — comfortably 15-30 wherever the circle sits.
    expect(cells.length).toBeGreaterThanOrEqual(15);
    expect(cells.length).toBeLessThanOrEqual(30);
  });

  it('includes the tile the centre is in whenever the radius is at least the DTO minimum of 3 km (a point is within ~1.4 km of its own tile’s centroid)', () => {
    for (const radius of [3, 6, 10]) {
      expect(cellsForCircle(SECTOR_17, radius)).toContain(origin);
    }
  });

  it('is deterministic and sorted', () => {
    const first = cellsForCircle(SECTOR_17, 6);
    expect(cellsForCircle({ ...SECTOR_17 }, 6)).toEqual(first);
    expect(first).toEqual([...first].sort());
  });

  it('grows with the radius: the 10 km set contains the 6 km set', () => {
    const small = cellsForCircle(SECTOR_17, 6);
    const large = new Set(cellsForCircle(SECTOR_17, 10));
    for (const cell of small) expect(large.has(cell)).toBe(true);
    expect(large.size).toBeGreaterThan(small.length);
  });

  it.each([
    ['zero radius', SECTOR_17, 0],
    ['negative radius', SECTOR_17, -3],
    ['NaN radius', SECTOR_17, NaN],
    ['a centre that cannot be placed', { lat: 95, lng: 76 }, 6],
  ])('%s -> no cells', (_label, centre, radius) => {
    expect(cellsForCircle(centre, radius)).toEqual([]);
  });
});

describe('cellsCoveringBox — the tricity grid', () => {
  const box = tricityGridBox();
  const cells = cellsCoveringBox(box);

  it('is the landmarks’ box plus a margin on every side', () => {
    const lats = TRICITY_AREAS.map((a) => a.lat);
    const lngs = TRICITY_AREAS.map((a) => a.lng);
    expect(box.minLat).toBeCloseTo(Math.min(...lats) - 0.06, 9);
    expect(box.maxLat).toBeCloseTo(Math.max(...lats) + 0.06, 9);
    expect(box.minLng).toBeCloseTo(Math.min(...lngs) - 0.06, 9);
    expect(box.maxLng).toBeCloseTo(Math.max(...lngs) + 0.06, 9);
  });

  it('covers every one of the 21 curated landmarks: each landmark’s own tile is on the grid', () => {
    const grid = new Set(cells);
    for (const area of TRICITY_AREAS) {
      expect(grid.has(zoneCellFor(area) as string)).toBe(true);
    }
  });

  it('has about box-area / 5.16 km2 cells (within 20% — cells on the edge are counted by centroid)', () => {
    const height = (box.maxLat - box.minLat) * 111.195;
    const width = (box.maxLng - box.minLng) * 111.195 * Math.cos((30.7 * Math.PI) / 180);
    const expected = (height * width) / 5.16;
    expect(cells.length).toBeGreaterThan(expected * 0.8);
    expect(cells.length).toBeLessThan(expected * 1.2);
  });

  it('every returned centroid is inside the box, and the list is sorted and free of duplicates', () => {
    for (const cell of cells) {
      const c = cellCentre(cell);
      expect(c.lat).toBeGreaterThanOrEqual(box.minLat);
      expect(c.lat).toBeLessThanOrEqual(box.maxLat);
      expect(c.lng).toBeGreaterThanOrEqual(box.minLng);
      expect(c.lng).toBeLessThanOrEqual(box.maxLng);
    }
    expect(cells).toEqual([...cells].sort());
    expect(new Set(cells).size).toBe(cells.length);
  });

  it('a programming error in the box throws rather than answering with an empty grid', () => {
    expect(() => cellsCoveringBox({ minLat: 31, maxLat: 30, minLng: 76, maxLng: 77 })).toThrow(RangeError);
    expect(() => cellsCoveringBox({ minLat: 30, maxLat: 31, minLng: NaN, maxLng: 77 })).toThrow(RangeError);
    expect(() => cellsCoveringBox({ minLat: 30, maxLat: 30, minLng: 76, maxLng: 77 })).toThrow(RangeError);
    expect(() => cellsCoveringBox({ minLat: 0, maxLat: 30, minLng: 0, maxLng: 90 })).toThrow(RangeError);
    expect(() => cellsCoveringBox({ minLat: 89, maxLat: 91, minLng: 0, maxLng: 1 })).toThrow(RangeError);
  });
});

describe('pentagons — the 12 places a hexagonal disk comes up short', () => {
  it('there are exactly 12 at res 7 and they are the only pentagons: none of the tricity grid is one', () => {
    expect(pentagonCells(7)).toHaveLength(12);
    for (const p of pentagonCells(7)) expect(isPentagonCell(p)).toBe(true);
    for (const cell of cellsCoveringBox(tricityGridBox())) expect(isPentagonCell(cell)).toBe(false);
  });

  it('a disk around a pentagon has 5 neighbours, not 6 (so a full-disk count can tell one is near)', () => {
    const pentagon = pentagonCells(7)[0] as string;
    expect(neighbourCells(pentagon, 1)).toHaveLength(5);
  });

  it('an id that is not a cell is not a pentagon', () => {
    expect(isPentagonCell('nonsense')).toBe(false);
  });
});

describe('the tricity is nowhere near a pentagon', () => {
  it('the nearest of the 12 res-7 pentagons is more than 1,000 km from every zone landmark', () => {
    for (const pentagon of pentagonCells(7)) {
      for (const area of TRICITY_AREAS) {
        expect(distanceKm(cellCentre(pentagon), area)).toBeGreaterThan(1000);
      }
    }
  });

  it('Zirakpur, the southernmost zone, is still a full disk: 18 neighbours (a 19-cell disk) at radius 2', () => {
    expect(neighbourCells(zoneCellFor(ZIRAKPUR) as string, 2)).toHaveLength(18);
  });
});
