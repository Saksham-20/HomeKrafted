import { searchTerm } from "@/lib/admin-riders/riders-queue";
import type { AdminRiderPickerRow } from "@/lib/types/rider-fleet";

/**
 * The rider picker on a delivery — filtering and naming what
 * `GET /admin/riders?status=approved` returned.
 *
 * The screen holds one page of at most 100 approved riders and filters it as
 * you type (name, phone, zone, vehicle). **When the fleet is larger than that
 * page it also asks the server** (`widerSearchTerm` → `q`, which matches name,
 * phone and the start of an id) and `pickerRiders` merges what came back — so a
 * rider beyond the first hundred is findable rather than "not approved".
 */

export function riderName(rider: Pick<AdminRiderPickerRow, "fullName" | "phone" | "id">): string {
  return rider.fullName?.trim() || rider.phone || `Rider ${rider.id.slice(-6)}`;
}

const digitsOf = (text: string): string => text.replace(/\D+/g, "");

/**
 * Riders matching what was typed, by name, phone, zone or vehicle. Case and
 * spacing do not matter; a phone matches on its digits, so "98765 43210" and
 * "+91 9876543210" find the same person (three or more digits, so a stray "1"
 * does not match everybody). An empty query is everyone, sorted by name.
 */
export function filterRiders(riders: AdminRiderPickerRow[], query: string): AdminRiderPickerRow[] {
  const needle = query.trim().toLowerCase();
  const needleDigits = digitsOf(needle);
  const byName = [...riders].sort((a, b) => riderName(a).localeCompare(riderName(b), "en", { sensitivity: "base" }));
  if (needle === "") return byName;

  return byName.filter((rider) => {
    const text = [rider.fullName, rider.zoneName, rider.vehicleType?.replace(/_/g, " ")]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (text.includes(needle)) return true;
    return needleDigits.length >= 3 && digitsOf(rider.phone ?? "").includes(needleDigits);
  });
}

/** "ev_bike" → "Ev bike", "scooter" → "Scooter". */
export function vehicleLabel(type: string): string {
  return type.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** "+91 98765 43210 · Scooter · Chandigarh Central" — whatever of it exists. */
export function riderDetailLine(rider: AdminRiderPickerRow): string {
  return [rider.phone, rider.vehicleType ? vehicleLabel(rider.vehicleType) : undefined, rider.zoneName]
    .filter(Boolean)
    .join(" · ");
}

const byName = (a: AdminRiderPickerRow, b: AdminRiderPickerRow): number =>
  riderName(a).localeCompare(riderName(b), "en", { sensitivity: "base" });

/**
 * The term to send the server, or `undefined` for "the local filter is enough".
 * A search is wider than the page only when the page is **partial** (`total`
 * is more than the rows held); once everybody is here the local filter is
 * complete, and it also covers zone and vehicle, which the server's `q` does
 * not. The two-character floor is the queue's (`searchTerm`): the server
 * answers 400 below it.
 */
export function widerSearchTerm(
  page: { total: number; items: readonly unknown[] } | undefined,
  typed: string,
): string | undefined {
  if (!page || page.total <= page.items.length) return undefined;
  return searchTerm(typed);
}

/**
 * What the picker lists: the riders held that match what was typed, plus any
 * the server found for the same term, once each and by name. The server's rows
 * are shown as they came — it matched on fields (an id prefix) the local filter
 * does not read, so filtering them again would throw away a real match.
 */
export function pickerRiders(
  held: AdminRiderPickerRow[],
  found: AdminRiderPickerRow[],
  query: string,
): AdminRiderPickerRow[] {
  const byId = new Map<string, AdminRiderPickerRow>();
  for (const rider of filterRiders(held, query)) byId.set(rider.id, rider);
  for (const rider of found) byId.set(rider.id, rider);
  return [...byId.values()].sort(byName);
}
