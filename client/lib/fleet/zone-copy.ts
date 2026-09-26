import type { AdminZone } from "@/lib/types/rider-fleet";

/**
 * What a zone does, in plain words, for the explainer on `/admin/zones` and the
 * close/reopen two-step. Read off `server/src/rider/zones.ts`,
 * `DispatchService` and `docs/RIDER-APP.md` §3a — one sentence per rule, so a
 * change to any of them is a change to a line here.
 *
 * **Every sentence has to be true whichever geometry is deciding.** The server's
 * `RIDER_ZONES_H3` flag chooses between circles (a centre and a radius) and
 * cells, and the screen learns which from `GET …/zones/coverage`
 * (`cellsDecide`). Until it knows — the read is loading or failed — the copy
 * says only what holds either way, never a guess: an explainer that describes
 * circles while cells decide sends an admin to fix the wrong thing.
 *
 * `cellsDecide` is `undefined` for "we do not know".
 */

/** What is true of a zone whichever geometry decides. */
const ALWAYS: readonly string[] = [
  "A zone is a named set of map cells, each a hexagon about 1.4 km along a side. A cell belongs to at most one zone, so zones never overlap.",
  "A delivery whose kitchen is inside no open zone has no zone, so no rider is ruled out by zone for it. The coverage panel lists those kitchens.",
  "Closing a zone keeps its cells, but they match nothing until it is reopened, and no other zone can take them while it holds them.",
  "Automatic offers run only while dispatch is switched on. When it is off, assign each delivery by hand from its page.",
];

const CIRCLES: readonly string[] = [
  "Dispatch still uses each zone’s circle: a centre and a radius in kilometres. The radius is a straight-line distance, not a road distance. Cells you paint are saved and checked against the circles, and change nothing until they are switched on.",
  "A delivery is tagged with the nearest open zone whose circle contains the kitchen’s pin. A rider is offered it when its zone is their home zone, or their latest reported position is inside that zone’s circle.",
];

const CELLS: readonly string[] = [
  "A delivery is tagged with the open zone that holds the cell its kitchen is in. The circle only decides where the map opens and which cells a new zone starts with.",
  "A rider is offered a delivery when its zone is their home zone, or their latest reported position is in one of that zone’s cells. A rider in the cells just around the zone (one ring by default) can be offered it too, always after every rider inside.",
];

export function zoneRules(cellsDecide: boolean | undefined): string[] {
  if (cellsDecide === undefined) return [...ALWAYS];
  return [ALWAYS[0], ...(cellsDecide ? CELLS : CIRCLES), ...ALWAYS.slice(1)];
}

/**
 * **Legacy.** The rules as they read while circles decide, kept because
 * `delivery-copy.spec.ts` (which is not part of the cell editor) still pins two
 * phrases of it. The screen uses `zoneRules(cellsDecide)`; nothing new should
 * read this.
 */
export const ZONE_RULES: readonly string[] = zoneRules(false);

/** "inside its circle" / "in its cells" / "in its area" — the shape, as far as we know it. */
function areaOf(cellsDecide: boolean | undefined): { inside: string; standing: string } {
  if (cellsDecide === true) return { inside: "in its cells", standing: "standing in its cells" };
  if (cellsDecide === false) return { inside: "inside its circle", standing: "standing inside its circle" };
  return { inside: "in its area", standing: "standing in its area" };
}

/**
 * The sentence in front of "Close ‹zone›". Says what closing really does —
 * `isActive: false`, never a delete, riders keep their home zone, only **new**
 * deliveries stop being tagged — and that its cells stay held.
 */
export function closeZoneCopy(zoneName: string, cellsDecide: boolean | undefined): string {
  const area = areaOf(cellsDecide);
  return `Closing ${zoneName} stops new riders choosing it when they apply and stops new deliveries being tagged with it. Riders who already have it as their home zone keep it and can still work. A delivery already tagged with it and still waiting goes on being offered to those riders, but no longer to riders who are only ${area.standing}. A kitchen that then falls in no open zone gets an untagged delivery, which is not held to a zone at all. Its cells are kept, and no other zone can take them until they are removed from ${zoneName}.`;
}

export function reopenZoneCopy(zoneName: string, cellsDecide: boolean | undefined): string {
  const area = areaOf(cellsDecide);
  return `${zoneName} is open again: new riders can choose it and new deliveries ${area.inside} are tagged with it.`;
}

/**
 * The circle line on a zone's row. While circles decide it is the geometry in
 * force; once cells decide it is only where the map opens.
 */
export function zoneCircleLine(zone: Pick<AdminZone, "centerLat" | "centerLng" | "radiusKm">, cellsDecide: boolean | undefined): string {
  const circle = `centre ${zone.centerLat}, ${zone.centerLng} · radius ${zone.radiusKm} km`;
  if (cellsDecide === true) return `Map opens at ${circle}`;
  if (cellsDecide === false) return `Circle used for dispatch today: ${circle}`;
  return `Circle: ${circle}`;
}

/**
 * The line under the details form's title. A create says what the circle is now
 * for — the starter set — and an edit says what changing it does and does not do:
 * **it never changes the cells** (the server derives a starter set only on
 * create), and it decides who is offered work only while circles decide.
 */
export function zoneDetailsDescription(editing: boolean, cellsDecide: boolean | undefined): string {
  if (!editing) {
    return "A zone is a named area made of map cells. Give it a name and a starting circle: the cells inside the circle that no other zone holds are added for you, and you can adjust them afterwards with Edit cells. Riders choose a zone as their home zone when they apply.";
  }
  const base = "Changes apply to deliveries created from now on. Deliveries already tagged with this zone keep it.";
  const circle =
    cellsDecide === true
      ? "The circle is where the map opens; it no longer decides who is offered work."
      : cellsDecide === false
        ? "The circle still decides who is offered work today, and is where the map opens."
        : "The circle is where the map opens.";
  return `${base} ${circle} Changing it does not change the cells.`;
}
