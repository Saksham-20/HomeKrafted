/**
 * The app's twin of `client/lib/vendor-avatar.spec.ts`.
 *
 * Ten seeded storefronts once pointed at one file, so two different
 * kitchens rendered under the same stock photograph of the same woman — on
 * a platform whose whole pitch is that a real person made this. M28
 * stopped the seeds writing it; **the rows written before that day still
 * hold it**, and `ownAvatarSrc` is what filters them back to "no picture".
 *
 * So `avatarSrc` is laundered in exactly one place, and this is what keeps
 * it that way. Same shape as the web's: an allowlist that is a registry
 * with a stated reason per entry, so a rename fails the build rather than
 * silently widening the rule.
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

const ALLOWED: Record<string, string> = {
  "src/components/MakerPortrait.tsx":
    "the one component that renders a vendor avatar — it calls ownAvatarSrc itself",
  "src/platform/session.ts":
    "`User.avatarSrc`, a DIFFERENT column from `Vendor.avatarSrc` — the signed-in person's own picture, carried on the session snapshot. The stock-face problem this spec exists for is a *vendor* one (seeded kitchens sharing one photograph); a person's own face is not that, and nothing here renders a kitchen. Same distinction the web allowlist draws for `components/account/ProfileClient.tsx`",
  "app/account/profile.tsx":
    "`User.avatarSrc` again — the buyer editing their own picture. `User` rows were never seeded with a shared stock face (the column arrived 2026-09-04, after M28 stopped that) and nothing is ever assigned: no picture means the initial-letter disc. So there is nothing to launder, and routing this through `ownAvatarSrc` would filter a real path a person chose",
  "app/seller/profile.tsx":
    "A HomeKrafter choosing or uploading their own kitchen storefront avatar — they choose their character or photo directly, so there is no stock portrait to launder",
};


function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = ROOTS.flatMap(sourceFiles).map((f) => ({
  rel: path.relative(path.resolve(__dirname, ".."), f),
  code: stripComments(readFileSync(f, "utf8")),
}));

test("only allowlisted files read avatarSrc", () => {
  const offenders = files
    .filter(({ rel }) => !ALLOWED[rel])
    .filter(({ code }) => /\bavatarSrc\b/.test(code))
    .map(({ rel }) => rel);
  expect(offenders).toEqual([]);
});

test("the one allowlisted file actually launders it", () => {
  const portrait = files.find((f) => f.rel === "src/components/MakerPortrait.tsx");
  expect(portrait).toBeDefined();
  expect(portrait!.code).toMatch(/ownAvatarSrc/);
});

test("the allowlist names real files — a rename must be reconciled here", () => {
  const rels = files.map((f) => f.rel);
  for (const rel of Object.keys(ALLOWED)) expect(rels).toContain(rel);
});
