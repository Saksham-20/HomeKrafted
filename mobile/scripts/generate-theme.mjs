/**
 * `styles/tokens.css` + `styles/tokens.extend.css` -> `src/theme/tokens.generated.ts`.
 *
 * **Why this is generated and not written by hand.** `client/lib/tokens.ts`
 * exists and looks like the obvious source, and porting it would have
 * shipped three bugs on day one:
 *
 *   * it mirrors `tokens.css` **only**, so `--hk-muted` reads `#8A8070` —
 *     the value measuring 3.50:1 on the canvas that `tokens.extend.css`
 *     exists to correct, on the token used 306 times across 135 files;
 *   * `--hk-dur` reads `0.28s`, reverting the 2026-08 brand review's
 *     slower tempo;
 *   * its type sizes are **range strings** (`"34-58px"`), which no layout
 *     can consume.
 *
 * So the CSS is the source, both files, in cascade order — extend last,
 * because that is the order `app/layout.tsx` imports them and the two
 * places it overrides rather than adds are deliberate.
 *
 * A later swap to `DESIGN.md`'s Maker's Table direction is then a
 * regeneration rather than a re-port of every component.
 *
 * Run: `npm run theme` (and CI runs `npm run theme:check`, which fails if
 * the committed file is stale).
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const STYLES = path.resolve(import.meta.dirname, "../../client/styles");
// `--out <path>` lets the parity spec regenerate to a temp file and diff
// against the committed one, which is what makes a stale theme a test
// failure rather than a surprise on a device.
const outArg = process.argv.indexOf("--out");
const OUT =
  outArg > -1 && process.argv[outArg + 1]
    ? path.resolve(process.argv[outArg + 1])
    : path.resolve(import.meta.dirname, "../src/theme/tokens.generated.ts");

/** In cascade order. The second file wins where they collide, exactly as in the browser. */
const SOURCES = ["tokens.css", "tokens.extend.css"];

/** `--hk-name: value;` — comments are stripped first so a quoted hex in prose is not read as a token. */
function parseTokens(css) {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = new Map();
  for (const [, name, value] of withoutComments.matchAll(/--hk-([a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    out.set(name, value.trim());
  }
  return out;
}

function camel(kebab) {
  return kebab.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
}

/**
 * A CSS font stack -> the family name React Native will have registered.
 *
 * RN has no font *stack*: `fontFamily` is one name, and on Android a
 * custom family plus `fontWeight` silently renders the regular face. So
 * every weight is its own registered family, named the way
 * `@expo-google-fonts/*` exports it, and the fallback half of the stack
 * is gone — the app either loaded the font or shows the system face.
 */
const FAMILIES = {
  Fraunces: "Fraunces",
  // Hanken Grotesk replaced IBM Plex Sans as the body face on 2026-09-16
  // (DESIGN.md typography). The old entry stays so a checkout of a
  // pre-swap `tokens.extend.css` still generates rather than throwing.
  "Hanken Grotesk": "HankenGrotesk",
  "IBM Plex Sans": "IBMPlexSans",
  "IBM Plex Mono": "IBMPlexMono",
};

/** The weight suffixes `@expo-google-fonts` uses, so a generated name is a real export. */
const WEIGHT_SUFFIX = {
  400: "_400Regular",
  500: "_500Medium",
  600: "_600SemiBold",
  700: "_700Bold",
};

function familyOf(stack) {
  const quoted = /'([^']+)'/.exec(stack);
  const name = quoted?.[1];
  if (!name || !FAMILIES[name]) throw new Error(`unmapped font stack: ${stack}`);
  return FAMILIES[name];
}

function fontFamilyFor(stackVar, weight) {
  const suffix = WEIGHT_SUFFIX[weight];
  if (!suffix) throw new Error(`unmapped font weight: ${weight}`);
  return `${stackVar}${suffix}`;
}

/** `clamp(34px, 4.4vw, 58px)` -> a size resolved against the window at render time. */
function parseClamp(value) {
  const m = /^clamp\(\s*([\d.]+)px\s*,\s*([\d.]+)vw\s*,\s*([\d.]+)px\s*\)$/.exec(value);
  if (!m) return null;
  return { min: Number(m[1]), vw: Number(m[2]), max: Number(m[3]) };
}

/**
 * The CSS `font` shorthand the type tokens use:
 * `700 clamp(34px, 4.4vw, 58px)/1.04 var(--hk-font-display)`.
 *
 * `lineHeight` is a **ratio** in CSS and **pixels** in React Native, so it
 * is kept as a ratio here and multiplied at the point the size is known —
 * which is the only correct order once a size can be a clamp.
 */
function parseTypeShorthand(value, families) {
  const m = /^(\d{3})\s+(.+?)\/([\d.]+)\s+var\(--hk-font-(display|body|mono)\)$/.exec(value);
  if (!m) return null;
  const [, weight, rawSize, lineRatio, familyKey] = m;
  const clamped = parseClamp(rawSize.trim());
  const px = clamped ? null : Number(/^([\d.]+)px$/.exec(rawSize.trim())?.[1]);
  if (!clamped && !Number.isFinite(px)) throw new Error(`unparsed type size: ${rawSize}`);
  return {
    weight: Number(weight),
    size: clamped ?? px,
    lineRatio: Number(lineRatio),
    family: families[familyKey],
    fontFamily: fontFamilyFor(families[familyKey], Number(weight)),
  };
}

/**
 * `0 14px 30px -18px rgba(35,66,51,.40)`.
 *
 * Emitted twice on purpose. `boxShadow` takes the CSS values as they are
 * — the New Architecture supports it on both platforms, so the **spread
 * survives**, and the spread is what makes these shadows tight rather
 * than a grey cloud. The legacy `shadowOffset`/`shadowRadius`/`elevation`
 * triple is an approximation kept beside it for anything that cannot take
 * `boxShadow`: iOS's `shadowRadius` is roughly half a CSS blur, and
 * Android's `elevation` is a single number with no offset, no colour and
 * no spread at all — it is the crudest of the three and is derived from
 * the offset because that is what reads as height.
 */
function parseShadow(value) {
  const m = /^(-?[\d.]+)(?:px)?\s+(-?[\d.]+)px\s+([\d.]+)px\s+(-?[\d.]+)px\s+(rgba?\([^)]+\))$/.exec(
    value,
  );
  if (!m) throw new Error(`unparsed shadow: ${value}`);
  const [, x, y, blur, spread, color] = m;
  const rgba = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)/.exec(color);
  const opacity = rgba?.[4] === undefined ? 1 : Number(rgba[4]);
  return {
    boxShadow: value,
    color: `#${[rgba[1], rgba[2], rgba[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`,
    offset: { width: Number(x), height: Number(y) },
    radius: Number(blur) / 2,
    spread: Number(spread),
    opacity,
    elevation: Math.max(1, Math.round(Number(y) / 2)),
  };
}

function parseBezier(value) {
  const m = /^cubic-bezier\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/.exec(value);
  if (!m) throw new Error(`unparsed easing: ${value}`);
  return m.slice(1).map(Number);
}

// ---------------------------------------------------------------------

const declarations = new Map();
for (const file of SOURCES) {
  for (const [name, value] of parseTokens(readFileSync(path.join(STYLES, file), "utf8"))) {
    declarations.set(name, value);
  }
}

const families = {
  display: familyOf(declarations.get("font-display")),
  body: familyOf(declarations.get("font-body")),
  mono: familyOf(declarations.get("font-mono")),
};

const colors = {};
const space = {};
const radius = {};
const type = {};
const shadow = {};
const misc = {};
const unclassified = [];

for (const [name, value] of declarations) {
  const key = camel(name);

  if (/^#[0-9a-f]{3,8}$/i.test(value)) {
    colors[key] = value.toLowerCase();
  } else if (name.startsWith("font-")) {
    misc[key] = families[name.slice("font-".length)];
  } else if (/^-?[\d.]+px$/.test(value)) {
    const px = Number(value.replace("px", ""));
    if (name.startsWith("s") && /^s\d$/.test(name)) space[key] = px;
    else if (name.startsWith("r-")) radius[key] = px;
    else misc[key] = px;
  } else if (parseTypeShorthand(value, families)) {
    type[key] = parseTypeShorthand(value, families);
  } else if (parseClamp(value)) {
    misc[key] = parseClamp(value);
  } else if (name.startsWith("shadow-")) {
    shadow[camel(name.slice("shadow-".length))] = parseShadow(value);
  } else if (value.startsWith("cubic-bezier")) {
    misc[key] = parseBezier(value);
  } else if (/^[\d.]+s$/.test(value)) {
    misc[key] = Math.round(Number(value.replace("s", "")) * 1000);
  } else if (/^[\d.]+em$/.test(value)) {
    // Letter-spacing is an em ratio in CSS and PIXELS in React Native, so
    // it cannot be resolved without a font size. Kept as the ratio and
    // multiplied at the use site by `letterSpacing()` in theme/index.ts.
    misc[key] = Number(value.replace("em", ""));
  } else {
    unclassified.push([name, value]);
  }
}

if (unclassified.length > 0) {
  console.error("generate-theme: tokens with no conversion rule:");
  for (const [name, value] of unclassified) console.error(`  --hk-${name}: ${value}`);
  console.error("\nAdd a rule above, or the app has a token the theme cannot express.");
  process.exit(1);
}

const banner = `/**
 * GENERATED — do not edit. Run \`npm run theme\`.
 *
 * Source: client/styles/tokens.css then client/styles/tokens.extend.css,
 * in that cascade order, so the two values the extend layer deliberately
 * OVERRIDES (--hk-muted / --hk-muted-2 for contrast, --hk-dur for tempo)
 * are the ones that land here. See scripts/generate-theme.mjs.
 *
 * ${Object.keys(colors).length} colours · ${Object.keys(type).length} type roles · ${declarations.size} tokens total.
 */
`;

const body = [
  banner,
  `export const colors = ${JSON.stringify(colors, null, 2)} as const;\n`,
  `export const space = ${JSON.stringify(space, null, 2)} as const;\n`,
  `export const radius = ${JSON.stringify(radius, null, 2)} as const;\n`,
  `export const type = ${JSON.stringify(type, null, 2)} as const;\n`,
  `export const shadow = ${JSON.stringify(shadow, null, 2)} as const;\n`,
  `export const misc = ${JSON.stringify(misc, null, 2)} as const;\n`,
  `export const families = ${JSON.stringify(families, null, 2)} as const;\n`,
  `/** Every \`--hk-*\` name in the two CSS files, camelCased. The parity spec reads this. */`,
  `export const TOKEN_NAMES = ${JSON.stringify([...declarations.keys()].sort(), null, 2)} as const;\n`,
].join("\n");

writeFileSync(OUT, body);
console.log(
  `generate-theme: ${declarations.size} tokens -> ${path.relative(process.cwd(), OUT)}`,
);
