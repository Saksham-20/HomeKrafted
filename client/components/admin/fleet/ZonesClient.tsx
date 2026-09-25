"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/feedback/EmptyState";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { StatusPill } from "@/components/admin/StatusPill";
import { listZones, updateZone } from "@/lib/api/admin-zones";
import { apiErrorMessage } from "@/lib/api/errors";
import { isMockMode } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/AuthContext";
import { closeZoneSentence, reopenZoneSentence } from "@/lib/fleet/delivery-copy";
import { ZONE_REPLACEMENT_NOTE, ZONE_RULES } from "@/lib/fleet/zone-copy";
import type { AdminZone } from "@/lib/types/rider-fleet";
import { isForbiddenError } from "./fleet-errors";
import { NeedsLiveApi } from "./NeedsLiveApi";
import { ZoneForm } from "./ZoneForm";
import styles from "./ZonesClient.module.css";

type Mode = { kind: "list" } | { kind: "create" } | { kind: "edit"; id: string };

type ZonesAnswer = { token: number; zones: AdminZone[] } | { token: number; error: string; forbidden: boolean };

/** Where focus goes once the view has re-rendered — the swap would otherwise drop it to `<body>`. */
type PendingFocus = { selector: string } | null;

const byName = (a: AdminZone, b: AdminZone) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });

/**
 * `/admin/zones` — the circles riders are assigned and offered work by.
 *
 * **This is the stopgap.** A zone is a centre and a radius today; R7 replaces
 * the geometry with a set of map cells (`docs/RIDER-APP.md` §3a) and the named
 * zone stays the thing an admin staffs. So the screen is small and honest:
 * a list, one editor, and the rules of what a zone does stated in plain text.
 *
 * **Closing a zone is an inline two-step whose sentence says what really
 * happens** (`closeZoneSentence`, read off `zones.service.ts` and
 * `dispatch.service.ts`): it is `isActive: false`, never a delete, riders keep
 * their home zone, and only *new* deliveries stop being tagged with it.
 * Reopening is one press and says what it did.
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

  const pendingFocus = useRef<PendingFocus>(null);
  const rootRef = useRef<HTMLDivElement>(null);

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
      setOutcome(reopenZoneSentence(updated.name));
    } catch (error) {
      setRowError({ id: zone.id, message: apiErrorMessage(error, "The zone could not be reopened. Try again.") });
    } finally {
      setBusyId(null);
    }
  }

  const editing = mode.kind === "edit" && zones ? zones.find((zone) => zone.id === mode.id) : undefined;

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
        mode.kind === "edit" && !editing ? (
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
        ) : (
          <ZoneForm
            key={editing?.id ?? "new"}
            zone={editing}
            onBack={() => backToList(editing ? `[data-zone-edit="${editing.id}"]` : "[data-zone-add]")}
            onSaved={(saved, created) => {
              if (created) {
                setAnswer((current) =>
                  current && "zones" in current ? { ...current, zones: [...current.zones, saved] } : current,
                );
                setOutcome(`${saved.name} is created. Riders can choose it now.`);
                backToList(`[data-zone-edit="${saved.id}"]`);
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
                        {zone.city} · centre {zone.centerLat}, {zone.centerLng} · radius {zone.radiusKm} km
                      </p>

                      {rowError?.id === zone.id ? <p className={styles.rowError} role="alert">{rowError.message}</p> : null}

                      {closing === zone.id ? (
                        <div className={styles.confirm}>
                          <p className={styles.confirmText} tabIndex={-1} data-zone-confirm={zone.id}>
                            {closeZoneSentence(zone.name)}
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
                        <Button size="sm" variant="secondary" onClick={() => openEdit(zone.id)} data-zone-edit={zone.id}>
                          Edit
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
            <h2 className={styles.explainerTitle}>How a zone is used</h2>
            <ul className={styles.rules}>
              {ZONE_RULES.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
            <p className={styles.note}>{ZONE_REPLACEMENT_NOTE}</p>
          </Card>
        </>
      ) : null}
    </div>
  );
}
