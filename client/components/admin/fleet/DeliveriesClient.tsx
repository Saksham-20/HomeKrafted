"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/feedback/EmptyState";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { Pager } from "@/components/portal/Pager";
import { SegmentedFilter } from "@/components/portal/SegmentedFilter";
import { Toolbar } from "@/components/portal/Toolbar";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { StatusPill } from "@/components/admin/StatusPill";
import { apiErrorMessage } from "@/lib/api/errors";
import { isMockMode } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/AuthContext";
import { formatAge } from "@/lib/fleet/delivery-age";
import { formatRupees } from "@/lib/fleet/delivery-copy";
import { isOpenDeliveryStatus, NO_ZONE_COVERS_PICKUP } from "@/lib/fleet/zone-cell-copy";
import {
  DEFAULT_DELIVERY_FILTER,
  deliveryFilterOptions,
  loadDeliveryQueue,
  type DeliveryFilter,
  type DeliveryQueueResult,
} from "@/lib/fleet/delivery-queue";
import { deliveryStatusLabel, deliveryStatusTone, needsHandReason } from "@/lib/fleet/delivery-status";
import type { AdminDeliverySummary, DeliverySummaryCounts } from "@/lib/types/rider-fleet";
import { CreateDeliveryPanel } from "./CreateDeliveryPanel";
import { isForbiddenError } from "./fleet-errors";
import { NeedsLiveApi } from "./NeedsLiveApi";
import styles from "./DeliveriesClient.module.css";

/** What the queue last heard for one request, and the instant every row's age is measured from. */
type QueueAnswer =
  | { key: string; result: DeliveryQueueResult; at: number }
  | { key: string; error: string; forbidden: boolean };

/** What an empty filter says. Each is true of the state, not a placeholder. */
const EMPTY_COPY: Record<DeliveryFilter, { title: string; body: string }> = {
  needs_hand: {
    title: "Nothing needs a hand.",
    body: "No delivery is waiting for a rider or stuck at the door.",
  },
  active: {
    title: "Nothing is on the road.",
    body: "No delivery is offered to a rider or being carried right now.",
  },
  delivered: {
    title: "Nothing has been delivered yet.",
    body: "A delivery lands here once a rider has handed it over, or an operator has marked it delivered.",
  },
  cancelled: { title: "No cancelled deliveries.", body: "A delivery lands here when an operator cancels it." },
  all: { title: "No deliveries yet.", body: "Create one from an order with the form above." },
};

function rowMeta(row: AdminDeliverySummary, nowMs: number): string {
  const age = formatAge(row.createdAt, nowMs);
  return [
    row.orderNumber ? `Order ${row.orderNumber}` : undefined,
    row.riderName ? `Rider ${row.riderName}` : "No rider",
    age ? `created ${age} ago` : undefined,
    row.pay !== undefined ? `pays ${formatRupees(row.pay)}` : undefined,
    row.codAmount ? `${formatRupees(row.codAmount)} cash to collect` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * `/admin/deliveries` — the delivery queue.
 *
 * **The default filter is "Needs a hand"**: a delivery nobody holds, one that
 * failed at the door, or one at the door whose delivery code has locked.
 * Everything else is one press away.
 *
 * **One request per page, and every count on the filter is the server's.**
 * `GET /admin/deliveries?group=` pages a group on the server and its `summary`
 * carries the four counts (round-2 contract S-5) — the round-1 machinery that
 * read one request per status and merged them here is gone, and with it the
 * "newest 100" cap. The last summary received stays on screen while a page
 * loads so the chips do not blink; a server that sends none prints no numbers.
 * "All" has no count of its own (the groups are the server's to define), so it
 * shows the page's own total while it is the one open.
 *
 * **A row that needs a hand says so in words** — "Needs a hand: nobody holds it
 * yet" — beside an accent on its edge; the flag is the server's `needsHand`,
 * never re-derived here, and colour is never the only carrier.
 *
 * **A failed read is a Notice with Try again**, never the empty state:
 * "nothing needs a hand" over a queue we could not read is the one wrong
 * answer this screen must never give. A 403 is kept apart ("not your
 * section").
 *
 * **Every row's age is measured from one instant** — stamped when the answer
 * arrives, never read from the clock while rendering (the M12 rule).
 */
export function DeliveriesClient() {
  const { ready, role } = useAuth();
  const isAdmin = ready && role === "admin";
  const mock = isMockMode();

  const [filter, setFilter] = useState<DeliveryFilter>(DEFAULT_DELIVERY_FILTER);
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [answer, setAnswer] = useState<QueueAnswer | null>(null);
  // The server's per-group counts, last received — kept apart from the page so
  // the chips survive a filter change, and never written as zeros on a failure.
  const [summary, setSummary] = useState<DeliverySummaryCounts | undefined>(undefined);

  const key = `${filter}|${page}|${reloadToken}`;

  useEffect(() => {
    if (!isAdmin || mock) return;
    let ignore = false;
    loadDeliveryQueue(filter, page)
      .then((result) => {
        if (ignore) return;
        // A page past the end (the last row on it was just acted on
        // elsewhere): go to the new last page rather than show "nothing".
        if (page > result.lastPage) {
          setPage(result.lastPage);
          return;
        }
        if (result.summary) setSummary(result.summary);
        setAnswer({ key, result, at: Date.now() });
      })
      .catch((error: unknown) => {
        if (ignore) return;
        setAnswer({
          key,
          error: apiErrorMessage(error, "We could not load the delivery queue."),
          forbidden: isForbiddenError(error),
        });
      });
    return () => {
      ignore = true;
    };
  }, [isAdmin, mock, filter, page, reloadToken, key]);

  const loading = isAdmin && !mock && answer?.key !== key;
  const current = answer && answer.key === key ? answer : null;
  const result = current && "result" in current ? current.result : null;
  const failure = current && "error" in current ? current : null;

  const header = (
    <AdminPageHeader
      title="Rider deliveries"
      subtitle="Every job carried by Homekrafted's own riders. One nobody holds, one that failed at the door, or one whose delivery code has locked is waiting on you."
    />
  );

  if (mock) {
    return (
      <div>
        {header}
        <NeedsLiveApi what="Deliveries, riders and zones" />
      </div>
    );
  }

  return (
    <div>
      {header}

      <CreateDeliveryPanel onCreated={() => setReloadToken((n) => n + 1)} />

      <Toolbar end={result ? <span className={styles.count}>{result.total} {result.total === 1 ? "delivery" : "deliveries"}</span> : undefined}>
        <SegmentedFilter
          label="Filter deliveries"
          value={filter}
          onChange={(next) => {
            setFilter(next);
            setPage(1);
          }}
          options={deliveryFilterOptions(summary, filter, result?.total)}
        />
      </Toolbar>

      {failure ? (
        failure.forbidden ? (
          <Notice tone="warning" title="Deliveries are not part of your access">
            {failure.error}
          </Notice>
        ) : (
          <Notice
            tone="danger"
            title="The delivery queue did not load"
            actions={
              <Button size="sm" variant="secondary" onClick={() => setReloadToken((n) => n + 1)}>
                Try again
              </Button>
            }
          >
            {failure.error}
          </Notice>
        )
      ) : null}

      {loading ? <LoadingRows rows={4} /> : null}

      {result && result.items.length === 0 ? (
        <EmptyState title={EMPTY_COPY[filter].title} body={EMPTY_COPY[filter].body} />
      ) : null}

      {result && result.items.length > 0 && current && "at" in current ? (
        <>
          <ul className={styles.list}>
            {result.items.map((row) => (
              <li key={row.id}>
                <Card hoverable className={clsx(styles.row, row.needsHand && styles.rowNeeds)}>
                  <p className={styles.top}>
                    <Link href={`/admin/deliveries/${row.id}`} className={styles.job}>
                      {row.jobNumber}
                      <span className="hk-sr-only">, open this delivery</span>
                    </Link>
                    <StatusPill
                      status={row.status}
                      label={deliveryStatusLabel(row.status)}
                      tone={deliveryStatusTone(row.status)}
                    />
                    {row.zoneName ? (
                      <span className={styles.zone}>{row.zoneName}</span>
                    ) : (
                      <span className={isOpenDeliveryStatus(row.status) ? styles.noZone : styles.zone}>{NO_ZONE_COVERS_PICKUP}</span>
                    )}
                  </p>
                  <p className={styles.route}>
                    <span className="hk-sr-only">From </span>
                    {row.vendorName}
                    <span className={styles.arrow} aria-hidden="true">
                      →
                    </span>
                    <span className="hk-sr-only"> to </span>
                    {row.dropCity}
                  </p>
                  {row.needsHand ? (
                    <p className={styles.needs}>
                      <strong>Needs a hand:</strong> {needsHandReason(row)}
                    </p>
                  ) : null}
                  <p className={styles.meta}>{rowMeta(row, current.at)}</p>
                </Card>
              </li>
            ))}
          </ul>
          <Pager page={page} lastPage={result.lastPage} onChange={setPage} disabled={loading} />
        </>
      ) : null}
    </div>
  );
}
