import { zoneFor, zoneForCell, HeldCell, ZoneCircle } from '../../src/rider/zones';
import { neighbourCells, zoneCellFor } from '../../src/rider/h3';

/**
 * `zoneFor` — R1's dispatch-zone lookup (the D5 circles). Real tricity
 * coordinates, same fixtures `geo.spec.ts` and `TRICITY_AREAS` use.
 */

const SECTOR_17 = { lat: 30.7418, lng: 76.7822 }; // Chandigarh Central
const SECTOR_43 = { lat: 30.7154, lng: 76.758 }; // Chandigarh South
const ZIRAKPUR = { lat: 30.6425, lng: 76.8173 }; // ~11 km from Sector 17

const CENTRAL: ZoneCircle = { id: 'z1', centerLat: SECTOR_17.lat, centerLng: SECTOR_17.lng, radiusKm: 6, isActive: true };
const SOUTH: ZoneCircle = { id: 'z2', centerLat: SECTOR_43.lat, centerLng: SECTOR_43.lng, radiusKm: 6, isActive: true };

describe('zoneFor', () => {
  it('resolves a point at a zone’s own centre to that zone', () => {
    expect(zoneFor(SECTOR_17, [CENTRAL, SOUTH])?.id).toBe('z1');
  });

  it('picks the nearer of two overlapping circles', () => {
    // Sector 17 and Sector 43 are ~3.2km apart — well inside both 6km
    // circles, so a point near Sector 43 has to resolve to South, not
    // whichever zone happens to come first in the array.
    expect(zoneFor(SECTOR_43, [CENTRAL, SOUTH])?.id).toBe('z2');
  });

  it('returns null for a point outside every circle', () => {
    // Zirakpur is ~11km from Sector 17 — outside a 6km Chandigarh Central
    // circle with no other zone defined.
    expect(zoneFor(ZIRAKPUR, [CENTRAL])).toBeNull();
  });

  it('never resolves to an inactive zone', () => {
    const closedCentral: ZoneCircle = { ...CENTRAL, isActive: false };
    expect(zoneFor(SECTOR_17, [closedCentral])).toBeNull();
  });

  it('returns null with no zones at all', () => {
    expect(zoneFor(SECTOR_17, [])).toBeNull();
  });
});

/**
 * R7 — the same question answered by hexagons. A cell has at most one holder
 * (`DeliveryZoneCell.cell` is unique), so there is no tie-break to test: what is
 * left to pin is the hole, the closed zone and the shapes of "no answer".
 */
describe('zoneForCell', () => {
  const cellA = zoneCellFor(SECTOR_17) as string;
  const cellB = neighbourCells(cellA, 1)[0] as string;
  const cellHole = neighbourCells(cellA, 2).find((c) => !neighbourCells(cellA, 1).includes(c)) as string;

  const held = (entries: [string, HeldCell][]): ReadonlyMap<string, HeldCell> => new Map(entries);

  it('a cell an open zone holds resolves to that zone', () => {
    expect(zoneForCell(cellA, held([[cellA, { zoneId: 'z1', isActive: true }]]))).toBe('z1');
  });

  it('each cell resolves to its own holder — two zones sharing a border never blur into one', () => {
    const map = held([
      [cellA, { zoneId: 'z1', isActive: true }],
      [cellB, { zoneId: 'z2', isActive: true }],
    ]);
    expect(zoneForCell(cellA, map)).toBe('z1');
    expect(zoneForCell(cellB, map)).toBe('z2');
  });

  it('a cell nobody holds is a hole, and a hole is null (the caller fails open and lists it) — not an error', () => {
    const map = held([[cellA, { zoneId: 'z1', isActive: true }]]);
    expect(zoneForCell(cellHole, map)).toBeNull();
  });

  it('a closed zone’s cells never match: they are kept, and they stop resolving', () => {
    expect(zoneForCell(cellA, held([[cellA, { zoneId: 'z1', isActive: false }]]))).toBeNull();
  });

  it('a coordinate that could not be placed (null cell) is null, and so is an empty map', () => {
    expect(zoneForCell(null, held([[cellA, { zoneId: 'z1', isActive: true }]]))).toBeNull();
    expect(zoneForCell(cellA, held([]))).toBeNull();
  });

  it('an open zone next door to a closed one still resolves — closing one does not blank the other', () => {
    const map = held([
      [cellA, { zoneId: 'z1', isActive: false }],
      [cellB, { zoneId: 'z2', isActive: true }],
    ]);
    expect(zoneForCell(cellA, map)).toBeNull();
    expect(zoneForCell(cellB, map)).toBe('z2');
  });
});
