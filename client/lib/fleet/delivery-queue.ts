import { listDeliveries, type ListDeliveriesParams } from "@/lib/api/admin-deliveries";
import type {
  AdminDeliveriesPage,
  AdminDeliverySummary,
  DeliveryGroup,
  DeliverySummaryCounts,
} from "@/lib/types/rider-fleet";

/**
 * The delivery queue's filters, and what each asks the server for.
 *
 * **One request per page, and the counts come with it** (round-2 contract
 * S-5). `GET /admin/deliveries?group=` answers a group in one paged request
 * and `summary` carries the four counts — so the round-1 machinery (one
 * request per status, merged and paged in the browser, a separate pair of
 * one-row reads for the "Needs a hand" count, a "newest 100" cap notice) is
 * gone, and with it the failure mode where a merged page disagreed with the
 * server's own total.
 *
 * **A group is not a status.** `needs_hand` is `unassigned`, `failed`, *and* a
 * job at the door whose delivery code has locked — the last is a fact about a
 * code's attempts that no status filter can express, which is why the server
 * owns the groups and the screen names them, never re-derives them.
 *
 * **The order inside a group is the server's.** Round 1 read "Needs a hand"
 * oldest-first because it sorted the merged rows itself; a server-paged group
 * arrives in the order the server chose, and a client re-sort of one page
 * would only reorder within it.
 */

export type DeliveryFilter = DeliveryGroup | "all";

export interface DeliveryFilterDef {
  value: DeliveryFilter;
  label: string;
  /** What `group=` is asked for. Absent = no group = every status. */
  group?: DeliveryGroup;
}

/** The default is the first: the one with work in it (the portal-kit rule). */
export const DELIVERY_FILTERS: readonly DeliveryFilterDef[] = [
  { value: "needs_hand", label: "Needs a hand", group: "needs_hand" },
  { value: "active", label: "Active", group: "active" },
  { value: "delivered", label: "Delivered", group: "delivered" },
  { value: "cancelled", label: "Cancelled", group: "cancelled" },
  { value: "all", label: "All" },
];

export const DEFAULT_DELIVERY_FILTER: DeliveryFilter = DELIVERY_FILTERS[0].value;

/** Rows on a page of the queue. */
export const QUEUE_PAGE_SIZE = 25;

export function deliveryFilterDef(filter: DeliveryFilter): DeliveryFilterDef {
  return DELIVERY_FILTERS.find((def) => def.value === filter) ?? DELIVERY_FILTERS[0];
}

/**
 * What `GET /admin/deliveries` is asked for. **Never a `status`**: a group
 * wins over it on the server, and "All" is the absence of both.
 */
export function deliveryQuery(filter: DeliveryFilter, page: number): ListDeliveriesParams {
  const def = deliveryFilterDef(filter);
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
  return { group: def.group, page: safePage, pageSize: QUEUE_PAGE_SIZE };
}

export interface DeliveryQueueResult {
  /** The rows of the requested page. */
  items: AdminDeliverySummary[];
  /** How many deliveries the server says match — not the length of `items`. */
  total: number;
  lastPage: number;
  /** The server's per-group counts, or `undefined` for a server older than round 2. */
  summary?: DeliverySummaryCounts;
}

function lastPageOf(count: number, pageSize: number): number {
  return Math.max(1, Math.ceil(count / pageSize));
}

type ListFn = (params: ListDeliveriesParams) => Promise<AdminDeliveriesPage>;

/** One page of the queue for a filter. `list` is injectable for tests; the screens use the real one. */
export async function loadDeliveryQueue(
  filter: DeliveryFilter,
  page: number,
  list: ListFn = listDeliveries,
): Promise<DeliveryQueueResult> {
  const answer = await list(deliveryQuery(filter, page));
  return {
    items: answer.items,
    total: answer.total,
    lastPage: lastPageOf(answer.total, QUEUE_PAGE_SIZE),
    summary: answer.summary,
  };
}

/**
 * The count for one filter, from the server's summary — `undefined` when
 * there is no summary or the filter has none. **"All" has no count of its
 * own**: the groups are the server's to define and need not partition the
 * statuses (a job at the door with a locked code may be in more than one, and
 * `returned` is in none of the four the screen names), so no sum of them is
 * the size of "All". It shows the page's own total while it is the one open.
 */
export function filterCount(summary: DeliverySummaryCounts | undefined, filter: DeliveryFilter): number | undefined {
  if (!summary) return undefined;
  switch (filter) {
    case "needs_hand":
      return summary.needsHand;
    case "active":
      return summary.active;
    case "delivered":
      return summary.delivered;
    case "cancelled":
      return summary.cancelled;
    case "all":
      return undefined;
  }
}

/**
 * The filter's options with counts. The active filter prints the total of the
 * page on screen (the freshest number there is), including "All", which has no
 * summary count; the rest print the server's.
 */
export function deliveryFilterOptions(
  summary: DeliverySummaryCounts | undefined,
  active: DeliveryFilter,
  activeTotal: number | undefined,
): Array<{ value: DeliveryFilter; label: string; count?: number }> {
  return DELIVERY_FILTERS.map((def) => {
    const count = def.value === active && activeTotal !== undefined ? activeTotal : filterCount(summary, def.value);
    return count === undefined ? { value: def.value, label: def.label } : { value: def.value, label: def.label, count };
  });
}
