/**
 * Walk every screen on a booted simulator and record what is on it.
 *
 * Three questions per screen, the same three the web smoke test asks —
 * because they are the ones this codebase has got wrong repeatedly:
 *
 *   1. does it render at all, or sit on a loading line?
 *   2. is every control reachable **by accessibility label** (which is
 *      what a VoiceOver user has), and is every one of them ≥44pt?
 *   3. does the signed-out state offer a door rather than a wall?
 *
 * It navigates by deep link, which is only a test device: the shipping
 * app uses Universal Links and registers no custom scheme in production.
 *
 *   node scripts/sim-sweep.mjs [outDir]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

import { controls, describe, shot, sleep, textOf } from "./sim-drive.mjs";

const UDID = process.env.SIM_UDID ?? "B94678A7-9A8B-49FB-912D-74ACB5184153";
const SCHEME = "in.homekrafted.app";
const OUT = process.argv[2] ?? "/tmp/claude-502/sweep";

/** Every route the app has, in the order somebody would meet them. */
const ROUTES = [
  ["home", ""],
  ["food", "(tabs)/food"],
  ["gifts", "(tabs)/gifts"],
  ["orders", "(tabs)/orders"],
  ["account", "(tabs)/account"],
  ["search", "search"],
  ["snacks", "snacks"],
  ["hamper", "hamper"],
  ["collections", "collections"],
  ["cart", "cart"],
  ["checkout", "checkout"],
  ["wallet", "wallet"],
  ["login", "login"],
  ["forgot-password", "forgot-password"],
  ["set-password", "set-password"],
  ["account-addresses", "account/addresses"],
  ["account-profile", "account/profile"],
  ["account-wishlist", "account/wishlist"],
  ["account-following", "account/following"],
  ["account-reviews", "account/reviews"],
  ["account-notifications", "account/notifications"],
  ["account-referrals", "account/referrals"],
  ["account-subscriptions", "account/subscriptions"],
  ["account-support", "account/support"],
];

/**
 * Copy that means the screen never finished.
 *
 * Anchored, because the loose version matched "House**warming**" on the
 * occasions list and reported a working screen as hung — a test that
 * cries wolf gets ignored, which is the same failure as one that stays
 * silent.
 */
const STUCK = /\bLoading\b|Warming up|Checking today|Still going|Loading…/i;
/** The accessibility floor: nothing you can press may be under this. */
const MIN_TARGET = 44;

function open(path) {
  execFileSync("xcrun", ["simctl", "openurl", UDID, `${SCHEME}://${path}`], { stdio: "ignore" });
}

mkdirSync(OUT, { recursive: true });

const report = [];
for (const [name, path] of ROUTES) {
  open(path);
  await sleep(2600);

  let tree;
  try {
    tree = describe();
  } catch (cause) {
    report.push({ name, path, error: String(cause).slice(0, 200) });
    continue;
  }

  const text = textOf(tree);
  const press = controls(tree);
  /*
    `shot`, not `idb screenshot` directly. idb's screenshot goes through
    its own companion and answers "No Image available to encode" whenever
    that companion and the device's framebuffer disagree — reliably after
    a headless `simctl boot`, which is how this sweep is usually run.
    `shot` reads the display through `simctl io` instead.
  */
  shot(join(OUT, `${name}.png`));

  /**
   * A `TextInput`'s accessibility frame is reported **2pt smaller in each
   * dimension than its layout box** — measured on a simulator: a field
   * and a button in the same container, both `minHeight: 44`, report
   * 360×42 and 362×44. So a text field is allowed that inset rather than
   * flagged on every form in the app. Everything else is measured
   * against the real floor.
   */
  const AX_INSET = 2;
  const floorFor = (c) =>
    c.type === "TextField" || c.type === "SecureTextField" ? MIN_TARGET - AX_INSET : MIN_TARGET;
  /*
    Half a point of slack. A field laid out at exactly the floor reports
    41.666… on a 3× screen, which is `< 42` and was flagged on every form
    in the app — a rounding artefact presented as an accessibility
    failure, which is the wolf-crying this sweep keeps having to unlearn.
  */
  const EPSILON = 0.5;
  const under = press.filter(
    (c) =>
      c.frame.width < floorFor(c) - EPSILON || c.frame.height < floorFor(c) - EPSILON,
  );
  /**
   * A `hitSlop` is invisible to the accessibility tree, so a control that
   * pays for its target that way declares it with a `testID`
   * (`src/components/tap-target.ts`). Split out rather than dropped: a
   * tag is a claim somebody made, not a measurement, and eight of these
   * were flagged on every single run until they were split — a check that
   * cries wolf gets ignored.
   */
  const HIT_SLOP_TAG = "tap44-hitslop";
  const small = under.filter((c) => c.id !== HIT_SLOP_TAG);
  const slopped = under.filter((c) => c.id === HIT_SLOP_TAG);
  const unlabelled = press.filter((c) => !c.label.trim());

  report.push({
    name,
    path,
    controls: press.length,
    stuck: STUCK.test(text),
    unlabelled: unlabelled.length,
    // Reported, not asserted: a 40pt-tall row inside a scroll list is a
    // real finding, and so is a 20pt chip, but the two are worth
    // different amounts and a person should read them.
    undersized: small.map((c) => `${c.label} (${Math.round(c.frame.width)}×${Math.round(c.frame.height)})`),
    hitSlopDeclared: slopped.map((c) => `${c.label} (${Math.round(c.frame.width)}×${Math.round(c.frame.height)})`),
    text: text.slice(0, 1200),
  });

  const flag = [];
  if (report.at(-1).stuck) flag.push("STUCK");
  if (unlabelled.length) flag.push(`${unlabelled.length} UNLABELLED`);
  if (small.length) flag.push(`${small.length} under ${MIN_TARGET}pt`);
  if (slopped.length) flag.push(`${slopped.length} hitSlop`);
  console.log(
    `${flag.length ? "!" : " "} ${name.padEnd(24)} ${String(press.length).padStart(3)} controls  ${flag.join(", ")}`,
  );
}

writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
console.log(`\nreport: ${join(OUT, "report.json")}`);
