import type { AdminSos, AdminSosSummary, SosFilter, SosStatus } from "@/lib/types/rider-admin";
import { lastPage } from "./riders-queue";

/**
 * The SOS screen's rules (R4). Pure and clock-free: `timeAgo` takes `now`,
 * and the screen computes it in an effect after mount — a Server Component
 * render and the browser would otherwise disagree on "12 min ago" (React
 * #418, the M12 lesson).
 */

/** Open first: it is the one with work in it. */
export const DEFAULT_SOS_FILTER: SosFilter = "open";

export const SOS_FILTERS: Array<{ value: SosFilter; label: string }> = [
  { value: "open", label: "Open" },
  { value: "acknowledged", label: "Acknowledged" },
  { value: "resolved", label: "Resolved" },
  { value: "all", label: "All" },
];

export const SOS_STATUS_LABEL: Record<SosStatus, string> = {
  open: "Open",
  acknowledged: "Acknowledged",
  resolved: "Resolved",
};

export const SOS_STATUS_TONE: Record<SosStatus, "danger" | "gold" | "success"> = {
  open: "danger",
  acknowledged: "gold",
  resolved: "success",
};

/** Every 30 seconds while the tab is showing and the filter is Open. */
export const SOS_POLL_MS = 30_000;

/** The `note` cap on resolve (`1..1000`). */
export const RESOLVE_NOTE_MAX = 1000;

/**
 * Only the Open view polls, and only while somebody can see it. A hidden
 * tab spends a request every thirty seconds on a list nobody is reading,
 * and the focus event refetches it the moment they come back.
 */
export function shouldPollSos(filter: SosFilter, visibility: string): boolean {
  return filter === "open" && visibility === "visible";
}

/**
 * The page the screen should be showing once a read has come back: the one it
 * asked for, or the last one that still exists.
 *
 * The list is paged (the server sends 25 a page and says how many there are),
 * and the list changes under the operator's hands — acknowledging the only
 * alert on the last page of Open leaves that page empty while the page before
 * it is full. Left alone the screen would say "No open alerts" over a queue
 * that is not empty, the one lie this page must not tell. A total the server
 * did not send sensibly lands on page 1 rather than looping.
 */
export function sosPageToShow(requested: number, total: number, pageSize: number): number {
  const wanted = Number.isInteger(requested) && requested >= 1 ? requested : 1;
  return Math.min(wanted, lastPage(total, pageSize));
}

/**
 * Whether a read is compared with the one before it to announce arrivals.
 * Only page 1 of Open: new alerts arrive at the top of that list, and on
 * page 2 an alert that has merely slid down from page 1 would be announced as
 * a new one. Everywhere else the read is a fresh baseline.
 */
export function tracksArrivals(filter: SosFilter, page: number): boolean {
  return filter === "open" && page === 1;
}

/**
 * The count printed on a segment, from the **server's** summary — never
 * re-derived from the page in hand, which read "0 open" the moment anybody
 * filtered. "All" carries none.
 */
export function segmentCount(summary: AdminSosSummary | undefined, filter: SosFilter): number | undefined {
  if (!summary || filter === "all") return undefined;
  return summary[filter];
}

/**
 * A usable position. `null` is "the rider's phone gave no fix and there
 * was no recent ping" — the server stores `null`, never `0,0`. A literal
 * `0,0` is refused here too, defensively: it is the middle of the Atlantic
 * and a map link to it would send an operator looking in the wrong ocean.
 */
export function hasFix(lat: number | null | undefined, lng: number | null | undefined): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

/** An external map link — no embedded map and no third-party script on this page. `null` without a fix. */
export function mapsUrl(lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (typeof lat !== "number" || typeof lng !== "number" || !hasFix(lat, lng)) return null;
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

/** Plain-text coordinates to five decimals (about a metre). `null` without a fix. */
export function coordinatesText(lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (typeof lat !== "number" || typeof lng !== "number" || !hasFix(lat, lng)) return null;
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/** A `tel:` target from whatever the account stored; `null` when it is not a dialable number. */
export function telHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[^\d+]/g, "");
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length < 7) return null;
  // A `+` only means something at the front.
  const prefix = cleaned.startsWith("+") ? "+" : "";
  return `tel:${prefix}${digits}`;
}

/**
 * "12 min ago". Coarse on purpose: it says how urgent the alert feels,
 * and the exact time is on the element's `title` for anyone who needs it.
 * A clock that runs behind the server's gives a negative difference, which
 * reads "just now" rather than a time in the future.
 */
export function timeAgo(iso: string, nowMs: number): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then) || !Number.isFinite(nowMs)) return "";
  const seconds = Math.floor((nowMs - then) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/** Open alerts that were not in the last list — what a poll should announce. */
export function newOpenAlerts(seen: ReadonlySet<string>, items: AdminSos[]): AdminSos[] {
  return items.filter((item) => item.status === "open" && !seen.has(item.id));
}

/** The polite live-region line for alerts that just arrived; empty when none did. */
export function announcementFor(arrived: AdminSos[]): string {
  if (arrived.length === 0) return "";
  if (arrived.length === 1) return `New SOS alert from ${arrived[0].rider.name}.`;
  return `${arrived.length} new SOS alerts.`;
}

/** `null` when the resolution note is usable. */
export function checkResolveNote(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) return "Write what happened and what was done — a note is required to resolve an alert.";
  if (trimmed.length > RESOLVE_NOTE_MAX) {
    return `Keep the note under ${RESOLVE_NOTE_MAX} characters — it is ${trimmed.length} now.`;
  }
  return null;
}

/** Said before the Resolve confirm button. */
export function resolveSentence(riderName: string): string {
  return `Resolving records your note against ${riderName}'s alert and closes it. It stays in the Resolved list, and this can't be reopened from here.`;
}

export function acknowledgedOutcome(riderName: string): string {
  return `${riderName}'s alert is acknowledged. It has moved to Acknowledged and still needs resolving.`;
}

export function resolvedOutcome(riderName: string): string {
  return `${riderName}'s alert is resolved.`;
}

/** `picked_up` → "picked up". The job's status is the delivery's, not an SOS enum, so it is only ever spaced out. */
export function jobStatusLabel(status: string): string {
  return status.replace(/_/g, " ");
}

/** Empty-state copy per filter. Open reads plainly — an operator scanning it wants one fact. */
export function emptySosCopy(filter: SosFilter): { title: string; body: string } {
  switch (filter) {
    case "open":
      return {
        title: "No open alerts",
        body: "A new alert appears here as soon as a rider sends one. This list refreshes itself every 30 seconds while the tab is open.",
      };
    case "acknowledged":
      return {
        title: "No acknowledged alerts",
        body: "An alert you acknowledge waits here until somebody resolves it.",
      };
    case "resolved":
      return {
        title: "No resolved alerts yet",
        body: "An alert you resolve is kept here with the note you wrote.",
      };
    case "all":
      return {
        title: "No SOS alerts yet",
        body: "Nothing has been sent by any rider.",
      };
  }
}
