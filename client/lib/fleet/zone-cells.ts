import { distanceKm, formatDistanceKm, type TricityArea } from "@/lib/geo";
import type { AdminZone, ZoneGridCell, ZoneLatLng } from "@/lib/types/rider-fleet";
import { cellRadius, hexPath, nearestCellTo, project, type PlotCell, type PlotPoint, type Projection } from "./zone-plot";

/**
 * The cell editor's working set and what each cell says about itself — pure, so
 * every rule is a unit test.
 *
 * **A cell id is a key, never a word.** Nothing built here contains one: a cell
 * is named by where it is ("1.9 km east of Phase 5") and by whose it is. That is
 * the `docs/RIDER-APP.md` §3a rule (an admin sees a zone's name, and
 * `8618b0c2fffffff` on a screen is the `Vendor.type` mistake with worse
 * ergonomics), and `zone-cells.spec.ts` builds every name and title from a grid
 * of recognisable ids and fails if one appears.
 *
 * **The working set is always a sorted list of distinct ids**, so
 * `lib/portal/dirty.ts#isDirty` (a JSON comparison) means "the same cells" and
 * not "the same cells in the order somebody clicked them".
 */

/** A zone as far as the editor needs: whose a cell is, and whether that zone still matches anything. */
export interface ZoneRef {
  id: string;
  name: string;
  isActive: boolean;
}

export function zoneRefs(zones: readonly AdminZone[]): Map<string, ZoneRef> {
  return new Map(zones.map((zone) => [zone.id, { id: zone.id, name: zone.name, isActive: zone.isActive }]));
}

/** Distinct ids in one fixed order. */
export function normaliseCells(cells: Iterable<string>): string[] {
  return [...new Set(cells)].sort();
}

/** The cells the grid says a zone holds now — the server's answer, and the editor's baseline. */
export function cellsHeldBy(grid: readonly ZoneGridCell[], zoneId: string): string[] {
  return normaliseCells(grid.filter((cell) => cell.zoneId === zoneId).map((cell) => cell.cell));
}

/** Adds the cell if it is not in the set, removes it if it is. Never mutates. */
export function toggleCell(working: readonly string[], cell: string): string[] {
  return working.includes(cell) ? working.filter((c) => c !== cell) : normaliseCells([...working, cell]);
}

/** What separates the working set from what the server holds. Both lists are sorted. */
export function diffCells(baseline: readonly string[], working: readonly string[]): { added: string[]; removed: string[] } {
  const before = new Set(baseline);
  const after = new Set(working);
  return {
    added: normaliseCells(working.filter((cell) => !before.has(cell))),
    removed: normaliseCells(baseline.filter((cell) => !after.has(cell))),
  };
}

/**
 * - `mine` — in this zone, and saved so.
 * - `added` — being added to this zone, not saved.
 * - `removed` — in this zone on the server, being taken out, not saved.
 * - `other` — another zone holds it (open **or closed**: a closed zone keeps its
 *   cells, and the server refuses a second holder either way).
 * - `free` — nobody holds it.
 */
export type CellState = "mine" | "added" | "removed" | "other" | "free";

/**
 * A cell someone else holds is `other` **whatever the working set says**: a
 * stale selection must never draw a cell as ours that the server will refuse.
 */
export function cellState(
  cell: Pick<ZoneGridCell, "cell" | "zoneId">,
  zoneId: string,
  working: ReadonlySet<string>,
  baseline: ReadonlySet<string>,
): CellState {
  if (cell.zoneId !== null && cell.zoneId !== zoneId) return "other";
  const inWorking = working.has(cell.cell);
  const inBaseline = baseline.has(cell.cell);
  if (inWorking) return inBaseline ? "mine" : "added";
  return inBaseline ? "removed" : "free";
}

/** Whether pressing the cell changes anything. A cell another zone holds does not toggle; it says so. */
export function canToggle(state: CellState): boolean {
  return state !== "other";
}

/** The editor's selection is drawn in the zone's colour; these two are the drawn-as-ours states. */
export function isInWorkingSet(state: CellState): boolean {
  return state === "mine" || state === "added";
}

/**
 * After the grid is read again — a 409 because somebody else painted, or a save
 * — keep what the admin has done and drop only what can no longer be theirs: a
 * cell another zone now holds, or one that has left the grid. `dropped` is how
 * many, so the screen can say so rather than lose them silently.
 */
export function reconcileWorking(
  working: readonly string[],
  grid: readonly ZoneGridCell[],
  zoneId: string,
): { working: string[]; dropped: number } {
  const usable = new Set(grid.filter((cell) => cell.zoneId === null || cell.zoneId === zoneId).map((cell) => cell.cell));
  const kept = working.filter((cell) => usable.has(cell));
  return { working: normaliseCells(kept), dropped: working.length - kept.length };
}

export interface HolderSummary {
  zoneId: string;
  name: string;
  isActive: boolean;
  /** Cells of this zone in the grid. */
  count: number;
}

/** The other zones that hold cells in the grid, by name — what the legend lists. */
export function holdersSummary(grid: readonly ZoneGridCell[], zones: ReadonlyMap<string, ZoneRef>, zoneId: string): HolderSummary[] {
  const counts = new Map<string, number>();
  for (const cell of grid) {
    if (cell.zoneId === null || cell.zoneId === zoneId) continue;
    counts.set(cell.zoneId, (counts.get(cell.zoneId) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([id, count]) => {
      const zone = zones.get(id);
      // A holder the zone list does not know (created a moment ago by somebody else) is still a holder.
      return { zoneId: id, name: zone?.name ?? "another zone", isActive: zone?.isActive ?? true, count };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.zoneId.localeCompare(b.zoneId));
}

// ---------------------------------------------------------------------------
// Where is this cell, in words
// ---------------------------------------------------------------------------

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] as const;

/** Eight-point compass word for the direction from `from` to `to`, on the latitude-corrected plane. */
export function compassWord(from: ZoneLatLng, to: ZoneLatLng): string {
  const dy = to.lat - from.lat;
  const dx = (to.lng - from.lng) * Math.cos(((from.lat + to.lat) / 2) * (Math.PI / 180));
  const degrees = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  return COMPASS[Math.round(degrees / 45) % 8];
}

/** A cell this close to a landmark is "at" it. Cells are ~1.4 km across, so anything nearer is on top of it. */
const AT_LANDMARK_KM = 0.5;

/**
 * "at Sector 17, Chandigarh" or "1.9 km east of Phase 5, Mohali" — the nearest of
 * the 21 curated landmarks, which is the only place-naming the editor has (there
 * is no basemap). Empty when there are no landmarks to name it by.
 */
export function describeCellLocation(center: ZoneLatLng, areas: readonly TricityArea[]): string {
  let nearest: { area: TricityArea; km: number } | null = null;
  for (const area of areas) {
    const km = distanceKm(area, center);
    if (nearest === null || km < nearest.km) nearest = { area, km };
  }
  if (!nearest) return "";
  const place = `${nearest.area.label}, ${nearest.area.city}`;
  if (nearest.km < AT_LANDMARK_KM) return `at ${place}`;
  return `${formatDistanceKm(nearest.km)} ${compassWord(nearest.area, center)} of ${place}`;
}

const capitalise = (text: string): string => (text ? text[0].toUpperCase() + text.slice(1) : text);

export interface CellNameParts {
  state: CellState;
  /** The zone being edited. */
  zoneName: string;
  /** Who holds it, for an `other` cell. */
  holderName?: string;
  holderClosed?: boolean;
  /** From `describeCellLocation`; may be empty. */
  location: string;
}

/**
 * What a screen reader says for a cell. **The location comes first** — "1.9 km
 * east of Phase 5" is what tells one cell from the next as an arrow key walks
 * across them — then whose it is, then what pressing does. Contains no cell id.
 */
export function cellAccessibleName(parts: CellNameParts): string {
  const { state, zoneName, holderName, holderClosed, location } = parts;
  const where = location ? `${capitalise(location)}. ` : "";
  switch (state) {
    case "mine":
      return `${where}In ${zoneName}, press to remove.`;
    case "added":
      return `${where}Added to ${zoneName}, not saved. Press to remove.`;
    case "removed":
      return `${where}Removed from ${zoneName}, not saved. Press to add it back.`;
    case "free":
      return `${where}In no zone, press to add.`;
    case "other":
      return `${where}Held by ${holderName ?? "another zone"}${holderClosed ? " (closed)" : ""}. Take it out of that zone first.`;
  }
}

/** The one-line caption shown under the plot for the cell under the pointer or focus. Contains no cell id. */
export function cellCaption(parts: CellNameParts): string {
  const { state, zoneName, holderName, holderClosed, location } = parts;
  const short =
    state === "mine"
      ? `in ${zoneName}`
      : state === "added"
        ? `added to ${zoneName} (not saved)`
        : state === "removed"
          ? `removed from ${zoneName} (not saved)`
          : state === "other"
            ? `held by ${holderName ?? "another zone"}${holderClosed ? " (closed)" : ""}`
            : "in no zone";
  return location ? `${capitalise(location)} — ${short}` : capitalise(short);
}

// ---------------------------------------------------------------------------
// The view model the plot draws
// ---------------------------------------------------------------------------

/** Everything about a cell that does not change when somebody clicks: where it is, its outline, and where that is in words. */
export interface CellGeometry extends PlotCell {
  zoneId: string | null;
  /** Mean centre-to-vertex distance, in plot units. */
  r: number;
  /** The SVG path of the outline. */
  d: string;
  location: string;
}

/** Computed once per grid — the nearest-landmark search is 21 distances a cell. */
export function buildGeometry(grid: readonly ZoneGridCell[], areas: readonly TricityArea[], projection: Projection): CellGeometry[] {
  return grid.map((cell) => {
    const centre = project(cell.center, projection);
    return {
      cell: cell.cell,
      zoneId: cell.zoneId,
      x: centre.x,
      y: centre.y,
      r: cellRadius(cell.center, cell.boundary, projection),
      d: hexPath(cell.boundary, projection),
      location: describeCellLocation(cell.center, areas),
    };
  });
}

export interface CellView extends CellGeometry {
  state: CellState;
  /** The other zone's id, for an `other` cell. */
  holderId: string | null;
  /** Read by a screen reader. */
  name: string;
  /** Shown as the caption under the plot. */
  caption: string;
}

export interface ViewContext {
  zone: ZoneRef;
  zonesById: ReadonlyMap<string, ZoneRef>;
  working: ReadonlySet<string>;
  baseline: ReadonlySet<string>;
}

/** The geometry plus each cell's state, name and caption. Cheap: no distances, no paths. */
export function buildViews(geometry: readonly CellGeometry[], context: ViewContext): CellView[] {
  const { zone, zonesById, working, baseline } = context;
  return geometry.map((cell) => {
    const state = cellState(cell, zone.id, working, baseline);
    const holder = state === "other" && cell.zoneId ? zonesById.get(cell.zoneId) : undefined;
    const parts: CellNameParts = {
      state,
      zoneName: zone.name,
      holderName: holder?.name,
      holderClosed: holder ? !holder.isActive : false,
      location: cell.location,
    };
    return {
      ...cell,
      state,
      holderId: state === "other" ? cell.zoneId : null,
      name: cellAccessibleName(parts),
      caption: cellCaption(parts),
    };
  });
}

/** Counts by state, for the legend. */
export function stateCounts(views: readonly Pick<CellView, "state">[]): Record<CellState, number> {
  const counts: Record<CellState, number> = { mine: 0, added: 0, removed: 0, other: 0, free: 0 };
  for (const view of views) counts[view.state] += 1;
  return counts;
}

/**
 * Where the keyboard's single tab stop starts: the cell of this zone nearest the
 * point the map opens on (the zone's circle centre), or — for a zone with no
 * cells yet — the cell nearest that point overall.
 */
export function initialActiveCell(
  geometry: readonly CellGeometry[],
  ownCells: ReadonlySet<string>,
  opensAt: PlotPoint,
): string | null {
  return nearestCellTo(
    geometry.filter((cell) => ownCells.has(cell.cell)),
    opensAt,
  ) ?? nearestCellTo(geometry, opensAt);
}

export interface ZoneLabelAnchor {
  zoneId: string;
  name: string;
  x: number;
  y: number;
}

/**
 * One label a zone: its name, at the mean of its cells' centres. The zone being
 * edited comes first (it is the label that has to survive a crowded plot), the
 * rest by name. A holder the zone list does not name is left unlabelled rather
 * than labelled with a guess.
 */
export function zoneLabelAnchors(
  geometry: readonly CellGeometry[],
  zonesById: ReadonlyMap<string, ZoneRef>,
  editingZoneId: string,
): ZoneLabelAnchor[] {
  const sums = new Map<string, { x: number; y: number; n: number }>();
  for (const cell of geometry) {
    if (cell.zoneId === null) continue;
    const sum = sums.get(cell.zoneId) ?? { x: 0, y: 0, n: 0 };
    sum.x += cell.x;
    sum.y += cell.y;
    sum.n += 1;
    sums.set(cell.zoneId, sum);
  }
  const anchors: ZoneLabelAnchor[] = [];
  for (const [zoneId, sum] of sums) {
    const zone = zonesById.get(zoneId);
    if (zone) anchors.push({ zoneId, name: zone.name, x: sum.x / sum.n, y: sum.y / sum.n });
  }
  return anchors.sort((a, b) => {
    if (a.zoneId === editingZoneId) return -1;
    if (b.zoneId === editingZoneId) return 1;
    return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  });
}
