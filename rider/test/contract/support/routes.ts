/**
 * Every API route the rider app's `src/api/**` modules can call, read from
 * their source, and the check that a run exercised all of them.
 *
 * **Why derive it rather than list it.** A hand-kept list of "the endpoints
 * the app calls" is a second copy that goes stale the day somebody adds a
 * call and forgets to add a contract step. Reading the modules means a new
 * `http.post("/rider/whatever")` fails this run until the story reaches it.
 *
 * Three call shapes exist in `src/api`: `http.<verb>(path)` (everything
 * JSON), the two `XMLHttpRequest` uploads (`documents.ts`, `jobPhotos.ts` —
 * the latter picks one of three paths from a table), and the raw `fetch` in
 * `http.ts` that refreshes a token. A path's `${…}` holes become `:param`.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import type { RecordedRequest } from "./http-log";

const API_DIR = path.resolve(__dirname, "../../../src/api");

export interface Route {
  method: string;
  /** e.g. `/rider/jobs/:param/arrived-pickup`. */
  template: string;
  file: string;
}

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

const toTemplate = (raw: string): string => raw.replace(/\$\{[^}]*\}/g, ":param");

export function routesTheAppCalls(): Route[] {
  const routes: Route[] = [];
  const add = (method: string, template: string, file: string): void => {
    routes.push({ method: method.toUpperCase(), template: toTemplate(template), file });
  };

  for (const file of readdirSync(API_DIR).filter((f) => f.endsWith(".ts"))) {
    const source = withoutComments(readFileSync(path.join(API_DIR, file), "utf8"));

    // http.get<T>("/x") / http.post(`/x/${id}`, body) — the path is the first argument.
    for (const m of source.matchAll(/\bhttp\.(get|post|put|patch|delete)\s*(?:<[^()]*?>)?\s*\(\s*([`"'])([^`"']+)\2/g)) {
      add(m[1], m[3], file);
    }

    // xhr.open("POST", `${API_BASE_URL}/rider/documents/${…}`)
    for (const m of source.matchAll(/xhr\.open\(\s*"(\w+)"\s*,\s*`\$\{API_BASE_URL\}([^`]+)`/g)) {
      const template = m[2];
      if (file === "jobPhotos.ts") {
        // The last segment is `${path}`, looked up in PROOF_ENDPOINT: one route per value.
        for (const value of source.matchAll(/:\s*"([a-z]+-photo)"/g)) {
          add(m[1], template.replace(/\$\{path\}$/, value[1]), file);
        }
      } else {
        add(m[1], template, file);
      }
    }

    // fetch(`${API_BASE_URL}/auth/refresh`, { method: "POST", … })
    for (const m of source.matchAll(/\bfetch\(\s*`\$\{API_BASE_URL\}([^`]+)`\s*,\s*\{\s*method:\s*"(\w+)"/g)) {
      add(m[2], m[1], file);
    }
  }

  // De-duplicate (two modules may name the same route).
  const seen = new Set<string>();
  return routes.filter((r) => {
    const key = `${r.method} ${r.template}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function segments(p: string): string[] {
  return p.split("?")[0].split("/").filter(Boolean);
}

export function matches(route: Route, request: Pick<RecordedRequest, "method" | "path">): boolean {
  if (route.method !== request.method) return false;
  const want = segments(route.template);
  const got = segments(request.path);
  return want.length === got.length && want.every((seg, i) => seg === ":param" || seg === got[i]);
}

/** The routes no recorded request matched. Empty means every route the app can call was called. */
export function routesNotExercised(routes: Route[], requests: readonly RecordedRequest[]): Route[] {
  return routes.filter((route) => !requests.some((request) => matches(route, request)));
}
