/**
 * The app icon, the Android adaptive icon and the splash mark — composed
 * from the **real** brand lockup, never drawn here.
 *
 * `mobile/assets/` was empty and `app.json` declared no icon at all, so
 * the app was shipping Expo's default. The source is
 * `client/public/images/site/logo.svg` — the same file the website's
 * header uses — and this script only ever *places* it: scaled
 * proportionally, centred, on the brand's own canvas. It is never
 * recoloured, cropped through the artwork, or redrawn. That is the
 * `handoff/` rule for a mark, and it is the reason nothing here is
 * generated.
 *
 * **Run it only to change the assets, and commit the output** — the same
 * contract as `client/scripts/build-chef-avatars.mjs`. Nothing fetches
 * anything at build or request time.
 *
 *   cd mobile && node scripts/build-brand-assets.mjs
 *
 * Uses `sharp` from `client/node_modules` rather than adding a dependency
 * to the app package: this runs on a laptop a few times ever, and the app
 * bundle must not grow an image toolchain.
 *
 * **The lockup is a wordmark, and a wordmark is the asset an icon is
 * worst served by.** Two stacked words at 60pt on a home screen read as a
 * green-and-gold block rather than as a name. Using it is honest — it is
 * what the brand has — but a dedicated square mark is worth commissioning
 * before either store listing goes live, and that is a decision for the
 * owner, not something to invent here.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const sharp = createRequire(join(repo, "client", "package.json"))("sharp");

const LOGO = join(repo, "client", "public", "images", "site", "logo.svg");
const OUT = join(here, "..", "assets");

/**
 * `--hk-bg`, the canvas every screen of the app already sits on. An iOS
 * icon may not be transparent, and painting the mark onto the brand's own
 * paper keeps its green and its gold exactly as drawn — the alternative,
 * recolouring the mark to survive a different ground, is the one thing
 * a mark may never have done to it.
 */
const CANVAS = { r: 0xf4, g: 0xf3, b: 0xf0, alpha: 1 };

/** iOS home screen, App Store, and Expo's fallback for everything else. */
const ICON = 1024;

/**
 * Android masks the adaptive foreground to a shape it chooses, and only
 * the centre ~66% is guaranteed visible. The lockup is inset well inside
 * that, so a circular mask never clips a letter.
 */
const ADAPTIVE_SAFE = 0.6;

/** The splash mark sits on the same canvas, larger, with room to breathe. */
const SPLASH = 1024;
const SPLASH_SAFE = 0.72;

async function place({ size, safe, background, out }) {
  // `density` is what makes sharp rasterise the SVG at the size we want
  // rather than at its nominal 96 DPI — without it the mark is soft.
  const target = Math.round(size * safe);
  const mark = await sharp(readFileSync(LOGO), { density: 600 })
    .resize({ width: target, height: target, fit: "inside", withoutEnlargement: false })
    .png()
    .toBuffer();
  const { width, height } = await sharp(mark).metadata();

  await sharp({
    create: { width: size, height: size, channels: 4, background },
  })
    .composite([
      {
        input: mark,
        top: Math.round((size - height) / 2),
        left: Math.round((size - width) / 2),
      },
    ])
    .png()
    .toFile(out);

  console.log(`${out.replace(repo + "/", "")}  ${size}×${size}  (mark ${width}×${height})`);
}

mkdirSync(OUT, { recursive: true });

await place({ size: ICON, safe: 0.78, background: CANVAS, out: join(OUT, "icon.png") });
await place({
  size: ICON,
  safe: ADAPTIVE_SAFE,
  // Transparent: Android composites the foreground over `backgroundColor`
  // from app.json, so baking the canvas in here would draw a square
  // inside whatever mask the launcher applies.
  background: { r: 0, g: 0, b: 0, alpha: 0 },
  out: join(OUT, "adaptive-icon.png"),
});
await place({
  size: SPLASH,
  safe: SPLASH_SAFE,
  background: { r: 0, g: 0, b: 0, alpha: 0 },
  out: join(OUT, "splash-icon.png"),
});
await place({ size: 48, safe: 0.9, background: CANVAS, out: join(OUT, "favicon.png") });

// A copy of the source, so the app package records exactly which revision
// of the mark it was built from.
writeFileSync(join(OUT, "logo.svg"), readFileSync(LOGO));
console.log("assets/logo.svg  (verbatim copy of the source mark)");
