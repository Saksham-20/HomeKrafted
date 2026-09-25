"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/feedback/EmptyState";
import { Field, TextArea } from "@/components/portal/Field";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { Pager } from "@/components/portal/Pager";
import { SegmentedFilter } from "@/components/portal/SegmentedFilter";
import { Toolbar } from "@/components/portal/Toolbar";
import { AdminPageHeader } from "../AdminPageHeader";
import { StatusPill } from "../StatusPill";
import { ConfirmStep } from "./ConfirmStep";
import { useAuth } from "@/lib/auth/AuthContext";
import { acknowledgeAdminSos, listAdminSos, resolveAdminSos } from "@/lib/api/admin-sos";
import { apiErrorMessage } from "@/lib/api/errors";
import { ApiError, isMockMode } from "@/lib/api/http";
import { formatDateTime } from "@/lib/admin-riders/rider-facts";
import { lastPage, vehicleLabel } from "@/lib/admin-riders/riders-queue";
import {
  DEFAULT_SOS_FILTER,
  RESOLVE_NOTE_MAX,
  SOS_FILTERS,
  SOS_POLL_MS,
  SOS_STATUS_LABEL,
  SOS_STATUS_TONE,
  acknowledgedOutcome,
  announcementFor,
  checkResolveNote,
  coordinatesText,
  emptySosCopy,
  jobStatusLabel,
  mapsUrl,
  newOpenAlerts,
  resolveSentence,
  resolvedOutcome,
  segmentCount,
  shouldPollSos,
  sosPageToShow,
  telHref,
  timeAgo,
  tracksArrivals,
} from "@/lib/admin-riders/sos";
import type { AdminSos, AdminSosPage, SosFilter } from "@/lib/types/rider-admin";
import styles from "./SosAlertsClient.module.css";

/** How often the "12 min ago" labels are recomputed. The clock is read in a callback, never in render (React #418). */
const CLOCK_TICK_MS = 60_000;

/**
 * `/admin/sos` (R4) — rider safety alerts, open first.
 *
 * **This screen has to be trusted to be current**, so:
 * - the Open view refetches every 30 seconds while the tab is showing and
 *   the moment the window is focused again, and a *background* refresh that
 *   fails keeps the list on screen **and says it may be out of date** — a
 *   stale "No open alerts" is the one lie this page must not tell;
 * - an alert that arrives on a poll is announced in a polite live region;
 * - the counts on the segments come from the server's summary, which the
 *   filter does not change;
 * - the list is paged, 25 to a page, because the server sends no more: a
 *   screen that never asked for page 2 hid every alert past the newest 25,
 *   and made Acknowledged, Resolved and All unreadable beyond that. The poll
 *   refetches whichever page is showing so the list stays current, but only
 *   page 1 of Open announces arrivals (`tracksArrivals`), and a page that
 *   empties under the operator's hands falls back to the last real one
 *   (`sosPageToShow`) instead of reading "No open alerts";
 * - a failed first read is a Notice with Try again, never the empty state.
 *
 * The admin panel stays plain: this is a person in trouble, and the copy is
 * what it says.
 */
export function SosAlertsClient() {
  const { ready, role } = useAuth();
  const mock = isMockMode();

  const [filter, setFilter] = useState<SosFilter>(DEFAULT_SOS_FILTER);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminSosPage | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  // Two tokens on purpose: `reloadToken` is a person asking (Refresh, Try
  // again, after an action); `pollToken` is the timer. Both refetch; only
  // the second is silent.
  const [reloadToken, setReloadToken] = useState(0);
  const [pollToken, setPollToken] = useState(0);
  const [now, setNow] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [outcome, setOutcome] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | undefined>();
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null);

  /** Open alert ids from the previous Open read; `null` until there is a baseline to compare with. */
  const seenOpen = useRef<Set<string> | null>(null);
  const hasData = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  // Bumped by an action that removes the control it was pressed on. Focus
  // moves in an effect rather than in the handler, because the resolve step
  // restores focus to its own opener as it unmounts — the effect runs after
  // that, so the heading is what ends up focused.
  const [focusTick, setFocusTick] = useState(0);

  useEffect(() => {
    if (focusTick > 0) headingRef.current?.focus({ preventScroll: true });
  }, [focusTick]);

  useEffect(() => {
    if (mock || !ready || role !== "admin") return;
    const controller = new AbortController();
    let cancelled = false;
    listAdminSos({ status: filter, page, signal: controller.signal })
      .then((read) => {
        if (cancelled) return;
        // The page asked for has emptied away (the last alert on the last
        // page was just acknowledged or resolved). Go to the last page that
        // exists rather than show an empty state over a queue that is not.
        const target = sosPageToShow(page, read.total, read.pageSize);
        if (target !== page) {
          hasData.current = false;
          seenOpen.current = null;
          setData(null);
          setPage(target);
          return;
        }
        hasData.current = true;
        setData(read);
        setNow(Date.now());
        setLoadError(null);
        setRefreshError(null);
        setUnavailable(null);
        if (tracksArrivals(filter, page)) {
          const previous = seenOpen.current;
          // The first read is the baseline — announcing every alert already
          // on screen as "new" would be noise exactly when it matters.
          if (previous) {
            const arrived = newOpenAlerts(previous, read.items);
            if (arrived.length > 0) setAnnouncement(announcementFor(arrived));
          }
          seenOpen.current = new Set(read.items.filter((item) => item.status === "open").map((item) => item.id));
        } else {
          seenOpen.current = null;
        }
      })
      .catch((caught: unknown) => {
        if (cancelled || (caught instanceof Error && caught.name === "AbortError")) return;
        if (caught instanceof ApiError && caught.status === 403) {
          setUnavailable(caught.message);
          return;
        }
        const message = apiErrorMessage(caught, "Couldn't load the SOS alerts. Try again.");
        // With a list on screen a failed poll must not blank it — but it
        // must not pass as current either.
        if (hasData.current) setRefreshError(message);
        else setLoadError(message);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [mock, ready, role, filter, page, reloadToken, pollToken]);

  // Poll the Open view while the tab is showing, and refetch as the window
  // regains focus or becomes visible. A hidden tab costs nothing.
  useEffect(() => {
    if (mock || !ready || role !== "admin" || filter !== "open") return;
    const tick = () => {
      if (shouldPollSos(filter, document.visibilityState)) setPollToken((n) => n + 1);
    };
    const timer = window.setInterval(tick, SOS_POLL_MS);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [mock, ready, role, filter]);

  // Empty the live region once it has been read. A region that keeps the
  // last sentence never announces the next identical one ("New SOS alert
  // from Ravi Kumar" twice), because nothing changed.
  useEffect(() => {
    if (!announcement) return;
    const timer = window.setTimeout(() => setAnnouncement(""), 8_000);
    return () => window.clearTimeout(timer);
  }, [announcement]);

  // Keeps "12 min ago" honest between refreshes.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  function changeFilter(next: SosFilter) {
    setFilter(next);
    setPage(1);
    setData(null);
    hasData.current = false;
    seenOpen.current = null;
    setLoadError(null);
    setRefreshError(null);
    setUnavailable(null);
    setResolvingId(null);
    setActionError(null);
    setOutcome(null);
    setAnnouncement("");
  }

  /** The operator pressed Previous or Next: drop what belonged to the page being left and read the new one. */
  function changePage(next: number) {
    setPage(next);
    setData(null);
    hasData.current = false;
    seenOpen.current = null;
    setLoadError(null);
    setRefreshError(null);
    setUnavailable(null);
    setResolvingId(null);
    setActionError(null);
    setOutcome(null);
    setAnnouncement("");
    // The pager unmounts with the list it belongs to; the heading holds focus.
    setFocusTick((n) => n + 1);
  }

  function openResolve(alert: AdminSos) {
    setResolvingId(alert.id);
    setNote("");
    setNoteError(undefined);
    setActionError(null);
  }

  function closeResolve() {
    setResolvingId(null);
    setNote("");
    setNoteError(undefined);
    setActionError(null);
  }

  async function handleAcknowledge(alert: AdminSos) {
    if (busyId) return;
    setBusyId(alert.id);
    setActionError(null);
    setOutcome(null);
    try {
      await acknowledgeAdminSos(alert.id);
      setOutcome(acknowledgedOutcome(alert.rider.name));
      setReloadToken((n) => n + 1);
      // The card leaves the Open list when the refetch lands and takes its
      // button with it; the heading is always there to hold focus.
      setFocusTick((n) => n + 1);
    } catch (caught) {
      setActionError({
        id: alert.id,
        message: apiErrorMessage(caught, "Couldn't acknowledge that alert. Nothing changed — try again."),
      });
      // A 409 means somebody else moved it first: show the truth.
      if (caught instanceof ApiError && caught.status === 409) setReloadToken((n) => n + 1);
    } finally {
      setBusyId(null);
    }
  }

  async function handleResolve(alert: AdminSos) {
    if (busyId) return;
    const problem = checkResolveNote(note);
    if (problem) {
      setNoteError(problem);
      noteRef.current?.focus();
      return;
    }
    setBusyId(alert.id);
    setActionError(null);
    setOutcome(null);
    try {
      await resolveAdminSos(alert.id, note.trim());
      setOutcome(resolvedOutcome(alert.rider.name));
      closeResolve();
      setReloadToken((n) => n + 1);
      setFocusTick((n) => n + 1);
    } catch (caught) {
      setActionError({
        id: alert.id,
        message: apiErrorMessage(caught, "Couldn't resolve that alert. Nothing changed — try again."),
      });
      if (caught instanceof ApiError && caught.status === 409) setReloadToken((n) => n + 1);
    } finally {
      setBusyId(null);
    }
  }

  const copy = emptySosCopy(filter);
  const options = SOS_FILTERS.map((option) => ({
    ...option,
    count: segmentCount(data?.summary, option.value),
  }));

  return (
    <div>
      <AdminPageHeader
        title="SOS alerts"
        subtitle="A rider pressed SOS. Open alerts come first."
        actions={
          mock ? undefined : (
            <Button variant="secondary" size="sm" onClick={() => setReloadToken((n) => n + 1)}>
              Refresh
            </Button>
          )
        }
      />

      {/* Always in the DOM, so a screen reader is already listening when text arrives. */}
      <div className="hk-sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {mock ? (
        <Notice tone="info" title="This screen needs the live API">
          SOS alerts exist only on a real server, and this panel does not invent any — so there is nothing
          to show while the app runs against mock data.
        </Notice>
      ) : (
        <>
          <Toolbar
            end={
              filter === "open" ? <span>Refreshes every 30 seconds while this tab is open</span> : null
            }
          >
            <SegmentedFilter label="Filter alerts" value={filter} onChange={changeFilter} options={options} />
          </Toolbar>

          <h2 ref={headingRef} tabIndex={-1} className={styles.heading}>
            {SOS_FILTERS.find((option) => option.value === filter)?.label} alerts
          </h2>

          <div role="status" aria-live="polite">
            {outcome ? (
              <Notice tone="success" onDismiss={() => setOutcome(null)}>
                {outcome}
              </Notice>
            ) : null}
          </div>

          {refreshError ? (
            <Notice
              tone="warning"
              live
              title="This list may be out of date"
              actions={
                <Button variant="secondary" size="sm" onClick={() => setReloadToken((n) => n + 1)}>
                  Try again
                </Button>
              }
            >
              We couldn&rsquo;t refresh it, so a new alert could be missing. {refreshError}
            </Notice>
          ) : null}

          {unavailable ? (
            <Notice tone="warning" title="You can't open this section">
              {unavailable}
            </Notice>
          ) : loadError ? (
            <Notice
              tone="danger"
              actions={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setLoadError(null);
                    setReloadToken((n) => n + 1);
                  }}
                >
                  Try again
                </Button>
              }
            >
              {loadError}
            </Notice>
          ) : data === null ? (
            <LoadingRows rows={3} />
          ) : data.items.length === 0 ? (
            <EmptyState title={copy.title} body={copy.body} />
          ) : (
            <>
              <ul className={styles.list}>
                {data.items.map((alert) => (
                  <li key={alert.id}>
                    <AlertCard
                      alert={alert}
                      now={now}
                      busy={busyId === alert.id}
                      anyBusy={busyId !== null}
                      resolving={resolvingId === alert.id}
                      note={note}
                      noteRef={noteRef}
                      noteError={noteError}
                      error={actionError?.id === alert.id ? actionError.message : null}
                      onAcknowledge={() => handleAcknowledge(alert)}
                      onOpenResolve={() => openResolve(alert)}
                      onCloseResolve={closeResolve}
                      onNote={(text) => {
                        setNote(text);
                        if (noteError) setNoteError(undefined);
                      }}
                      onResolve={() => handleResolve(alert)}
                    />
                  </li>
                ))}
              </ul>
              <Pager
                page={data.page}
                lastPage={lastPage(data.total, data.pageSize)}
                onChange={changePage}
                disabled={busyId !== null}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

interface AlertCardProps {
  alert: AdminSos;
  now: number | null;
  busy: boolean;
  anyBusy: boolean;
  resolving: boolean;
  note: string;
  noteRef: RefObject<HTMLTextAreaElement | null>;
  noteError: string | undefined;
  error: string | null;
  onAcknowledge: () => void;
  onOpenResolve: () => void;
  onCloseResolve: () => void;
  onNote: (text: string) => void;
  onResolve: () => void;
}

function AlertCard({
  alert,
  now,
  busy,
  anyBusy,
  resolving,
  note,
  noteRef,
  noteError,
  error,
  onAcknowledge,
  onOpenResolve,
  onCloseResolve,
  onNote,
  onResolve,
}: AlertCardProps) {
  const { rider, job } = alert;
  const phoneHref = telHref(rider.phone);
  const maps = mapsUrl(alert.lat, alert.lng);
  const where = coordinatesText(alert.lat, alert.lng);
  const vehicle = vehicleLabel(rider.vehicleType ?? undefined);
  const titleId = `sos-${alert.id}-title`;
  const absolute = formatDateTime(alert.createdAt);
  const resolveRef = useRef<HTMLDivElement>(null);

  return (
    <Card padding="lg" className={clsx(styles.card, alert.status === "open" && styles.cardOpen)}>
      <article aria-labelledby={titleId} className={styles.article}>
        <header className={styles.head}>
          <h3 id={titleId} className={styles.rider}>
            <Link href={`/admin/riders/${rider.id}`} className={styles.riderLink}>
              {rider.name}
            </Link>
          </h3>
          <StatusPill
            status={alert.status}
            label={SOS_STATUS_LABEL[alert.status]}
            tone={SOS_STATUS_TONE[alert.status]}
          />
          <time dateTime={alert.createdAt} className={styles.when}>
            {now === null ? absolute : timeAgo(alert.createdAt, now)}
            <span className="hk-sr-only"> ({absolute})</span>
          </time>
        </header>

        <dl className={styles.facts}>
          <div>
            <dt>Phone</dt>
            <dd>
              {phoneHref ? (
                <a href={phoneHref} className={styles.tel}>
                  {rider.phone}
                </a>
              ) : (
                (rider.phone ?? "No phone number on file")
              )}
            </dd>
          </div>
          <div>
            <dt>Vehicle</dt>
            <dd>{vehicle ?? "Not given"}</dd>
          </div>
          <div>
            <dt>Zone</dt>
            <dd>{rider.zoneName ?? "Not in a zone"}</dd>
          </div>
          <div>
            <dt>Delivery</dt>
            <dd>
              {job
                ? `${job.orderRef ?? "No order reference"} · ${jobStatusLabel(job.status)}`
                : "None in progress"}
            </dd>
          </div>
          <div className={styles.wide}>
            <dt>Location</dt>
            <dd>
              {where && maps ? (
                <>
                  <span className={styles.coords}>{where}</span>
                  <a href={maps} target="_blank" rel="noopener noreferrer" className={styles.maps}>
                    Open in Maps
                    <ExternalLink size={14} strokeWidth={1.8} aria-hidden="true" />
                    <span className="hk-sr-only"> (opens in a new tab)</span>
                  </a>
                </>
              ) : (
                "Location not available"
              )}
            </dd>
          </div>
        </dl>

        {alert.acknowledgedAt || alert.resolvedAt || alert.note ? (
          <ul className={styles.history}>
            {alert.acknowledgedAt ? (
              <li>
                Acknowledged
                {alert.acknowledgedBy ? ` by ${alert.acknowledgedBy.name}` : ""} · {formatDateTime(alert.acknowledgedAt)}
              </li>
            ) : null}
            {alert.resolvedAt ? (
              <li>
                Resolved
                {alert.resolvedBy ? ` by ${alert.resolvedBy.name}` : ""} · {formatDateTime(alert.resolvedAt)}
              </li>
            ) : null}
            {alert.note ? <li className={styles.noteLine}>Note: “{alert.note}”</li> : null}
          </ul>
        ) : null}

        {resolving ? (
          <ConfirmStep
            label={`Resolve ${rider.name}'s alert`}
            sentence={resolveSentence(rider.name)}
            confirmLabel="Resolve alert"
            busyLabel="Resolving…"
            busy={busy}
            onConfirm={onResolve}
            onCancel={onCloseResolve}
            error={error}
            fallbackFocus={resolveRef}
          >
            <Field
              label="What happened, and what was done?"
              error={noteError}
              hint={`Required. Up to ${RESOLVE_NOTE_MAX} characters.`}
            >
              <TextArea ref={noteRef} rows={3} value={note} onChange={(event) => onNote(event.target.value)} />
            </Field>
          </ConfirmStep>
        ) : (
          <>
            {error ? <Notice tone="danger">{error}</Notice> : null}
            {alert.status !== "resolved" ? (
              <div ref={resolveRef} tabIndex={-1} className={styles.actions}>
                {alert.status === "open" ? (
                  <Button size="sm" disabled={anyBusy} onClick={onAcknowledge}>
                    {busy ? "Acknowledging…" : "Acknowledge"}
                  </Button>
                ) : null}
                <Button size="sm" variant="secondary" disabled={anyBusy} onClick={onOpenResolve}>
                  Resolve…
                </Button>
              </div>
            ) : null}
          </>
        )}
      </article>
    </Card>
  );
}
