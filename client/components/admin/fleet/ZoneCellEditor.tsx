"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Check, Minus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FormPage } from "@/components/portal/FormPage";
import { FormSection } from "@/components/portal/FormSection";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { SaveBar } from "@/components/portal/SaveBar";
import { getZoneGrid, setZoneCells } from "@/lib/api/admin-zones";
import { apiErrorMessage } from "@/lib/api/errors";
import { ApiError } from "@/lib/api/http";
import {
  CONFLICT_FOLLOW_UP,
  cellsSavedSentence,
  cellSummary,
  droppedCellsNote,
  heldByOtherNote,
  honestyBanner,
  leaveSentence,
  MAX_ZONE_CELLS,
  overCapAdvisory,
} from "@/lib/fleet/zone-cell-copy";
import {
  buildGeometry,
  buildViews,
  canToggle,
  cellsHeldBy,
  diffCells,
  holdersSummary,
  initialActiveCell,
  reconcileWorking,
  stateCounts,
  toggleCell,
  zoneLabelAnchors,
  zoneRefs,
  type ZoneRef,
} from "@/lib/fleet/zone-cells";
import { fitProjection, project } from "@/lib/fleet/zone-plot";
import { TRICITY_AREAS } from "@/lib/geo";
import { isDirty } from "@/lib/portal/dirty";
import type { AdminZone, ZoneCoverage, ZoneGridCell } from "@/lib/types/rider-fleet";
import { isForbiddenError } from "./fleet-errors";
import { TINT_COUNT, ZoneCellPlot, type PlotLandmark } from "./ZoneCellPlot";
import { ZoneCoveragePanel } from "./ZoneCoveragePanel";
import styles from "./ZoneCellEditor.module.css";

export interface ZoneCellEditorProps {
  zone: AdminZone;
  /** Every zone, so a cell's holder can be named and a closed holder called closed. */
  zones: readonly AdminZone[];
  /** `null` until the coverage read answers. */
  coverage: ZoneCoverage | null;
  coverageFailed: boolean;
  onRetryCoverage: () => void;
  onBack: () => void;
  /** A save landed: the zone as the server now reports it, with its new `cellCount`. */
  onSaved: (zone: AdminZone) => void;
}

interface Failure {
  message: string;
  forbidden: boolean;
}

const ZOOM_LEVELS = [1, 1.5, 2, 3] as const;

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/**
 * The cell editor for one zone — `/admin/zones`, "Edit cells".
 *
 * **What is held here.** `baseline` is the set the server holds for this zone
 * (read off the grid, never assumed), `working` is what the admin has painted,
 * and both are **sorted lists of distinct ids** so `isDirty` means "not the same
 * cells". A save sends `working` whole — the endpoint is a full replacement — and
 * the baseline is reset from it, then the grid is read again so the baseline is
 * the server's word and not ours.
 *
 * **Someone may have painted meanwhile, so a 409 is not the end of the work.** Its
 * sentence is rendered verbatim (it names the zones; that is the only thing
 * saying what to take out of which), the grid is read again, and the selection is
 * reconciled against it: cells another zone now holds are dropped and counted,
 * everything else stays (`reconcileWorking`).
 *
 * **Leaving is a two-step when there is unsaved work**, with the sentence before
 * the button — Escape from the map takes the same path — and never a
 * `window.confirm`.
 *
 * **A failed read is a Notice with Try again.** An empty plot over a grid we could
 * not fetch would read as "no cells anywhere", and an admin might paint a whole
 * zone into a map that was never there. And nothing here prints a cell id.
 */
export function ZoneCellEditor({ zone, zones, coverage, coverageFailed, onRetryCoverage, onBack, onSaved }: ZoneCellEditorProps) {
  const [grid, setGrid] = useState<ZoneGridCell[] | null>(null);
  const [baseline, setBaseline] = useState<string[]>([]);
  const [working, setWorking] = useState<string[]>([]);
  const [loadFailure, setLoadFailure] = useState<Failure | null>(null);
  /** `keep`: read again but hold on to what the admin has painted (after a save, or a 409). */
  const [reload, setReload] = useState({ token: 0, keep: false });

  const [zoomIndex, setZoomIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const [conflict, setConflict] = useState<string | null>(null);
  const [dropped, setDropped] = useState(0);
  const [heldNote, setHeldNote] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLParagraphElement>(null);
  /** The latest selection, for a read that lands later and has to reconcile against it. */
  const workingRef = useRef<string[]>([]);
  const hintId = useId();

  useEffect(() => {
    workingRef.current = working;
  }, [working]);

  useEffect(() => {
    let ignore = false;
    getZoneGrid()
      .then((answer) => {
        if (ignore) return;
        // A body that is not a list of cells is a failed read, not an empty map.
        if (!answer || !Array.isArray(answer.cells)) throw new Error("The grid was not a list of cells.");
        const cells = answer.cells;
        const mine = cellsHeldBy(cells, zone.id);
        setGrid(cells);
        setLoadFailure(null);
        setBaseline(mine);
        if (reload.keep) {
          const result = reconcileWorking(workingRef.current, cells, zone.id);
          setWorking(result.working);
          if (result.dropped > 0) setDropped(result.dropped);
        } else {
          setWorking(mine);
        }
      })
      .catch((error: unknown) => {
        if (ignore) return;
        setLoadFailure({ message: apiErrorMessage(error, "We could not load the map."), forbidden: isForbiddenError(error) });
      });
    return () => {
      ignore = true;
    };
  }, [zone.id, reload]);

  useEffect(() => {
    if (leaving) confirmRef.current?.focus();
  }, [leaving]);

  // Opening the editor replaces the list, and the button that was pressed goes with it —
  // put focus on the section (it is focusable for exactly this) so a screen reader hears where it is.
  useEffect(() => {
    rootRef.current?.querySelector<HTMLElement>("#zone-cells")?.focus();
  }, []);

  // ---- Derived ----------------------------------------------------------------

  const self = useMemo<ZoneRef>(() => ({ id: zone.id, name: zone.name, isActive: zone.isActive }), [zone.id, zone.name, zone.isActive]);
  const zonesById = useMemo(() => zoneRefs(zones), [zones]);
  const projection = useMemo(() => (grid ? fitProjection(grid.flatMap((cell) => cell.boundary)) : null), [grid]);
  const geometry = useMemo(() => (grid && projection ? buildGeometry(grid, TRICITY_AREAS, projection) : []), [grid, projection]);
  const workingSet = useMemo(() => new Set(working), [working]);
  const baselineSet = useMemo(() => new Set(baseline), [baseline]);
  const views = useMemo(
    () => buildViews(geometry, { zone: self, zonesById, working: workingSet, baseline: baselineSet }),
    [geometry, self, zonesById, workingSet, baselineSet],
  );
  const counts = useMemo(() => stateCounts(views), [views]);
  const holders = useMemo(() => (grid ? holdersSummary(grid, zonesById, zone.id) : []), [grid, zonesById, zone.id]);
  const tintByZone = useMemo(() => new Map(holders.map((holder, index) => [holder.zoneId, index % TINT_COUNT])), [holders]);
  const labelAnchors = useMemo(() => zoneLabelAnchors(geometry, zonesById, zone.id), [geometry, zonesById, zone.id]);

  const landmarks = useMemo<PlotLandmark[]>(() => {
    if (!projection) return [];
    return TRICITY_AREAS.map((area) => ({ id: area.id, label: area.label, ...project(area, projection) })).filter(
      (mark) => mark.x >= 0 && mark.x <= projection.width && mark.y >= 0 && mark.y <= projection.height,
    );
  }, [projection]);

  /** Where the map opens: the zone's own circle centre, which is what the circle is for now. */
  const opensAtPoint = useMemo(
    () => (projection ? project({ lat: zone.centerLat, lng: zone.centerLng }, projection) : { x: 0, y: 0 }),
    [projection, zone.centerLat, zone.centerLng],
  );
  const opensAt = useMemo(
    () => (projection ? { fx: clamp01(opensAtPoint.x / projection.width), fy: clamp01(opensAtPoint.y / projection.height) } : { fx: 0.5, fy: 0.5 }),
    [projection, opensAtPoint],
  );
  const initialCell = useMemo(() => initialActiveCell(geometry, baselineSet, opensAtPoint), [geometry, baselineSet, opensAtPoint]);

  const dirty = isDirty(baseline, working);

  const diff = diffCells(baseline, working);
  const zoom = ZOOM_LEVELS[zoomIndex];
  const banner = coverage ? honestyBanner(coverage.cellsDecide) : null;
  const loadingFirst = grid === null && loadFailure === null;

  // ---- Actions ----------------------------------------------------------------

  function handleToggle(cell: string) {
    const view = views.find((candidate) => candidate.cell === cell);
    if (!view) return;
    if (!canToggle(view.state)) {
      const holder = view.holderId ? zonesById.get(view.holderId) : undefined;
      setHeldNote(heldByOtherNote(holder?.name ?? "the zone that holds it"));
      return;
    }
    setHeldNote(null);
    // Editing again answers the "leave without saving?" step: the person is keeping the edits.
    setLeaving(false);
    setWorking((current) => toggleCell(current, cell));
    setSaved(false);
    setSaveError(undefined);
    setConflict(null);
    setDropped(0);
  }

  async function handleSave() {
    const sent = working;
    // Pressing Save answers the "leave without saving?" step: the person chose to keep the edits.
    setLeaving(false);
    setSaving(true);
    setSaved(false);
    setSaveError(undefined);
    setConflict(null);
    setHeldNote(null);
    try {
      const updated = await setZoneCells(zone.id, sent);
      setBaseline(sent);
      setDropped(0);
      setSaved(true);
      onSaved(updated);
      // The server's word is the baseline, and somebody else may have painted since the last read.
      setReload((current) => ({ token: current.token + 1, keep: true }));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        // The sentence names the zones that hold the cells — verbatim, in a Notice.
        setConflict(apiErrorMessage(error, "Some of those cells already belong to another zone."));
        setSaveError("Not saved. See the message above the map.");
        setReload((current) => ({ token: current.token + 1, keep: true }));
      } else {
        setSaveError(apiErrorMessage(error, "The cells could not be saved. Try again."));
      }
    } finally {
      setSaving(false);
    }
  }

  function handleDiscard() {
    setWorking(baseline);
    setSaveError(undefined);
    setConflict(null);
    setDropped(0);
    setHeldNote(null);
  }

  function askBack() {
    if (saving) return;
    if (!dirty) {
      onBack();
      return;
    }
    setLeaving(true);
  }

  function keepEditing() {
    setLeaving(false);
    rootRef.current?.querySelector<HTMLElement>('[role="option"][tabindex="0"]')?.focus();
  }

  function retryLoad() {
    setLoadFailure(null);
    // If a map is already on screen this is a refresh, and the painting on it is kept.
    setReload((current) => ({ token: current.token + 1, keep: grid !== null }));
  }

  // ---- Render -----------------------------------------------------------------

  return (
    <div ref={rootRef}>
      <FormPage>
        <FormSection
          id="zone-cells"
          title={`Cells for ${zone.name}`}
          description="Press a hexagon to add it to this zone or take it out. A cell belongs to at most one zone. Nothing changes until you save."
        >
          <div className={styles.body}>
            {banner ? <Notice tone={banner.tone}>{banner.text}</Notice> : null}

            {!zone.isActive ? (
              <Notice tone="info" title="This zone is closed">
                Its cells are kept, but they match nothing until it is reopened, and no other zone can take them while it holds them.
              </Notice>
            ) : null}

            {loadFailure ? (
              loadFailure.forbidden ? (
                <Notice tone="warning" title="Zones are not part of your access">
                  {loadFailure.message}
                </Notice>
              ) : (
                <Notice
                  tone="danger"
                  title={grid ? "The map could not refresh" : "The map did not load"}
                  actions={
                    <Button size="sm" variant="secondary" onClick={retryLoad}>
                      Try again
                    </Button>
                  }
                >
                  {grid ? `${loadFailure.message} What is on screen is what was last read.` : loadFailure.message}
                </Notice>
              )
            ) : null}

            {conflict ? (
              <Notice tone="danger" title="The cells were not saved">
                <p>{conflict}</p>
                <p>{CONFLICT_FOLLOW_UP}</p>
              </Notice>
            ) : null}

            {dropped > 0 ? (
              <Notice tone="warning" live>
                {droppedCellsNote(dropped)}
              </Notice>
            ) : null}

            {working.length > MAX_ZONE_CELLS ? <Notice tone="warning">{overCapAdvisory(working.length)}</Notice> : null}

            {saved && !dirty && !saveError ? (
              <Notice tone="success" live>
                {cellsSavedSentence(zone.name, baseline.length)}
              </Notice>
            ) : null}

            {leaving && dirty ? (
              <div className={styles.confirm}>
                <p ref={confirmRef} tabIndex={-1} className={styles.confirmText}>
                  {leaveSentence(diff.added.length, diff.removed.length)}
                </p>
                <div className={styles.confirmActions}>
                  <Button size="sm" onClick={onBack}>
                    Discard changes and go back
                  </Button>
                  <Button size="sm" variant="secondary" onClick={keepEditing}>
                    Keep editing
                  </Button>
                </div>
              </div>
            ) : null}

            {loadingFirst ? <LoadingRows rows={4} /> : null}

            {grid && projection ? (
              <div className={styles.layoutWrap}>
                <div className={styles.layout}>
                  <div className={styles.mapColumn}>
                    <div className={styles.toolbar}>
                      {/* The count is announced as it changes: "14 cells · +3 −1 unsaved". */}
                      <p className={styles.summary} role="status" aria-atomic="true">
                        {cellSummary(working.length, diff.added.length, diff.removed.length)}
                      </p>
                      <div className={styles.zoom} role="group" aria-label="Map zoom">
                        <Button size="sm" variant="secondary" onClick={() => setZoomIndex((index) => Math.max(0, index - 1))} disabled={zoomIndex === 0}>
                          Zoom out
                        </Button>
                        <span className={styles.zoomLevel}>{Math.round(zoom * 100)}%</span>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setZoomIndex((index) => Math.min(ZOOM_LEVELS.length - 1, index + 1))}
                          disabled={zoomIndex === ZOOM_LEVELS.length - 1}
                        >
                          Zoom in
                        </Button>
                      </div>
                    </div>

                    <p id={hintId} className={styles.hint}>
                      Use the arrow keys to move between hexagons, Space or Enter to add or remove one, and Escape to go back to the zones.
                    </p>

                    {heldNote ? (
                      <p className={styles.heldNote} role="status">
                        {heldNote}
                      </p>
                    ) : null}

                    <ZoneCellPlot
                      views={views}
                      projection={projection}
                      landmarks={landmarks}
                      labelAnchors={labelAnchors}
                      tintByZone={tintByZone}
                      zoom={zoom}
                      opensAt={opensAt}
                      initialCell={initialCell}
                      label={`Cells for ${zone.name}`}
                      describedBy={hintId}
                      onToggle={handleToggle}
                      onEscape={askBack}
                    />
                  </div>

                  <aside className={styles.side} aria-label="Key and coverage">
                    <section aria-labelledby="zone-key-title">
                      <h2 id="zone-key-title" className={styles.sideTitle}>
                        Key
                      </h2>
                      <ul className={styles.keyList}>
                        <li className={styles.keyRow}>
                          <span className={clsx(styles.swatch, styles.swatchMine)} aria-hidden="true">
                            <Check size={12} strokeWidth={3} />
                          </span>
                          In {zone.name}
                          <span className={styles.count}>{counts.mine}</span>
                        </li>
                        <li className={styles.keyRow}>
                          <span className={clsx(styles.swatch, styles.swatchAdded)} aria-hidden="true">
                            <Check size={12} strokeWidth={3} />
                          </span>
                          Added, not saved
                          <span className={styles.count}>{counts.added}</span>
                        </li>
                        <li className={styles.keyRow}>
                          <span className={clsx(styles.swatch, styles.swatchRemoved)} aria-hidden="true">
                            <Minus size={12} strokeWidth={3} />
                          </span>
                          Removed, not saved
                          <span className={styles.count}>{counts.removed}</span>
                        </li>
                        <li className={styles.keyRow}>
                          <span className={styles.swatch} aria-hidden="true" />
                          In no zone
                          <span className={styles.count}>{counts.free}</span>
                        </li>
                        <li>
                          <span className={styles.keyRow}>
                            <span className={clsx(styles.swatch, styles.swatchOther, styles.swatchTint0)} aria-hidden="true" />
                            Held by another zone
                            <span className={styles.count}>{counts.other}</span>
                          </span>
                          {holders.length > 0 ? (
                            <ul className={styles.holderList}>
                              {holders.map((holder) => (
                                <li key={holder.zoneId} className={styles.keyRow}>
                                  <span
                                    className={clsx(styles.swatch, styles.swatchOther, styles[`swatchTint${(tintByZone.get(holder.zoneId) ?? 0) % TINT_COUNT}`])}
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {holder.name}
                                    {holder.isActive ? null : <span className={styles.closedTag}> (closed)</span>}
                                  </span>
                                  <span className={styles.count}>{holder.count}</span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </li>
                      </ul>
                    </section>

                    <ZoneCoveragePanel coverage={coverage} failed={coverageFailed} onRetry={onRetryCoverage} />
                  </aside>
                </div>
              </div>
            ) : null}
          </div>
        </FormSection>

        <SaveBar
          dirty={dirty}
          saving={saving}
          saved={saved}
          error={saveError}
          onSave={handleSave}
          onDiscard={handleDiscard}
          saveLabel="Save cells"
          savingLabel="Saving…"
        >
          <Button variant="secondary" size="sm" onClick={askBack} disabled={saving}>
            Back to zones
          </Button>
        </SaveBar>
      </FormPage>
    </div>
  );
}
