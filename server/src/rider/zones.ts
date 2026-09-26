import { Coords, distanceKm } from '../common/geo';

/**
 * A dispatch zone, as the pure functions here need it — not the full
 * Prisma `DeliveryZone` row, so a caller can pass a DB row or a plain
 * object in a test without a cast.
 */
export interface ZoneCircle {
  id: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  isActive: boolean;
}

/**
 * The nearest zone whose circle actually contains `point`, or `null`.
 *
 * D5: zones are circles (centre + radius), not polygons — cheap to
 * evaluate and an admin can draw one by typing a centre. "Nearest zone"
 * only matters when two circles overlap (a kitchen near the seam between
 * Chandigarh Central and Manimajra, say); the point still has to be
 * *inside* a circle to resolve to it at all — being closer to a zone's
 * centre than to any other zone's centre is not the same as being
 * serviceable, which is why this is a filter-then-sort rather than a
 * bare nearest-centre lookup.
 *
 * Inactive zones never match — same reasoning as every other
 * `isActive`/`moderationStatus` gate in this codebase: an admin who
 * closes a zone must not have it silently keep resolving jobs into it.
 */
export function zoneFor(point: Coords, zones: ZoneCircle[]): ZoneCircle | null {
  const containing = zones.filter(
    (zone) => zone.isActive && distanceKm(point, { lat: zone.centerLat, lng: zone.centerLng }) <= zone.radiusKm,
  );
  if (containing.length === 0) return null;

  return containing.reduce((nearest, zone) =>
    distanceKm(point, { lat: zone.centerLat, lng: zone.centerLng }) <
    distanceKm(point, { lat: nearest.centerLat, lng: nearest.centerLng })
      ? zone
      : nearest,
  );
}

/**
 * Who holds a cell, as `zoneForCell` needs it — the `cell` id is the map key, so
 * the value carries only the zone and whether it is open. Not the full Prisma
 * row, for the same reason `ZoneCircle` is not: a test passes a plain object.
 */
export interface HeldCell {
  zoneId: string;
  isActive: boolean;
}

/**
 * R7 — the zone an H3 res-7 cell belongs to, or `null`.
 *
 * The cell version of `zoneFor`, and the reason the tie-break is gone: a cell
 * has at most one holder (`DeliveryZoneCell.cell` is unique), so there is
 * nothing to choose between and no "nearest centre" to argue about. Everything
 * else `zoneFor` guarantees carries over:
 *
 * - **A closed zone never matches.** Its cells are kept (reopening it loses
 *   nothing) but they stop resolving — an admin who closes a zone must not have
 *   it silently keep taking jobs.
 * - **A hole is `null`, not an error.** A cell nobody holds, a `null` cell (a
 *   coordinate that could not be placed) and an unknown id all answer `null`,
 *   and the callers keep the fail-open rule for it: a job in a gap is
 *   dispatched to everybody, and shows up in `/admin/riders/zones/coverage`.
 *
 * `zoneFor` stays, unchanged, until `RIDER_ZONES_H3` is deleted.
 */
export function zoneForCell(cell: string | null, held: ReadonlyMap<string, HeldCell>): string | null {
  if (!cell) return null;
  const holder = held.get(cell);
  if (!holder || !holder.isActive) return null;
  return holder.zoneId;
}
