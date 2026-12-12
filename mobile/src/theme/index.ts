/**
 * The theme the app writes against.
 *
 * `tokens.generated.ts` is the machine half — every `--hk-*` in
 * `client/styles/tokens.css` and `tokens.extend.css`, converted. This file
 * is the human half: the handful of things CSS expresses declaratively
 * that React Native cannot, each resolved once here rather than at
 * fifty call sites.
 *
 * Four of those, and each is a real difference rather than a preference:
 *
 * 1. **`clamp()` needs a window.** `--hk-h1` is
 *    `clamp(34px, 4.4vw, 58px)`; CSS resolves that continuously and RN has
 *    no `vw`. `useTypeScale()` resolves it against
 *    `useWindowDimensions()`, so it still tracks a rotation or a split
 *    screen. `resolvePx()` is the pure half, so the arithmetic is testable
 *    without a renderer.
 *
 * 2. **`line-height` is a ratio in CSS and pixels in RN.** The generator
 *    keeps `lineRatio` and this multiplies it by the resolved size — the
 *    only correct order once a size can be a clamp.
 *
 * 3. **`letter-spacing` is `em` in CSS and pixels in RN.** Same shape:
 *    `--hk-eyebrow-spacing` is `0.16em`, and 0.16 of *what* is only known
 *    beside a font size.
 *
 * 4. **Gold never carries text**, and that is enforced by what this file
 *    exports rather than by remembering. See `textColors` below.
 */
import { useWindowDimensions } from "react-native";

import { colors, misc, radius, shadow, space, type } from "./tokens.generated";
import { DISPLAY_ITALIC } from "./fonts";

export { colors, radius, shadow, space, type };
export { DISPLAY_ITALIC };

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
 *
 * `--hk-gold` is 3.2:1 on white and 2.9:1 on the canvas. The web rule used
 * to carve out "pure decoration (eyebrows, view-all)"; the 2026-08-08
 * contrast audit deleted the carve-out, because an eyebrow labels a
 * section and "View all" is a link — both are words somebody reads. So
 * `gold`, `goldBright`, `whatsapp`, `whatsappDeep` and (on its own tint)
 * `terracotta` are absent here and present in `colors`, where they are
 * fills, borders and rules.
 *
 * `goldTextSm`, `whatsappText` and `terracottaText` are the shades that
 * exist for exactly this, and they are the only gold-, green- and
 * terracotta-family entries below.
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
  /** Terracotta on the terracotta tint. On white, `colors.terracotta` is 4.55:1 and fine for a price. */
  terracotta: colors.terracottaText,
  /** On solid pine. */
  onPine: colors.onPine,
  /** The light-on-pine-deep ramp — footer, dark bands, the wallet card. */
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
  const t = type[role];
  const fontSize = resolvePx(t.size as Sizing, viewportWidth);
  return {
    fontFamily: t.fontFamily,
    fontSize,
    // Rounded because a fractional line height on Android lands text a
    // sub-pixel off its own box, and a column of cards shows it.
    lineHeight: Math.round(fontSize * t.lineRatio),
  };
}

/**
 * Every type role, resolved for the current window.
 *
 * A hook rather than a constant because the clamps must survive a
 * rotation and a foldable, which a module-scope resolution against a
 * width captured at import time would not.
 */
export function useTypeScale(): Record<TypeRole, ResolvedType> {
  const { width } = useWindowDimensions();
  return Object.fromEntries(
    (Object.keys(type) as TypeRole[]).map((role) => [role, resolveType(role, width)]),
  ) as Record<TypeRole, ResolvedType>;
}

/** The inner-page `<h1>` size (`--hk-page-title`), resolved. */
export function usePageTitleSize(): number {
  const { width } = useWindowDimensions();
  return resolvePx(misc.pageTitle, width);
}

/**
 * The mono eyebrow — uppercase, wide-tracked, receipt type.
 *
 * `--hk-eyebrow-spacing` is `0.16em` and the size is not a token (the
 * design system says 11–12px), so it is a parameter with the smaller
 * default: an eyebrow is the label above a section, not the section.
 */
export function eyebrow(fontSize = 11) {
  return {
    fontFamily: `${fonts.mono}_500Medium`,
    fontSize,
    letterSpacing: letterSpacing(misc.eyebrowSpacing, fontSize),
    textTransform: "uppercase" as const,
  };
}
