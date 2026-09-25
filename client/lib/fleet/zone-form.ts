import type { AdminZone, AdminZoneInput, AdminZonePatch } from "@/lib/types/rider-fleet";

/**
 * The zone form's arithmetic — parsing, checking and diffing what an
 * operator typed. Pure, so each rule is a unit test.
 *
 * **The client is looser than the server, on purpose** (the same direction
 * as the two identifier parsers, M17). The server
 * (`server/src/admin/riders/dto/create-zone.dto.ts`) is the authority: a
 * centre inside 29–32°N, 75–78°E and a whole radius of 3–10 km. This file
 * refuses only what is not a usable number at all — text, a fractional
 * radius, a latitude off the planet — and leaves the service-area bounds to
 * the server, whose sentence comes back verbatim. A tighter client is one
 * stale constant away from blocking a value the server would accept.
 *
 * What it *does* know about those bounds it says as an advisory
 * (`zoneAdvisories`), never as a refusal: the commonest typo by far is
 * latitude and longitude pasted the wrong way round, and telling somebody
 * before the round trip is kinder than the server's `centerLat must not be
 * greater than 32`.
 */

export interface ZoneFormValues {
  name: string;
  city: string;
  centerLat: string;
  centerLng: string;
  radiusKm: string;
}

export type ZoneFormField = keyof ZoneFormValues;
export type ZoneFormErrors = Partial<Record<ZoneFormField, string>>;

/** The server defaults a missing radius to 6 (aggregator advice: 5–7 km), so the create form starts there. */
export const DEFAULT_RADIUS_KM = 6;

export const EMPTY_ZONE_FORM: ZoneFormValues = {
  name: "",
  city: "",
  centerLat: "",
  centerLng: "",
  radiusKm: String(DEFAULT_RADIUS_KM),
};

export function toZoneForm(zone: AdminZone): ZoneFormValues {
  return {
    name: zone.name,
    city: zone.city,
    centerLat: String(zone.centerLat),
    centerLng: String(zone.centerLng),
    radiusKm: String(zone.radiusKm),
  };
}

/** `Number("")` is 0, which would read as a real latitude — blank is its own answer. */
function parseNumber(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : undefined;
}

export const FIELD_ORDER: readonly ZoneFormField[] = ["name", "city", "centerLat", "centerLng", "radiusKm"];

/** One sentence per field that cannot be sent at all. Empty object = the form may be submitted. */
export function validateZoneForm(values: ZoneFormValues): ZoneFormErrors {
  const errors: ZoneFormErrors = {};

  if (values.name.trim() === "") errors.name = "Give the zone a name.";
  if (values.city.trim() === "") errors.city = "Say which city it is in.";

  const lat = parseNumber(values.centerLat);
  if (values.centerLat.trim() === "") errors.centerLat = "Enter the latitude of the centre, like 30.7333.";
  else if (lat === undefined) errors.centerLat = "Latitude is a number, like 30.7333.";
  else if (lat < -90 || lat > 90) errors.centerLat = "Latitude is between -90 and 90.";

  const lng = parseNumber(values.centerLng);
  if (values.centerLng.trim() === "") errors.centerLng = "Enter the longitude of the centre, like 76.7794.";
  else if (lng === undefined) errors.centerLng = "Longitude is a number, like 76.7794.";
  else if (lng < -180 || lng > 180) errors.centerLng = "Longitude is between -180 and 180.";

  const radius = parseNumber(values.radiusKm);
  if (values.radiusKm.trim() === "") errors.radiusKm = "Enter a radius in kilometres.";
  else if (radius === undefined) errors.radiusKm = "The radius is a number of kilometres, like 6.";
  else if (!Number.isInteger(radius)) errors.radiusKm = "Use a whole number of kilometres, like 6.";
  else if (radius < 1 || radius > 50) errors.radiusKm = "Use a whole number of kilometres, like 6.";

  return errors;
}

/** The first field with an error, in the order the form asks them — where focus goes on a failed save. */
export function firstZoneError(errors: ZoneFormErrors): ZoneFormField | undefined {
  return FIELD_ORDER.find((field) => errors[field]);
}

/**
 * Things the server will probably refuse, said before it does. **Advisory —
 * never blocks a save**, so a stale constant here costs a slightly wrong
 * hint, not a stuck form. The bounds are the server's "tricity sanity
 * bound" and radius limits (`create-zone.dto.ts`).
 */
export function zoneAdvisories(values: ZoneFormValues): string[] {
  const notes: string[] = [];
  const lat = parseNumber(values.centerLat);
  const lng = parseNumber(values.centerLng);

  if (lat !== undefined && lng !== undefined) {
    const swapped = lat >= 75 && lat <= 78 && lng >= 29 && lng <= 32;
    const outside = lat < 29 || lat > 32 || lng < 75 || lng > 78;
    if (swapped) {
      notes.push("Latitude and longitude look swapped. The tricity is about 30.7° north and 76.8° east.");
    } else if (outside) {
      notes.push(
        "The server only accepts a centre between 29–32° north and 75–78° east, so this one will be refused. Check it against the map.",
      );
    }
  }

  const radius = parseNumber(values.radiusKm);
  if (radius !== undefined && Number.isInteger(radius) && (radius < 3 || radius > 10)) {
    notes.push("The server accepts a radius of 3 to 10 km.");
  }
  return notes;
}

/** The request body for a create. Call only once `validateZoneForm` has passed. */
export function zoneInputFrom(values: ZoneFormValues): AdminZoneInput {
  return {
    name: values.name.trim(),
    city: values.city.trim(),
    centerLat: Number(values.centerLat.trim()),
    centerLng: Number(values.centerLng.trim()),
    radiusKm: Number(values.radiusKm.trim()),
  };
}

/**
 * Only what changed, for a PATCH. Sending the whole form would put unchanged
 * fields into the audit row's metadata (`rider_zone.update` records the body)
 * and make a rename look like a move. Numbers compare as numbers, so "6" and
 * "6.0" are the same radius.
 */
export function zonePatch(initial: ZoneFormValues, next: ZoneFormValues): AdminZonePatch {
  const before = zoneInputFrom(initial);
  const after = zoneInputFrom(next);
  const patch: AdminZonePatch = {};
  if (after.name !== before.name) patch.name = after.name;
  if (after.city !== before.city) patch.city = after.city;
  if (after.centerLat !== before.centerLat) patch.centerLat = after.centerLat;
  if (after.centerLng !== before.centerLng) patch.centerLng = after.centerLng;
  if (after.radiusKm !== before.radiusKm) patch.radiusKm = after.radiusKm;
  return patch;
}

const COORDINATE_PAIR = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

/**
 * "30.7333, 76.7794" — what a map copies — as two fields. Used on **paste
 * only**: splitting while somebody types would move their cursor out from
 * under them. `null` for anything that is not exactly two numbers.
 */
export function splitCoordinatePair(text: string): { lat: string; lng: string } | null {
  const match = COORDINATE_PAIR.exec(text);
  return match ? { lat: match[1], lng: match[2] } : null;
}
