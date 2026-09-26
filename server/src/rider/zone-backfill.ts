import { Coords, distanceKm } from '../common/geo';
import { cellCentre, cellsForCircle } from './h3';

/**
 * R7 — turning today's circles into hexagons, as a **pure plan** an operator
 * reads before anything is written (`prisma/backfill-zone-cells.ts` is the thin,
 * operator-run shell around it; the unit spec drives this with hand-built zones).
 *
 * **Derive, don't redraw** (docs/RIDER-APP.md §3a): every zone that holds no cells
 * yet keeps the res-7 cells whose *centroid* falls inside its circle. Where two
 * circles want one cell it goes to the **nearer centre** — the old `zoneFor`
 * rule, applied once, here, by a script whose output somebody reviews, instead of
 * on every dispatch tick for ever. A tie (identical centres) goes to the zone
 * whose name sorts first, so two runs on two machines print the same thing.
 *
 * **Additive, never destructive.** A zone that already has any cell is left
 * alone entirely, and a cell some zone already holds is never offered to another
 * — the plan can be applied twice and the second run changes nothing. Closed
 * zones are derived too (their cells are kept and stop matching), but an open
 * zone always beats a closed one for a contested cell, so closing a zone never
 * takes a live cell away from the zone actually taking jobs there.
 */

export interface BackfillZone {
  id: string;
  name: string;
  isActive: boolean;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  /** How many cells this zone already holds. Anything above 0 means "leave it alone". */
  heldCellCount: number;
}

export interface PlannedZone {
  zoneId: string;
  name: string;
  isActive: boolean;
  /** `true` when the zone already held cells and the plan does not touch it. */
  alreadyHasCells: boolean;
  /** The cells this run would give the zone, sorted. Empty when `alreadyHasCells`. */
  cells: string[];
  /** Cells inside the circle that another zone already holds — left where they are. */
  leftWithCurrentHolder: number;
}

export interface ContestedCell {
  /** Where the cell is, for the operator's map — never the cell id, which is plumbing. */
  centre: Coords;
  /** Every candidate zone's name, best claim first (the winner is first). */
  zoneNames: string[];
  winner: string;
}

export interface BackfillPlan {
  zones: PlannedZone[];
  contested: ContestedCell[];
}

/**
 * `alreadyHeld` is every cell any zone holds today; a candidate zone never takes
 * one of those.
 */
export function planZoneCells(zones: BackfillZone[], alreadyHeld: ReadonlySet<string>): BackfillPlan {
  const ordered = [...zones].sort((a, b) => a.name.localeCompare(b.name));
  const candidates = ordered.filter((zone) => zone.heldCellCount === 0);

  // cell -> the candidate zones whose circle contains its centroid.
  const claims = new Map<string, BackfillZone[]>();
  const leftWithHolder = new Map<string, number>();
  for (const zone of candidates) {
    for (const cell of cellsForCircle({ lat: zone.centerLat, lng: zone.centerLng }, zone.radiusKm)) {
      if (alreadyHeld.has(cell)) {
        leftWithHolder.set(zone.id, (leftWithHolder.get(zone.id) ?? 0) + 1);
        continue;
      }
      const list = claims.get(cell) ?? [];
      list.push(zone);
      claims.set(cell, list);
    }
  }

  const won = new Map<string, string[]>();
  const contested: ContestedCell[] = [];
  for (const [cell, claimants] of claims) {
    const centre = cellCentre(cell);
    const ranked = [...claimants].sort(
      (a, b) =>
        Number(!a.isActive) - Number(!b.isActive) ||
        distanceKm(centre, { lat: a.centerLat, lng: a.centerLng }) - distanceKm(centre, { lat: b.centerLat, lng: b.centerLng }) ||
        a.name.localeCompare(b.name),
    );
    const winner = ranked[0] as BackfillZone;
    const mine = won.get(winner.id) ?? [];
    mine.push(cell);
    won.set(winner.id, mine);
    if (claimants.length > 1) {
      contested.push({ centre, zoneNames: ranked.map((z) => z.name), winner: winner.name });
    }
  }

  contested.sort((a, b) => a.centre.lat - b.centre.lat || a.centre.lng - b.centre.lng);

  return {
    zones: ordered.map((zone) => ({
      zoneId: zone.id,
      name: zone.name,
      isActive: zone.isActive,
      alreadyHasCells: zone.heldCellCount > 0,
      cells: (won.get(zone.id) ?? []).sort(),
      leftWithCurrentHolder: leftWithHolder.get(zone.id) ?? 0,
    })),
    contested,
  };
}
