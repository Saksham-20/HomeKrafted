import type { ZoneCoverage } from "@/lib/types/rider-fleet";

/**
 * What the cell editor and its coverage panel say, as functions, so a rule that
 * changes is one line here and one test. Plain-spoken on purpose: the admin
 * panel stays plain (M28) — an operator is here because something needs
 * deciding — and **none of it contains a cell id**, only zone and kitchen names.
 *
 * Read off `docs/RIDER-APP.md` §3a and the R7 contract: a zone is a named set of
 * cells, one zone per cell, an unclaimed cell fails open, and `RIDER_ZONES_H3`
 * says whether cells or circles decide.
 */

/** The server's own cap on one zone's cells (`PUT …/cells` answers 400 above it). Advisory here: the client is looser than the server. */
export const MAX_ZONE_CELLS = 250;

/** The delivery queue's line where a job's zone is missing. */
export const NO_ZONE_COVERS_PICKUP = "No zone covers this pickup";

/** The same fact on a delivery's own page, with what it means for who can be offered it. */
export const NO_ZONE_COVERS_PICKUP_DETAIL = "No zone covers this pickup, so no rider is ruled out by zone.";

/**
 * Whether a delivery is still open — the coverage panel's own definition
 * ("not delivered, failed, cancelled or returned"). A missing zone matters on an
 * open delivery; on a finished one it is only history, so the queue mutes it.
 */
export function isOpenDeliveryStatus(status: string): boolean {
  return !["delivered", "failed", "cancelled", "returned"].includes(status);
}

/**
 * The zone row's cell count. `undefined` — an older server that does not send
 * one — says nothing rather than "0 cells", which would be a claim.
 */
export function cellCountLabel(count: number | undefined): string | undefined {
  if (count === undefined) return undefined;
  if (count === 0) return "No cells yet";
  return count === 1 ? "1 cell" : `${count} cells`;
}

/**
 * The live count under the map: `14 cells · +3 −1 unsaved`. Only the parts that
 * are not zero, so a clean set is just `12 cells`.
 */
export function cellSummary(total: number, added: number, removed: number): string {
  const noun = total === 1 ? "cell" : "cells";
  const parts: string[] = [];
  if (added > 0) parts.push(`+${added}`);
  if (removed > 0) parts.push(`−${removed}`);
  return parts.length > 0 ? `${total} ${noun} · ${parts.join(" ")} unsaved` : `${total} ${noun}`;
}

/** Said when a press lands on a cell another zone holds. Zone names only. */
export function heldByOtherNote(holderName: string): string {
  return `That cell belongs to ${holderName}. Take it out of ${holderName} first, then it can be added here.`;
}

/** One sentence, driven by the server's `RIDER_ZONES_H3` flag. */
export function honestyBanner(cellsDecide: boolean): { tone: "warning" | "info"; text: string } {
  return cellsDecide
    ? { tone: "info", text: "Cells decide who gets offers." }
    : {
        tone: "warning",
        text: "Dispatch still uses the circles. Painting cells is saved and shadow-checked but does not change who gets offers until cells are switched on.",
      };
}

/** The sentence that goes before the "Go back" button, so the button says what it does. */
export function leaveSentence(added: number, removed: number): string {
  const changes = added + removed;
  const what = changes === 1 ? "1 unsaved change" : `${changes} unsaved changes`;
  return `You have ${what} to this zone's cells. Going back drops ${changes === 1 ? "it" : "them"}.`;
}

export function overCapAdvisory(count: number): string {
  return `This zone would hold ${count} cells. The server accepts at most ${MAX_ZONE_CELLS} in one zone, so saving will be refused.`;
}

/** After a re-read took cells out of the selection because another zone now holds them. */
export function droppedCellsNote(dropped: number): string {
  return dropped === 1
    ? "1 cell you had added now belongs to another zone, so it was taken out of your selection. Your other changes are still here."
    : `${dropped} cells you had added now belong to another zone, so they were taken out of your selection. Your other changes are still here.`;
}

/** The screen's reply to a 409 — the server's sentence goes above this, verbatim. */
export const CONFLICT_FOLLOW_UP = "The map has been read again with the current holders. Your other changes are still here.";

export function cellsSavedSentence(zoneName: string, count: number): string {
  return `${zoneName} now holds ${count === 1 ? "1 cell" : `${count} cells`}.`;
}

/** The list's outcome after Add a zone: the server derives a starter set from the circle, and says how many it could give. */
export function zoneCreatedSentence(zoneName: string, cellCount: number | undefined): string {
  const base = `${zoneName} is created. Riders can choose it now.`;
  if (cellCount === undefined) return base;
  if (cellCount === 0) {
    return `${base} No cells were free inside its circle, so it starts with none. Add some with Edit cells.`;
  }
  const noun = cellCount === 1 ? "1 cell" : `${cellCount} cells`;
  return `${base} It starts with ${noun} from its circle. Adjust them with Edit cells.`;
}

/** Coverage panel */

export function noZoneCoversKitchen(name: string, location: string | undefined): string {
  const place = location && location.trim() !== "" ? `, ${location.trim()}` : "";
  return `No zone covers ${name}${place}.`;
}

export function moreKitchensLine(shown: number, total: number): string | undefined {
  const more = total - shown;
  return more > 0 ? `and ${more} more` : undefined;
}

export function outsideKitchensSentence(total: number): string {
  if (total === 0) return "Every kitchen with live listings sits inside an open zone.";
  return total === 1
    ? "1 kitchen with live listings sits outside every open zone. Deliveries from it are not held to a zone."
    : `${total} kitchens with live listings sit outside every open zone. Deliveries from them are not held to a zone.`;
}

export function unzonedJobsSentence(count: number): string {
  if (count === 0) return "Every open delivery is tagged with a zone.";
  return count === 1
    ? "1 open delivery has no zone, so no rider is ruled out by zone for it."
    : `${count} open deliveries have no zone, so no rider is ruled out by zone for them.`;
}

export interface CoverageFigure {
  label: string;
  value: number;
}

/** The four numbers at the top of the panel, in reading order. */
export function coverageFigures(coverage: ZoneCoverage): CoverageFigure[] {
  return [
    { label: "Open zones", value: coverage.activeZones },
    { label: "Cells in open zones", value: coverage.cellsHeld },
    { label: "Kitchens outside every zone", value: coverage.kitchensOutsideTotal },
    { label: "Open deliveries with no zone", value: coverage.unzonedOpenJobs },
  ];
}
