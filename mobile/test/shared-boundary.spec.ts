/**
 * The app's half of the two-package contract.
 *
 * `client/lib/shared-boundary.spec.ts` states the rule from the web side
 * — nothing under `client/lib` may import `react`, `next`,
 * `@/components/*` or a non-`@/lib` alias. This asserts the mechanism
 * that makes the rule survivable here: the three web-coupled modules are
 * **aliased**, not merely absent.
 *
 * Why that needs its own test. Adding `"@/lib/*": ["../client/lib/*"]` to
 * tsconfig makes `import { http } from "./http"` inside a shared api
 * module *resolve*, which is worse than failing — Metro would bundle the
 * web session layer (`window.localStorage`, a same-origin favicon probe)
 * and the failure would arrive at runtime as `window is not defined`
 * inside a file nobody in this package wrote (E1).
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { isMockMode } from "@shared/api/http";
import { getProducts } from "@shared/api/products";

const metroConfig = readFileSync(path.resolve(__dirname, "../metro.config.js"), "utf8");
const jestConfig = readFileSync(path.resolve(__dirname, "../jest.config.js"), "utf8");

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ALIASES: RESOLVER_ALIASES } = require("./resolver.js") as {
  ALIASES: Record<string, string>;
};

const ALIASED = [
  ["lib/api/http", "src/platform/http.ts"],
  ["lib/auth/session", "src/platform/session.ts"],
  ["lib/api/unreachable", "src/platform/reachability.ts"],
] as const;

describe.each(ALIASED)("%s is redirected, not bundled", (source, shim) => {
  test("metro aliases it", () => {
    expect(metroConfig).toContain(source);
    expect(metroConfig).toContain(shim);
  });

  test("jest mirrors the metro alias", () => {
    // A jest resolver that disagrees with metro tests the web session
    // layer green while the app ships something else.
    expect(jestConfig).toContain(shim);
    expect(Object.values(RESOLVER_ALIASES)).toContain(
      path.resolve(__dirname, "..", shim),
    );
  });
});

test("metro and jest alias exactly the same three modules", () => {
  // Three, and only three. A fourth alias is a fourth place the app and
  // the web can silently disagree, and it belongs in the plan before it
  // belongs in a config file.
  expect(Object.keys(RESOLVER_ALIASES)).toHaveLength(3);
});

test("client/node_modules is out of the graph", () => {
  // Without this a shared file requiring `react` walks up and finds
  // client/node_modules/react — Next's pin — while the app has Expo's.
  // Two Reacts, and "Invalid hook call" naming neither package.
  //
  // Blocked by directory rather than by turning off hierarchical lookup:
  // that also hides a package's own nested dependencies, and it broke
  // `expo-router`'s nested `@expo/metro-runtime` on the first export.
  expect(metroConfig).toContain("config.resolver.blockList");
  expect(metroConfig).toContain('path.join(clientRoot, "node_modules")');
  expect(metroConfig).not.toContain("disableHierarchicalLookup = true");
});

test("the shared modules really do reach the shim", () => {
  // Imported statically at the top of this file on purpose: if the alias
  // were missing, loading `@shared/api/products` would pull
  // client/lib/api/http.ts and the whole suite would fail at import,
  // which is the loudest possible version of this failure.
  expect(typeof getProducts).toBe("function");
  // `false` as a literal is what makes the mock branch statically dead,
  // so 204 KB of lib/data fixtures never reach the phone (DX-4).
  expect(isMockMode()).toBe(false);
});

/**
 * `gift/gift-intent` is neither aliased nor stubbed — it is refused.
 *
 * The three modules above are aliased because the app genuinely needs
 * what they do; `lib/data` is stubbed because 22 shared modules import it
 * statically and Metro does not tree-shake. This one is different: it
 * resolves, it compiles, and it is *wrong on a device* with no symptom.
 * `window` exists on Hermes and `sessionStorage` does not, so
 * `window.sessionStorage.getItem` throws a TypeError that the module's
 * own catch swallows — every read answers `EMPTY_GIFT_INTENT` and every
 * write is discarded, from inside a file whose comments promise the
 * hand-off works.
 *
 * The jest half is the part worth writing down: under jsdom the module
 * **works**, so without this refusal a spec could green-light the exact
 * import that loses a buyer's gift message on a phone.
 */
describe("client/lib/gift/gift-intent is refused, not resolved", () => {
  test("metro throws rather than bundling it", () => {
    expect(metroConfig).toContain("REFUSED");
    expect(metroConfig).toContain("lib/gift/gift-intent");
  });

  test("jest refuses it too, so jsdom cannot green-light the import", () => {
    // Both alias spellings, because the shared tree writes `@/lib/…` and
    // app code writes `@shared/…`, and a mapper covering one of them is
    // a hole shaped exactly like the other.
    for (const spec of ["@shared/gift/gift-intent", "@/lib/gift/gift-intent"]) {
      expect(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require(spec);
      }).toThrow(/silently lost/);
    }
  });

  test("the web still has it — this is the app's rule, not a deletion", () => {
    const source = readFileSync(
      path.resolve(__dirname, "../../client/lib/gift/gift-intent.ts"),
      "utf8",
    );
    expect(source).toContain("sessionStorage");
  });
});
