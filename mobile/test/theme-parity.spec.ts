/**
 * The theme is generated, so this asserts two things a reader cannot see:
 * that the committed file is **current**, and that every `--hk-*` the web
 * ships has somewhere to live here.
 *
 * The second is UC5's actual deliverable. `client/lib/tokens.ts` is the
 * cautionary case — it was written by hand against `tokens.css` alone, and
 * so it still carries `--hk-muted: #8A8070`, the value measuring 3.50:1 on
 * the canvas that `tokens.extend.css` exists to correct, on a token used
 * 306 times. A hand-kept mirror does not stay a mirror.
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  TOKEN_NAMES,
  colors,
  families,
  misc,
  radius,
  shadow,
  space,
  type,
} from "@/theme/tokens.generated";

const ROOT = path.resolve(__dirname, "..");
const STYLES = path.resolve(ROOT, "../client/styles");
const GENERATED = path.resolve(ROOT, "src/theme/tokens.generated.ts");

function cssTokenNames(file: string): string[] {
  const css = readFileSync(path.join(STYLES, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  return [...css.matchAll(/--hk-([a-z0-9-]+)\s*:/gi)].map((m) => m[1]);
}

function camel(kebab: string): string {
  return kebab.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

test("the committed theme is what the generator produces today", () => {
  const out = path.join(mkdtempSync(path.join(tmpdir(), "hk-theme-")), "tokens.generated.ts");
  execFileSync("node", [path.join(ROOT, "scripts/generate-theme.mjs"), "--out", out], {
    cwd: ROOT,
  });
  expect(readFileSync(out, "utf8")).toBe(readFileSync(GENERATED, "utf8"));
});

test("every --hk-* in both stylesheets reached the theme", () => {
  const declared = [
    ...new Set([...cssTokenNames("tokens.css"), ...cssTokenNames("tokens.extend.css")]),
  ].sort();
  expect(declared).toEqual([...TOKEN_NAMES].sort());
});

test("every token is reachable from an exported bucket, not merely listed", () => {
  // The check above compares two parses of the same files and would pass
  // on a generator that classified everything into a bucket nothing
  // exports. This is the one that actually answers UC5's requirement —
  // "a spec failing when any --hk-* has no theme key".
  const buckets: Record<string, object> = { colors, space, radius, type, shadow, misc };
  const reachable = new Set(Object.values(buckets).flatMap((b) => Object.keys(b)));

  // Four names are deliberately not their own key. The three font stacks
  // collapse into `families` (a CSS stack is one name in RN — see
  // theme/fonts.ts), and the two shadows are keyed by their suffix
  // because `shadow.shadowCard` reads badly.
  const RENAMED: Record<string, () => boolean> = {
    fontDisplay: () => families.display === misc.fontDisplay,
    fontBody: () => families.body === misc.fontBody,
    fontMono: () => families.mono === misc.fontMono,
    shadowCard: () => "card" in shadow,
    shadowStage: () => "stage" in shadow,
  };

  const orphans = TOKEN_NAMES.map(camel).filter(
    (key) => !reachable.has(key) && !(RENAMED[key]?.() ?? false),
  );
  expect(orphans).toEqual([]);
});

test("the extend layer's two overrides are the values that landed", () => {
  // These are the whole reason the theme is generated rather than ported.
  expect(colors.muted).toBe("#766c5d"); // not tokens.css's #8A8070 (3.50:1 on the canvas)
  expect(colors.muted2).toBe("#6f6a5e"); // not #7A7568 (4.14:1)
  expect(misc.dur).toBe(360); // not tokens.css's 280ms
});

test("the extend layer's added tokens exist, not just the overrides", () => {
  // `client/lib/tokens.ts` has none of these, which is the other half of
  // why porting it would have been wrong.
  for (const name of [
    "onPine",
    "goldTextSm",
    "whatsappText",
    "terracottaText",
    "footerInk",
    "footerMono",
  ]) {
    expect(colors).toHaveProperty(name);
  }
  expect(misc).toHaveProperty("pageTitle");
});

test("a clamp is a resolvable range, never a string", () => {
  // `lib/tokens.ts` records --hk-h1's size as the string "34-58px", which
  // no layout can consume. This is the fix, asserted.
  expect(type.h1.size).toEqual({ min: 34, vw: 4.4, max: 58 });
  expect(misc.pageTitle).toEqual({ min: 30, vw: 3.4, max: 40 });
});

test("every type role names a font family that is actually loaded", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { FONT_MAP } = require("@/theme/fonts") as { FONT_MAP: Record<string, unknown> };
  for (const [role, t] of Object.entries(type)) {
    expect(Object.keys(FONT_MAP)).toContain(t.fontFamily);
    expect(role).toBeTruthy();
  }
});

test("camelCasing is reversible enough to look a token up", () => {
  expect(camel("gold-text-sm")).toBe("goldTextSm");
  expect(camel("r-pill")).toBe("rPill");
});
