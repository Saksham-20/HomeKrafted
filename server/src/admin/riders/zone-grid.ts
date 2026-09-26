import { TRICITY_AREAS } from '../../common/geo';
import { LatLngBox } from '../../rider/h3';

/**
 * Pure helpers for the admin zone-cell editor (R7). No Prisma, no clock, and no
 * `h3-js` — the library is imported in `src/rider/h3.ts` alone.
 */

/** A zone holds at most this many hexagons (~1,300 km² of res-7 tiles) — a typo guard, not a business rule. */
export const MAX_ZONE_CELLS = 250;

/**
 * How far from its own centre a zone may hold a cell. A zone is a place a rider
 * can ride to a pickup in, so a cell 40 km from its centre is somebody pasting
 * ids from the wrong map, not a zone edge. (The circle's own radius is 3-10 km.)
 */
export const MAX_CELL_DISTANCE_FROM_ZONE_KM = 40;

/** Kitchens listed by name on the coverage panel; the rest are only counted. */
export const MAX_KITCHENS_LISTED = 50;

/**
 * The grid is the tricity's landmarks plus this much margin on every side, so an
 * admin can grow a zone past its last landmark. ~0.06 degrees is ~6.6 km of
 * latitude, about four hexagons.
 */
const GRID_PAD_DEG = 0.06;

/** Extra radius, around every zone's own circle, whose cells are also offered on the grid — so a zone outside the landmark box can still be painted outward. */
export const GRID_CIRCLE_PAD_KM = 3;

/** The box the grid covers: the 21 curated `TRICITY_AREAS` landmarks, padded. */
export function tricityGridBox(): LatLngBox {
  const lats = TRICITY_AREAS.map((a) => a.lat);
  const lngs = TRICITY_AREAS.map((a) => a.lng);
  return {
    minLat: Math.min(...lats) - GRID_PAD_DEG,
    maxLat: Math.max(...lats) + GRID_PAD_DEG,
    minLng: Math.min(...lngs) - GRID_PAD_DEG,
    maxLng: Math.max(...lngs) + GRID_PAD_DEG,
  };
}

/** `"A"`, `"A" and "B"`, `"A", "B" and "C"` — quoted, alphabetical, no duplicates. */
export function quotedNames(names: string[]): string {
  const unique = [...new Set(names)].sort((a, b) => a.localeCompare(b));
  const quoted = unique.map((n) => `"${n}"`);
  if (quoted.length <= 1) return quoted.join('');
  return `${quoted.slice(0, -1).join(', ')} and ${quoted[quoted.length - 1]}`;
}

/**
 * The 409 for a cell somebody else holds. Names the zone(s), never the cell —
 * an id on this sentence would be the `Vendor.type` mistake with worse ergonomics.
 */
export function heldByOthersSentence(zoneNames: string[]): string {
  const unique = new Set(zoneNames);
  return `Some of those cells already belong to ${quotedNames(zoneNames)}. Take them out of ${unique.size === 1 ? 'that zone' : 'those zones'} first.`;
}

/** The 409 for the rare race where the holder cannot be named any more (they gave the cell up between our check and our insert). */
export const CELLS_CHANGED_SENTENCE = 'Those cells changed while you were saving. Reload the map and try again.';
