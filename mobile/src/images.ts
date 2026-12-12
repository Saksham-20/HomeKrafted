/**
 * Thumbnails, through the web app's image optimizer.
 *
 * **The finding.** `server/src/uploads/image-pipeline.ts` stores one WebP
 * capped at 2000px, and React Native has no `next/image` — so every
 * product photo would arrive at full size for a 160pt slot. Measured
 * against the live site: the raw asset is **295,956 bytes**, and
 * `/_next/image?url=…&w=256&q=75` returns the same picture as **5,874
 * bytes**. Fifty times smaller, on a metered connection, with **no server
 * change** — the optimizer is already public, already caches for a week
 * (`minimumCacheTTL: 604800`) and already serves `/uploads/` through the
 * production rewrite.
 *
 * **The trap, and why `w` is snapped.** `next.config.ts` sets `qualities`
 * and `minimumCacheTTL` and overrides **neither** `deviceSizes` nor
 * `imageSizes`, so Next validates `w` against its own defaults and
 * **400s anything else**. Measured 2026-09-06 against homekrafted.in:
 *
 * ```
 *   w=173 -> 400      w=256 -> 200      q=50 -> 200
 *   w=400 -> 400      w=384 -> 200      q=75 -> 200
 *                     w=640 -> 200      q=80 -> 400
 * ```
 *
 * `w=400` is the one that catches people out: it is a round number, it is
 * not in either list, and "match `w` to the rendered slot" produces it
 * constantly. So a width is snapped **up** to the nearest allowed value —
 * up, because down is a blurry photo of somebody's food.
 *
 * Snapping also caps what this costs the box. It runs Next, the API and
 * Postgres on one vCPU at a measured p95 of 2.06s, and each new width is
 * an inline AVIF encode; restricting the app to widths the web already
 * requests means the first release warms a cache that mostly exists.
 *
 * **And it is a new coupling: if Next is down and the API is up, every
 * image breaks.** So a failure falls back to the raw `/uploads/` URL,
 * which nginx serves without Next in the path — a heavier photo beats the
 * hatch, because the hatch means "there is no photo" and there is one.
 */
import { PixelRatio } from "react-native";

import { WEB_ORIGIN } from "./platform/env";

/**
 * Next's default `imageSizes` ∪ `deviceSizes`, and it is a **mirror**:
 * `client/next.config.ts` overrides neither, so these are the values it
 * validates against. `test/image-widths.spec.ts` fails the build if that
 * file ever starts setting them — the same two-copies-must-agree shape as
 * `client/lib/geo.ts` and its server twin.
 */
export const NEXT_IMAGE_WIDTHS = [
  16, 32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840,
] as const;

/** `next.config.ts` pins these two. Anything else is a 400. */
export const NEXT_IMAGE_QUALITIES = [50, 75] as const;

export type NextImageQuality = (typeof NEXT_IMAGE_QUALITIES)[number];

/** The smallest allowed width that still covers the slot. Up, never down. */
export function snapWidth(cssPx: number): number {
  const needed = Math.ceil(cssPx);
  return NEXT_IMAGE_WIDTHS.find((w) => w >= needed) ?? NEXT_IMAGE_WIDTHS[NEXT_IMAGE_WIDTHS.length - 1];
}

/**
 * The pixels a slot actually needs on this device.
 *
 * Capped at 3. A 4x display exists, and asking the optimizer for 3840px
 * of a 160pt card spends the box's CPU and the visitor's data on
 * resolution no one can see.
 */
export function pixelsFor(cssPx: number, scale = PixelRatio.get()): number {
  return cssPx * Math.min(scale, 3);
}

/** Same-origin paths are the only thing the optimizer will take (`remotePatterns` is empty, on purpose). */
function isOptimizable(src: string): boolean {
  return src.startsWith("/images/") || src.startsWith("/uploads/");
}

export interface ThumbnailOptions {
  /** The rendered slot width in points, not pixels. Density is applied here. */
  width: number;
  quality?: NextImageQuality;
  scale?: number;
}

/**
 * The optimised URL, or the original when it cannot be optimised.
 *
 * Returns the input unchanged for an absolute URL or anything outside the
 * two same-origin roots — silently passing an un-optimisable src to the
 * optimizer just spends a round trip to get a 400 back.
 */
export function thumbnailUrl(src: string, options: ThumbnailOptions): string {
  if (!isOptimizable(src)) return src;
  const w = snapWidth(pixelsFor(options.width, options.scale));
  const q = options.quality ?? 75;
  return `${WEB_ORIGIN}/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=${q}`;
}

/** Where to go when the optimizer itself is the thing that is down (E3). */
export function rawUrl(src: string): string {
  return isOptimizable(src) ? `${WEB_ORIGIN}${src}` : src;
}
