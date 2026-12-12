/**
 * The app's twin of `server/test/unit/vendor-privacy.spec.ts`, and of the
 * promise printed on the `/sell` form.
 *
 * `/sell` asks for the address a rider collects from — a home cook's
 * **home address** — and tells them buyers never see it.
 * `VendorProfile.pickup*` is readable on exactly two surfaces on the web:
 * the admin verification panel (which owns `addressVerified`, so it has
 * to show what it is verifying) and the HomeKrafter's own
 * `/seller/profile`. There is no admin in this app, so the first of those
 * does not exist here — which leaves exactly one legitimate reader, and
 * it is not written yet.
 *
 * Nothing in the app enforced this before: the server withholds the
 * columns from public payloads, and a kitchen screen reading its **own**
 * profile is handed them legitimately — so an RN component could put a
 * home cook's address on a buyer-facing card with no test anywhere
 * objecting. This is that test.
 *
 * The coordinates half is the same promise: `mapVendor` rounds every
 * public payload to ~1.1 km, and nothing on the client computes a
 * distance from the response.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/*
  The shared scanner, not a local copy (2026-09-06). Every spec carried
  the same one-line regex and it failed open: a route pattern in prose
  ("/seller" plus a star) reads as a comment opener and swallows every
  line to the next closer. Imported from `client/lib` so the two packages
  cannot disagree about what a scan can see.
*/
import { stripComments } from "@shared/testing/strip-comments";

const ROOTS = [path.resolve(__dirname, "../src"), path.resolve(__dirname, "../app")];

/** The columns that are a person's home address. */
const PRIVATE_FIELDS = [
  "pickupAddressLine1",
  "pickupAddressLine2",
  "pickupLandmark",
  "pickupPincode",
  "pickupCity",
  "pickupState",
  "fssaiNumber",
];

const ALLOWED: Record<string, string> = {
  "app/seller/profile.tsx":
    "The kitchen's own profile customizer: a HomeKrafter viewing and editing their own FSSAI registration number",
};


function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(entry.name) && !/\.spec\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = ROOTS.flatMap(sourceFiles);

test("the scan has something to scan", () => {
  expect(files.length).toBeGreaterThan(5);
});

test("no screen reads a HomeKrafter's pickup address or licence number", () => {
  const offenders: string[] = [];
  for (const file of files) {
    const rel = path.relative(path.resolve(__dirname, ".."), file);
    if (ALLOWED[rel]) continue;
    const code = stripComments(readFileSync(file, "utf8"));
    for (const field of PRIVATE_FIELDS) {
      if (new RegExp(`\\b${field}\\b`).test(code)) offenders.push(`${rel} -> ${field}`);
    }
  }
  expect(offenders).toEqual([]);
});

test("nothing computes a distance on the device", () => {
  // Public vendor payloads are rounded to 2dp (~1.1 km) on purpose, so a
  // distance derived here would be both wrong and a claim about where
  // somebody lives. Distance filtering is server-side, against the
  // unrounded column.
  const offenders = files.filter((file) => {
    const code = stripComments(readFileSync(file, "utf8"));
    return /\bhaversine\b|\bdistanceBetween\b/.test(code);
  });
  expect(offenders).toEqual([]);
});

test("the allowlist names real files — a rename must be reconciled here", () => {
  const rels = files.map((f) => path.relative(path.resolve(__dirname, ".."), f));
  for (const rel of Object.keys(ALLOWED)) expect(rels).toContain(rel);
});
