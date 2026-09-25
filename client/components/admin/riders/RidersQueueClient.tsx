"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SearchField } from "@/components/ui/SearchField";
import { EmptyState } from "@/components/feedback/EmptyState";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { Pager } from "@/components/portal/Pager";
import { SegmentedFilter } from "@/components/portal/SegmentedFilter";
import { Toolbar } from "@/components/portal/Toolbar";
import { AdminPageHeader } from "../AdminPageHeader";
import { GigRegistryExport } from "./GigRegistryExport";
import { RiderStatusPill } from "./RiderStatusPill";
import { useAuth } from "@/lib/auth/AuthContext";
import { listAdminRiders } from "@/lib/api/admin-riders";
import { apiErrorMessage } from "@/lib/api/errors";
import { ApiError, isMockMode } from "@/lib/api/http";
import { formatDate } from "@/lib/format";
import {
  DEFAULT_QUEUE_VIEW,
  SEARCH_MAX,
  SEARCH_MIN,
  SEARCH_SETTLE_MS,
  emptyQueueCopy,
  hasStamp,
  lastPage,
  queueViewOptions,
  ridersQuery,
  riderDisplayName,
  searchResultLine,
  searchTerm,
  vehicleLabel,
  type RiderQueueView,
} from "@/lib/admin-riders/riders-queue";
import type { AdminRiderPage, AdminRiderSummary, RiderQueueSummary } from "@/lib/types/rider-admin";
import styles from "./RidersQueueClient.module.css";

/** The dates a row prints, in the order an operator asks about them. */
function rowDates(rider: AdminRiderSummary): string {
  const parts: string[] = [];
  if (rider.submittedAt) parts.push(`Submitted ${formatDate(rider.submittedAt)}`);
  else parts.push(`Signed up ${formatDate(rider.createdAt)}, not submitted`);
  if (rider.approvedAt) parts.push(`Approved ${formatDate(rider.approvedAt)}`);
  if (hasStamp(rider.exitedAt)) parts.push(`Left ${formatDate(rider.exitedAt)}`);
  return parts.join(" · ");
}

/**
 * `/admin/riders` (R4) — the rider review queue.
 *
 * **Opens on Waiting**, the one with work in it. **Every count on the filter
 * is the server's** (`summary`, counted from rows and unaffected by the
 * filter or the search): a count worked out from the page in hand is the
 * "increment a denormalised aggregate" mistake, and it reads "0 waiting" the
 * moment somebody filters. The last summary received stays on screen while a
 * page loads, so the chips do not blink; if the server sends none the chips
 * print no number. `total` is the size of the view or search in front of you
 * and is shown as that.
 *
 * **Search** (`q`, name, phone or the start of an id) is debounced and held
 * back until there are two characters — the server refuses fewer — and it
 * **spans every status** (`ridersQuery` sends `status=all`): the screen opens
 * on Waiting, and a search that stayed inside it answered "Nobody in Waiting"
 * for an approved rider a support call was about. The result line says
 * "in any status", each row carries its own status pill, and an empty result
 * is a real "no such rider". In the deletion view a search stays among the
 * deletion requests, and says so.
 *
 * "Deletion requested" is a view of its own that spans every status and
 * **sends no status**: the riders who ask are usually approved, and a status
 * (or the server's `under_review` default) would hide exactly the people it
 * exists to find.
 */
export function RidersQueueClient() {
  const { ready, role } = useAuth();
  const mock = isMockMode();
  const [view, setView] = useState<RiderQueueView>(DEFAULT_QUEUE_VIEW);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminRiderPage | null>(null);
  // The server's per-status counts, last received. Kept apart from `data` so
  // they survive a view change instead of vanishing while the next page loads.
  const [summary, setSummary] = useState<RiderQueueSummary | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  // What is in the box, and what the request is actually made with.
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState<string | undefined>(undefined);

  useEffect(() => {
    const next = searchTerm(typed);
    if (next === q) return;
    const timer = window.setTimeout(() => {
      setQ(next);
      // A new search starts at page one, and the old rows do not stand in for it.
      setPage(1);
      setData(null);
      setLoadError(null);
      setUnavailable(null);
    }, SEARCH_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [typed, q]);

  useEffect(() => {
    if (mock || !ready || role !== "admin") return;
    const controller = new AbortController();
    let cancelled = false;
    listAdminRiders({ ...ridersQuery(view, page, q ?? ""), signal: controller.signal })
      .then((next) => {
        if (cancelled) return;
        setData(next);
        if (next.summary) setSummary(next.summary);
        setLoadError(null);
        setUnavailable(null);
      })
      .catch((caught: unknown) => {
        if (cancelled || (caught instanceof Error && caught.name === "AbortError")) return;
        // A 403 is "not your section"; anything else is "we could not tell" —
        // and neither is an empty queue.
        if (caught instanceof ApiError && caught.status === 403) {
          setUnavailable(caught.message);
          return;
        }
        setLoadError(apiErrorMessage(caught, "Couldn't load the rider queue. Try again."));
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [mock, ready, role, view, page, q, reloadToken]);

  const copy = emptyQueueCopy(view, q);
  const resultLine = data && !unavailable && !loadError ? searchResultLine(data.total, view, q) : "";

  return (
    <div>
      <AdminPageHeader
        title="Riders"
        subtitle="Applications waiting for a decision come first. Open a rider to review their documents and decide, or search by name, phone or id."
      />

      {mock ? (
        <Notice tone="info" title="This screen needs the live API">
          Riders exist only on a real server, and this panel does not invent any — so there is nothing to
          show while the app runs against mock data.
        </Notice>
      ) : (
        <>
          <Toolbar
            search={
              <SearchField
                placeholder="Search by name, phone or id…"
                value={typed}
                maxLength={SEARCH_MAX}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setTyped(event.target.value)}
                aria-label="Search riders by name, phone or id"
              />
            }
            // Always in the DOM, so a screen reader is already listening when the count arrives.
            end={
              <span role="status" aria-live="polite">
                {resultLine}
              </span>
            }
          >
            <SegmentedFilter
              label="Filter riders"
              value={view}
              onChange={(next) => {
                setView(next);
                setPage(1);
                setData(null);
                setLoadError(null);
                setUnavailable(null);
              }}
              options={queueViewOptions(summary)}
            />
          </Toolbar>
          {typed.trim().length > 0 && typed.trim().length < SEARCH_MIN ? (
            <p className={styles.searchHint}>Type at least {SEARCH_MIN} characters to search.</p>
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
                    setData(null);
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
            <LoadingRows rows={4} />
          ) : data.items.length === 0 ? (
            <EmptyState title={copy.title} body={copy.body} />
          ) : (
            <>
              <ul className={styles.list}>
                {data.items.map((rider) => {
                  const name = riderDisplayName(rider);
                  const asked = hasStamp(rider.deletionRequestedAt);
                  const vehicle = vehicleLabel(rider.vehicleType);
                  return (
                    <li key={rider.id}>
                      <Card className={styles.row}>
                        <div className={styles.main}>
                          <p className={styles.name}>
                            <Link href={`/admin/riders/${rider.id}`} className={styles.link}>
                              {name}
                            </Link>
                            <RiderStatusPill status={rider.status} />
                            {asked ? <span className={styles.deletion}>Deletion requested</span> : null}
                          </p>
                          <p className={styles.meta}>
                            {[rider.phone, vehicle, rider.zoneName].filter(Boolean).join(" · ") ||
                              "No contact, vehicle or zone yet"}
                          </p>
                          <p className={styles.meta}>{rowDates(rider)}</p>
                        </div>
                      </Card>
                    </li>
                  );
                })}
              </ul>
              <Pager
                page={data.page}
                lastPage={lastPage(data.total, data.pageSize)}
                onChange={(next) => {
                  setPage(next);
                  setData(null);
                }}
              />
            </>
          )}

          <GigRegistryExport />
        </>
      )}
    </div>
  );
}
