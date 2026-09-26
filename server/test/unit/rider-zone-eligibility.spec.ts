import { neighbourCells, cellCentre, zoneCellFor } from '../../src/rider/h3';
import { HeldCell } from '../../src/rider/zones';
import {
  CellEligibilityJob,
  CellEligibilityRider,
  cellEligibilityFor,
  pickupCellOf,
  riderCellOf,
} from '../../src/rider/zone-eligibility';

/**
 * R7 — who is "in the zone" once hexagons decide. Geometry: `pickup` is a real cell at
 * Sector 17; `ring1` are its six edge neighbours, `ring2` the twelve beyond them. Zone Z1
 * holds the pickup cell and one neighbour; Z2 holds a different neighbour. Everything else
 * is a hole.
 */

const SECTOR_17 = { lat: 30.7418, lng: 76.7822 };
const pickup = zoneCellFor(SECTOR_17) as string;
const ring1 = neighbourCells(pickup, 1);
const ring2 = neighbourCells(pickup, 2).filter((c) => !ring1.includes(c));
const ring3 = neighbourCells(pickup, 3).filter((c) => !ring1.includes(c) && !ring2.includes(c));

const Z1 = 'zone-1';
const Z2 = 'zone-2';

function heldMap(entries: [string, string, boolean][]): ReadonlyMap<string, HeldCell> {
  return new Map(entries.map(([cell, zoneId, isActive]) => [cell, { zoneId, isActive }]));
}

const HELD = heldMap([
  [pickup, Z1, true],
  [ring1[0] as string, Z1, true],
  [ring1[1] as string, Z2, true],
]);

const JOB: CellEligibilityJob = { zoneId: Z1, pickupCell: pickup, pickupLat: SECTOR_17.lat, pickupLng: SECTOR_17.lng };

function rider(over: Partial<CellEligibilityRider> = {}): CellEligibilityRider {
  return { homeZoneId: null, lastCell: null, lastLat: null, lastLng: null, ...over };
}

const eligibility = (r: CellEligibilityRider, rings = 1, job: CellEligibilityJob = JOB, held = HELD) =>
  cellEligibilityFor({ job, held, spilloverRings: rings })(r);

describe('cell eligibility — the two in-zone tests, kept both', () => {
  it('LIVE CELL: a rider standing in a cell the job’s zone holds is in the zone, whatever their home zone', () => {
    expect(eligibility(rider({ homeZoneId: 'somewhere-else', lastCell: pickup }))).toEqual({ inZone: true, zoneEligible: true });
    expect(eligibility(rider({ homeZoneId: null, lastCell: ring1[0] as string }))).toEqual({ inZone: true, zoneEligible: true });
  });

  it('HOME ZONE: a rider whose home zone is the job’s zone is in it even with a stale or missing fix — that is what keeps them eligible on a bad GPS read', () => {
    expect(eligibility(rider({ homeZoneId: Z1 }))).toEqual({ inZone: true, zoneEligible: true }); // no fix at all
    expect(eligibility(rider({ homeZoneId: Z1, lastCell: ring3[0] as string }), 0)).toEqual({ inZone: true, zoneEligible: true }); // far outside, no spillover
  });

  it('a rider with neither test passing and no fix is not eligible — and nothing throws', () => {
    expect(eligibility(rider({ homeZoneId: Z2 }))).toEqual({ inZone: false, zoneEligible: false });
    expect(eligibility(rider())).toEqual({ inZone: false, zoneEligible: false });
  });

  it('a rider standing in ANOTHER zone’s cell is not in this zone by position (the cell says Z2)', () => {
    const r = eligibility(rider({ lastCell: ring1[1] as string }), 0);
    expect(r).toEqual({ inZone: false, zoneEligible: false });
  });
});

describe('cell eligibility — the soft edge', () => {
  it('one ring outside the zone is eligible but NOT in the zone (so they rank after everyone inside)', () => {
    // ring1[2] is a neighbour of the pickup that no zone holds.
    expect(eligibility(rider({ lastCell: ring1[2] as string }), 1)).toEqual({ inZone: false, zoneEligible: true });
    // ring1[1] is Z2's cell: also a neighbour of the pickup, so also spillover for a Z1 job.
    expect(eligibility(rider({ lastCell: ring1[1] as string }), 1)).toEqual({ inZone: false, zoneEligible: true });
  });

  it('rings: 0 is exactly the old hard edge — the same rider is not eligible', () => {
    expect(eligibility(rider({ lastCell: ring1[2] as string }), 0)).toEqual({ inZone: false, zoneEligible: false });
  });

  it('negative and NaN rings are the hard edge too', () => {
    expect(eligibility(rider({ lastCell: ring1[2] as string }), -1).zoneEligible).toBe(false);
    expect(eligibility(rider({ lastCell: ring1[2] as string }), NaN).zoneEligible).toBe(false);
  });

  it('the ring count is the reach: ring 2 needs 2 rings, ring 3 needs 3', () => {
    const inRing2 = rider({ lastCell: ring2[0] as string });
    expect(eligibility(inRing2, 1).zoneEligible).toBe(false);
    expect(eligibility(inRing2, 2).zoneEligible).toBe(true);
    const inRing3 = rider({ lastCell: ring3[0] as string });
    expect(eligibility(inRing3, 2).zoneEligible).toBe(false);
    expect(eligibility(inRing3, 3).zoneEligible).toBe(true);
  });

  it('a rider without a fix is never in spillover — position is the only way in', () => {
    expect(eligibility(rider({ homeZoneId: 'elsewhere' }), 3).zoneEligible).toBe(false);
  });
});

describe('cell eligibility — a cell that cannot be looked up', () => {
  it('a job in a gap (no zone) constrains nobody, including a rider with no fix — the fail-open rule', () => {
    const gapJob: CellEligibilityJob = { ...JOB, zoneId: null };
    expect(eligibility(rider(), 0, gapJob)).toEqual({ inZone: true, zoneEligible: true });
    expect(eligibility(rider({ lastCell: ring3[0] as string }), 0, gapJob)).toEqual({ inZone: true, zoneEligible: true });
  });

  it('a pre-R7 rider (no cached lastCell, but a stored fix) is placed from the coordinates', () => {
    const centre = cellCentre(pickup);
    const r = rider({ lastLat: centre.lat, lastLng: centre.lng });
    expect(riderCellOf(r)).toBe(pickup);
    expect(eligibility(r, 0)).toEqual({ inZone: true, zoneEligible: true });
  });

  it('a pre-R7 job (no pickupCell) is placed from its coordinates, so spillover still works', () => {
    const legacyJob: CellEligibilityJob = { ...JOB, pickupCell: null };
    expect(pickupCellOf(legacyJob)).toBe(pickup);
    expect(eligibility(rider({ lastCell: ring1[2] as string }), 1, legacyJob)).toEqual({ inZone: false, zoneEligible: true });
  });

  it('the cached lastCell wins over the raw fix (they are written together; the cache is the cheap read)', () => {
    const r = rider({ lastCell: ring1[0] as string, lastLat: 0, lastLng: 0 });
    expect(riderCellOf(r)).toBe(ring1[0]);
  });

  it('coordinates that cannot be placed leave the rider nowhere, not in an error', () => {
    expect(riderCellOf(rider({ lastLat: 95, lastLng: 76 }))).toBeNull();
    expect(riderCellOf(rider())).toBeNull();
  });
});

describe('cell eligibility — a closed zone', () => {
  const closed = heldMap([
    [pickup, Z1, false],
    [ring1[0] as string, Z1, false],
  ]);

  it('its cells stop matching: a rider standing in them is not in the zone by position', () => {
    expect(eligibility(rider({ lastCell: ring1[0] as string }), 0, JOB, closed)).toEqual({ inZone: false, zoneEligible: false });
  });

  it('but a rider on the pickup itself is not the one rider the soft edge leaves out: the pickup cell is within its own ring', () => {
    expect(eligibility(rider({ lastCell: pickup }), 1, JOB, closed)).toEqual({ inZone: false, zoneEligible: true });
    expect(eligibility(rider({ lastCell: pickup }), 0, JOB, closed).zoneEligible).toBe(false); // hard edge: no ring, no spillover
  });

  it('the home-zone test survives the closing (the app never re-homes a rider on its own)', () => {
    expect(eligibility(rider({ homeZoneId: Z1 }), 0, JOB, closed)).toEqual({ inZone: true, zoneEligible: true });
  });
});
