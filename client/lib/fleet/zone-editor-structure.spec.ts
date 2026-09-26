import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "@/lib/testing/strip-comments";

/**
 * Structural checks on the cell editor's source — the rules that are easy to
 * undo by accident and invisible until somebody presses a key.
 *
 * The client test environment is `node` with no DOM, so what can be pinned
 * here is what the source says: **the widget's keyboard model** (one tab stop,
 * arrow keys, Space/Enter, Escape), **that no cell id reaches a human-visible
 * attribute or text node**, **that the coverage panel prints no address or
 * coordinate**, and the portal kit's own rules (no `window.confirm`, a
 * conflict rendered in a danger Notice). Comments are stripped first
 * (`lib/testing/strip-comments.ts`): this repo quotes attributes in prose
 * constantly, and a scan that counts a comment as code fails open.
 *
 * What it cannot show is that the plot looks right or that a key press lands
 * where intended — nothing here is rendered. `neighbourInDirection` is the
 * pure half, tested in `zone-plot.spec.ts`; the rest is for a person to press.
 */

const CLIENT_ROOT = join(__dirname, "..", "..");
const source = (relative: string): string => stripComments(readFileSync(join(CLIENT_ROOT, relative), "utf8"));

const PLOT = source("components/admin/fleet/ZoneCellPlot.tsx");
const EDITOR = source("components/admin/fleet/ZoneCellEditor.tsx");
const COVERAGE = source("components/admin/fleet/ZoneCoveragePanel.tsx");
const LIST = source("components/admin/fleet/ZonesClient.tsx");
const FORM = source("components/admin/fleet/ZoneForm.tsx");
const ALL: Record<string, string> = { PLOT, EDITOR, COVERAGE, LIST, FORM };

describe("the plot is one keyboard widget", () => {
  it("is a multi-select listbox of options, each with its own accessible name", () => {
    expect(PLOT).toContain('role="listbox"');
    expect(PLOT).toContain('aria-multiselectable="true"');
    expect(PLOT).toContain('role="option"');
    expect(PLOT).toMatch(/aria-selected=\{/);
    expect(PLOT).toMatch(/aria-label=\{view\.name\}/);
    expect(PLOT).toMatch(/aria-disabled=\{/);
  });

  it("has exactly one tab stop: the active cell is 0 and every other cell is −1", () => {
    expect(PLOT).toMatch(/tabIndex=\{view\.cell === activeCell \? 0 : -1\}/);
    // And nothing else in the widget is focusable by tab.
    expect(PLOT.match(/tabIndex=/g)).toHaveLength(1);
  });

  it("moves with the arrow keys by the pure neighbour function, toggles on Space and Enter, and leaves on Escape", () => {
    for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) expect(PLOT).toContain(key);
    expect(PLOT).toContain("neighbourInDirection(");
    expect(PLOT).toMatch(/event\.key === " " \|\| event\.key === "Enter"/);
    expect(PLOT).toContain('event.key === "Escape"');
    // Space must not scroll the page, and a held key must not flicker a cell on and off.
    expect(PLOT).toMatch(/event\.preventDefault\(\);\s*if \(!event\.repeat\) onToggle\(activeCell\)/);
  });

  it("keeps the focus ring, the marks and the labels out of the accessibility tree", () => {
    expect(PLOT).toMatch(/<g className=\{styles\.decor\} aria-hidden="true">/);
    expect(PLOT).toMatch(/<p className=\{styles\.caption\} aria-hidden="true">/);
  });

  it("names a cell with no <title>, which beside an aria-label would be read twice — the caption shows the same words instead", () => {
    expect(PLOT).not.toMatch(/<title\b/);
  });

  it("keeps inline style to the one dynamic value there is: the plot's size, which follows the zoom", () => {
    expect(PLOT.match(/style=\{\{/g)).toHaveLength(1);
    expect(PLOT).toMatch(/style=\{\{ width: `\$\{zoom \* 100\}%`/);
  });
});

describe("no cell id reaches a person", () => {
  // The id is `cell` on a grid record or a view. It may be a key, a callback argument or a map key — never a label, a title, a data attribute, a text node or a sentence.
  const VISIBLE: [string, RegExp][] = [
    ["an aria-label", /aria-(?:label|description|valuetext)=\{[^}]*\.cell\b[^}]*\}/],
    ["a title attribute", /\btitle=\{[^}]*\.cell\b[^}]*\}/],
    ["a data attribute", /\bdata-[\w-]+=\{[^}]*\.cell\b[^}]*\}/],
    ["a text node", />\s*\{[^}]*\.cell\s*\}\s*</],
    ["a template literal", /`[^`]*\$\{[^}]*\.cell\b[^}]*\}[^`]*`/],
  ];

  /** A React `key` is the one place an id legitimately becomes a string, and it is never rendered. */
  const withoutKeys = (code: string): string => code.replace(/\bkey=\{`[^`]*`\}/g, "key={KEY}").replace(/\bkey=\{[^`{}]*\}/g, "key={KEY}");

  it.each(Object.entries(ALL))("%s never puts a cell in a label, title, data attribute, text node or sentence", (_name, code) => {
    const scanned = withoutKeys(code);
    const found = VISIBLE.filter(([, pattern]) => pattern.test(scanned)).map(([what]) => what);
    expect(found).toEqual([]);
  });

  it("recognises each way an id could leak, and lets a key through", () => {
    const leaks = [
      "<path aria-label={view.cell} />",
      "<path title={view.cell} />",
      "<path data-cell={view.cell} />",
      "<span>{view.cell}</span>",
      "const text = `Cell ${view.cell} is free`;",
    ];
    for (const leak of leaks) {
      expect(VISIBLE.some(([, pattern]) => pattern.test(withoutKeys(leak)))).toBe(true);
    }
    const fine = ["<path key={view.cell} />", "<path key={`add-${view.cell}`} d={view.d} />", "onClick={() => onToggle(view.cell)}"];
    for (const line of fine) {
      expect(VISIBLE.some(([, pattern]) => pattern.test(withoutKeys(line)))).toBe(false);
    }
  });
});

describe("the editor follows the portal kit", () => {
  it("has no window.confirm, prompt or alert anywhere in the zone screens", () => {
    for (const [name, code] of Object.entries(ALL)) {
      expect({ name, found: /\bwindow\.(?:confirm|prompt|alert)\b|\b(?:confirm|prompt|alert)\(/.test(code) }).toEqual({ name, found: false });
    }
  });

  it("renders a 409 verbatim in a danger Notice, and reads the map again", () => {
    expect(EDITOR).toMatch(/error instanceof ApiError && error\.status === 409/);
    expect(EDITOR).toMatch(/<Notice tone="danger" title="The cells were not saved">\s*<p>\{conflict\}<\/p>/);
    expect(EDITOR).toMatch(/setConflict\(apiErrorMessage\(error,[^)]*\)\);\s*setSaveError\([^)]*\);\s*setReload\(/);
  });

  it("enables Save from isDirty, resets the baseline after a save, and goes back through a two-step when there is unsaved work", () => {
    expect(EDITOR).toMatch(/const dirty = isDirty\(baseline, working\)/);
    expect(EDITOR).toMatch(/<SaveBar[\s\S]*dirty=\{dirty\}/);
    expect(EDITOR).toMatch(/const updated = await setZoneCells\(zone\.id, sent\);\s*setBaseline\(sent\)/);
    expect(EDITOR).toMatch(/function askBack\(\) \{[\s\S]*?if \(!dirty\) \{\s*onBack\(\);\s*return;\s*\}\s*setLeaving\(true\)/);
    expect(EDITOR).toContain("onEscape={askBack}");
  });

  it("shows the leave step only while something is unsaved, and closes it on Save or on another edit — never 'You have 0 unsaved changes'", () => {
    // Found in a browser: Escape opened the step, Save was pressed instead, and the step stayed up over a saved map.
    // (Derived from `dirty` at render rather than an effect that sets state: that is a cascading render, and lint refuses it.)
    expect(EDITOR).toMatch(/\{leaving && dirty \? \(/);
    expect(EDITOR).toMatch(/async function handleSave\(\) \{[\s\S]*?setLeaving\(false\);[\s\S]*?setSaving\(true\)/);
    expect(EDITOR).toMatch(/setLeaving\(false\);\s*setWorking\(\(current\) => toggleCell\(current, cell\)\)/);
  });

  it("says a failed read with Try again, on the map and on the coverage panel — never an empty plot or zeros", () => {
    expect(EDITOR).toContain("Try again");
    expect(EDITOR).toMatch(/if \(!answer \|\| !Array\.isArray\(answer\.cells\)\) throw/);
    expect(COVERAGE).toContain("Try again");
    expect(COVERAGE).toMatch(/if \(failed\) \{[\s\S]*?Coverage did not load/);
    expect(LIST).toMatch(/\.catch\(\(\) => \{[\s\S]*?setCoverageAnswer\(\{ token: coverageToken, failed: true \}\)/);
  });

  it("announces the count as it changes", () => {
    expect(EDITOR).toMatch(/role="status" aria-atomic="true">\s*\{cellSummary\(/);
  });
});

describe("the coverage panel prints no address and no coordinate", () => {
  it("names a kitchen by its name and its coarse area label only", () => {
    expect(COVERAGE).not.toMatch(/\b(?:lat|lng|latitude|longitude|pickup|address|addressLine)/i);
    expect(COVERAGE).toMatch(/noZoneCoversKitchen\(kitchen\.name, kitchen\.location\)/);
  });
});

describe("the zone list tells the truth about which geometry decides", () => {
  it("reads it from the coverage answer and passes it to every sentence that depends on it", () => {
    expect(LIST).toMatch(/const cellsDecide = coverage \? coverage\.cellsDecide : undefined/);
    expect(LIST).toContain("zoneRules(cellsDecide)");
    expect(LIST).toContain("closeZoneCopy(zone.name, cellsDecide)");
    expect(LIST).toContain("zoneCircleLine(zone, cellsDecide)");
    expect(LIST).toContain("honestyBanner(coverage.cellsDecide)");
    expect(FORM).toContain("zoneDetailsDescription(editing, cellsDecide)");
  });

  it("no longer says the circle editor is a stopgap that a later release replaces", () => {
    for (const code of Object.values(ALL)) expect(code).not.toMatch(/stopgap|later release/i);
  });
});
