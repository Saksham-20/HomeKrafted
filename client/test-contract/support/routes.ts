/**
 * Every API route the admin rider-fleet modules can call, and every function
 * they export, read from their source — and the checks that a run exercised
 * all of them.
 *
 * **Why derive both rather than list them.** A hand-kept list of "the
 * endpoints the client calls" is a second copy that goes stale the day
 * somebody adds a call and forgets to add a contract step. Reading the modules
 * means a new `http.post("/admin/whatever")` — or a new exported function —
 * fails `npm run contract:admin` until the story reaches it.
 *
 * **What the scanner understands, and what it refuses to guess at.** The five
 * modules build their paths in four ways, and only these are recognised:
 *
 *  1. a literal or template: `http.get("/admin/riders")`,
 *     `` http.post(`/admin/sos/${encodeURIComponent(id)}/acknowledge`) ``
 *  2. `riderPath(id, tail?)`, the helper `admin-riders.ts` builds its
 *     `/admin/riders/:id…` paths with
 *  3. a module constant: `http.get(DEPOSITS)`, `` `${PAYOUTS}/generate` ``
 *  4. `fetchAuthedBlob(path, …)` — the two byte downloads, always `GET`
 *
 * A call whose first argument is none of those **throws** rather than being
 * skipped: a scanner that quietly ignored a new way of writing a path would
 * report "every route exercised" for a route it never saw, which is worse than
 * no scanner.
 *
 * A path's `${…}` holes become `:param`, and a query string is dropped.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

// The repo's one comment stripper — a regex fails open on this codebase's own prose (CLAUDE.md, "Tests (M17)").
import { stripComments } from "@/lib/testing/strip-comments";

import type { RecordedRequest } from "./http-log";

const API_DIR = path.resolve(__dirname, "../../lib/api");

/** The modules under test — the admin rider-fleet API layer. */
export const ADMIN_MODULES = ["admin-riders", "admin-sos", "admin-zones", "admin-deliveries", "admin-rider-money"] as const;
export type AdminModuleName = (typeof ADMIN_MODULES)[number];

export interface Route {
  method: string;
  /** e.g. `/admin/riders/:param/documents/:param`. */
  template: string;
  file: string;
}

export interface ExportedFunction {
  module: AdminModuleName;
  name: string;
}

/** The text of a call's first argument, given the index just after its opening `(`. */
export function firstArgument(source: string, from: number): string {
  let depth = 0;
  let quote: string | null = null;
  let templateDepth = 0;
  for (let i = from; i < source.length; i += 1) {
    const ch = source[i];
    if (quote !== null) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (quote === "`") {
        if (ch === "$" && source[i + 1] === "{") {
          templateDepth += 1;
          i += 1;
          continue;
        }
        if (templateDepth > 0) {
          if (ch === "}") templateDepth -= 1;
          continue;
        }
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) return source.slice(from, i).trim();
      depth -= 1;
    } else if (ch === "," && depth === 0) return source.slice(from, i).trim();
  }
  throw new Error("unterminated call — could not find the end of its first argument");
}

/** Every top-level `const NAME = "/…"` (or a template with no substitutions). */
function pathConstants(source: string): Map<string, string> {
  const constants = new Map<string, string>();
  for (const m of source.matchAll(/^const\s+([A-Z][A-Z0-9_]*)\s*=\s*(["'`])(\/[^"'`$]*)\2\s*;/gm)) constants.set(m[1], m[3]);
  return constants;
}

/** Replaces every balanced `${…}` in a template body with `:param`, or with a constant's value when the hole is exactly a constant name. */
function fillHoles(body: string, constants: Map<string, string>): string {
  let out = "";
  let i = 0;
  while (i < body.length) {
    if (body[i] === "$" && body[i + 1] === "{") {
      let depth = 1;
      let j = i + 2;
      while (j < body.length && depth > 0) {
        if (body[j] === "{") depth += 1;
        else if (body[j] === "}") depth -= 1;
        j += 1;
      }
      const inner = body.slice(i + 2, j - 1).trim();
      out += constants.get(inner) ?? ":param";
      i = j;
    } else {
      out += body[i];
      i += 1;
    }
  }
  return out;
}

/** A literal or template argument → a path template, or `null` when it is not one. */
function literalPath(expression: string, constants: Map<string, string>): string | null {
  const m = /^(["'`])([\s\S]*)\1$/.exec(expression);
  if (!m) return null;
  const templated = fillHoles(m[2], constants);
  // A query string is not part of the route: cut it at the first `?` (`?${qs}` included).
  return templated.split("?")[0];
}

/** One argument of a path expression → a path template. Throws on a form it does not know. */
export function pathTemplate(expression: string, constants: Map<string, string>, riderBase: string | null): string {
  const literal = literalPath(expression, constants);
  if (literal !== null) return literal;

  const constant = constants.get(expression);
  if (constant !== undefined) return constant;

  // riderPath(id) / riderPath(id, "/tail") / riderPath(id, `/documents/${…}`)
  const helper = /^riderPath\(/.exec(expression);
  if (helper) {
    if (riderBase === null) throw new Error(`riderPath(...) is used but this module defines no riderPath helper: ${expression}`);
    const idEnd = firstArgument(expression, helper[0].length);
    const rest = expression.slice(helper[0].length + idEnd.length);
    const tailMatch = /^\s*,\s*([\s\S]*)\)\s*$/.exec(rest);
    if (!tailMatch) return `${riderBase}:param`;
    const tail = literalPath(tailMatch[1].trim(), constants);
    if (tail === null) throw new Error(`riderPath's tail is not a literal or template: ${tailMatch[1]}`);
    return `${riderBase}:param${tail}`;
  }

  throw new Error(
    `the route scanner cannot read this call's path: ${expression}\n` +
      "Teach test-contract/support/routes.ts the new form (and add a case to routes.spec.ts) rather than skipping it.",
  );
}

function readModule(name: AdminModuleName): string {
  return stripComments(readFileSync(path.join(API_DIR, `${name}.ts`), "utf8"));
}

/** `/admin/riders/` — the prefix `riderPath` puts in front of `:id`, read from the helper's own template. */
function riderPathBase(source: string): string | null {
  const m = /function\s+riderPath\s*\([^)]*\)[^{]*\{\s*return\s+`([^`]*)`/.exec(source);
  if (!m) return null;
  // `/admin/riders/${encodeURIComponent(id)}${tail}` → `/admin/riders/`
  return m[1].split("${")[0];
}

export function routesTheClientCalls(modules: readonly AdminModuleName[] = ADMIN_MODULES): Route[] {
  const routes: Route[] = [];
  for (const name of modules) {
    const source = readModule(name);
    const constants = pathConstants(source);
    const riderBase = riderPathBase(source);
    const file = `${name}.ts`;

    // http.get<T>(path …) / http.post(path …)
    for (const m of source.matchAll(/\bhttp\.(get|post|put|patch|delete)\s*(?:<[^()]*?>)?\s*\(/g)) {
      const argument = firstArgument(source, (m.index ?? 0) + m[0].length);
      routes.push({ method: m[1].toUpperCase(), template: pathTemplate(argument, constants, riderBase), file });
    }
    // fetchAuthedBlob(path, accept, expect) — the byte downloads.
    for (const m of source.matchAll(/\bfetchAuthedBlob\s*\(/g)) {
      const argument = firstArgument(source, (m.index ?? 0) + m[0].length);
      // The declaration itself (`async function fetchAuthedBlob(path: string, …)`) is not a call.
      if (/^path\s*:/.test(argument)) continue;
      routes.push({ method: "GET", template: pathTemplate(argument, constants, riderBase), file });
    }
  }

  const seen = new Set<string>();
  return routes.filter((route) => {
    const key = `${route.method} ${route.template}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Every `export function` / `export async function` — the client's callable surface for these modules. */
export function functionsTheClientExports(modules: readonly AdminModuleName[] = ADMIN_MODULES): ExportedFunction[] {
  const out: ExportedFunction[] = [];
  for (const moduleName of modules) {
    for (const m of readModule(moduleName).matchAll(/^export\s+(?:async\s+)?function\s+([A-Za-z0-9_]+)/gm)) out.push({ module: moduleName, name: m[1] });
  }
  return out;
}

function segments(p: string): string[] {
  return p.split("?")[0].split("/").filter(Boolean);
}

/** Whether a request's path fits a route's template segment for segment. */
export function fits(route: Pick<Route, "template">, request: Pick<RecordedRequest, "path">): boolean {
  const want = segments(route.template);
  const got = segments(request.path);
  return want.length === got.length && want.every((seg, i) => seg === ":param" || seg === got[i]);
}

export function matches(route: Route, request: Pick<RecordedRequest, "method" | "path">): boolean {
  return route.method === request.method && fits(route, request);
}

/**
 * The route a request belongs to, when several templates fit it: the one with
 * the fewest `:param`s. `GET /admin/riders/zones` fits `GET /admin/riders/:param`
 * (a rider's detail) as well as itself; counted for both, the zone list would
 * "exercise" the rider detail route without one rider detail ever being read.
 */
export function bestRoute(routes: readonly Route[], request: Pick<RecordedRequest, "method" | "path">): Route | undefined {
  const candidates = routes.filter((route) => matches(route, request));
  const paramCount = (route: Route) => segments(route.template).filter((s) => s === ":param").length;
  return candidates.sort((a, b) => paramCount(a) - paramCount(b))[0];
}

/**
 * The routes no request reached **successfully**. A route that only ever
 * answered a refusal has proved its error path and nothing about the payload a
 * screen renders, so a 2xx is what counts. Empty means every route the client
 * can call was called and answered.
 */
export function routesNotExercised(routes: Route[], requests: readonly Pick<RecordedRequest, "method" | "path" | "status">[]): Route[] {
  const reached = new Set<string>();
  for (const request of requests) {
    if (request.status < 200 || request.status >= 300) continue;
    const route = bestRoute(routes, request);
    if (route) reached.add(`${route.method} ${route.template}`);
  }
  return routes.filter((route) => !reached.has(`${route.method} ${route.template}`));
}
