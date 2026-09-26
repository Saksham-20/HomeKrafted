/**
 * The route scanner is what makes "the run exercised every endpoint the admin
 * modules call" an enforced property rather than a claim, so it is tested on
 * its own: it must find the routes the modules really have (an empty scan
 * would make the coverage check vacuously true), expand the three ways those
 * modules build a path, refuse a form it does not understand, and refuse to
 * count a call to a *different* route — or a refusal — as reaching one.
 *
 * No server, no browser shim: this reads source files.
 */
import {
  ADMIN_MODULES,
  bestRoute,
  firstArgument,
  functionsTheClientExports,
  matches,
  pathTemplate,
  routesNotExercised,
  routesTheClientCalls,
} from "./support/routes";

const key = (r: { method: string; template: string }): string => `${r.method} ${r.template}`;

describe("route scanner — the routes the admin modules can call", () => {
  const routes = routesTheClientCalls();
  const keys = routes.map(key);

  test("finds the rider queue, detail and every decision, with riderPath's :id and ${…} holes turned into :param", () => {
    expect(keys).toEqual(
      expect.arrayContaining([
        "GET /admin/riders",
        "GET /admin/riders/:param",
        "POST /admin/riders/:param/approve",
        "POST /admin/riders/:param/reject",
        "POST /admin/riders/:param/suspend",
        "POST /admin/riders/:param/reinstate",
        "POST /admin/riders/:param/deactivate",
        "POST /admin/riders/:param/gov-registered",
        "PATCH /admin/riders/:param/documents/:param",
        "PATCH /admin/riders/:param/cash-limit",
        "PUT /admin/riders/:param/cash-adjustment",
      ]),
    );
  });

  test("finds the two byte downloads (fetchAuthedBlob, always GET) and drops the ?query", () => {
    expect(keys).toEqual(expect.arrayContaining(["GET /admin/riders/:param/documents/:param/file", "GET /admin/riders/export/gig-registry"]));
    expect(keys.some((k) => k.includes("?"))).toBe(false);
    // The declaration `async function fetchAuthedBlob(path: string, …)` is not a call.
    expect(keys).not.toContain("GET :param");
  });

  test("finds the settings pair, SOS, zones and deliveries", () => {
    expect(keys).toEqual(
      expect.arrayContaining([
        "GET /admin/settings",
        "PATCH /admin/settings",
        "GET /admin/sos",
        "POST /admin/sos/:param/acknowledge",
        "POST /admin/sos/:param/resolve",
        "GET /admin/riders/zones",
        "POST /admin/riders/zones",
        "PATCH /admin/riders/zones/:param",
        "GET /admin/riders/zones/grid",
        "GET /admin/riders/zones/coverage",
        "PUT /admin/riders/zones/:param/cells",
        "GET /admin/deliveries",
        "GET /admin/deliveries/:param",
        "POST /admin/deliveries",
        "POST /admin/deliveries/:param/reassign",
        "POST /admin/deliveries/:param/cancel",
        "POST /admin/deliveries/:param/override-deliver",
        "GET /admin/orders",
        "GET /vendors",
      ]),
    );
  });

  test("expands the module constants DEPOSITS and PAYOUTS", () => {
    expect(keys).toEqual(
      expect.arrayContaining([
        "GET /admin/rider-deposits",
        "POST /admin/rider-deposits/:param/verify",
        "POST /admin/rider-deposits/:param/reject",
        "GET /admin/rider-payouts",
        "POST /admin/rider-payouts/generate",
        "POST /admin/rider-payouts/:param/pay",
        "POST /admin/rider-payouts/:param/reject",
      ]),
    );
    expect(keys.some((k) => k.includes("DEPOSITS") || k.includes("PAYOUTS"))).toBe(false);
  });

  test("finds enough routes that an empty scan cannot make the coverage check vacuously true", () => {
    expect(routes.length).toBeGreaterThanOrEqual(30);
    // Every module contributed at least one route.
    for (const name of ADMIN_MODULES) expect(routes.some((r) => r.file === `${name}.ts`)).toBe(true);
  });

  test("a path the scanner cannot read throws, naming the expression, instead of being skipped", () => {
    expect(() => pathTemplate("someHelper(id)", new Map(), null)).toThrow(/cannot read this call's path: someHelper\(id\)/);
    expect(() => pathTemplate("riderPath(id, tail)", new Map(), "/admin/riders/")).toThrow(/tail is not a literal/);
    expect(() => pathTemplate("riderPath(id)", new Map(), null)).toThrow(/no riderPath helper/);
  });

  test("firstArgument stops at a top-level comma or paren and is not fooled by a comma inside a template, string or object", () => {
    const text = (s: string) => firstArgument(s, 0);
    expect(text('"/a,b", { x: 1 })')).toBe('"/a,b"');
    expect(text("`/a/${f(x, y)}/b`, {})")).toBe("`/a/${f(x, y)}/b`");
    expect(text("riderPath(id, `/x/${k}`), {})")).toBe("riderPath(id, `/x/${k}`)");
    expect(text("DEPOSITS)")).toBe("DEPOSITS");
  });
});

describe("route scanner — the functions the admin modules export", () => {
  const exported = functionsTheClientExports();
  const names = exported.map((f) => `${f.module}.${f.name}`);

  test("finds the exported functions of every module, async and sync", () => {
    expect(names).toEqual(
      expect.arrayContaining([
        "admin-riders.listAdminRiders",
        "admin-riders.fetchRiderDocumentImage",
        "admin-riders.updateRiderContactSettings",
        "admin-sos.resolveAdminSos",
        "admin-zones.updateZone",
        "admin-zones.getZoneGrid",
        "admin-zones.getZoneCoverage",
        "admin-zones.setZoneCells",
        "admin-deliveries.findVendorsByName",
        "admin-rider-money.riderMoneyNeedsLiveApi",
        "admin-rider-money.generateRiderPayouts",
      ]),
    );
    expect(exported.length).toBeGreaterThanOrEqual(40);
  });

  test("does not report a private helper or a type", () => {
    expect(names).not.toContain("admin-riders.riderPath");
    expect(names).not.toContain("admin-riders.fetchAuthedBlob");
    expect(names).not.toContain("admin-riders.ListAdminRidersParams");
  });
});

describe("route matching and coverage", () => {
  const routes = routesTheClientCalls();

  test("a different verb, a different static segment or a different depth is not a match", () => {
    const route = { method: "POST", template: "/admin/deliveries/:param/cancel", file: "x.ts" };
    expect(matches(route, { method: "POST", path: "/admin/deliveries/cabc123/cancel" })).toBe(true);
    expect(matches(route, { method: "GET", path: "/admin/deliveries/cabc123/cancel" })).toBe(false);
    expect(matches(route, { method: "POST", path: "/admin/deliveries/cabc123/reassign" })).toBe(false);
    expect(matches(route, { method: "POST", path: "/admin/deliveries/cabc123/cancel/extra" })).toBe(false);
    expect(matches(route, { method: "POST", path: "/admin/deliveries/cancel" })).toBe(false);
  });

  test("a request that fits two templates belongs to the more specific one (zones is not a rider's detail)", () => {
    const zones = bestRoute(routes, { method: "GET", path: "/admin/riders/zones" });
    expect(zones && key(zones)).toBe("GET /admin/riders/zones");
    const detail = bestRoute(routes, { method: "GET", path: "/admin/riders/crider123" });
    expect(detail && key(detail)).toBe("GET /admin/riders/:param");
    const registry = bestRoute(routes, { method: "GET", path: "/admin/riders/export/gig-registry" });
    expect(registry && key(registry)).toBe("GET /admin/riders/export/gig-registry");
  });

  test("routesNotExercised counts a 2xx and nothing else: a refusal proves an error path, not the payload", () => {
    const missed = routesNotExercised(routes, [
      { method: "GET", path: "/admin/riders/zones", status: 200 },
      { method: "POST", path: "/admin/deliveries/cxyz/cancel", status: 409 },
      { method: "POST", path: "/admin/deliveries/cxyz/reassign", status: 200 },
    ]).map(key);
    expect(missed).not.toContain("GET /admin/riders/zones");
    expect(missed).not.toContain("POST /admin/deliveries/:param/reassign");
    // Only refused → still missing.
    expect(missed).toContain("POST /admin/deliveries/:param/cancel");
    // The zone list must not have been credited to the rider detail route.
    expect(missed).toContain("GET /admin/riders/:param");
    expect(missed.length).toBe(routes.length - 2);
  });
});
