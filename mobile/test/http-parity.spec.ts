/**
 * The fork must not rot.
 *
 * `src/platform/http.ts` is a fork of `client/lib/api/http.ts`, and it
 * carries the single-flight refresh, the two-code offline taxonomy and
 * the `PASSWORD_CHANGE_REQUIRED` interceptor — three rules that each took
 * an incident to learn. In six months the web changes one of them, the
 * app does not, and the divergence surfaces on a platform whose rollback
 * is a two-week store review (DX-6).
 *
 * So this compares the parts that are meant to be identical, function by
 * function, with comments stripped and whitespace collapsed — the same
 * technique `client/lib/geo-parity.spec.ts` already uses on the two copies
 * of the area table. It deliberately does **not** compare the whole file:
 * the three divergences are real and named, and a spec that failed on
 * them would be turned off within a week.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

/*
  The shared scanner, not a local copy (2026-09-06). Every spec carried
  the same one-line regex and it failed open: a route pattern in prose
  ("/seller" plus a star) reads as a comment opener and swallows every
  line to the next closer. Imported from `client/lib` so the two packages
  cannot disagree about what a scan can see.
*/
import { stripComments } from "@shared/testing/strip-comments";

const WEB = path.resolve(__dirname, "../../client/lib/api/http.ts");
const APP = path.resolve(__dirname, "../src/platform/http.ts");

/**
 * The blocks that must stay identical. Everything else in the file is
 * either a `#region platform-divergence` block or an import.
 */
const SHARED_BLOCKS = [
  "class ApiError",
  "interface RefreshAttempt",
  "function refreshOnce",
  "async function isRotatedRefusal",
  "async function awaitSiblingRotation",
  "async function doRefresh",
  // 2026-09-19: a refresh that was answered but not usably (429, 5xx) is
  // worded differently from one that never got a response — and only the
  // latter is probed and beaconed.
  "async function refreshUnavailableError",
  // 2026-09-19: the outcome-to-error mapping, shared so a refresh that could
  // not complete reads the same on both platforms.
  "function unreachableError",
  "function rateLimitMessage",
  "interface RequestOptions",
  "function buildUrl",
  "async function request",
  "const http =",
];


function extractBlock(src: string, header: string): string {
  const start = src.indexOf(header);
  if (start === -1) throw new Error(`block not found: ${header}`);
  const open = src.indexOf("{", start);
  if (open === -1) throw new Error(`block has no body: ${header}`);
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`unbalanced braces in ${header}`);
}

function normalise(block: string): string {
  return stripComments(block).replace(/\s+/g, " ").trim();
}

const web = readFileSync(WEB, "utf8");
const app = readFileSync(APP, "utf8");

describe.each(SHARED_BLOCKS)("%s is identical in both packages", (header) => {
  test("matches", () => {
    expect(normalise(extractBlock(app, header))).toBe(normalise(extractBlock(web, header)));
  });
});

test("every divergence is inside a named region", () => {
  const regions = [...app.matchAll(/#region platform-divergence: ([\w-]+)/g)].map((m) => m[1]);
  // Three, and only three. A fourth means somebody changed shared
  // behaviour and should say why here rather than in a commit message.
  expect(regions.sort()).toEqual(["env", "redirects", "ssr-token"]);
});

test("the web-only reach is gone", () => {
  // Comments stripped first. This file's own header explains what it
  // removed and why, and a scan that counts prose as code fails on the
  // documentation rather than on the thing it documents — the same rule
  // every structural spec in this repo follows.
  const code = stripComments(app);
  expect(code).not.toMatch(/next\/headers/);
  expect(code).not.toMatch(/window\.location/);
  expect(code).not.toMatch(/hk_access/);
  // And the web file still has all three, so this is testing a real
  // difference rather than a string that moved.
  const webCode = stripComments(web);
  expect(webCode).toMatch(/next\/headers/);
  expect(webCode).toMatch(/window\.location/);
});
