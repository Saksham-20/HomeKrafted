"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import clsx from "clsx";
import { canToggle, isInWorkingSet, type CellState, type CellView, type ZoneLabelAnchor } from "@/lib/fleet/zone-cells";
import {
  checkMarkPath,
  minusMarkPath,
  neighbourInDirection,
  placeLabels,
  type Direction,
  type LabelRequest,
  type Projection,
} from "@/lib/fleet/zone-plot";
import styles from "./ZoneCellPlot.module.css";

/** How many tints another zone's cells cycle through. */
export const TINT_COUNT = 4;

/** The label size, in plot units at zoom 1. Divided by the zoom, so labels stay one size on the screen while the map grows. */
const LABEL_FONT = 16;
const LABEL_GAP = 7;
const DOT_RADIUS = 5;
/** The plot is never narrower than this at zoom 1 — under it the hexagons are too small to press, and the box scrolls sideways instead. */
const MIN_PLOT_WIDTH = 640;

const ARROWS: Record<string, Direction | undefined> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

export interface PlotLandmark {
  id: string;
  label: string;
  x: number;
  y: number;
}

export interface ZoneCellPlotProps {
  views: readonly CellView[];
  projection: Projection;
  landmarks: readonly PlotLandmark[];
  labelAnchors: readonly ZoneLabelAnchor[];
  /** Which of the four tints each other zone is drawn in. */
  tintByZone: ReadonlyMap<string, number>;
  zoom: number;
  /** Where the map opens, as fractions of the plot (0–1): the scroll is centred there. */
  opensAt: { fx: number; fy: number };
  /** Where the keyboard's one tab stop starts. */
  initialCell: string | null;
  /** The listbox's accessible name. */
  label: string;
  /** The id of the paragraph that says how to use the keys. */
  describedBy: string;
  onToggle: (cell: string) => void;
  onEscape: () => void;
}

/** The class for a cell's base fill. Added and removed are drawn as ours and nobody's, with their outline on top. */
function cellClass(state: CellState): string {
  if (isInWorkingSet(state)) return styles.mine;
  return state === "other" ? styles.other : styles.free;
}

/**
 * The map: the server's hexagon outlines as an SVG, over the curated landmarks.
 *
 * **It is one keyboard widget — a multi-select listbox — not two hundred
 * buttons.** One tab stop (roving `tabIndex`: the active cell is 0, every other
 * is −1), Arrow keys move to the nearest cell in that direction
 * (`neighbourInDirection`), Space and Enter toggle it, Escape leaves. A listbox,
 * because "several may be selected, arrows move, Space toggles" is exactly what
 * it is; each cell is an `option` whose `aria-selected` is "in this zone", and
 * one held by another zone is `aria-disabled` but **still reachable**, so a
 * screen-reader user can hear whose it is.
 *
 * **A cell's name is where it is and whose it is, never its id**
 * (`cellAccessibleName`). The tooltip a native `<title>` would give is a
 * caption under the map instead: a `<title>` beside an `aria-label` is read
 * twice, and does not exist on touch or keyboard focus.
 *
 * **Every visible cue has a second one** — see the stylesheet. State is never
 * colour alone.
 *
 * Nothing is fetched or computed from the world here: the outlines are the
 * server's (`h3-js` never leaves the server) and this file only draws them.
 */
export function ZoneCellPlot({
  views,
  projection,
  landmarks,
  labelAnchors,
  tintByZone,
  zoom,
  opensAt,
  initialCell,
  label,
  describedBy,
  onToggle,
  onEscape,
}: ZoneCellPlotProps) {
  // React's ids have carried `:` and `«»` in past versions; an SVG `url(#…)` reference wants none of them.
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const scrollRef = useRef<HTMLDivElement>(null);
  const elements = useRef(new Map<string, SVGPathElement>());

  // The roving tab stop follows focus. If the cell it names has left the grid
  // (a re-read), fall back to where the map opened, then to the first cell.
  const [active, setActive] = useState<string | null>(initialCell);
  const [hovered, setHovered] = useState<string | null>(null);
  /** The cell that has *keyboard* focus, so it gets a ring. A mouse click does not. */
  const [ringed, setRinged] = useState<string | null>(null);

  const has = (cell: string | null): cell is string => cell !== null && views.some((view) => view.cell === cell);
  const activeCell = has(active) ? active : has(initialCell) ? initialCell : (views[0]?.cell ?? null);

  // Centre the scroll on where the map opens, and again when the zoom changes.
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    box.scrollLeft = Math.max(0, opensAt.fx * box.scrollWidth - box.clientWidth / 2);
    box.scrollTop = Math.max(0, opensAt.fy * box.scrollHeight - box.clientHeight / 2);
  }, [zoom, opensAt.fx, opensAt.fy]);

  const fontSize = LABEL_FONT / zoom;

  // Labels: the zones first (a name has to survive a crowded map), then the landmarks.
  const placements = useMemo(() => {
    const requests: LabelRequest[] = [
      ...labelAnchors.map((anchor): LabelRequest => ({ id: `zone:${anchor.zoneId}`, x: anchor.x, y: anchor.y, text: anchor.name, align: "middle" })),
      ...landmarks.map((landmark): LabelRequest => ({ id: `mark:${landmark.id}`, x: landmark.x, y: landmark.y, text: landmark.label, align: "side" })),
    ];
    // The dots are drawn over the text, so a label must keep clear of every one, its own included.
    const avoid = landmarks.map((landmark) => ({ x: landmark.x, y: landmark.y, r: DOT_RADIUS / zoom }));
    const placed = placeLabels(requests, { fontSize, width: projection.width, height: projection.height, gap: LABEL_GAP / zoom + DOT_RADIUS / zoom, avoid });
    return new Map(placed.map((placement) => [placement.id, placement]));
  }, [labelAnchors, landmarks, fontSize, projection.width, projection.height, zoom]);

  function focusCell(cell: string) {
    elements.current.get(cell)?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    if (!activeCell || event.altKey || event.ctrlKey || event.metaKey) return;

    const direction = ARROWS[event.key];
    if (direction) {
      event.preventDefault();
      const next = neighbourInDirection(activeCell, direction, views);
      if (next) focusCell(next);
      return;
    }
    if (event.key === " " || event.key === "Enter") {
      // Space would scroll the page. A held key would toggle the cell on and off.
      event.preventDefault();
      if (!event.repeat) onToggle(activeCell);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onEscape();
    }
  }

  const ringedView = ringed ? views.find((view) => view.cell === ringed) : undefined;
  const captionView = views.find((view) => view.cell === (hovered ?? activeCell));

  return (
    <div className={styles.wrap}>
      <div ref={scrollRef} className={clsx(styles.scroll, zoom > 1 && styles.zoomed)}>
        <svg
          className={styles.svg}
          viewBox={`0 0 ${projection.width} ${projection.height}`}
          role="listbox"
          aria-label={label}
          aria-multiselectable="true"
          aria-describedby={describedBy}
          // Dynamic by nature: the box grows with the zoom.
          style={{ width: `${zoom * 100}%`, minWidth: `${MIN_PLOT_WIDTH * zoom}px` }}
          onKeyDown={handleKeyDown}
        >
          <defs>
            {Array.from({ length: TINT_COUNT }, (_, index) => (
              <pattern key={index} id={`${uid}-tint${index}`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="7" height="7" className={styles[`tint${index}`]} />
                <line x1="0" y1="0" x2="0" y2="7" className={styles.hatchLine} />
              </pattern>
            ))}
          </defs>

          <g>
            {views.map((view) => (
              <path
                key={view.cell}
                ref={(element) => {
                  if (element) elements.current.set(view.cell, element);
                  else elements.current.delete(view.cell);
                }}
                d={view.d}
                role="option"
                aria-selected={isInWorkingSet(view.state)}
                aria-disabled={canToggle(view.state) ? undefined : true}
                aria-label={view.name}
                tabIndex={view.cell === activeCell ? 0 : -1}
                className={clsx(styles.cell, cellClass(view.state))}
                fill={view.state === "other" && view.holderId !== null ? `url(#${uid}-tint${(tintByZone.get(view.holderId) ?? 0) % TINT_COUNT})` : undefined}
                onClick={() => onToggle(view.cell)}
                onFocus={(event) => {
                  setActive(view.cell);
                  // Only keyboard focus draws the ring: a click has already told the person where they are.
                  try {
                    setRinged(event.currentTarget.matches(":focus-visible") ? view.cell : null);
                  } catch {
                    setRinged(view.cell);
                  }
                }}
                onBlur={() => setRinged(null)}
                onMouseEnter={() => setHovered(view.cell)}
                onMouseLeave={() => setHovered(null)}
              />
            ))}
          </g>

          <g className={styles.decor} aria-hidden="true">
            {views.map((view) =>
              view.state === "added" ? (
                <path key={`add-${view.cell}`} d={view.d} className={styles.outlineAdded} />
              ) : view.state === "removed" ? (
                <path key={`rem-${view.cell}`} d={view.d} className={styles.outlineRemoved} />
              ) : null,
            )}
            {views.map((view) =>
              isInWorkingSet(view.state) ? (
                <path key={`chk-${view.cell}`} d={checkMarkPath(view.x, view.y, view.r)} className={styles.check} />
              ) : view.state === "removed" ? (
                <path key={`min-${view.cell}`} d={minusMarkPath(view.x, view.y, view.r)} className={styles.minus} />
              ) : null,
            )}
            {ringedView ? (
              <>
                <path d={ringedView.d} className={styles.ringOuter} />
                <path d={ringedView.d} className={styles.ringInner} />
              </>
            ) : null}

            {labelAnchors.map((anchor) => {
              const placement = placements.get(`zone:${anchor.zoneId}`);
              return placement ? (
                <text key={`zl-${anchor.zoneId}`} x={placement.x} y={placement.y} textAnchor={placement.anchor} fontSize={fontSize} strokeWidth={fontSize * 0.3} className={styles.zoneLabel}>
                  {anchor.name}
                </text>
              ) : null;
            })}

            {landmarks.map((landmark) => {
              const placement = placements.get(`mark:${landmark.id}`);
              return (
                <g key={`lm-${landmark.id}`}>
                  <circle cx={landmark.x} cy={landmark.y} r={DOT_RADIUS / zoom} className={styles.dot} />
                  {placement ? (
                    <text x={placement.x} y={placement.y} textAnchor={placement.anchor} fontSize={fontSize} strokeWidth={fontSize * 0.3} className={styles.landmarkLabel}>
                      {landmark.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* What the pointer or focus is on, in words. The cell's own name already reaches a screen reader. */}
      <p className={styles.caption} aria-hidden="true">
        {captionView ? captionView.caption : " "}
      </p>
    </div>
  );
}
