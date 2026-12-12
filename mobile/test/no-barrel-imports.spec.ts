/**
 * Barrels, and why this repo keeps banning them.
 *
 * Metro does not tree-shake. So a barrel import is the whole library, and
 * this codebase has now hit it three times with three different packages:
 *
 * * `client/lib/api/index.ts` re-exports a **92 KB** admin client the
 *   phone must never carry;
 * * `client/lib/data` is **204 KB** of seed fixtures that 22 shared
 *   modules import statically (stubbed in `metro.config.js`);
 * * `lucide-react-native` re-exports **3,616** icons — measured at
 *   **1,802 extra bundled modules**, 3,293 down to 1,491, from importing
 *   five tab icons the obvious way.
 *
 * `scripts/check-bundle.mjs` catches all three in the built artifact,
 * which is the authority. This catches them at the source, where the
 * error names the file and the fix.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/*
  The shared scanner, not a local copy (2026-09-06). Every spec carried
  the same one-line regex and it failed open: a route pattern in prose
  ("/seller" plus a star) reads as a comment opener and swallows every
  line to the next closer. Imported from `client/lib` so the two packages
  cannot disagree about what a scan can see.
*/
import { stripComments } from "@shared/testing/strip-comments";

const ROOTS = [path.resolve(__dirname, "../src"), path.resolve(__dirname, "../app")];

interface Ban {
  module: string;
  instead: string;
  why: string;
}

const BANNED: Ban[] = [
  {
    module: "lucide-react-native",
    instead: "@/components/icons",
    why: "the barrel re-exports 3,616 icons; measured at +1,802 bundled modules",
  },
  {
    module: "@shared/api",
    instead: "@shared/api/<module>",
    why: "lib/api/index.ts re-exports ./admin, a 92 KB admin client",
  },
  {
    module: "@shared/data",
    instead: "nothing — mock fixtures do not ship",
    why: "204 KB of seed arrays; metro.config.js stubs the directory",
  },
];

/** The one file allowed to reach a banned module, with its reason. */
const ALLOWED: Record<string, string> = {
  "src/components/icons.ts":
    "the curated icon set — it imports the per-icon subpaths, never the barrel, and is the only place the package name appears",
};


function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = ROOTS.flatMap(sourceFiles).map((f) => ({
  rel: path.relative(path.resolve(__dirname, ".."), f),
  code: stripComments(readFileSync(f, "utf8")),
}));

test("the scan has something to scan", () => {
  expect(files.length).toBeGreaterThan(10);
});

describe.each(BANNED.map((b) => [b.module, b] as const))("%s is never imported as a barrel", (_m, ban) => {
  test(ban.why, () => {
    // Matches only the bare specifier — a subpath import is the fix, not
    // the offence, so `lucide-react-native/icons/gift` must pass.
    const pattern = new RegExp(`from\\s+["']${ban.module.replace(/[/@]/g, "\\$&")}["']`);
    const offenders = files
      .filter(({ rel }) => !ALLOWED[rel])
      .filter(({ code }) => pattern.test(code))
      .map(({ rel }) => `${rel} — import from ${ban.instead}`);
    expect(offenders).toEqual([]);
  });
});

test("the curated icon set uses subpaths only", () => {
  const icons = files.find((f) => f.rel === "src/components/icons.ts");
  expect(icons).toBeDefined();
  expect(icons!.code).not.toMatch(/from\s+["']lucide-react-native["']/);
  expect(icons!.code).toMatch(/lucide-react-native\/icons\//);
});

test("the allowlist names real files — a rename must be reconciled here", () => {
  const rels = files.map((f) => f.rel);
  for (const rel of Object.keys(ALLOWED)) expect(rels).toContain(rel);
});
