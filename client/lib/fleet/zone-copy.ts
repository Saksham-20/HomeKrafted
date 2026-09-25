/**
 * What a zone does, in plain words, for the explainer at the top of
 * `/admin/zones`. Read off `server/src/rider/zones.ts` (`zoneFor`) and
 * `DispatchService#isZoneEligible` — one sentence per rule, so a change to
 * either is a change to a line here.
 */
export const ZONE_RULES: readonly string[] = [
  "A zone is a circle: a centre and a radius in kilometres. The radius is a straight-line distance, not a road distance.",
  "A delivery is tagged with the nearest open zone whose circle contains the kitchen’s pin. Where circles overlap, the zone whose centre is nearest wins.",
  "A rider is offered a delivery only when its zone is their home zone, or their latest reported position is inside that zone’s circle.",
  "A delivery whose kitchen is inside no open zone has no zone, so no rider is ruled out by zone.",
  "Automatic offers run only while dispatch is switched on. When it is off, assign each delivery by hand from its page.",
];

/** One sentence, no more: this editor is a stopgap. */
export const ZONE_REPLACEMENT_NOTE =
  "Zones will be drawn from map cells in a later release, replacing this circle editor.";
