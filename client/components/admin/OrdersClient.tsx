"use client";

import { useEffect, useState } from "react";
import { SearchField } from "@/components/ui/SearchField";
import { Select } from "@/components/portal/Field";
import { EmptyState } from "@/components/feedback/EmptyState";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { Pager } from "@/components/portal/Pager";
import { SegmentedFilter } from "@/components/portal/SegmentedFilter";
import { Toolbar } from "@/components/portal/Toolbar";
import { useDebouncedSearch } from "@/components/portal/useDebouncedSearch";
import { AdminPageHeader } from "./AdminPageHeader";
import { UnifiedOrderRow } from "./UnifiedOrderRow";
import { useAuth } from "@/lib/auth/AuthContext";
import { apiErrorMessage, getAllOrdersUnified, type AdminOrderSummary, type AdminOrderType } from "@/lib/api";
import type { OrderStatus } from "@/lib/types";
import styles from "./OrdersClient.module.css";

const TYPE_FILTERS: { value: AdminOrderType | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "marketplace", label: "Marketplace" },
  { value: "snack", label: "Snacks" },
];

/**
 * Live = still owed a delivery — every status except the terminal ones
 * per kind. Added 2026-09-16 for the ISB Mohali crochet pre-order push
 * (hand-delivered, no seller-account access for whoever's delivering),
 * but it's a general "what still needs attention" view, not scoped to
 * one campaign — same status set as `LIVE_*_STATUSES` in
 * `server/src/admin/orders.service.ts` and `lib/api/admin.ts`.
 *
 * One named status (2026-12-04) is a marketplace status — snack orders
 * have their own words for theirs, so picking one shows marketplace only
 * and the module switches to match. Labels match the row's `StatusPill`.
 */
type StatusFilter = "all" | "live" | OrderStatus;
const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "Any status" },
  { value: "live", label: "Live — still to deliver" },
  { value: "pending-payment", label: "Pending payment" },
  { value: "placed", label: "Placed" },
  { value: "confirmed", label: "Confirmed" },
  { value: "packed", label: "Packed" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
  { value: "returned", label: "Returned" },
];

/**
 * `/admin/orders` (M11a) — unified, unscoped visibility across the
 * order-shaped tables (marketplace `Order`, `SnackOrder`, legacy
 * `LaundryBooking`), filterable by module + a name/reference search.
 * Read-only here: refund/status-override controls live on the order's
 * own detail screen.
 */
export function OrdersClient() {
  const { ready, role } = useAuth();
  const [orders, setOrders] = useState<AdminOrderSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<AdminOrderType | "all">("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  // Typing a reference is a network call per keystroke unless it settles
  // first; a new term restarts at page one.
  const { query, setQuery, debouncedQuery } = useDebouncedSearch(() => setPage(1));
  const namedStatus = statusFilter !== "all" && statusFilter !== "live" ? statusFilter : undefined;

  useEffect(() => {
    if (!ready || role !== "admin") return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const result = await getAllOrdersUnified({
          type: typeFilter === "all" ? undefined : typeFilter,
          live: statusFilter === "live" ? true : undefined,
          status: namedStatus,
          q: debouncedQuery || undefined,
          page,
        });
        if (cancelled) return;
        setOrders(result.items);
        setTotal(result.total);
        setPageSize(result.pageSize);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(apiErrorMessage(err, "Couldn’t load orders. Try again."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, role, typeFilter, statusFilter, namedStatus, debouncedQuery, page]);

  const lastPage = pageSize > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  const initialLoad = !ready || (loading && orders.length === 0 && !error);

  return (
    <div>
      <AdminPageHeader
        title="Orders"
        subtitle={
          initialLoad
            ? undefined
            : typeFilter === "all" && statusFilter === "all" && !debouncedQuery
              ? `${total} order${total === 1 ? "" : "s"} across marketplace and snacks`
              : `${total} order${total === 1 ? "" : "s"} match these filters`
        }
      />

      <Toolbar
        search={
          <SearchField
            placeholder="Search by reference, customer or HomeKrafter…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search orders"
          />
        }
      >
        <Select
          dense
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(event) => {
            const next = event.target.value as StatusFilter;
            setStatusFilter(next);
            if (next !== "all" && next !== "live") setTypeFilter("marketplace");
            setPage(1);
          }}
        >
          {STATUS_FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </Select>
        <SegmentedFilter
          label="Filter by module"
          value={typeFilter}
          onChange={(next) => {
            setTypeFilter(next);
            // A marketplace status means nothing to a snack order.
            if (next !== "marketplace" && namedStatus) setStatusFilter("all");
            setPage(1);
          }}
          options={TYPE_FILTERS}
        />
      </Toolbar>

      {error ? (
        <Notice tone="danger">{error}</Notice>
      ) : initialLoad ? (
        <LoadingRows rows={6} />
      ) : orders.length === 0 ? (
        <EmptyState
          title="No orders match these filters."
          body="Try the other module, or clear the search. An order appears here the moment a buyer places it."
        />
      ) : (
        <>
          <div className={styles.list}>
            {orders.map((order) => (
              <UnifiedOrderRow key={order.id} order={order} />
            ))}
          </div>
          <Pager page={page} lastPage={lastPage} onChange={setPage} disabled={loading} />
        </>
      )}
    </div>
  );
}
