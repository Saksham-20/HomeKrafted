"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/feedback/EmptyState";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { SegmentedFilter } from "@/components/portal/SegmentedFilter";
import { Toolbar } from "@/components/portal/Toolbar";
import { useDebouncedSearch } from "@/components/portal/useDebouncedSearch";
import { SearchField } from "@/components/ui/SearchField";
import { AdminPageHeader } from "./AdminPageHeader";
import { StatusPill } from "./StatusPill";
import {
  getInterestSignups,
  INTEREST_TOPIC_LABEL,
  type InterestSignupList,
  type InterestTopic,
} from "@/lib/api";
import { formatDate } from "@/lib/format";
import styles from "./CorporateInquiriesClient.module.css";

type Filter = InterestTopic | "all";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "franchise", label: INTEREST_TOPIC_LABEL.franchise },
  { value: "app", label: INTEREST_TOPIC_LABEL.app },
  { value: "salt_magic", label: INTEREST_TOPIC_LABEL.salt_magic },
  { value: "home_services", label: INTEREST_TOPIC_LABEL.home_services },
];

/**
 * `/admin/waitlist` — the reader for `POST /interest-signups` (2026-11-29).
 * A public form whose rows nobody reads is the M20 corporate lesson; this is
 * that screen from the day the form ships. Newest first; a franchise row
 * carries its city and message, a waitlist row only a way to reach them.
 */
export function InterestSignupsClient() {
  const [filter, setFilter] = useState<Filter>("all");
  const [data, setData] = useState<InterestSignupList | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>(undefined);
  const { query, setQuery, debouncedQuery } = useDebouncedSearch();

  useEffect(() => {
    let cancelled = false;
    getInterestSignups(filter === "all" ? undefined : filter, debouncedQuery)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setError("Couldn't load the list. Refresh to try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filter, debouncedQuery]);

  const total = data ? Object.values(data.counts).reduce((sum, n) => sum + (n ?? 0), 0) : undefined;

  return (
    <div>
      <AdminPageHeader
        title="Waitlists & franchise"
        subtitle={
          total === undefined
            ? "People waiting to hear from us"
            : `${total} ${total === 1 ? "person" : "people"} waiting · ${data?.counts.franchise ?? 0} franchise enquiries`
        }
      />

      <Toolbar
        search={
          <SearchField
            placeholder="Search name, email, phone or city…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search waitlists"
          />
        }
      >
        <SegmentedFilter
          label="Filter by list"
          value={filter}
          onChange={(next) => {
            setLoading(true);
            setError(undefined);
            setFilter(next);
          }}
          options={FILTERS.map((f) => ({ ...f, count: f.value === "all" ? total : data?.counts[f.value] }))}
        />
      </Toolbar>

      {error && <Notice tone="danger">{error}</Notice>}

      {loading ? (
        <LoadingRows rows={5} />
      ) : error ? null : !data || data.items.length === 0 ? (
        debouncedQuery ? (
          <EmptyState
            title="Nobody matches that search."
            body="Search reads the name, email, phone and city. Try another list, or clear the search."
          />
        ) : (
          <EmptyState
            title={filter === "all" ? "Nobody yet." : `Nobody on ${INTEREST_TOPIC_LABEL[filter]} yet.`}
            body="A row lands here when somebody presses Notify me on the home page, /salt-magic, /home-services or the app section, or sends the form on /franchise."
          />
        )
      ) : (
        <div className={styles.list}>
          {data.items.map((row) => (
            <Card key={row.id} padding="none" className={styles.row}>
              <div className={styles.body}>
                <span className={styles.company}>{row.name || row.email || row.phone}</span>
                <span className={styles.meta}>
                  {[row.city, formatDate(row.createdAt)].filter(Boolean).join(" · ")}
                </span>
                <span className={styles.contact}>{[row.email, row.phone].filter(Boolean).join(" · ")}</span>
                {row.message && <span className={styles.meta}>{row.message}</span>}
              </div>
              <div className={styles.pills}>
                <StatusPill status={row.topic} label={INTEREST_TOPIC_LABEL[row.topic]} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
