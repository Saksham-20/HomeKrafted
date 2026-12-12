/**
 * A small driver for exercising the app on a booted iOS simulator.
 *
 * `idb` exposes the **accessibility tree**, not pixels, so this drives by
 * label rather than by coordinate — which is the same thing a screen
 * reader does, and it means a control this cannot find is a control
 * somebody using VoiceOver could not reach either. Every tap goes through
 * a label lookup for exactly that reason.
 *
 *   node scripts/sim-drive.mjs describe            # the current screen
 *   node scripts/sim-drive.mjs tap "Sign in"       # tap by label
 *   node scripts/sim-drive.mjs type "hello"
 *   node scripts/sim-drive.mjs shot out.png
 *   node scripts/sim-drive.mjs controls            # every tappable label
 *
 * `UDID` and `BUNDLE` come from the environment so a second simulator or
 * a renamed bundle does not need an edit here.
 */
import { execFileSync } from "node:child_process";

const UDID = process.env.SIM_UDID ?? "B94678A7-9A8B-49FB-912D-74ACB5184153";
const IDB = process.env.IDB ?? `${process.env.HOME}/.local/bin/idb`;

export function idb(args, opts = {}) {
  return execFileSync(IDB, [...args, "--udid", UDID], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
}

export function describe() {
  return JSON.parse(idb(["ui", "describe-all"]));
}

/** Everything a person could press, in reading order. */
export function controls(tree = describe()) {
  // "CheckBox" is here because that is what iOS calls a React Native
  // `accessibilityRole="switch"` — the notification preference toggles
  // reported as 24 CheckBoxes and the sweep counted zero controls on a
  // screen that is nothing but controls.
  const TAPPABLE = new Set([
    "Button",
    "Link",
    "TextField",
    "SecureTextField",
    "Switch",
    "CheckBox",
    "Cell",
  ]);
  return tree
    .filter((n) => TAPPABLE.has(n.type) && n.enabled)
    .map((n) => ({
      type: n.type,
      label: n.AXLabel ?? n.AXValue ?? "",
      frame: n.frame,
      enabled: n.enabled,
      // React Native's `testID` arrives here — it is the only channel the
      // app has for telling the harness something the tree cannot show,
      // and the tap-target tag uses it.
      id: n.AXUniqueId ?? null,
    }));
}

/** Every piece of text on screen, joined — what the sweep asserts against. */
export function textOf(tree = describe()) {
  return tree
    .filter((n) => n.AXLabel)
    .map((n) => n.AXLabel)
    .join(" | ");
}

function centre(frame) {
  return [Math.round(frame.x + frame.width / 2), Math.round(frame.y + frame.height / 2)];
}

/**
 * Interactive first, then anything.
 *
 * `Field` renders its label as a `StaticText` **and** hands the same
 * string to the input's `accessibilityLabel`, so a naive "first exact
 * match" finds the caption and taps a piece of text — which focuses
 * nothing, and then every keystroke goes to the void. Cost an hour;
 * worth the four lines.
 */
const INTERACTIVE = new Set([
  "Button",
  "Link",
  "TextField",
  "SecureTextField",
  "Switch",
  "Cell",
]);

export function find(label, tree = describe(), { interactive = true } = {}) {
  const wanted = String(label).toLowerCase();
  const matches = tree.filter((n) => (n.AXLabel ?? "").toLowerCase() === wanted);
  const loose = tree.filter((n) => (n.AXLabel ?? "").toLowerCase().includes(wanted));
  const rank = (list) =>
    interactive ? (list.find((n) => INTERACTIVE.has(n.type)) ?? list[0]) : list[0];
  // The tab bar labels itself "Food, tab, 2 of 5", so a caller saying
  // "Food" needs the contains pass as a fallback.
  return rank(matches) ?? rank(loose);
}

/**
 * The window, read off the tree rather than hardcoded — the harness has
 * to work on whatever simulator is booted.
 */
export function screenSize(tree = describe()) {
  const root = tree.find((n) => n.type === "Application") ?? tree[0];
  return { width: root.frame.width, height: root.frame.height };
}

export function tap(label, tree) {
  const node = find(label, tree);
  if (!node) throw new Error(`no element labelled "${label}"`);
  if (!node.enabled) throw new Error(`"${label}" is disabled`);
  const [x, y] = centre(node.frame);
  /*
    **A tap outside the window is a silent no-op**, and that is how this
    harness reported a working Place order as a dead button: the control
    sits at the end of the checkout's scroll content, its accessibility
    frame is reported in unclamped window coordinates (y=1202 on an
    874pt screen), and idb tapped a point nobody can reach. Nothing
    failed, nothing moved, and the app looked broken. Refuse instead, and
    name the fix.
  */
  const screen = screenSize(tree ?? undefined);
  if (y < 0 || y > screen.height || x < 0 || x > screen.width) {
    throw new Error(
      `"${label}" is off-screen at y=${y} (window is ${screen.height}pt) — scrollTo it first`,
    );
  }
  idb(["ui", "tap", String(x), String(y)]);
  return node;
}

/** Scroll a control into view, then press it. What most callers want. */
export async function press(label, opts) {
  await scrollTo(label, opts);
  return tap(label);
}

export function tapPoint(x, y) {
  idb(["ui", "tap", String(x), String(y)]);
}

export function type(text) {
  idb(["ui", "text", text]);
}

/**
 * Focus a field, type into it, and **wait until the value is actually
 * there** before returning.
 *
 * `idb ui text` sends one HID event per character and returns before the
 * app has processed them, so a fixed sleep truncates: measured, an email
 * lost its last three characters and the form then correctly refused an
 * address ending `@example.` — which reads as a broken button and is the
 * form working. Polling the accessibility value is the only honest wait.
 *
 * A secure field never reports its text (it renders bullets), so those
 * are matched on length instead.
 */
/** HID usage for Delete/Backspace. */
const KEY_BACKSPACE = 42;

export async function typeInto(label, text, { timeoutMs = 8000 } = {}) {
  tap(label);
  await sleep(400);

  // Clear whatever is there. A field that already holds a value appends,
  // which is how a retry produced
  // "a5.smoke…@a5.smoke…@example.comexample." — a string no human could
  // have typed and a refusal no reader could have explained.
  const existing = (find(label)?.AXValue ?? "").length;
  if (existing > 0) {
    idb(["ui", "key-sequence", ...Array(existing + 4).fill(String(KEY_BACKSPACE))]);
    await sleep(500);
  }

  idb(["ui", "text", text]);

  /**
   * Detected from the value, not the type. iOS reports a React Native
   * `secureTextEntry` input as a plain `TextField`, so keying off the
   * type compared a row of bullets against the password and never
   * matched. A value that is only bullets is a masked field, whatever
   * the tree calls it.
   */
  const isMasked = (value) => value.length > 0 && /^[•●\u2022\u25cf]+$/.test(value);

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(250);
    const now = find(label);
    const value = now?.AXValue ?? "";
    if (isMasked(value) ? value.length >= text.length : value === text) return now;
  }
  throw new Error(
    `"${label}" never took the full text (wanted ${text.length} chars, saw ${JSON.stringify(find(label)?.AXValue)})`,
  );
}

export function shot(path) {
  /*
    `simctl`, not `idb`. idb's screenshot goes through its own companion
    and answers **"No Image available to encode"** whenever that companion
    and the device's framebuffer disagree — reliably after a headless
    `simctl boot`, which is how a session ends up with a working
    accessibility tree and no way to look at the screen. `simctl io` reads
    the display directly and has never failed here. The accessibility tree
    still comes from idb; only the picture changed hands.
  */
  execFileSync("xcrun", ["simctl", "io", UDID, "screenshot", path], { stdio: "ignore" });
  return path;
}

export function launch(bundle = process.env.BUNDLE ?? "in.homekrafted.app", fresh = false) {
  if (fresh) {
    try {
      idb(["terminate", bundle]);
    } catch {
      // Not running. Terminating something already dead is not a failure.
    }
  }
  idb(["launch", bundle]);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// CLI
if (process.argv[1]?.endsWith("sim-drive.mjs")) {
  const [, , cmd, arg] = process.argv;
  if (cmd === "describe") console.log(JSON.stringify(describe(), null, 2));
  else if (cmd === "controls") {
    for (const c of controls()) console.log(`${c.type.padEnd(16)} ${c.label}`);
  } else if (cmd === "text") console.log(textOf());
  else if (cmd === "tap") console.log("tapped:", tap(arg).AXLabel);
  else if (cmd === "type") type(arg);
  else if (cmd === "shot") console.log(shot(arg ?? "/tmp/shot.png"));
  else if (cmd === "launch") launch(undefined, true);
  else console.error("usage: describe | controls | text | tap <label> | type <text> | shot <path> | launch");
}

/**
 * A swipe, in screen points. `--duration` matters: a swipe faster than
 * about a third of a second is read as a flick and carries momentum, so
 * the list ends up somewhere nobody asked for.
 */
export function swipe(x1, y1, x2, y2, { duration = 0.4 } = {}) {
  // idb parses these as ints and refuses a float outright.
  const n = (v) => String(Math.round(v));
  idb(["ui", "swipe", n(x1), n(y1), n(x2), n(y2), "--duration", String(duration)]);
}

/**
 * Scroll until a control is in the readable band, and hand it back.
 *
 * The accessibility frame of an off-screen row is reported in the
 * window's coordinates rather than clamped, so a field at `y=983` on an
 * 852pt screen is simply 131pt below the fold — which is why tapping its
 * "centre" used to land on the keyboard and the text went nowhere. The
 * band stops at 460 rather than at the screen height because the software
 * keyboard covers the bottom half the moment a field takes focus.
 */
export async function scrollTo(label, { top = 140, bottom = 460, tries = 10 } = {}) {
  for (let i = 0; i < tries; i += 1) {
    const tree = describe();
    const hit = find(label, tree);
    if (!hit) {
      /*
        **Not there yet is not the same as not there.** These lists are
        virtualised, so a dish tile inside the ninth kitchen card does not
        exist in the tree until that card is mounted — and a helper that
        threw on a miss reported 28 working links on the food tab as
        unreachable. Scroll on and look again; the loop bound is what
        turns a genuinely absent label into an error.
      */
      swipe(200, 640, 200, 300);
      await sleep(700);
      continue;
    }

    /*
      **A rail scrolls sideways, and a vertical-only helper cannot reach
      it.** The home page's product rail lays its cards out at x=394, 583,
      772 and 961 on a 402pt window, so four of six were reported
      unreachable while being perfectly ordinary working links. Horizontal
      first: a card that is off to the right is usually at the right
      height already.
    */
    const screen = screenSize(tree);
    const x = hit.frame.x + hit.frame.width / 2;
    if (x < 8 || x > screen.width - 8) {
      const dx = Math.max(-280, Math.min(280, x - screen.width / 2));
      const row = Math.min(Math.max(hit.frame.y + hit.frame.height / 2, 120), screen.height - 120);
      swipe(screen.width / 2 + (dx > 0 ? 140 : -140), row, screen.width / 2 - (dx > 0 ? 140 : -140), row);
      await sleep(700);
      continue;
    }

    const y = hit.frame.y + hit.frame.height / 2;
    if (y >= top && y <= bottom) {
      /*
        Wait for the frame to stop moving before handing it back. A
        dismissing keyboard re-lays the form out over about a third of a
        second, so a caller that scrolled, described and tapped straight
        away tapped where the field *had* been — which is how a run put
        "HouChandigarh" in line 1 and the recipient's name in the city,
        stored them, and looked like an app defect until the row was read
        back from the API.
      */
      await sleep(400);
      const again = find(label, describe());
      if (again && Math.abs(again.frame.y - hit.frame.y) < 2) return again;
      continue;
    }
    /*
      Both ends of the swipe must be inside the window. The first version
      started every swipe at y=500, so scrolling *up* asked for an end
      point of 880 on an 874pt screen — idb clamped it, the list never
      moved, and a target that had been scrolled past could never be
      recovered. It looked like "never reached the band".
    */
    const step = Math.max(-300, Math.min(300, y - (top + bottom) / 2));
    const from = step > 0 ? screen.height / 2 + 150 : screen.height / 2 - 150;
    swipe(200, from, 200, from - step);
    await sleep(700);
  }
  throw new Error(`scrollTo: ${JSON.stringify(label)} never reached the band`);
}
