"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/feedback/EmptyState";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { Pager } from "@/components/portal/Pager";
import { SegmentedFilter } from "@/components/portal/SegmentedFilter";
import { Toolbar } from "@/components/portal/Toolbar";
import { useDebouncedSearch } from "@/components/portal/useDebouncedSearch";
import { Select } from "@/components/portal/Field";
import { SearchField } from "@/components/ui/SearchField";
import { AdminPageHeader } from "./AdminPageHeader";
import { CatalogTabs } from "./CatalogTabs";
import { AdminReviewRow } from "./AdminReviewRow";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  apiErrorMessage,
  getAllReviewsAdmin,
  moderateReview,
  type AdminReviewSummary,
} from "@/lib/api";
import styles from "./CatalogClient.module.css";

type Filter = "all" | "flagged" | "hidden";

/** `/admin/catalog/reviews` (M11b) — every `Review` (product + vendor), flagged/hidden/rating filters and a search, all run by the server (2026-12-04 — they used to narrow the loaded page of 50, so a flagged review on page 3 was invisible under "Flagged"), hide/unhide action. Hiding here filters the review out of `getProductReviews`/`getVendorReviews` going forward (see `Review.hidden`'s doc comment for the client/server caveat). */
export function CatalogReviewsClient() {
  const { ready, role } = useAuth();
  const [reviews, setReviews] = useState<AdminReviewSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [rating, setRating] = useState<number | undefined>(undefined);
  const [summary, setSummary] = useState({ flagged: 0, hidden: 0 });
  const { query, setQuery, debouncedQuery } = useDebouncedSearch(() => setPage(1));
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!ready || role !== "admin") return;
    let cancelled = false;
    (async () => {
      try {
        const result = await getAllReviewsAdmin({
          page,
          status: filter === "all" ? undefined : filter,
          q: debouncedQuery || undefined,
          rating,
        });
        if (cancelled) return;
        setReviews(result.items);
        setTotal(result.total);
        setPageSize(result.pageSize);
        setSummary(result.summary);
        setLoadError(null);
      } catch (caught) {
        if (cancelled) return;
        setLoadError(apiErrorMessage(caught, "Couldn't load reviews. Try again."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, role, page, filter, rating, debouncedQuery, reloadToken]);

  async function handleToggleHidden(reviewId: string, hidden: boolean) {
    setError(null);
    try {
      const updated = await moderateReview(reviewId, hidden);
      if (!updated) return;
      setReviews((current) => current.map((r) => (r.id === reviewId ? { ...r, hidden } : r)));
      // The hidden count is the whole table's — re-read it rather than
      // add one here and drift when two moderators work at once.
      setReloadToken((n) => n + 1);
    } catch (err) {
      // Hiding a review also recomputes the vendor's rating aggregates
      // (M15). A failure that says nothing leaves a moderator believing a
      // review is gone from the storefront when it is still there.
      setError(apiErrorMessage(err, "Couldn't moderate that review. Try again."));
    }
  }

  const narrowed = filter !== "all" || rating !== undefined || Boolean(debouncedQuery);
  const lastPage = Math.max(1, Math.ceil(total / pageSize));

  if (loadError) {
    return (
      <div>
        <AdminPageHeader title="Reviews" />
        <CatalogTabs active="reviews" />
        <Notice
          tone="danger"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setLoading(true);
                setLoadError(null);
                setReloadToken((n) => n + 1);
              }}
            >
              Retry
            </Button>
          }
        >
          {loadError}
        </Notice>
      </div>
    );
  }

  if (!ready || loading) {
    return (
      <div>
        <AdminPageHeader title="Reviews" />
        <CatalogTabs active="reviews" />
        <LoadingRows rows={5} />
      </div>
    );
  }

  return (
    <div>
      <AdminPageHeader
        title="Reviews"
        subtitle={`${total} review${total === 1 ? "" : "s"}${narrowed ? " match these filters" : ""}${
          summary.flagged > 0 ? ` · ${summary.flagged} flagged` : ""
        }`}
      />
      <CatalogTabs active="reviews" />
      {error && <Notice tone="danger">{error}</Notice>}

      <Toolbar
        search={
          <SearchField
            placeholder="Search reviewer, title or text…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search reviews"
          />
        }
      >
        <SegmentedFilter
          label="Filter reviews"
          value={filter}
          onChange={(next) => {
            setFilter(next);
            setPage(1);
          }}
          options={[
            { value: "all", label: "All" },
            { value: "flagged", label: "Flagged", count: summary.flagged },
            { value: "hidden", label: "Hidden", count: summary.hidden },
          ]}
        />
        <Select
          dense
          aria-label="Filter by rating"
          value={rating === undefined ? "all" : String(rating)}
          onChange={(event) => {
            setRating(event.target.value === "all" ? undefined : Number(event.target.value));
            setPage(1);
          }}
        >
          <option value="all">Any rating</option>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>
              {n} star{n === 1 ? "" : "s"}
            </option>
          ))}
        </Select>
      </Toolbar>

      {reviews.length === 0 ? (
        <EmptyState
          title={narrowed ? "No reviews match these filters." : "No reviews yet."}
          body={
            narrowed
              ? "Try another filter or rating, or clear the search."
              : "A review appears here once a buyer writes one against a delivered order."
          }
        />
      ) : (
        <div className={styles.list}>
          {reviews.map((review) => (
            <AdminReviewRow key={review.id} review={review} onToggleHidden={handleToggleHidden} />
          ))}
        </div>
      )}

      <Pager page={page} lastPage={lastPage} onChange={setPage} />
    </div>
  );
}
