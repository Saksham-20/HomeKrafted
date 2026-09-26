/**
 * The route scanner is what makes "the run exercised every endpoint the app
 * calls" an enforced property rather than a claim, so it is tested on its
 * own: it must find the routes the app really has (an empty scan would make
 * the coverage check vacuously true), expand the one module that picks its
 * path from a table, and refuse to count a call to a *different* route.
 */
import { matches, routesNotExercised, routesTheAppCalls } from "./support/routes";

const key = (r: { method: string; template: string }): string => `${r.method} ${r.template}`;

describe("route scanner", () => {
  const routes = routesTheAppCalls();
  const keys = routes.map(key);

  test("finds the JSON routes, with ${...} holes turned into :param", () => {
    expect(keys).toEqual(
      expect.arrayContaining([
        "POST /auth/otp/request",
        "POST /auth/otp/verify",
        "POST /auth/logout",
        "POST /rider-enrolment",
        "GET /rider/me",
        "PUT /rider/me/application",
        "POST /rider/me/consents",
        "POST /rider/me/submit",
        "GET /rider/zones",
        "GET /rider/legal",
        "POST /rider/duty",
        "POST /rider/location",
        "GET /rider/offers/current",
        "POST /rider/offers/:param/accept",
        "POST /rider/offers/:param/decline",
        "GET /rider/jobs/active",
        "GET /rider/jobs",
        "POST /rider/jobs/:param/arrived-pickup",
        "POST /rider/jobs/:param/picked-up",
        "POST /rider/jobs/:param/arrived-drop",
        "POST /rider/jobs/:param/deliver",
        "POST /rider/jobs/:param/fail",
        "GET /rider/earnings",
        "GET /rider/cash",
        "POST /rider/cash/deposits",
        "PUT /rider/settlement-mode",
        "POST /rider/sos",
        "GET /support/tickets",
        "GET /support/tickets/:param",
        "POST /support/tickets",
        "POST /support/tickets/:param/messages",
        "GET /rider/me/export",
        "POST /rider/me/deletion-request",
        "POST /rider/me/deletion-request/cancel",
        "PUT /rider/me/device",
        "POST /rider/me/device/unregister",
      ]),
    );
  });

  test("finds the two XHR uploads, and expands the proof upload into its three routes", () => {
    expect(keys).toEqual(
      expect.arrayContaining([
        "POST /rider/documents/:param",
        "POST /rider/jobs/:param/pickup-photo",
        "POST /rider/jobs/:param/drop-photo",
        "POST /rider/jobs/:param/failed-photo",
      ]),
    );
    // Not the unexpanded table lookup.
    expect(keys).not.toContain("POST /rider/jobs/:param/:param");
  });

  test("finds the raw fetch that refreshes a token", () => {
    expect(keys).toContain("POST /auth/refresh");
  });

  test("a call to a different verb, a different static segment or a different depth is not a match", () => {
    const route = { method: "POST", template: "/rider/jobs/:param/deliver", file: "jobs.ts" };
    expect(matches(route, { method: "POST", path: "/rider/jobs/cabc123/deliver" })).toBe(true);
    expect(matches(route, { method: "GET", path: "/rider/jobs/cabc123/deliver" })).toBe(false);
    expect(matches(route, { method: "POST", path: "/rider/jobs/cabc123/fail" })).toBe(false);
    expect(matches(route, { method: "POST", path: "/rider/jobs/cabc123/deliver/extra" })).toBe(false);
    expect(matches(route, { method: "POST", path: "/rider/jobs/deliver" })).toBe(false);
  });

  test("routesNotExercised names exactly the routes no request matched", () => {
    const missed = routesNotExercised(routes, [
      { method: "GET", path: "/rider/me", status: 200 },
      { method: "POST", path: "/rider/jobs/cxyz/deliver", status: 200 },
    ]);
    expect(missed.map(key)).not.toContain("GET /rider/me");
    expect(missed.map(key)).not.toContain("POST /rider/jobs/:param/deliver");
    expect(missed.map(key)).toContain("POST /rider/jobs/:param/fail");
    expect(missed.length).toBe(routes.length - 2);
  });
});
