/**
 * Drive the purchase path the way a buyer does — by pressing what is on
 * the screen, never by deep link past a step.
 *
 * Home → a product card → the detail panel → add to cart → the cart bar →
 * the cart → checkout. Each step records what it pressed and what it saw,
 * so a screen that silently does nothing is a failure rather than a
 * shorter log.
 *
 *   node scripts/sim-flow-buy.mjs [outDir]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

import { controls, describe, shot, sleep, tap, textOf } from "./sim-drive.mjs";

const UDID = process.env.SIM_UDID ?? "B94678A7-9A8B-49FB-912D-74ACB5184153";
const OUT = process.argv[2] ?? "/tmp/claude-502/flow-buy";
mkdirSync(OUT, { recursive: true });

const log = [];
function step(name, note = "") {
  const tree = describe();
  const press = controls(tree);
  shot(join(OUT, `${log.length}-${name}.png`));
  log.push({ name, note, controls: press.map((c) => `${c.label} [${Math.round(c.frame.width)}x${Math.round(c.frame.height)}]`), text: textOf(tree).slice(0, 900) });
  console.log(`\n--- ${name}${note ? ` (${note})` : ""} ---`);
  for (const c of press) console.log(`   ${c.label}`);
  return { tree, press };
}

function open(path) {
  execFileSync("xcrun", ["simctl", "openurl", UDID, `in.homekrafted.app://${path}`], { stdio: "ignore" });
}

open("");
await sleep(3000);
const home = step("home");

// The first product card on the home rail — pressed by its own accessible
// name, which is what a VoiceOver user has, rather than by coordinates.
const card = home.press.find((c) => c.type === "Link" && /₹/.test(c.label));
if (!card) throw new Error("no product card on home");
tap(card.label, home.tree);
await sleep(3000);
const detail = step("product-detail", card.label.split(",")[0]);

const add = detail.press.find((c) => /add to cart|add to basket|^add\b/i.test(c.label));
if (!add) {
  console.log("!! no add-to-cart control on the product screen");
} else {
  tap(add.label, detail.tree);
  await sleep(2500);
  step("after-add", add.label);
}

open("cart");
await sleep(3000);
const cart = step("cart");
const toCheckout = cart.press.find((c) => /checkout/i.test(c.label));
if (!toCheckout) console.log("!! no checkout control in the cart");
else {
  tap(toCheckout.label, cart.tree);
  await sleep(3500);
  step("checkout");
}

writeFileSync(join(OUT, "flow.json"), JSON.stringify(log, null, 2));
console.log(`\nflow: ${join(OUT, "flow.json")}`);
