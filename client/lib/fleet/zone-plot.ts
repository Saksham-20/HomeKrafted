import type { ZoneLatLng } from "@/lib/types/rider-fleet";

/**
 * The cell editor's geometry — pure, so every rule is a unit test and nothing
 * here touches the DOM (this file is under `lib/`, which the native app compiles).
 *
 * **There is no basemap** (R7 decision, `docs/RIDER-APP.md` §8 question 12): the
 * editor is an SVG of the server's hexagon outlines over the curated landmarks.
 * So the only maths the browser owns is fitting latitude and longitude into a
 * flat picture, which is this file, and choosing which cell an arrow key means.
 * **Nothing here computes a hexagon** — `h3-js` never leaves the server, and the
 * outlines arrive as vertices.
 */

/** One point on the flat plot. `y` grows downward, as in SVG. */
export interface PlotPoint {
  x: number;
  y: number;
}

/**
 * How a latitude/longitude becomes a point. A plain object of numbers rather
 * than a closure, so it can be compared, logged and tested.
 */
export interface Projection {
  minLng: number;
  maxLat: number;
  /** cos(mid latitude): a degree of longitude is that much shorter than a degree of latitude here. */
  cosLat: number;
  /** Plot units per degree of latitude. */
  scale: number;
  padding: number;
  width: number;
  height: number;
}

/** The SVG's `viewBox` width. The height follows from the grid's shape. */
export const PLOT_WIDTH = 1000;
export const PLOT_PADDING = 24;

/** Used when the grid is one point or a line, so the plot still has a size rather than dividing by zero. */
const FALLBACK_SPAN_DEGREES = 0.01;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/**
 * An equirectangular fit of `points` into `width` plot units, **corrected for
 * latitude** (a degree of longitude is `cos(lat)` as long as a degree of
 * latitude, so an uncorrected fit stretches the tricity ~16% too wide and turns
 * every hexagon into a squashed one). Non-finite points are ignored; an empty
 * or degenerate set still answers a usable projection.
 */
export function fitProjection(
  points: readonly ZoneLatLng[],
  options: { width?: number; padding?: number } = {},
): Projection {
  const width = options.width ?? PLOT_WIDTH;
  const padding = options.padding ?? PLOT_PADDING;
  const usable = width - 2 * padding;

  const finite = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (finite.length === 0) {
    return { minLng: 0, maxLat: 0, cosLat: 1, scale: usable / FALLBACK_SPAN_DEGREES, padding, width, height: width };
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of finite) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const cosLat = Math.cos(toRadians((minLat + maxLat) / 2));
  const spanX = (maxLng - minLng) * cosLat;
  const spanY = maxLat - minLat;
  // Fit the width. A grid with no east-west extent fits its height instead;
  // a single point gets a nominal span.
  const scale = spanX > 0 ? usable / spanX : spanY > 0 ? usable / spanY : usable / FALLBACK_SPAN_DEGREES;
  const height = spanY * scale + 2 * padding;

  return { minLng, maxLat, cosLat, scale, padding, width, height: spanY > 0 ? height : width };
}

export function project(point: ZoneLatLng, projection: Projection): PlotPoint {
  return {
    x: projection.padding + (point.lng - projection.minLng) * projection.cosLat * projection.scale,
    y: projection.padding + (projection.maxLat - point.lat) * projection.scale,
  };
}

const oneDecimal = (n: number): string => n.toFixed(1);

/** `M x y L x y … Z` for an outline, one decimal a vertex (a tenth of a plot unit is a fraction of a pixel). */
export function hexPath(boundary: readonly ZoneLatLng[], projection: Projection): string {
  if (boundary.length === 0) return "";
  const parts = boundary.map((vertex, index) => {
    const p = project(vertex, projection);
    return `${index === 0 ? "M" : "L"}${oneDecimal(p.x)} ${oneDecimal(p.y)}`;
  });
  return `${parts.join(" ")} Z`;
}

/** The mean distance from a cell's centre to its vertices, in plot units — what the marks are sized against. */
export function cellRadius(center: ZoneLatLng, boundary: readonly ZoneLatLng[], projection: Projection): number {
  if (boundary.length === 0) return 0;
  const c = project(center, projection);
  const total = boundary.reduce((sum, vertex) => {
    const p = project(vertex, projection);
    return sum + Math.hypot(p.x - c.x, p.y - c.y);
  }, 0);
  return total / boundary.length;
}

/** A tick, drawn as a polyline centred on `(cx, cy)` and sized by the cell radius `r`. */
export function checkMarkPath(cx: number, cy: number, r: number): string {
  const p = (dx: number, dy: number) => `${oneDecimal(cx + dx * r)} ${oneDecimal(cy + dy * r)}`;
  return `M${p(-0.5, 0.05)} L${p(-0.15, 0.4)} L${p(0.5, -0.35)}`;
}

/** A dash, for "removed and not yet saved". */
export function minusMarkPath(cx: number, cy: number, r: number): string {
  const p = (dx: number) => `${oneDecimal(cx + dx * r)} ${oneDecimal(cy)}`;
  return `M${p(-0.4)} L${p(0.4)}`;
}

// ---------------------------------------------------------------------------
// Which cell does an arrow key mean?
// ---------------------------------------------------------------------------

export type Direction = "left" | "right" | "up" | "down";

/** A cell reduced to where it sits on the plot. Structurally satisfied by the editor's richer records. */
export interface PlotCell {
  cell: string;
  x: number;
  y: number;
}

const UNIT: Record<Direction, { x: number; y: number }> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

/**
 * tan(60°). A hexagon's neighbours are 60° apart, so a 120° cone around an
 * arrow's direction always holds at least two of them, in whatever rotation the
 * grid happens to have on the page — H3 cells are not aligned to north.
 */
const CONE = Math.tan(Math.PI / 3);
const EPSILON = 1e-9;

/**
 * The cell an arrow key moves to, or `null` at the edge of the grid.
 *
 * Among cells ahead of `from` inside a 120° cone around the direction, the one
 * with the least `along² + 2·across²` — nearest, and biased toward the straight
 * line, so Right on a pointy-top grid goes to the cell beside it rather than to
 * a diagonal one. A tie (two neighbours the same distance either side of the
 * line — Up on a pointy-top grid, Right on a flat-top one) goes to the one
 * further **left**, or further **up** for Left/Right, so the answer never
 * depends on the order the server listed the cells in.
 *
 * **Every cell stays reachable**, held-by-another-zone ones included: skipping
 * them would make a zone impossible to cross with the keyboard, and a screen
 * reader user hearing "held by Mohali" is the point.
 */
export function neighbourInDirection(from: string, direction: Direction, cells: readonly PlotCell[]): string | null {
  const origin = cells.find((c) => c.cell === from);
  if (!origin) return null;
  const unit = UNIT[direction];
  const horizontal = direction === "left" || direction === "right";

  let best: { cell: string; score: number; tie: number } | null = null;
  for (const candidate of cells) {
    if (candidate.cell === from) continue;
    const dx = candidate.x - origin.x;
    const dy = candidate.y - origin.y;
    const along = dx * unit.x + dy * unit.y;
    if (along <= EPSILON) continue;
    const across = Math.abs(dx * -unit.y + dy * unit.x);
    if (across > along * CONE + EPSILON) continue;

    const score = along * along + 2 * across * across;
    // Ties break toward the smaller coordinate on the other axis.
    const tie = horizontal ? candidate.y : candidate.x;
    if (
      best === null ||
      score < best.score - EPSILON ||
      (Math.abs(score - best.score) <= EPSILON &&
        (tie < best.tie - EPSILON || (Math.abs(tie - best.tie) <= EPSILON && candidate.cell < best.cell)))
    ) {
      best = { cell: candidate.cell, score, tie };
    }
  }
  return best ? best.cell : null;
}

/** The cell nearest a point on the plot, or `null` for an empty grid. Ties go to the smaller id, so the answer is stable. */
export function nearestCellTo(cells: readonly PlotCell[], point: PlotPoint): string | null {
  let best: { cell: string; distance: number } | null = null;
  for (const candidate of cells) {
    const distance = Math.hypot(candidate.x - point.x, candidate.y - point.y);
    if (best === null || distance < best.distance - EPSILON || (Math.abs(distance - best.distance) <= EPSILON && candidate.cell < best.cell)) {
      best = { cell: candidate.cell, distance };
    }
  }
  return best ? best.cell : null;
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export interface LabelRequest {
  id: string;
  x: number;
  y: number;
  text: string;
  /** `middle` centres the text on the point (a zone's name); `side` sits beside a marker, right first, then left. */
  align: "middle" | "side";
}

export interface LabelPlacement {
  id: string;
  /** Where the text starts, is centred or ends, per `anchor`. */
  x: number;
  /** The text baseline. */
  y: number;
  anchor: "start" | "middle" | "end";
}

/** Something a label must not be drawn across: a landmark's dot. A circle, in plot units. */
export interface LabelObstacle {
  x: number;
  y: number;
  r: number;
}

/** Average glyph width as a fraction of the font size — a stand-in for measuring text, which a pure module cannot do. */
const GLYPH_WIDTH = 0.6;
const LINE_HEIGHT = 1.2;
/** How far the baseline sits below the vertical centre of the text box. */
const BASELINE_OFFSET = 0.35;

interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const overlaps = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Which labels fit. Requests are taken **in priority order**; each is placed
 * where it is inside the plot and clear of every label already placed **and of
 * every obstacle** (the landmark dots, which are drawn over the text), and one
 * that fits nowhere is left out (its marker stays, and the cell names carry the
 * landmark). Left out, never overlapped: two labels drawn on top of each other,
 * or text struck through by a dot, read as neither.
 *
 * A `side` label tries the right of its marker, then the left. A `middle` label
 * (a zone's name, which sits on a centroid that may well be under a dot) tries
 * where it is, then a line above, a line below, and two lines either way.
 *
 * `fontSize` is in plot units, so a caller that shrinks it as the plot zooms in
 * gets more labels, the way a map does.
 */
export function placeLabels(
  requests: readonly LabelRequest[],
  options: { fontSize: number; width: number; height: number; gap: number; avoid?: readonly LabelObstacle[] },
): LabelPlacement[] {
  const { fontSize, width, height, gap } = options;
  const boxHeight = fontSize * LINE_HEIGHT;
  const placed: Box[] = (options.avoid ?? []).map((o) => ({ x0: o.x - o.r, x1: o.x + o.r, y0: o.y - o.r, y1: o.y + o.r }));
  const out: LabelPlacement[] = [];
  /** Vertical offsets, in text lines, a centred label will try in turn. */
  const NUDGES = [0, -1, 1, -2, 2];

  for (const request of requests) {
    const boxWidth = request.text.length * fontSize * GLYPH_WIDTH;
    const candidates: { box: Box; x: number; y: number; anchor: LabelPlacement["anchor"] }[] =
      request.align === "middle"
        ? NUDGES.map((lines) => {
            const y = request.y + lines * boxHeight;
            return { box: { x0: request.x - boxWidth / 2, x1: request.x + boxWidth / 2, y0: y - boxHeight / 2, y1: y + boxHeight / 2 }, x: request.x, y, anchor: "middle" as const };
          })
        : [
            { box: { x0: request.x + gap, x1: request.x + gap + boxWidth, y0: request.y - boxHeight / 2, y1: request.y + boxHeight / 2 }, x: request.x + gap, y: request.y, anchor: "start" as const },
            { box: { x0: request.x - gap - boxWidth, x1: request.x - gap, y0: request.y - boxHeight / 2, y1: request.y + boxHeight / 2 }, x: request.x - gap, y: request.y, anchor: "end" as const },
          ];

    for (const candidate of candidates) {
      const { box } = candidate;
      const inside = box.x0 >= 0 && box.x1 <= width && box.y0 >= 0 && box.y1 <= height;
      if (!inside || placed.some((other) => overlaps(box, other))) continue;
      placed.push(box);
      out.push({ id: request.id, x: candidate.x, y: candidate.y + fontSize * BASELINE_OFFSET, anchor: candidate.anchor });
      break;
    }
  }
  return out;
}
