/**
 * Press every control on a screen, one at a time, and record what each
 * one did.
 *
 * The sweep answers "is there a control here and is it big enough". This
 * answers the next question, which is the one a person actually asks: **does
 * pressing it do anything.** A control that renders, labels itself
 * correctly, measures 44pt and is wired to nothing passes every other
 * check in this repo.
 *
 * The route is re-opened between presses, so one press cannot poison the
 * next, and anything that moves money or destroys data is refused by name
 * rather than by hoping the label reads harmlessly.
 *
 *   node scripts/sim-press-all.mjs <outDir> <route> [route...]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

import { controls, describe, find, press, screenSize, shot, sleep, tap, textOf } from "./sim-drive.mjs";

const UDID = process.env.SIM_UDID ?? "B94678A7-9A8B-49FB-912D-74ACB5184153";
const [OUT, ...ROUTES] = process.argv.slice(2);
const BUNDLE = process.env.BUNDLE ?? "in.homekrafted.app";
const IDB = process.env.IDB ?? `${process.env.HOME}/.local/bin/idb`;

/**
 * Never pressed. Each of these either moves money, ends a session or
 * destroys a row, and a sweep that presses them is a sweep nobody can run
 * twice. The tab bar is excluded for a duller reason: it navigates away
 * from the screen under test, and its own routes are swept separately.
 */
const REFUSE = /place order|pay |cancel this order|request a return|sign out|log out|delete|remove|withdraw|save address|confirm|checkout|add to cart|^added|top up|request a payout|, tab, \d/i;

mkdirSync(OUT, { recursive: true });
const open = (p) => execFileSync("xcrun", ["simctl", "openurl", UDID, `in.homekrafted.app://${p}`], { stdio: "ignore" });
const norm = (s) => s.replace(/\s+/g, " ").trim();


/**
 * Put the app back on `route` with nothing on top of it.
 *
 * A deep link does **not** dismiss a modal sheet — the first run pressed
 * "Set your area", opened the location sheet, re-opened the route, and
 * then reported nineteen working controls as missing because it was
 * reading the screen behind a sheet that was still up. So the dismissal
 * is explicit, and it presses the sheet's own way out rather than
 * guessing at coordinates.
 */
async function reset(route, want) {
  for (let i = 0; i < 3; i += 1) {
    open(route);
    await sleep(2000);
    let tree = describe();
    const escape = ["Close", "Not now", "Cancel"].map((l) => find(l, tree)).find(Boolean);
    if (escape) {
      tap(escape.AXLabel);
      await sleep(1200);
      tree = describe();
    }
    /*
      **A tab route does not remount, so screen state survives a deep
      link.** Pressing "See dishes" on the food tab flipped the view and
      it stayed flipped for the rest of the run — every later lookup of a
      kitchens-view label then failed, and 28 working controls were
      reported unreachable. When the control we came for is not in the
      tree, restart the app: it is slow, and it is the only thing that
      actually puts a tab screen back to its opening state.
    */
    if (!want || find(want, tree)) return tree;
    execFileSync(IDB, ["terminate", BUNDLE, "--udid", UDID], { stdio: "ignore" });
    execFileSync(IDB, ["launch", BUNDLE, "--udid", UDID], { stdio: "ignore" });
    await sleep(6000);
  }
  return describe();
}

const report = [];
for (const route of ROUTES) {
  const before = await reset(route);
  const list = controls(before);
  const baseText = norm(textOf(before));
  const screen = screenSize(before);
  console.log(`\n=== ${route || "(home)"} — ${list.length} controls ===`);

  for (const control of list) {
    const label = control.label;
    if (REFUSE.test(label)) {
      console.log(`  skip  ${label}`);
      report.push({ route, label, outcome: "refused-by-policy" });
      continue;
    }
    await reset(route, label);
    try {
      // Scrolled into view rather than skipped: a grid's twelfth card is
      // as real a control as its first, and "off-screen" was 40% of the
      // first run's verdicts.
      await press(label, { top: 120, bottom: screen.height - 120, tries: 14 });
    } catch (cause) {
      console.log(`  ERR   ${label}: ${String(cause).slice(0, 90)}`);
      report.push({ route, label, outcome: "unreachable", detail: String(cause).slice(0, 200) });
      continue;
    }
    await sleep(2400);
    const after = describe();
    const afterText = norm(textOf(after));
    const changed = afterText !== baseText;
    const slug = label.replace(/[^a-z0-9]+/gi, "-").slice(0, 40);
    if (changed) shot(join(OUT, `${(route || "home").replace(/\W+/g, "-")}--${slug}.png`));
    console.log(`  ${changed ? "ok  " : "DEAD"}  ${label}`);
    report.push({
      route,
      label,
      outcome: changed ? "changed" : "no-change",
      after: afterText.slice(0, 200),
    });
  }
}

writeFileSync(join(OUT, "press.json"), JSON.stringify(report, null, 2));
const dead = report.filter((r) => r.outcome === "no-change");
console.log(`\n${report.length} controls · ${dead.length} produced no visible change`);
for (const d of dead) console.log(`  DEAD  ${d.route || "(home)"} :: ${d.label}`);
console.log(`report: ${join(OUT, "press.json")}`);
