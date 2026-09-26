"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/feedback/EmptyState";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { StatusPill } from "@/components/admin/StatusPill";
import { getZoneCoverage, listZones, updateZone } from "@/lib/api/admin-zones";
import { apiErrorMessage } from "@/lib/api/errors";
import { isMockMode } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/AuthContext";
import { cellCountLabel, honestyBanner, zoneCreatedSentence } from "@/lib/fleet/zone-cell-copy";
import { closeZoneCopy, reopenZoneCopy, zoneCircleLine, zoneRules } from "@/lib/fleet/zone-copy";
import type { AdminZone, ZoneCoverage } from "@/lib/types/rider-fleet";
import { isForbiddenError } from "./fleet-errors";
import { NeedsLiveApi } from "./NeedsLiveApi";
import { ZoneCellEditor } from "./ZoneCellEditor";
import { ZoneCoveragePanel } from "./ZoneCoveragePanel";
import { ZoneForm } from "./ZoneForm";
import styles from "./ZonesClient.module.css";

type Mode = { kind: "list" } | { kind: "create" } | { kind: "edit"; id: string } | { kind: "cells"; id: string };

type ZonesAnswer = { token: number; zones: AdminZone[] } | { token: number; error: string; forbidden: boolean };

/** The coverage read is its own answer: the zone list is still worth showing when it fails, and it says so rather than showing zeros. */
type CoverageAnswer = { token: number; coverage: ZoneCoverage } | { token: number; failed: true };

/** Where focus goes once the view has re-rendered — the swap would otherwise drop it to `<body>`. */
type PendingFocus = { selector: string } | null;

const byName = (a: AdminZone, b: AdminZone) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });

/**
 * `/admin/zones` — the areas riders are assigned and offered work by.
 *
 * A zone is a named set of map cells (R7, `docs/RIDER-APP.md` §3a); the circle it
 * was created with is where the map opens and the starter set. The screen is a
 * list, a details form, the **cell editor** (`ZoneCellEditor`, "Edit cells") and
 * a coverage panel — what the zones leave out — with the rules of what a zone
 * does stated in plain text.
 *
 * **Whether cells or circles decide comes from the server** (`coverage.cellsDecide`,
 * the `RIDER_ZONES_H3` flag) and every sentence here that depends on it reads it
 * from there; until the coverage read answers, the copy says only what is true
 * either way. The banner above the list says which is in force, because painting
 * cells that change nothing yet is easy to mistake for a fault.
 *
 * **Closing a zone is an inline two-step whose sentence says what really
 * happens** (`closeZoneCopy`, read off `zones.service.ts` and
 * `dispatch.service.ts`): it is `isActive: false`, never a delete, riders keep
 * their home zone, only *new* deliveries stop being tagged with it, and its cells
 * are kept. Reopening is one press and says what it did.
 *
 * **A failed read is a Notice with Try again**, never "no zones yet" — an
 * empty list over zones we could not fetch would invite an admin to add a
 * duplicate of a zone that exists. A 403 is kept apart: that is "not your
 * section", not "try again".
 */
export function ZonesClient() {
  const { ready, role } = useAuth();
  const isAdmin = ready && role === "admin";
  const mock = isMockMode();

  const [reloadToken, setReloadToken] = useState(0);
  const [answer, setAnswer] = useState<ZonesAnswer | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "list" });
  const [outcome, setOutcome] = useState<string | null>(null);
  /** The zone whose "close it?" sentence is open. */
  const [closing, setClosing] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);

  const [coverageToken, setCoverageToken] = useState(0);
  const [coverageAnswer, setCoverageAnswer] = useState<CoverageAnswer | null>(null);

  const pendingFocus = useRef<PendingFocus>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // Coverage is read on its own: the zone list is still worth showing if it fails,
  // and it is read again after anything that changes it (a save, a create, a close).
  useEffect(() => {
    if (!isAdmin || mock) return;
    let ignore = false;
    getZoneCoverage()
      .then((coverage) => {
        if (!ignore) setCoverageAnswer({ token: coverageToken, coverage });
      })
      .catch(() => {
        // Said by the panel, with Try again — never shown as zeros.
        if (!ignore) setCoverageAnswer({ token: coverageToken, failed: true });
      });
    return () => {
      ignore = true;
    };
  }, [isAdmin, mock, coverageToken]);

  useEffect(() => {
    if (!isAdmin || mock) return;
    let ignore = false;
    listZones()
      .then((zones) => {
        if (!ignore) setAnswer({ token: reloadToken, zones });
      })
      .catch((error: unknown) => {
        if (ignore) return;
        setAnswer({
          token: reloadToken,
          error: apiErrorMessage(error, "We could not load the zones."),
          forbidden: isForbiddenError(error),
        });
      });
    return () => {
      ignore = true;
    };
  }, [isAdmin, mock, reloadToken]);

  // Once the view has re-rendered, put focus where the person was working.
  // Looked up in the DOM by attribute because `Button` does not take a ref.
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    rootRef.current?.querySelector<HTMLElement>(target.selector)?.focus();
  });

  const loading = isAdmin && !mock && answer?.token !== reloadToken;
  const zones = answer && "zones" in answer && answer.token === reloadToken ? [...answer.zones].sort(byName) : null;
  const loadFailure = answer && "error" in answer && answer.token === reloadToken ? answer : null;

  // While a fresh coverage read is on its way the last good one stays on screen; a failure is its own state.
  const coverage = coverageAnswer && "coverage" in coverageAnswer ? coverageAnswer.coverage : null;
  const coverageFailed = coverageAnswer !== null && "failed" in coverageAnswer;
  const cellsDecide = coverage ? coverage.cellsDecide : undefined;
  const refreshCoverage = () => setCoverageToken((n) => n + 1);

  /** A write's answer is the zone itself, so the list is updated from it rather than re-fetched. */
  function replaceZone(updated: AdminZone) {
    setAnswer((current) =>
      current && "zones" in current
        ? { ...current, zones: current.zones.map((zone) => (zone.id === updated.id ? updated : zone)) }
        : current,
    );
  }

  function openCreate() {
    setOutcome(null);
    setClosing(null);
    setMode({ kind: "create" });
  }

  function openEdit(id: string) {
    setOutcome(null);
    setClosing(null);
    setRowError(null);
    setMode({ kind: "edit", id });
  }

  function openCells(id: string) {
    setOutcome(null);
    setClosing(null);
    setRowError(null);
    setMode({ kind: "cells", id });
  }

  function backToList(focusSelector: string) {
    pendingFocus.current = { selector: focusSelector };
    setMode({ kind: "list" });
  }

  function askToClose(id: string) {
    setOutcome(null);
    setRowError(null);
    setClosing(id);
    pendingFocus.current = { selector: `[data-zone-confirm="${id}"]` };
  }

  function keepOpen(id: string) {
    setClosing(null);
    setRowError(null);
    pendingFocus.current = { selector: `[data-zone-trigger="${id}"]` };
  }

  async function handleClose(zone: AdminZone) {
    setBusyId(zone.id);
    setRowError(null);
    try {
      const updated = await updateZone(zone.id, { isActive: false });
      replaceZone(updated);
      refreshCoverage();
      setClosing(null);
      setOutcome(`${updated.name} is closed.`);
      pendingFocus.current = { selector: `[data-zone-trigger="${zone.id}"]` };
    } catch (error) {
      setRowError({ id: zone.id, message: apiErrorMessage(error, "The zone could not be closed. Try again.") });
    } finally {
      setBusyId(null);
    }
  }

  async function handleReopen(zone: AdminZone) {
    setBusyId(zone.id);
    setRowError(null);
    setOutcome(null);
    try {
      const updated = await updateZone(zone.id, { isActive: true });
      replaceZone(updated);
      refreshCoverage();
      setOutcome(reopenZoneCopy(updated.name, cellsDecide));
    } catch (error) {
      setRowError({ id: zone.id, message: apiErrorMessage(error, "The zone could not be reopened. Try again.") });
    } finally {
      setBusyId(null);
    }
  }

  const editing = (mode.kind === "edit" || mode.kind === "cells") && zones ? zones.find((zone) => zone.id === mode.id) : undefined;
  const banner = coverage ? honestyBanner(coverage.cellsDecide) : null;

  return (
    <div ref={rootRef}>
      <AdminPageHeader
        title="Zones"
        subtitle="The areas riders are assigned and offered work by."
        actions={
          mode.kind === "list" && zones ? (
            <Button size="sm" onClick={openCreate} data-zone-add>
              Add a zone
            </Button>
          ) : undefined
        }
      />

      {mock ? <NeedsLiveApi what="Zones" /> : null}

      {/* A persistent live region, so an outcome is announced as well as drawn. */}
      <div aria-live="polite">{outcome ? <Notice tone="success">{outcome}</Notice> : null}</div>

      {/* Which geometry decides who is offered work. The editor carries its own copy of this. */}
      {mode.kind !== "cells" && zones && banner ? <Notice tone={banner.tone}>{banner.text}</Notice> : null}

      {loadFailure ? (
        loadFailure.forbidden ? (
          <Notice tone="warning" title="Zones are not part of your access">
            {loadFailure.error}
          </Notice>
        ) : (
          <Notice
            tone="danger"
            title="The zones did not load"
            actions={
              <Button size="sm" variant="secondary" onClick={() => setReloadToken((n) => n + 1)}>
                Try again
              </Button>
            }
          >
            {loadFailure.error}
          </Notice>
        )
      ) : null}

      {loading ? <LoadingRows rows={3} /> : null}

      {mode.kind !== "list" && zones ? (
        (mode.kind === "edit" || mode.kind === "cells") && !editing ? (
          <Notice
            tone="warning"
            title="That zone is not in the list any more"
            actions={
              <Button size="sm" variant="secondary" onClick={() => backToList("[data-zone-add]")}>
                Back to zones
              </Button>
            }
          >
            It may have been renamed or removed since this page loaded.
          </Notice>
        ) : mode.kind === "cells" && editing ? (
          <ZoneCellEditor
            key={editing.id}
            zone={editing}
            zones={zones}
            coverage={coverage}
            coverageFailed={coverageFailed}
            onRetryCoverage={refreshCoverage}
            onBack={() => backToList(`[data-zone-cells="${editing.id}"]`)}
            onSaved={(saved) => {
              replaceZone(saved);
              refreshCoverage();
            }}
          />
        ) : (
          <ZoneForm
            key={editing?.id ?? "new"}
            zone={editing}
            cellsDecide={cellsDecide}
            onBack={() => backToList(editing ? `[data-zone-edit="${editing.id}"]` : "[data-zone-add]")}
            onSaved={(saved, created) => {
              if (created) {
                setAnswer((current) =>
                  current && "zones" in current ? { ...current, zones: [...current.zones, saved] } : current,
                );
                refreshCoverage();
                setOutcome(zoneCreatedSentence(saved.name, saved.cellCount));
                backToList(`[data-zone-cells="${saved.id}"]`);
              } else {
                replaceZone(saved);
              }
            }}
          />
        )
      ) : null}

      {mode.kind === "list" && zones ? (
        <>
          {zones.length === 0 ? (
            <EmptyState
              title="No zones yet."
              body="Until there is one, every delivery is untagged and no rider is ruled out by zone. Add a zone for each area riders will work."
            />
          ) : (
            <ul className={styles.list}>
              {zones.map((zone) => (
                <li key={zone.id}>
                  <Card className={styles.row}>
                    <div className={styles.rowMain}>
                      <p className={styles.name}>
                        {zone.name}
                        <StatusPill
                          status={zone.isActive ? "active" : "closed"}
                          label={zone.isActive ? "Open" : "Closed"}
                          tone={zone.isActive ? "success" : "neutral"}
                        />
                      </p>
                      <p className={styles.meta}>
                        {zone.city}
                        {cellCountLabel(zone.cellCount) ? ` · ${cellCountLabel(zone.cellCount)}` : ""}
                      </p>
                      <p className={styles.meta}>{zoneCircleLine(zone, cellsDecide)}</p>
                      {cellsDecide === true && zone.isActive && zone.cellCount === 0 ? (
                        <p className={styles.metaNote}>Nothing is tagged with this zone until it has cells.</p>
                      ) : null}

                      {rowError?.id === zone.id ? <p className={styles.rowError} role="alert">{rowError.message}</p> : null}

                      {closing === zone.id ? (
                        <div className={styles.confirm}>
                          <p className={styles.confirmText} tabIndex={-1} data-zone-confirm={zone.id}>
                            {closeZoneCopy(zone.name, cellsDecide)}
                          </p>
                          <div className={styles.actions}>
                            <Button size="sm" disabled={busyId === zone.id} onClick={() => handleClose(zone)}>
                              {busyId === zone.id ? "Closing…" : `Close ${zone.name}`}
                            </Button>
                            <Button size="sm" variant="secondary" disabled={busyId === zone.id} onClick={() => keepOpen(zone.id)}>
                              Keep it open
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    {closing !== zone.id ? (
                      <div className={styles.actions}>
                        <Button size="sm" variant="secondary" onClick={() => openCells(zone.id)} data-zone-cells={zone.id}>
                          Edit cells
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => openEdit(zone.id)} data-zone-edit={zone.id}>
                          Edit details
                        </Button>
                        {zone.isActive ? (
                          <Button size="sm" variant="secondary" onClick={() => askToClose(zone.id)} data-zone-trigger={zone.id}>
                            Close zone
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyId === zone.id}
                            onClick={() => handleReopen(zone)}
                            data-zone-trigger={zone.id}
                          >
                            {busyId === zone.id ? "Reopening…" : "Reopen zone"}
                          </Button>
                        )}
                      </div>
                    ) : null}
                  </Card>
                </li>
              ))}
            </ul>
          )}

          <Card className={styles.explainer}>
            <ZoneCoveragePanel coverage={coverage} failed={coverageFailed} onRetry={refreshCoverage} />
          </Card>

          <Card className={styles.explainer}>
            <h2 className={styles.explainerTitle}>How a zone is used</h2>
            <ul className={styles.rules}>
              {zoneRules(cellsDecide).map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </Card>
        </>
      ) : null}
    </div>
  );
}
