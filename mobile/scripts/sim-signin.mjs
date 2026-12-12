/**
 * Sign the simulator in, so the sweep can see the screens that matter.
 *
 * The form is the M25 single-box one: it decides email-vs-phone itself
 * and only enables Continue once the identifier parses, so this taps the
 * field, types, and then **waits for the button to become enabled**
 * rather than assuming a delay is long enough.
 */
import { execFileSync } from "node:child_process";
import { describe, find, sleep, tap, textOf, typeInto } from "./sim-drive.mjs";

const UDID = process.env.SIM_UDID ?? "B94678A7-9A8B-49FB-912D-74ACB5184153";
const [email, password = "SmokeTest123!"] = process.argv.slice(2);
if (!email) {
  console.error("usage: node scripts/sim-signin.mjs <email> [password]");
  process.exit(2);
}

// Relaunch rather than deep-link into a screen that may already be
// mounted: a TextInput keeps whatever was typed into it, and a retry
// then appends. Clearing by backspace proved unreliable — the honest
// reset is a cold start.
try {
  execFileSync(process.env.IDB ?? `${process.env.HOME}/.local/bin/idb`, [
    "terminate", "in.homekrafted.app", "--udid", UDID,
  ], { stdio: "ignore" });
} catch {
  // Not running.
}
await sleep(1200);
execFileSync("xcrun", ["simctl", "openurl", UDID, "in.homekrafted.app://login"], { stdio: "ignore" });
await sleep(6000);

await typeInto("Email or phone", email);
await typeInto("Password", password);

for (let attempt = 0; attempt < 20; attempt += 1) {
  const node = find("Continue");
  if (node?.enabled) break;
  await sleep(300);
}

tap("Continue");
await sleep(4000);

const text = textOf(describe());
const signedIn = !/Sign in or create|Email or phone/i.test(text);
console.log(signedIn ? "SIGNED IN" : "STILL ON THE FORM");
console.log(text.slice(0, 300));
process.exit(signedIn ? 0 : 1);
