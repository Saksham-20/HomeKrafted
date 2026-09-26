import { neighbourCells, zoneCellFor } from './h3';
import { HeldCell, zoneForCell } from './zones';

/**
 * R7 — "is this rider in the job's zone" when hexagons decide
 * (`RIDER_ZONES_H3` on). Pure: no Prisma, no clock, and the only H3 it touches
 * is through `./h3`. With the flag off `DispatchService` keeps its circle
 * test untouched, byte for byte.
 *
 * **Two tests, kept both** (docs/RIDER-APP.md §3a "Keep both eligibility
 * tests"): a rider is *in the zone* when their **home zone** is the job's
 * (that is what keeps somebody eligible while their GPS is briefly stale, or
 * they are a street outside) **or** their **live cell** is one the job's zone
 * holds. Drop the first and riders lose offers on a bad fix.
 *
 * **Then a soft edge**: a rider who is not in the zone but is within
 * `spilloverRings` cells of the job's pickup is *eligible*, and sorts after
 * every in-zone rider (`rankCandidates`' first key). That is the point of
 * hexagons — a rider 200 m outside a circle used to lose an order to one 6 km
 * away inside it. **Adjacency is not an ETA:** two cells that share an edge can
 * be a 4 km drive apart, so this decides *who may be offered* and never how
 * they are ranked against each other — that stays haversine x `ROAD_FACTOR`.
 *
 * **A job with no zone constrains nobody** (fail-open, unchanged): a pickup in
 * a cell no active zone holds is dispatched to everyone rather than left stuck,
 * and is listed on the admin coverage panel so the gap is seen.
 */

export interface CellEligibilityJob {
  /** The zone stamped on the job at creation; `null` = the pickup was in a gap. */
  zoneId: string | null;
  /** The res-7 pickup cell snapshotted at creation; `null` on a job from before R7. */
  pickupCell: string | null;
  pickupLat: number;
  pickupLng: number;
}

export interface CellEligibilityRider {
  homeZoneId: string | null;
  /** The cached res-7 cell of the last fix; `null` on a row from before R7 or before a first fix. */
  lastCell: string | null;
  lastLat: number | null;
  lastLng: number | null;
}

export interface ZoneEligibility {
  /** Fail-open job, home-zone match, or the rider's live cell is one of the job's zone's cells. */
  inZone: boolean;
  /** `inZone`, or inside the spillover ring around the pickup. What `rankCandidates` filters on. */
  zoneEligible: boolean;
}

/** The cell a rider is in: the cache, else computed from the stored fix, else nowhere. */
export function riderCellOf(rider: Pick<CellEligibilityRider, 'lastCell' | 'lastLat' | 'lastLng'>): string | null {
  if (rider.lastCell) return rider.lastCell;
  if (rider.lastLat === null || rider.lastLng === null) return null;
  return zoneCellFor({ lat: rider.lastLat, lng: rider.lastLng });
}

/** The cell a job is picked up in: the snapshot, else computed from the snapshotted coordinates. */
export function pickupCellOf(job: Pick<CellEligibilityJob, 'pickupCell' | 'pickupLat' | 'pickupLng'>): string | null {
  return job.pickupCell ?? zoneCellFor({ lat: job.pickupLat, lng: job.pickupLng });
}

/**
 * Builds the per-job eligibility test. Split from the per-rider call because
 * the spillover set (`gridDisk` around the pickup) belongs to the job, not the
 * rider — computed once, then a `Set` lookup per candidate.
 */
export function cellEligibilityFor(input: {
  job: CellEligibilityJob;
  held: ReadonlyMap<string, HeldCell>;
  spilloverRings: number;
}): (rider: CellEligibilityRider) => ZoneEligibility {
  const { job, held, spilloverRings } = input;

  if (!job.zoneId) {
    return () => ({ inZone: true, zoneEligible: true });
  }

  // "Within `rings` cells of the pickup" includes the pickup's own cell. It only ever
  // matters when the job's zone no longer holds that cell (the zone was closed, or
  // the cell was repainted after the job was made) — a rider standing on the pickup
  // must not be the one rider a soft edge leaves out. `rings: 0` is the hard edge:
  // no spillover at all, exactly the old circle behaviour.
  const pickupCell = pickupCellOf(job);
  const spillover = new Set(pickupCell && spilloverRings > 0 ? [pickupCell, ...neighbourCells(pickupCell, spilloverRings)] : []);

  return (rider) => {
    const cell = riderCellOf(rider);
    const inZone = rider.homeZoneId === job.zoneId || zoneForCell(cell, held) === job.zoneId;
    if (inZone) return { inZone: true, zoneEligible: true };
    return { inZone: false, zoneEligible: cell !== null && spillover.has(cell) };
  };
}
