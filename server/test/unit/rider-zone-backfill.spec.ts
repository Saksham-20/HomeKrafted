import { distanceKm } from '../../src/common/geo';
import { cellCentre, cellsForCircle, neighbourCells, zoneCellFor } from '../../src/rider/h3';
import { BackfillZone, planZoneCells } from '../../src/rider/zone-backfill';

/**
 * R7 — the plan `prisma/backfill-zone-cells.ts` prints and (with `--apply`) writes.
 * "Derive, don't redraw": each circle keeps the cells whose centroid it contains, a cell
 * two circles want goes to the NEARER centre once, here, and the plan is additive and
 * idempotent. Built from hand-placed circles on the real grid; expectations are set algebra
 * and distances, never a recorded cell list.
 */

const SECTOR_17 = { lat: 30.7418, lng: 76.7822 };
const originCell = zoneCellFor(SECTOR_17) as string;
const origin = cellCentre(originCell);
// A cell two rings out: its centre is ~4.2-4.9 km from the origin's, so two 6 km circles centred on them overlap heavily.
const farCell = neighbourCells(originCell, 2).find((c) => !neighbourCells(originCell, 1).includes(c)) as string;
const far = cellCentre(farCell);

const zone = (name: string, centre: { lat: number; lng: number }, over: Partial<BackfillZone> = {}): BackfillZone => ({
  id: `id-${name}`,
  name,
  isActive: true,
  centerLat: centre.lat,
  centerLng: centre.lng,
  radiusKm: 6,
  heldCellCount: 0,
  ...over,
});

describe('planZoneCells — two overlapping circles', () => {
  const A = zone('Alpha', origin);
  const B = zone('Bravo', far);
  const plan = planZoneCells([B, A], new Set());
  const cellsOf = (name: string) => (plan.zones.find((z) => z.name === name) as { cells: string[] }).cells;

  const inA = new Set(cellsForCircle(origin, 6));
  const inB = new Set(cellsForCircle(far, 6));
  const both = [...inA].filter((c) => inB.has(c));

  it('the circles genuinely overlap (else this spec proves nothing)', () => {
    expect(both.length).toBeGreaterThan(3);
  });

  it('every cell either circle covers ends up in exactly one zone — no gap, no double claim', () => {
    const union = new Set([...inA, ...inB]);
    const all = [...cellsOf('Alpha'), ...cellsOf('Bravo')];
    expect(new Set(all).size).toBe(all.length);
    expect(new Set(all)).toEqual(union);
  });

  it('a contested cell goes to the nearer centre — the old zoneFor rule, applied once', () => {
    for (const cell of both) {
      const centre = cellCentre(cell);
      const nearer = distanceKm(centre, origin) <= distanceKm(centre, far) ? 'Alpha' : 'Bravo';
      expect(cellsOf(nearer)).toContain(cell);
    }
  });

  it('a cell only one circle covers is never contested and goes to that circle', () => {
    for (const cell of inA) if (!inB.has(cell)) expect(cellsOf('Alpha')).toContain(cell);
    for (const cell of inB) if (!inA.has(cell)) expect(cellsOf('Bravo')).toContain(cell);
  });

  it('reports every contested cell once, by position, with both zones and the winner first', () => {
    expect(plan.contested).toHaveLength(both.length);
    for (const c of plan.contested) {
      expect(c.zoneNames.sort()).toEqual(['Alpha', 'Bravo']);
      const nearer = distanceKm(c.centre, origin) <= distanceKm(c.centre, far) ? 'Alpha' : 'Bravo';
      expect(c.winner).toBe(nearer);
    }
    // Sorted south to north so two runs print the same list.
    const lats = plan.contested.map((c) => c.centre.lat);
    expect(lats).toEqual([...lats].sort((a, b) => a - b));
  });

  it('zones come back by name, whatever order they were handed in', () => {
    expect(plan.zones.map((z) => z.name)).toEqual(['Alpha', 'Bravo']);
  });

  it('each zone’s cells are sorted (a reviewer’s diff and a re-run agree)', () => {
    for (const z of plan.zones) expect(z.cells).toEqual([...z.cells].sort());
  });
});

describe('planZoneCells — ties and closed zones', () => {
  it('identical circles: every cell is contested and goes to the name that sorts first', () => {
    const plan = planZoneCells([zone('Beta', origin), zone('Alpha', origin)], new Set());
    const alpha = plan.zones.find((z) => z.name === 'Alpha') as { cells: string[] };
    const beta = plan.zones.find((z) => z.name === 'Beta') as { cells: string[] };
    expect(alpha.cells).toEqual(cellsForCircle(origin, 6));
    expect(beta.cells).toEqual([]);
    expect(plan.contested).toHaveLength(alpha.cells.length);
    expect(plan.contested.every((c) => c.winner === 'Alpha')).toBe(true);
  });

  it('an open zone beats a closed one for a contested cell even when the closed zone’s centre is nearer, so closing a zone never takes a live cell away', () => {
    const closedNearer = zone('Aardvark', origin, { isActive: false });
    const openFurther = zone('Zulu', far);
    const plan = planZoneCells([closedNearer, openFurther], new Set());
    const zulu = (plan.zones.find((z) => z.name === 'Zulu') as { cells: string[] }).cells;
    const aardvark = (plan.zones.find((z) => z.name === 'Aardvark') as { cells: string[] }).cells;
    const shared = cellsForCircle(origin, 6).filter((c) => cellsForCircle(far, 6).includes(c));
    for (const cell of shared) {
      expect(zulu).toContain(cell);
      expect(aardvark).not.toContain(cell);
    }
    // ...and the closed zone still gets the cells nobody open wants.
    expect(aardvark.length).toBeGreaterThan(0);
  });
});

describe('planZoneCells — additive and idempotent', () => {
  it('a zone that already holds cells is left alone, however different its circle is now', () => {
    const plan = planZoneCells([zone('Alpha', origin, { heldCellCount: 12 })], new Set());
    expect(plan.zones[0]).toMatchObject({ name: 'Alpha', alreadyHasCells: true, cells: [] });
    expect(plan.contested).toEqual([]);
  });

  it('a cell some zone already holds is never offered to another — never stolen — and is counted', () => {
    const held = new Set(cellsForCircle(origin, 6).slice(0, 5));
    const plan = planZoneCells([zone('Alpha', origin)], held);
    const alpha = plan.zones[0] as { cells: string[]; leftWithCurrentHolder: number };
    for (const cell of held) expect(alpha.cells).not.toContain(cell);
    expect(alpha.leftWithCurrentHolder).toBe(5);
    expect(alpha.cells).toHaveLength(cellsForCircle(origin, 6).length - 5);
  });

  it('running the plan and then planning again changes nothing: every zone now has cells', () => {
    const zones = [zone('Alpha', origin), zone('Bravo', far)];
    const first = planZoneCells(zones, new Set());
    const held = new Set(first.zones.flatMap((z) => z.cells));
    const second = planZoneCells(
      zones.map((z) => ({ ...z, heldCellCount: (first.zones.find((p) => p.zoneId === z.id) as { cells: string[] }).cells.length })),
      held,
    );
    expect(second.zones.every((z) => z.alreadyHasCells && z.cells.length === 0)).toBe(true);
    expect(second.contested).toEqual([]);
  });

  it('a zone whose circle contains no cell centroid gets no cells, without an error (a 0 km radius)', () => {
    const plan = planZoneCells([zone('Tiny', origin, { radiusKm: 0 })], new Set());
    expect(plan.zones[0]).toMatchObject({ cells: [], alreadyHasCells: false });
  });

  it('no zones, no plan', () => {
    expect(planZoneCells([], new Set())).toEqual({ zones: [], contested: [] });
  });
});
