/**
 * Gold never carries words, and this is what makes that survive review.
 *
 * `--hk-gold` is 3.2:1 on white and 2.9:1 on the canvas. The web rule
 * once carved out "pure decoration (eyebrows, view-all)"; the 2026-08-08
 * contrast audit deleted the carve-out, because an eyebrow labels a
 * section and "View all" is a link — both are words somebody reads, and
 * axe fails them. `--hk-gold-text-sm` exists for exactly this, and
 * `--hk-whatsapp-text` and `--hk-terracotta-text` are the same shape.
 *
 * The type system already makes the mistake hard: `<Text color=…>` takes
 * a `TextColor`, and the fill shades are not in that union. This catches
 * the way past it — an explicit `style={{ color: … }}` — and the raw hex,
 * which no autocomplete would have stopped.
 *
 * Structural spec, so the two rules apply: **strip comments before
 * scanning** (this repo quotes colour names in prose constantly, and a
 * scan that counts a comment as code fails open), and **keep the
 * allowlist a registry with a stated reason per entry**.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { colors } from "@/theme/tokens.generated";

/*
  The shared scanner, not a local copy (2026-09-06). Every spec carried
  the same one-line regex and it failed open: a route pattern in prose
  ("/seller" plus a star) reads as a comment opener and swallows every
  line to the next closer. Imported from `client/lib` so the two packages
  cannot disagree about what a scan can see.
*/
import { stripComments } from "@shared/testing/strip-comments";

const SRC = path.resolve(__dirname, "../src");
const APP = path.resolve(__dirname, "../app");

/** Fills, borders and rules — never words. */
const FILL_ONLY = ["gold", "goldBright", "whatsapp", "whatsappDeep", "goldBorder"];

/** The same values typed in by hand, which no import ban would catch. */
const FILL_ONLY_HEX = ["#b98724", "#e4c874", "#1fa855", "#128c3e", "#e4cf8f"];

/**
 * Files allowed to set one of these as a `color`, each with its reason.
 * A rename fails the build here rather than silently widening the rule.
 */
const ALLOWED: Record<string, string> = {
  // (empty — nothing has earned an exception yet)
};

/**
 * Colours with no token behind them, hardcoded on purpose. The repo's
 * rule for a missing value is to hardcode it locally with a comment and
 * flag it — never to invent a token name and drop it into the design
 * system — so these are listed here with the same reason attached.
 */
const LOCAL_GAPS = [
  // The terracotta tint. `tokens.css` has `--hk-terracotta` (the fill)
  // and the extend layer has `--hk-terracotta-text`, but no tint; the web
  // hardcodes this same value in `TransactionRow.module.css`. Used by
  // Notice's danger tone and Badge's terracotta tone.
  "#f6e7e0",
];


function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith(".generated.ts")) out.push(full);
  }
  return out;
}

const files = [...sourceFiles(SRC), ...sourceFiles(APP)];

test("the scan has something to scan", () => {
  // A structural spec over an empty file list passes and proves nothing.
  expect(files.length).toBeGreaterThan(5);
});

describe.each(files.map((f) => [path.relative(path.resolve(__dirname, ".."), f), f]))(
  "%s",
  (label, file) => {
    const code = stripComments(readFileSync(file, "utf8"));

    test("sets no fill-only colour as text", () => {
      if (ALLOWED[label]) return;
      // `(?<![A-Za-z])color:` so backgroundColor / borderColor /
      // shadowColor / tintColor are not matched — those are the correct
      // uses of these tokens and the whole point of keeping them.
      const offenders = [
        ...code.matchAll(/(?<![A-Za-z])color:\s*(?:colors\.(\w+)|["'](#[0-9a-fA-F]{3,8})["'])/g),
      ]
        .map((m) => m[1] ?? m[2]?.toLowerCase())
        .filter((v): v is string => Boolean(v))
        .filter((v) => FILL_ONLY.includes(v) || FILL_ONLY_HEX.includes(v));

      expect(offenders).toEqual([]);
    });

    test("invents no colour of its own", () => {
      // Caught the A0 smoke screen typing `#1F3D2B` for a heading — near
      // `--hk-pine-deep` (#1b3327) and equal to nothing. A near-miss on a
      // brand colour is worse than an obvious one: it looks deliberate.
      // Same rule as the web's "CSS Modules consuming token vars, not
      // scattered hex", one layer down.
      if (ALLOWED[label]) return;
      const known = new Set<string>(Object.values(colors));
      const invented = [...code.matchAll(/["'](#[0-9a-fA-F]{6})["']/g)]
        .map((m) => m[1].toLowerCase())
        .filter((hex) => !known.has(hex) && !LOCAL_GAPS.includes(hex));

      expect(invented).toEqual([]);
    });

    test("takes its text colour from the curated set", () => {
      // `textColors` is the union `<Text color=…>` accepts. A component
      // reaching into `colors` for a text colour has stepped around it,
      // and the next person to do that picks the 3.2:1 one.
      if (ALLOWED[label]) return;
      const raw = [...code.matchAll(/(?<![A-Za-z])color:\s*colors\.(\w+)/g)].map((m) => m[1]);
      expect(raw).toEqual([]);
    });
  },
);
