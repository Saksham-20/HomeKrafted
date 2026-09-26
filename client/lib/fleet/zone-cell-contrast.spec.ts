import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The cell editor's colours, measured against the real tokens.
 *
 * `CLAUDE.md`: every new surface owes a contrast pass. The plot is drawn from
 * state colours and tints, and the failure mode is quiet — a hatch that vanishes
 * on a tint, a tick that a lighter pine would turn to 2.9:1 — so this reads the
 * stylesheets and the two token files, resolves each rule's `var(--hk-…)` to its
 * hex, and checks the ratio. Change a token or a rule and a pair that no longer
 * clears its floor fails here, naming the pair.
 *
 * The floors are WCAG 2.2's: **4.5:1** for anything that is text or a glyph
 * (the tick, the dash, a label), **3:1** for a shape or line somebody has to see
 * to use the control (1.4.11). The pairs are the ones a person actually meets —
 * a stroke against the surface it is drawn on, a glyph against the fill beneath
 * it. Cells and their marks are drawn on `--hk-surface`, so that is the ground.
 * (A colour is never the only cue either — see the stylesheet header — but each
 * cue still has to be visible.)
 *
 * The spec reads CSS as text, so it is deliberately picky about rule shapes: a
 * class it cannot find throws, which is what makes a rename fail the build
 * instead of quietly checking nothing.
 */

const CLIENT_ROOT = join(__dirname, "..", "..");
const read = (path: string): string => readFileSync(join(CLIENT_ROOT, path), "utf8");

const PLOT_CSS = read("components/admin/fleet/ZoneCellPlot.module.css");
const EDITOR_CSS = read("components/admin/fleet/ZoneCellEditor.module.css");
const COVERAGE_CSS = read("components/admin/fleet/ZoneCoveragePanel.module.css");

const stripCssComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** `--hk-name: #hex;` from tokens.css then tokens.extend.css — the later file overrides, as the cascade does. */
function loadTokens(): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const file of ["styles/tokens.css", "styles/tokens.extend.css"]) {
    for (const match of stripCssComments(read(file)).matchAll(/(--hk-[\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g)) {
      tokens.set(match[1], match[2]);
    }
  }
  return tokens;
}

const TOKENS = loadTokens();

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.replace(/./g, (c) => c + c) : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

/** WCAG relative luminance. */
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

interface Rule {
  selectors: string[];
  body: string;
}

function parseRules(css: string): Rule[] {
  const rules: Rule[] = [];
  for (const match of stripCssComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    rules.push({ selectors: match[1].split(",").map((s) => s.trim()), body: match[2] });
  }
  return rules;
}

/**
 * The hex a rule gives a property, through its first `var(--hk-…)`. The last
 * rule that names the selector wins, as in the cascade. Throws when the class or
 * property is not there — a rename must fail loudly.
 */
function colourOf(css: string, selector: string, property: string): string {
  const rules = parseRules(css).filter((rule) => rule.selectors.includes(selector));
  for (const rule of [...rules].reverse()) {
    const declaration = new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+)`).exec(rule.body);
    if (!declaration) continue;
    const token = /var\((--hk-[\w-]+)/.exec(declaration[1]);
    if (!token) throw new Error(`${selector} { ${property} } does not use a --hk token: ${declaration[1].trim()}`);
    const hex = TOKENS.get(token[1]);
    if (!hex) throw new Error(`${token[1]} (used by ${selector}) is not a hex token in tokens.css or tokens.extend.css`);
    return hex;
  }
  throw new Error(`no ${selector} { ${property} } in the stylesheet`);
}

const plot = (selector: string, property: string) => colourOf(PLOT_CSS, selector, property);
const editor = (selector: string, property: string) => colourOf(EDITOR_CSS, selector, property);

const SURFACE = TOKENS.get("--hk-surface")!;

describe("the token reader", () => {
  it("resolves the overridden tokens the way the cascade does — extend wins over tokens.css", () => {
    // tokens.css ships --hk-muted #8A8070; tokens.extend.css corrects it to #766c5d.
    expect(TOKENS.get("--hk-muted")?.toLowerCase()).toBe("#766c5d");
    expect(SURFACE.toLowerCase()).toBe("#ffffff");
  });

  it("computes WCAG ratios: black on white is 21:1, and white on white is 1:1", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    // #767676 on white is the well-known 4.54:1 grey.
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });

  it("throws on a class it cannot find, so a rename cannot make a check quietly pass", () => {
    expect(() => plot(".doesNotExist", "fill")).toThrow(/no \.doesNotExist/);
    expect(() => plot(".mine", "no-such-property")).toThrow(/no \.mine/);
  });
});

describe("this zone's cells (solid pine + a tick)", () => {
  it("are visible against the surface: the fill clears 3:1", () => {
    expect(contrastRatio(plot(".mine", "fill"), SURFACE)).toBeGreaterThanOrEqual(3);
  });

  it("carry a tick that reads on the fill, and on the hover fill — 4.5:1", () => {
    const tick = plot(".check", "stroke");
    expect(contrastRatio(tick, plot(".mine", "fill"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(tick, plot(".mine:hover", "fill"))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("cells nobody holds (hollow)", () => {
  it("have an edge you can see: the outline clears 3:1 on the surface", () => {
    expect(contrastRatio(plot(".free", "stroke"), SURFACE)).toBeGreaterThanOrEqual(3);
  });
});

describe("unsaved changes (a gold ring, a dashed gold outline, a dash)", () => {
  it("draw an added cell's ring so it shows on both the surface and the pine beside it — 3:1", () => {
    const ring = plot(".outlineAdded", "stroke");
    expect(contrastRatio(ring, SURFACE)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(ring, plot(".mine", "fill"))).toBeGreaterThanOrEqual(3);
  });

  it("draw a removed cell's dashed outline so it shows on the surface — 3:1", () => {
    expect(contrastRatio(plot(".outlineRemoved", "stroke"), SURFACE)).toBeGreaterThanOrEqual(3);
  });

  it("draw the removed cell's dash in the small-text gold, which is the token for gold that must be read — 4.5:1", () => {
    expect(contrastRatio(plot(".minus", "stroke"), SURFACE)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("another zone's cells (a hatch over a tint)", () => {
  const TINTS = [".tint0", ".tint1", ".tint2", ".tint3"].map((selector) => ({ selector, hex: plot(selector, "fill") }));

  it("uses four different tints, so neighbouring zones can be told apart at all", () => {
    expect(new Set(TINTS.map((t) => t.hex.toLowerCase())).size).toBe(4);
  });

  it.each(TINTS)("keeps the hatch line visible on $selector — 3:1", ({ hex }) => {
    expect(contrastRatio(plot(".hatchLine", "stroke"), hex)).toBeGreaterThanOrEqual(3);
  });

  it.each(TINTS)("keeps the cell's edge visible against the surface beside $selector — 3:1", () => {
    expect(contrastRatio(plot(".other", "stroke"), SURFACE)).toBeGreaterThanOrEqual(3);
  });

  it.each(TINTS)("keeps a zone's name readable over $selector — ink on the tint, 4.5:1", ({ hex }) => {
    expect(contrastRatio(plot(".zoneLabel", "fill"), hex)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("labels and the focus ring", () => {
  it("reads a zone name and a landmark name against the halo behind them — 4.5:1", () => {
    expect(contrastRatio(plot(".zoneLabel", "fill"), plot(".zoneLabel", "stroke"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(plot(".landmarkLabel", "fill"), plot(".landmarkLabel", "stroke"))).toBeGreaterThanOrEqual(4.5);
  });

  it("draws a landmark's dot so it shows — 3:1", () => {
    expect(contrastRatio(plot(".dot", "stroke"), SURFACE)).toBeGreaterThanOrEqual(3);
  });

  it("draws the focus ring as two lines, so one of them shows on anything: ink on white clears 4.5, and the white outer line shows over pine at 3", () => {
    const outer = plot(".ringOuter", "stroke");
    expect(contrastRatio(plot(".ringInner", "stroke"), outer)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(outer, plot(".mine", "fill"))).toBeGreaterThanOrEqual(3);
  });

  it("reads the caption under the plot — 4.5:1 on the surface", () => {
    expect(contrastRatio(plot(".caption", "color"), SURFACE)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the key beside the map", () => {
  it("draws its tick and dash swatches so the glyphs read: white on pine, dark gold on white — 4.5:1", () => {
    expect(contrastRatio(editor(".swatch", "color"), editor(".swatchMine", "background"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(editor(".swatchRemoved", "color"), editor(".swatch", "background"))).toBeGreaterThanOrEqual(4.5);
  });

  it("shows the hollow swatch's edge — 3:1", () => {
    expect(contrastRatio(editor(".swatch", "border"), SURFACE)).toBeGreaterThanOrEqual(3);
  });

  it("keeps its small text readable on white: the hint, the counts and the 'closed' tag — 4.5:1", () => {
    for (const selector of [".hint", ".count", ".closedTag"]) {
      expect(contrastRatio(editor(selector, "color"), SURFACE)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps ink readable on the gold tint behind the held-cell note and the leave sentence — 4.5:1", () => {
    const tint = editor(".heldNote", "background");
    expect(contrastRatio(editor(".heldNote", "color"), tint)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(editor(".confirmText", "color"), editor(".confirm", "background"))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the coverage panel's figures and captions readable on white — 4.5:1", () => {
    expect(contrastRatio(colourOf(COVERAGE_CSS, ".figure dt", "color"), SURFACE)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colourOf(COVERAGE_CSS, ".figure dd", "color"), SURFACE)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colourOf(COVERAGE_CSS, ".more", "color"), SURFACE)).toBeGreaterThanOrEqual(4.5);
  });
});
