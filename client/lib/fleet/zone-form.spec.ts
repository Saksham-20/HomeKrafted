import type { AdminZone } from "@/lib/types/rider-fleet";
import {
  EMPTY_ZONE_FORM,
  firstZoneError,
  splitCoordinatePair,
  toZoneForm,
  validateZoneForm,
  zoneAdvisories,
  zoneInputFrom,
  zonePatch,
  type ZoneFormValues,
} from "./zone-form";

const CENTRAL: ZoneFormValues = {
  name: "Chandigarh Central",
  city: "Chandigarh",
  centerLat: "30.7333",
  centerLng: "76.7794",
  radiusKm: "6",
};

describe("the zone form", () => {
  it("starts with the server's default radius and nothing else invented", () => {
    expect(EMPTY_ZONE_FORM).toEqual({ name: "", city: "", centerLat: "", centerLng: "", radiusKm: "6" });
  });

  it("accepts a complete, sensible zone", () => {
    expect(validateZoneForm(CENTRAL)).toEqual({});
  });

  it("asks for every field an empty create form leaves blank, and only those", () => {
    expect(Object.keys(validateZoneForm(EMPTY_ZONE_FORM)).sort()).toEqual(["centerLat", "centerLng", "city", "name"]);
  });

  it("treats a blank coordinate as missing, never as zero", () => {
    expect(validateZoneForm({ ...CENTRAL, centerLat: "   " }).centerLat).toMatch(/Enter the latitude/);
    expect(validateZoneForm({ ...CENTRAL, centerLng: "" }).centerLng).toMatch(/Enter the longitude/);
  });

  it("refuses a coordinate that is not a number", () => {
    expect(validateZoneForm({ ...CENTRAL, centerLat: "north" }).centerLat).toMatch(/is a number/);
    expect(validateZoneForm({ ...CENTRAL, centerLng: "76,7794" }).centerLng).toMatch(/is a number/);
  });

  it("refuses a coordinate off the planet, and accepts the edge of it", () => {
    expect(validateZoneForm({ ...CENTRAL, centerLat: "91" }).centerLat).toMatch(/-90 and 90/);
    expect(validateZoneForm({ ...CENTRAL, centerLat: "90" }).centerLat).toBeUndefined();
    expect(validateZoneForm({ ...CENTRAL, centerLng: "-181" }).centerLng).toMatch(/-180 and 180/);
    expect(validateZoneForm({ ...CENTRAL, centerLng: "180" }).centerLng).toBeUndefined();
  });

  it("is looser than the server: a centre outside 29–32°N, 75–78°E and a radius of 2 or 12 are left for the server to refuse", () => {
    expect(validateZoneForm({ ...CENTRAL, centerLat: "12.9716", centerLng: "77.5946" })).toEqual({});
    expect(validateZoneForm({ ...CENTRAL, radiusKm: "2" })).toEqual({});
    expect(validateZoneForm({ ...CENTRAL, radiusKm: "12" })).toEqual({});
  });

  it("still refuses a radius that is not a whole, sensible number of kilometres", () => {
    for (const radiusKm of ["6.5", "0", "-3", "51", "abc", ""]) {
      expect(validateZoneForm({ ...CENTRAL, radiusKm }).radiusKm).toBeTruthy();
    }
    expect(validateZoneForm({ ...CENTRAL, radiusKm: "50" }).radiusKm).toBeUndefined();
  });

  it("names the first field to fix in the order the form asks them", () => {
    expect(firstZoneError(validateZoneForm({ ...EMPTY_ZONE_FORM, name: "X", centerLng: "76.7" }))).toBe("city");
    expect(firstZoneError({})).toBeUndefined();
  });
});

describe("advisories — said before the server refuses, never a block", () => {
  it("notices latitude and longitude the wrong way round", () => {
    const notes = zoneAdvisories({ ...CENTRAL, centerLat: "76.7794", centerLng: "30.7333" });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/swapped/);
  });

  it("notices a centre outside the service area", () => {
    const notes = zoneAdvisories({ ...CENTRAL, centerLat: "12.9716", centerLng: "77.5946" });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/29–32° north and 75–78° east/);
  });

  it("says nothing about a centre inside it", () => {
    expect(zoneAdvisories(CENTRAL)).toEqual([]);
  });

  it("notices a radius the server will refuse", () => {
    expect(zoneAdvisories({ ...CENTRAL, radiusKm: "12" })).toEqual(["The server accepts a radius of 3 to 10 km."]);
    expect(zoneAdvisories({ ...CENTRAL, radiusKm: "2" })).toEqual(["The server accepts a radius of 3 to 10 km."]);
    expect(zoneAdvisories({ ...CENTRAL, radiusKm: "3" })).toEqual([]);
    expect(zoneAdvisories({ ...CENTRAL, radiusKm: "10" })).toEqual([]);
  });

  it("stays quiet about a number it cannot read — that is the validator's line", () => {
    expect(zoneAdvisories({ ...CENTRAL, centerLat: "north", radiusKm: "" })).toEqual([]);
  });
});

describe("what is sent", () => {
  it("trims the words and turns the numbers into numbers", () => {
    expect(zoneInputFrom({ name: "  Mohali Phase 7 ", city: " Mohali", centerLat: " 30.7046 ", centerLng: "76.7179", radiusKm: "5" })).toEqual({
      name: "Mohali Phase 7",
      city: "Mohali",
      centerLat: 30.7046,
      centerLng: 76.7179,
      radiusKm: 5,
    });
  });

  it("sends only what changed, so a rename does not read as a move in the audit log", () => {
    expect(zonePatch(CENTRAL, { ...CENTRAL, name: "Chandigarh Sector 17" })).toEqual({ name: "Chandigarh Sector 17" });
    expect(zonePatch(CENTRAL, { ...CENTRAL, centerLat: "30.74", centerLng: "76.79" })).toEqual({ centerLat: 30.74, centerLng: 76.79 });
  });

  it("sends nothing for a form that only differs in spacing or number spelling", () => {
    expect(zonePatch(CENTRAL, { ...CENTRAL, name: "  Chandigarh Central ", radiusKm: "6.0", centerLat: "30.7333000" })).toEqual({});
  });

  it("round-trips a saved zone through the form", () => {
    const zone: AdminZone = {
      id: "z1",
      name: "Panchkula",
      city: "Panchkula",
      centerLat: 30.6942,
      centerLng: 76.8606,
      radiusKm: 7,
      isActive: true,
      createdAt: "2026-09-20T00:00:00Z",
      updatedAt: "2026-09-20T00:00:00Z",
    };
    expect(toZoneForm(zone)).toEqual({ name: "Panchkula", city: "Panchkula", centerLat: "30.6942", centerLng: "76.8606", radiusKm: "7" });
    expect(zonePatch(toZoneForm(zone), toZoneForm(zone))).toEqual({});
  });
});

describe("pasting coordinates copied from a map", () => {
  it("splits 'latitude, longitude' into the two fields", () => {
    expect(splitCoordinatePair("30.7333, 76.7794")).toEqual({ lat: "30.7333", lng: "76.7794" });
    expect(splitCoordinatePair(" 30.733315,76.779419 ")).toEqual({ lat: "30.733315", lng: "76.779419" });
    expect(splitCoordinatePair("-33.86; 151.2")).toEqual({ lat: "-33.86", lng: "151.2" });
  });

  it("leaves anything that is not exactly two numbers alone, so an ordinary paste is not hijacked", () => {
    expect(splitCoordinatePair("30.7333")).toBeNull();
    expect(splitCoordinatePair("30.7333 76.7794")).toBeNull();
    expect(splitCoordinatePair("30.7, 76.7, 12")).toBeNull();
    expect(splitCoordinatePair("north, east")).toBeNull();
    expect(splitCoordinatePair("")).toBeNull();
  });
});
