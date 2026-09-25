import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "@/lib/testing/strip-comments";
import type { AdminRiderPickerRow } from "@/lib/types/rider-fleet";
import {
  filterRiders,
  pickerRiders,
  riderDetailLine,
  riderName,
  vehicleLabel,
  widerSearchTerm,
} from "./delivery-reassign";

const rider = (id: string, over: Partial<AdminRiderPickerRow>): AdminRiderPickerRow => ({
  id,
  status: "approved",
  createdAt: "2026-09-01T00:00:00Z",
  ...over,
});

const RIYA = rider("r_riya", { fullName: "Riya Sharma", phone: "+91 98765 43210", vehicleType: "scooter", zoneName: "Chandigarh Central" });
const DEV = rider("r_dev", { fullName: "Dev Anand", phone: "9812300000", vehicleType: "ev_bike", zoneName: "Mohali" });
const ZOYA = rider("r_zoya", { fullName: "Zoya Khan" });
const ALL = [RIYA, ZOYA, DEV];

describe("finding a rider to hand a delivery to", () => {
  it("lists everyone by name when nothing is typed", () => {
    expect(filterRiders(ALL, "").map((r) => r.id)).toEqual(["r_dev", "r_riya", "r_zoya"]);
    expect(filterRiders(ALL, "   ").map((r) => r.id)).toEqual(["r_dev", "r_riya", "r_zoya"]);
  });

  it("matches a name, a zone or a vehicle, ignoring case", () => {
    expect(filterRiders(ALL, "riya").map((r) => r.id)).toEqual(["r_riya"]);
    expect(filterRiders(ALL, "MOHALI").map((r) => r.id)).toEqual(["r_dev"]);
    expect(filterRiders(ALL, "ev bike").map((r) => r.id)).toEqual(["r_dev"]);
  });

  it("matches a phone on its digits, however it was typed or stored", () => {
    expect(filterRiders(ALL, "98765 43210").map((r) => r.id)).toEqual(["r_riya"]);
    expect(filterRiders(ALL, "+91-9876543210").map((r) => r.id)).toEqual(["r_riya"]);
    expect(filterRiders(ALL, "981").map((r) => r.id)).toEqual(["r_dev"]);
  });

  it("needs three digits before a phone matches, so a stray 4 does not list everybody", () => {
    expect(filterRiders(ALL, "43")).toEqual([]);
  });

  it("finds nobody for a name that is not there", () => {
    expect(filterRiders(ALL, "nobody")).toEqual([]);
  });
});

describe("naming a rider", () => {
  it("prefers their name, then their phone, then a short id — never a blank", () => {
    expect(riderName(RIYA)).toBe("Riya Sharma");
    expect(riderName(rider("r_abcdef123", { phone: "9812300000" }))).toBe("9812300000");
    expect(riderName(rider("r_abcdef123", {}))).toBe("Rider def123");
  });

  it("spells a vehicle in words", () => {
    expect(vehicleLabel("ev_bike")).toBe("Ev bike");
    expect(vehicleLabel("scooter")).toBe("Scooter");
    expect(vehicleLabel("bicycle")).toBe("Bicycle");
  });

  it("describes them by whatever of phone, vehicle and zone exists", () => {
    expect(riderDetailLine(RIYA)).toBe("+91 98765 43210 · Scooter · Chandigarh Central");
    expect(riderDetailLine(DEV)).toBe("9812300000 · Ev bike · Mohali");
    expect(riderDetailLine(ZOYA)).toBe("");
  });
});

describe("a fleet larger than the one page the picker loads", () => {
  // 150 approved riders, of whom the screen holds the first 100 (`pageSize=100`).
  const partial = { total: 150, items: new Array(100).fill(RIYA) };
  const whole = { total: 3, items: ALL };

  it("asks the server to search once the list is partial and two characters are typed", () => {
    expect(widerSearchTerm(partial, "ravi")).toBe("ravi");
    expect(widerSearchTerm(partial, "  ravi kumar  ")).toBe("ravi kumar");
  });

  it("does not search for one character — the server refuses it, and it would match half the fleet", () => {
    expect(widerSearchTerm(partial, "r")).toBeUndefined();
    expect(widerSearchTerm(partial, "   ")).toBeUndefined();
    expect(widerSearchTerm(partial, "")).toBeUndefined();
  });

  it("does not search when everybody is already here — the local filter is complete, and also covers zone and vehicle", () => {
    expect(widerSearchTerm(whole, "ravi")).toBeUndefined();
    expect(widerSearchTerm({ total: 100, items: new Array(100).fill(RIYA) }, "ravi")).toBeUndefined();
  });

  it("does not search before the riders have loaded", () => {
    expect(widerSearchTerm(undefined, "ravi")).toBeUndefined();
  });

  it("shows a rider the server found even though the loaded page never held them", () => {
    // The finding: a rider outside the first 100, typed by name, came back as
    // "No approved rider matches that." although they exist and are approved.
    const outsideTheFirstPage = rider("r_ravi", { fullName: "Ravi Kumar", phone: "9700000001" });
    expect(filterRiders(ALL, "ravi")).toEqual([]); // what the picker showed before
    expect(pickerRiders(ALL, [outsideTheFirstPage], "ravi").map((r) => r.id)).toEqual(["r_ravi"]);
  });

  it("still filters the loaded page locally, so a zone or a vehicle keeps matching among the riders held", () => {
    // The server's `q` is name, phone and id prefix only: it finds nobody for a zone.
    expect(pickerRiders(ALL, [], "mohali").map((r) => r.id)).toEqual(["r_dev"]);
    expect(pickerRiders(ALL, [], "ev bike").map((r) => r.id)).toEqual(["r_dev"]);
  });

  it("lists a rider once when both the local filter and the server found them, sorted by name", () => {
    const ravi = rider("r_ravi", { fullName: "Ravi Kumar" });
    const shown = pickerRiders([...ALL, ravi], [RIYA, ravi, rider("r_rina", { fullName: "Rina Das" })], "ri");
    // Local "ri" matches Riya Sharma; the server found Riya and Rina, and Ravi
    // is in both lists. Once each, by name: Ravi Kumar, Rina Das, Riya Sharma.
    expect(shown.map((r) => r.id)).toEqual(["r_ravi", "r_rina", "r_riya"]);
  });

  it("keeps everyone when nothing is typed", () => {
    expect(pickerRiders(ALL, [], "").map((r) => r.id)).toEqual(["r_dev", "r_riya", "r_zoya"]);
  });
});

describe("the reassign panel searches beyond the first page", () => {
  const source = (relative: string) => stripComments(readFileSync(join(__dirname, "..", "..", relative), "utf8"));

  it("asks the server for the typed term, debounced, and no longer says it cannot search", () => {
    const panel = source("components/admin/fleet/ReassignPanel.tsx");
    expect(panel).toMatch(/listApprovedRiders\(\s*\{[^}]*\bq\b/);
    expect(panel).toMatch(/setTimeout\(/);
    expect(panel).toMatch(/SEARCH_SETTLE_MS/);
    expect(panel).not.toMatch(/It cannot\s+search beyond/);
  });
});
