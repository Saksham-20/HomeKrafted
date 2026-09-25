/**
 * The theme the rider app writes against.
 *
 * `tokens.generated.ts` is the machine half — every `--hk-*` in
 * `client/styles/tokens.css` and `tokens.extend.css`, converted (see
 * `scripts/generate-theme.mjs`). This file is the human half: the things
 * CSS expresses declaratively that React Native cannot, resolved once
 * here rather than at every call site — the same shape as
 * `mobile/src/theme/index.ts`, minus the display-italic accent word,
 * which is a browse-page device this app has no screen for.
 *
 * 1. **`clamp()` needs a window.** `useTypeScale()` resolves against
 *    `useWindowDimensions()`, so it survives a rotation; `resolvePx()` is
 *    the pure, testable half.
 * 2. **`line-height` is a ratio in CSS and pixels in RN**, multiplied by
 *    the *resolved* size — the only correct order once a size can clamp.
 * 3. **`letter-spacing` is `em` in CSS and pixels in RN.** Same shape.
 * 4. **Gold never carries text**, enforced by what `textColors` exports.
 */
import { useWindowDimensions } from "react-native";

import { colors, misc, radius, shadow, space, type } from "./tokens.generated";

export { colors, radius, shadow, space };

/**
 * `type.body`, overridden for this app only.
 *
 * The brand token is 15px — right for a shopper reading a product page
 * indoors. The rider brief is explicit that this app is read on the
 * move, often in gloves or direct sun ("big targets for gloves and
 * sunlight … 18 px body," docs/RIDER-APP.md §5), and 15px is the wrong
 * call for that. This is a deliberate LOCAL override, the same shape as
 * `tokens.extend.css`'s two documented overrides on the web — the source
 * token is untouched, and `npm run theme` regenerating from the same two
 * CSS files will never revert it, because it is applied here rather than
 * in the generator.
 */
const RIDER_TYPE = {
  ...type,
  body: { ...type.body, size: 18 },
} as const;

export const type_ = RIDER_TYPE;

/** `--hk-dur`, in milliseconds — 360, the slowed tempo the extend layer sets. */
export const duration = misc.dur;

/** `--hk-ease` as the four control points `Easing.bezier` takes. */
export const easing = misc.ease;

export const fonts = {
  display: misc.fontDisplay,
  body: misc.fontBody,
  mono: misc.fontMono,
} as const;

/**
 * The colours that may carry words — and the point is what is **missing**.
 * `gold`, `goldBright`, `whatsapp` and `whatsappDeep` are absent here and
 * present in `colors`, where they are fills, borders and rules only.
 */
export const textColors = {
  ink: colors.ink,
  ink2: colors.ink2,
  ink3: colors.ink3,
  muted: colors.muted,
  muted2: colors.muted2,
  pine: colors.pine,
  pineDeep: colors.pineDeep,
  success: colors.success,
  /** Gold-family text, at every size. `--hk-gold` is never correct here. */
  gold: colors.goldTextSm,
  whatsapp: colors.whatsappText,
  terracotta: colors.terracottaText,
  onPine: colors.onPine,
  footerInk: colors.footerInk,
  footerInk2: colors.footerInk2,
  footerMuted: colors.footerMuted,
  footerMono: colors.footerMono,
} as const;

export type TextColor = keyof typeof textColors;

/** A token size is either a fixed px value or a CSS clamp. */
export type Sizing = number | { min: number; vw: number; max: number };

/** `clamp(min, Nvw, max)` against a viewport width. Pure, so it is testable without a renderer. */
export function resolvePx(size: Sizing, viewportWidth: number): number {
  if (typeof size === "number") return size;
  return Math.min(size.max, Math.max(size.min, (size.vw / 100) * viewportWidth));
}

/** `em` -> px, which is the only form React Native accepts. */
export function letterSpacing(em: number, fontSize: number): number {
  return em * fontSize;
}

export interface ResolvedType {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
}

export type TypeRole = keyof typeof type;

export function resolveType(role: TypeRole, viewportWidth: number): ResolvedType {
  const t = RIDER_TYPE[role];
  const fontSize = resolvePx(t.size as Sizing, viewportWidth);
  return {
    fontFamily: t.fontFamily,
    fontSize,
    // Rounded because a fractional line height on Android lands text a
    // sub-pixel off its own box.
    lineHeight: Math.round(fontSize * t.lineRatio),
  };
}

/**
 * Every type role, resolved for the current window.
 *
 * A hook rather than a constant because the clamps must survive a
 * rotation, which a module-scope resolution against a width captured at
 * import time would not.
 */
export function useTypeScale(): Record<TypeRole, ResolvedType> {
  const { width } = useWindowDimensions();
  return Object.fromEntries(
    (Object.keys(type) as TypeRole[]).map((role) => [role, resolveType(role, width)]),
  ) as Record<TypeRole, ResolvedType>;
}

/**
 * The mono eyebrow — uppercase, wide-tracked, receipt type. Used by
 * `StepHeader` for "STEP 3 OF 10" and nowhere prose-like: mono is receipt
 * type for counts and eyebrows, never a form label (CLAUDE.md).
 */
export function eyebrow(fontSize = 11) {
  return {
    fontFamily: `${fonts.mono}_500Medium`,
    fontSize,
    letterSpacing: letterSpacing(misc.eyebrowSpacing, fontSize),
    textTransform: "uppercase" as const,
  };
}
