import {
  cellToBoundary,
  cellToLatLng,
  cellToParent,
  getPentagons,
  getResolution,
  gridDisk,
  isPentagon,
  isValidCell,
  latLngToCell,
  polygonToCells,
} from 'h3-js';
import { Coords, distanceKm } from '../common/geo';

/**
 * The one place `h3-js` is imported (docs/RIDER-APP.md §3a). Everything else
 * in the server — dispatch, the admin zone editor, the backfill script, the
 * pentagon check — goes through the functions below, so the library has
 * exactly one call site to audit, upgrade or replace. `h3-js` is a
 * **server-only** dependency: it is 464 KB, and it is banned from `client/lib`,
 * `mobile/` and `rider/` (the web gets a hexagon's outline from the server as
 * data, never by computing it).
 *
 * Pure: no clock, no Prisma, no I/O. A function that is given something it
 * cannot make a cell of answers `null` (or `[]`) instead of throwing, because
 * the callers are a location ping, a delivery job and a dispatch tick — none
 * of which may fail because one coordinate was junk (CONTRACT decision 6).
 *
 * **A cell id is a 15-character lowercase hex string, never a number.** An H3
 * index is 64 bits and a JS number holds 53; `h3-js` already returns strings,
 * and nothing here (or anywhere) parses one. It is plumbing: no human-facing
 * sentence may print it.
 */

/**
 * Stored constants, **not tunables**: changing either invalidates every cell
 * already written, so it is a data migration with a backfill, never an edit to
 * a number.
 *
 * - **7** — the zone tile. ~5.16 km² / ~1.41 km edge, so a 6 km circle is ~20
 *   of them and the whole tricity a set an admin can curate by hand.
 * - **9** — the demand bucket (~0.11 km²), the key a heatmap or a future surge
 *   `GROUP BY`s. A res-9 cell rolls up to its res-7 parent (`parentZoneCell`).
 */
export const ZONE_RESOLUTION = 7;
export const DEMAND_RESOLUTION = 9;

/** A res-7 index is `8` + 14 more hex digits: fifteen characters, lowercase, `f`-padded at the tail. */
const CELL_ID = /^[0-9a-f]{15}$/;

/**
 * `gridDisk` grows with the square of its radius. Dispatch asks for at most
 * three rings (`rider.spilloverRings` is clamped 0..3); this is the ceiling for
 * anything else, so a bad argument cannot ask a tick for a million cells.
 */
const MAX_RINGS = 10;

/**
 * The widest span, in degrees, `cellsCoveringBox` will fill. The tricity box is
 * about 0.24 x 0.33; two degrees each way is ~220 km, generous for any zone
 * layout and small enough that `polygonToCells` stays cheap.
 */
const MAX_BOX_SPAN_DEG = 2;

function isUsableCoords(c: unknown): c is Coords {
  if (!c || typeof c !== 'object') return false;
  const { lat, lng } = c as Partial<Coords>;
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  // `latLngToCell(91, 1, 7)` does not throw — it answers with a plausible-looking
  // cell — so the range is checked here rather than trusted to the library.
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

function cellAt(c: Coords, resolution: number): string | null {
  if (!isUsableCoords(c)) return null;
  try {
    return latLngToCell(c.lat, c.lng, resolution);
  } catch {
    return null;
  }
}

/** The res-7 zone tile a point falls in, or `null` for a coordinate that cannot be placed. */
export function zoneCellFor(c: Coords): string | null {
  return cellAt(c, ZONE_RESOLUTION);
}

/** The res-9 demand bucket a point falls in, or `null` for a coordinate that cannot be placed. */
export function demandCellFor(c: Coords): string | null {
  return cellAt(c, DEMAND_RESOLUTION);
}

function isCellOfResolution(id: unknown, resolution: number): id is string {
  if (typeof id !== 'string' || !CELL_ID.test(id)) return false;
  try {
    return isValidCell(id) && getResolution(id) === resolution;
  } catch {
    return false;
  }
}

/** A real res-7 H3 cell id — the shape *and* the library's own validity check, at the zone resolution. */
export function isZoneCell(id: unknown): id is string {
  return isCellOfResolution(id, ZONE_RESOLUTION);
}

/** A real res-9 H3 cell id (a demand bucket). */
export function isDemandCell(id: unknown): id is string {
  return isCellOfResolution(id, DEMAND_RESOLUTION);
}

/** The res-7 zone tile a res-9 demand bucket rolls up into, or `null` when `demandCell` is not a valid res-9 id. */
export function parentZoneCell(demandCell: string): string | null {
  if (!isDemandCell(demandCell)) return null;
  try {
    return cellToParent(demandCell, ZONE_RESOLUTION);
  } catch {
    return null;
  }
}

/**
 * The cells within `rings` steps of `cell`, **not** including `cell` itself.
 * Built on `gridDisk` and nothing else — never `gridRingUnsafe`, which is
 * documented to return silently wrong results when a ring encircles one of the
 * 12 pentagons without touching it (uber/h3 #1241), and a silent wrong answer
 * in dispatch is a rider who never gets offers. `rings <= 0` (or not a number)
 * is `[]`; an id that is not a cell is `[]`.
 *
 * **Adjacency is not drivability.** Two cells sharing an edge can be a 4 km
 * drive apart with a choe or a railway between them; this answers "who is
 * near", never "how long would it take". Ranking stays haversine x
 * `ROAD_FACTOR`.
 */
export function neighbourCells(cell: string, rings: number): string[] {
  if (typeof rings !== 'number' || !Number.isFinite(rings)) return [];
  const k = Math.min(Math.floor(rings), MAX_RINGS);
  if (k <= 0) return [];
  if (typeof cell !== 'string' || !CELL_ID.test(cell)) return [];
  try {
    if (!isValidCell(cell)) return [];
    return gridDisk(cell, k).filter((c) => c !== cell);
  } catch {
    return [];
  }
}

/** The centroid of a cell. Throws on an id that is not a cell — callers hold ids that were validated on the way in. */
export function cellCentre(cell: string): Coords {
  const [lat, lng] = cellToLatLng(cell);
  return { lat, lng };
}

/** The outline of a cell, vertices in order (six, or five for a pentagon). Throws on an id that is not a cell. */
export function cellBoundary(cell: string): Coords[] {
  return cellToBoundary(cell).map(([lat, lng]) => ({ lat, lng }));
}

/**
 * Every res-7 cell whose **centroid** lies within `radiusKm` of `centre`
 * (haversine, the same `distanceKm` the circles used) — the starter set a new
 * zone is painted from, and the migration source for an existing circle.
 * Deterministic and sorted, so two runs, two machines and a script's output an
 * admin reviews all agree.
 *
 * Found by walking `gridDisk` out far enough that no centroid inside the
 * radius can be missed (adjacent res-7 centroids are ~2.4 km apart and a cell
 * `k` rings out is at least ~1.9k km from the origin cell's centre, which is
 * itself within ~1.6 km of `centre`), then filtering by true distance — the
 * rings are only a bound, never the answer.
 */
export function cellsForCircle(centre: Coords, radiusKm: number): string[] {
  if (!Number.isFinite(radiusKm) || radiusKm <= 0) return [];
  const origin = zoneCellFor(centre);
  if (!origin) return [];
  const reach = Math.min(Math.ceil(radiusKm / 1.5) + 2, 40);
  let candidates: string[];
  try {
    candidates = gridDisk(origin, reach);
  } catch {
    return [];
  }
  return candidates.filter((cell) => distanceKm(centre, cellCentre(cell)) <= radiusKm).sort();
}

export interface LatLngBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/**
 * Every res-7 cell whose centroid lies inside the box (`polygonToCells`),
 * sorted. Used for the admin grid, where the box is the tricity's landmarks
 * padded by a few kilometres. A box that is empty, inverted, not finite or
 * larger than `MAX_BOX_SPAN_DEG` is a programming error and throws.
 */
export function cellsCoveringBox(box: LatLngBox): string[] {
  const { minLat, maxLat, minLng, maxLng } = box;
  const corners = [minLat, maxLat, minLng, maxLng];
  if (!corners.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    throw new RangeError('cellsCoveringBox: the box must be four finite numbers.');
  }
  if (!(minLat < maxLat) || !(minLng < maxLng)) {
    throw new RangeError('cellsCoveringBox: the box must have a positive height and width.');
  }
  if (minLat < -90 || maxLat > 90 || minLng < -180 || maxLng > 180) {
    throw new RangeError('cellsCoveringBox: the box is outside the globe.');
  }
  if (maxLat - minLat > MAX_BOX_SPAN_DEG || maxLng - minLng > MAX_BOX_SPAN_DEG) {
    throw new RangeError(`cellsCoveringBox: the box may not span more than ${MAX_BOX_SPAN_DEG} degrees.`);
  }
  const ring: number[][] = [
    [minLat, minLng],
    [minLat, maxLng],
    [maxLat, maxLng],
    [maxLat, minLng],
  ];
  return polygonToCells(ring, ZONE_RESOLUTION).sort();
}

/** `true` for one of the 12 pentagon cells at any resolution — the shape a `gridDisk` count would betray. `false` for an id that is not a cell. */
export function isPentagonCell(cell: string): boolean {
  try {
    return isPentagon(cell);
  } catch {
    return false;
  }
}

/** The 12 pentagon cells of a resolution, sorted — for `scripts/verify-h3-grid.mjs`'s control, which proves its own check can see one. */
export function pentagonCells(resolution: number): string[] {
  return getPentagons(resolution).sort();
}
