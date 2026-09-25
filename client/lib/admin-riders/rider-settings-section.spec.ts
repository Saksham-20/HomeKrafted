import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "@/lib/testing/strip-comments";

/**
 * The "Rider fleet" section of `/admin/settings` is mounted into a page that
 * already has its own draft and its own Save. These scans pin the three
 * things that make that safe, in the source, because none of them is visible
 * from the type checker or from a happy-path click:
 *
 * 1. the page's jump-nav id matches the section's own id (a mismatch is a nav
 *    link that scrolls nowhere);
 * 2. the section is mounted **before** the page's `SaveBar`, inside the
 *    `FormPage`, so the sticky bar stays the last thing on the page;
 * 3. the section never reaches for the page-level `updatePlatformSettings`
 *    (which sends nine values at once) and saves only what changed.
 */

const COMPONENTS = join(__dirname, "..", "..", "components", "admin");
const PAGE = stripComments(readFileSync(join(COMPONENTS, "SettingsClient.tsx"), "utf8"));
const SECTION = stripComments(readFileSync(join(COMPONENTS, "settings", "RiderSettingsSection.tsx"), "utf8"));

describe("the rider section on /admin/settings", () => {
  it("has a jump-nav entry whose id is the id the section renders", () => {
    const nav = /\{\s*id:\s*"(settings-rider)"\s*,\s*label:\s*"Rider fleet"\s*\}/.exec(PAGE);
    expect(nav).not.toBeNull();
    expect(SECTION).toContain(`id="${nav?.[1]}"`);
  });

  it("is mounted inside the page, ahead of the sticky Save bar", () => {
    const mount = PAGE.indexOf("<RiderSettingsSection />");
    const bar = PAGE.indexOf("<SaveBar");
    const close = PAGE.lastIndexOf("</FormPage>");
    expect(mount).toBeGreaterThan(-1);
    expect(mount).toBeLessThan(bar);
    expect(bar).toBeLessThan(close);
  });

  it("does not ride on the page's nine-value save", () => {
    expect(SECTION).not.toContain("updatePlatformSettings");
    expect(SECTION).not.toContain("getPlatformSettings");
    expect(PAGE).not.toMatch(/rider\./);
  });

  it("saves only the fields that changed, and only after checking them", () => {
    expect(SECTION).toContain("changedRiderSettings(stored, draft)");
    expect(SECTION).toContain("validateRiderSettings(draft)");
    expect(SECTION.indexOf("validateRiderSettings(draft)")).toBeLessThan(SECTION.indexOf("updateRiderContactSettings(changed)"));
  });

  it("keeps the server's refusal in front of the admin instead of swallowing it", () => {
    expect(SECTION).toMatch(/catch\s*\(caught\)\s*\{[^}]*apiErrorMessage\(caught/);
  });
});
