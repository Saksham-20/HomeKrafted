import type { MaybeStamp, RiderQueueSummary, RiderStatus, RiderVehicleType } from "@/lib/types/rider-admin";

/**
 * The rider queue's vocabulary (R4) — what each status is called, which
 * view opens by default, and what the list asks the server for.
 *
 * Pure and clock-free, so the screen's rules (the default filter is the
 * one with work in it; the deletion view spans every status; **a search
 * spans every status too**; a count is the server's and never derived from a
 * page) are pinned by a spec instead of by somebody remembering.
 */

/** What a status is called on a pill and in a sentence. */
export const RIDER_STATUS_LABEL: Record<RiderStatus, string> = {
  applied: "Applying",
  under_review: "Waiting for review",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
  deactivated: "Deactivated",
};

export type RiderStatusTone = "neutral" | "gold" | "success" | "danger";

/**
 * `applied` and `deactivated` are neutral on purpose: nobody is waiting
 * on either, so neither earns colour. Gold is a fill here, never the
 * words — the pill draws its own text in the darkened gold token.
 */
export const RIDER_STATUS_TONE: Record<RiderStatus, RiderStatusTone> = {
  applied: "neutral",
  under_review: "gold",
  approved: "success",
  rejected: "danger",
  suspended: "danger",
  deactivated: "neutral",
};

export const VEHICLE_LABEL: Record<RiderVehicleType, string> = {
  bicycle: "Bicycle",
  // The schema's own comment: a sub-250W electric cycle, legally a bicycle.
  ev_bike: "Electric cycle",
  scooter: "Scooter",
  motorcycle: "Motorcycle",
};

/** A statusless vehicle is "we were not told", never a default. */
export function vehicleLabel(type: RiderVehicleType | undefined): string | undefined {
  return type ? VEHICLE_LABEL[type] : undefined;
}

/**
 * The queue is one control with one answer: a status, or the deletion
 * view. `"deletion"` is `deletionRequested=true` and deliberately carries
 * **no status** — a rider asking to be deleted is usually approved or
 * suspended, and a request filtered through the `under_review` default
 * would hide exactly the people it exists to find.
 */
export type RiderQueueView = RiderStatus | "deletion";

/** The one with work in it (the portal-kit rule). */
export const DEFAULT_QUEUE_VIEW: RiderQueueView = "under_review";

export const QUEUE_VIEWS: Array<{ value: RiderQueueView; label: string }> = [
  { value: "under_review", label: "Waiting" },
  { value: "approved", label: "Approved" },
  { value: "suspended", label: "Suspended" },
  { value: "applied", label: "Applying" },
  { value: "rejected", label: "Rejected" },
  { value: "deactivated", label: "Deactivated" },
  { value: "deletion", label: "Deletion requested" },
];

/** The bounds the server puts on `q` (round-2 contract S-2); outside them it answers 400. */
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 80;

/** How long typing settles before a search is made — one request per pause, not per keystroke. */
export const SEARCH_SETTLE_MS = 300;

/**
 * What to send as `q` for what somebody typed, or `undefined` for "do not
 * search". A single character is not a search (it would match half the list
 * and the server would refuse it anyway), so it is held back until there are
 * two; an over-long paste is cut to the server's cap rather than refused.
 * Whitespace around the words is not part of the search.
 */
export function searchTerm(typed: string): string | undefined {
  const trimmed = typed.trim();
  if (trimmed.length < SEARCH_MIN) return undefined;
  return trimmed.slice(0, SEARCH_MAX);
}

export interface RidersQuery {
  /** `all` is the server's spelling of "every status" (`RIDER_LIST_STATUSES`). */
  status?: RiderStatus | "all";
  deletionRequested?: true;
  q?: string;
  page: number;
}

/**
 * What `GET /admin/riders` is asked for, given the view and what was typed.
 *
 * **A search is not narrowed by the view.** The screen opens on Waiting, and
 * the server's own rule (`list-riders.query.dto.ts`) is that a search looks at
 * every status "so a support call never answers 'no such rider'": when
 * somebody types an approved rider's phone number, sending `status=under_review`
 * alongside it returned nothing and read as "Nobody in Waiting matches". So a
 * search sends `status=all` (spelled out, rather than relying on the server
 * dropping its default), and every row carries its own status pill. The
 * deletion view already spans every status and stays a deletion filter,
 * searched or not. Without a search the view narrows the browse as before.
 */
export function ridersQuery(view: RiderQueueView, page: number, typed = ""): RidersQuery {
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
  const q = searchTerm(typed);
  if (view === "deletion") {
    const base: RidersQuery = { deletionRequested: true, page: safePage };
    return q === undefined ? base : { ...base, q };
  }
  return q === undefined ? { status: view, page: safePage } : { status: "all", q, page: safePage };
}

/**
 * The count for one view, from the server's summary — `undefined` when the
 * server did not send one, which prints no number. **Never derived from a
 * page in hand** (the increment-a-denormalised-aggregate mistake).
 */
export function viewCount(summary: RiderQueueSummary | undefined, view: RiderQueueView): number | undefined {
  if (!summary) return undefined;
  return view === "deletion" ? summary.deletionRequested : summary[view];
}

/** The filter's options with the server's counts on them. */
export function queueViewOptions(
  summary: RiderQueueSummary | undefined,
): Array<{ value: RiderQueueView; label: string; count?: number }> {
  return QUEUE_VIEWS.map((view) => {
    const count = viewCount(summary, view.value);
    return count === undefined ? { ...view } : { ...view, count };
  });
}

/** Pages needed for `total` rows; never below 1 so an empty list still has a page 1. */
export function lastPage(total: number, pageSize: number): number {
  if (!Number.isFinite(total) || !Number.isFinite(pageSize) || pageSize <= 0) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

/**
 * `undefined`, `null` and `""` all mean "this never happened". The server's
 * mapper drops absent fields but the contract calls them "ISO or null", and
 * a screen that tested `!== undefined` would print a date for a `null`.
 */
export function hasStamp(value: MaybeStamp): value is string {
  return typeof value === "string" && value.length > 0;
}

/** The name to show for a row — a rider mid-application may have no name yet. */
export function riderDisplayName(rider: {
  fullName?: string;
  phone?: string;
  email?: string;
}): string {
  return rider.fullName?.trim() || rider.phone?.trim() || rider.email?.trim() || "Unnamed rider";
}

/**
 * The line beside the search box: how many riders, and — for a search — what
 * it covered. A search reaches every status (see `ridersQuery`), and the
 * selected chip does not say so, so the scope is stated where the count is.
 */
export function searchResultLine(total: number, view: RiderQueueView, search?: string): string {
  const riders = total === 1 ? "1 rider" : `${total} riders`;
  if (!search) return riders;
  const scope = view === "deletion" ? "among those who asked to close their account" : "in any status";
  return `${riders} ${total === 1 ? "matches" : "match"} “${search}” ${scope}`;
}

/**
 * Empty-state copy per view: says what is absent and why, and never blames a
 * filter the admin did not choose. With a `search` it says the search came up
 * empty across **every status** (the deletion view: across the deletion
 * requests) — so an empty result is a real "no rider by that name, phone or
 * id", not an instruction to go and try the other six views.
 */
export function emptyQueueCopy(view: RiderQueueView, search?: string): { title: string; body: string } {
  if (search && view === "deletion") {
    return {
      title: `Nobody with a deletion request matches “${search}”.`,
      body: "The search looks by name, phone number or the start of a rider's id, among riders who have asked to close their account. Pick another view to search everybody.",
    };
  }
  if (search) {
    return {
      title: `Nobody matches “${search}”.`,
      body: "The search looks by name, phone number or the start of a rider's id, and covers every status. Check the spelling, or try their phone number.",
    };
  }
  switch (view) {
    case "under_review":
      return {
        title: "No applications are waiting.",
        body: "A rider lands here the moment they submit their application from the app.",
      };
    case "approved":
      return {
        title: "No approved riders.",
        body: "Approve an application from Waiting and the rider appears here.",
      };
    case "suspended":
      return {
        title: "No suspended riders.",
        body: "A rider you suspend from their page appears here until you reinstate them.",
      };
    case "applied":
      return {
        title: "Nobody is mid-application.",
        body: "These riders have signed up and not submitted yet. Nothing is needed from you.",
      };
    case "rejected":
      return {
        title: "No rejected applications.",
        body: "An application you reject from Waiting appears here with the reason you gave.",
      };
    case "deactivated":
      return {
        title: "No deactivated riders.",
        body: "A rider you deactivate from their page appears here.",
      };
    case "deletion":
      return {
        title: "No deletion requests.",
        body: "A rider can ask for their account to be deleted from the app. Requests from every status appear here.",
      };
  }
}
