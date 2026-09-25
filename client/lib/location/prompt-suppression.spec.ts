import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "@/lib/testing/strip-comments";

/**
 * Where the opening "where are you?" modal must not appear.
 *
 * **The bug this exists to catch.** `LocationPrompt` is mounted in the root
 * layout and asks a first-time visitor which neighbourhood to deliver to, in a
 * focus-trapped `aria-modal` dialog. `/rider` — the delivery-partner page and
 * the Rider Agreement and Privacy Notice under it — sits on the consumer
 * chrome on purpose (it must be a public, indexable URL for the store listing
 * and the rider app), so a first-time visitor to `/rider/terms` met that dialog
 * over a legal text: a question about buying, nothing to do with the page, and
 * one that blocks reading until it is answered.
 *
 * The list lives in a client component and the test environment is `node`, so
 * this scans the source — same technique, and same comment stripper, as the
 * other structural specs — and evaluates the component's own matching rule
 * against the routes it extracts.
 */

const SOURCE = stripComments(readFileSync(join(__dirname, "..", "..", "components", "location", "LocationPrompt.tsx"), "utf8"));

function suppressedRoutes(): string[] {
  const match = /const\s+SUPPRESSED_ON\s*=\s*\[([^\]]*)\]/.exec(SOURCE);
  if (!match) throw new Error("LocationPrompt no longer declares SUPPRESSED_ON as an array literal — update this spec with it.");
  return [...match[1].matchAll(/"([^"]+)"/g)].map((entry) => entry[1]);
}

/** The component's own rule, asserted below to still be the one in the source. */
function isSuppressed(pathname: string): boolean {
  return suppressedRoutes().some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

describe("LocationPrompt stays quiet on the delivery-partner pages", () => {
  it("still matches a route by equality or as a parent, the rule the extraction below relies on", () => {
    expect(SOURCE).toContain("pathname === route || pathname.startsWith(`${route}/`)");
  });

  it("is suppressed on /rider and on the two documents under it", () => {
    expect(isSuppressed("/rider")).toBe(true);
    expect(isSuppressed("/rider/terms")).toBe(true);
    expect(isSuppressed("/rider/privacy")).toBe(true);
  });

  it("does not swallow a route that merely starts with the same letters", () => {
    // `startsWith("/rider")` alone would; the rule is the route or its children.
    expect(isSuppressed("/riders")).toBe(false);
    expect(isSuppressed("/riderless")).toBe(false);
  });

  it("keeps every route it already left alone", () => {
    for (const route of ["/login", "/signup", "/forgot-password", "/reset-password", "/checkout", "/gifts"]) {
      expect(suppressedRoutes()).toContain(route);
    }
  });

  it("still asks on the shop, where where-you-are changes what is on sale", () => {
    expect(isSuppressed("/shop")).toBe(false);
    expect(isSuppressed("/")).toBe(false);
  });
});
