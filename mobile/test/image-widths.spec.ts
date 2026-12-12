/**
 * The app's copy of Next's allowed image widths must agree with the
 * config that validates them, the same way `client/lib/geo.ts` must agree
 * with `server/src/common/geo.ts` — two packages, one fact, and drift is
 * silent until it isn't.
 *
 * Here the drift is not subtle: a width Next does not recognise is a
 * **400**, so the photo simply does not load. Measured against the live
 * site on 2026-09-06: `w=173` and `w=400` both 400; `w=256`, `384` and
 * `640` all 200; `q=80` 400 while `q=50` and `q=75` are 200.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import {
  NEXT_IMAGE_QUALITIES,
  NEXT_IMAGE_WIDTHS,
  pixelsFor,
  snapWidth,
  thumbnailUrl,
} from "@/images";

const nextConfig = readFileSync(
  path.resolve(__dirname, "../../client/next.config.ts"),
  "utf8",
).replace(/\/\*[\s\S]*?\*\//g, "");

test("next.config.ts still leaves deviceSizes and imageSizes at their defaults", () => {
  // The moment it sets either, the constant here is stale and every
  // thumbnail 400s. This is the assertion that makes the mirror safe.
  expect(nextConfig).not.toMatch(/deviceSizes\s*:/);
  expect(nextConfig).not.toMatch(/imageSizes\s*:/);
});

test("the qualities mirror what the config pins", () => {
  const declared = /qualities\s*:\s*\[([^\]]+)\]/.exec(nextConfig)?.[1];
  expect(declared).toBeDefined();
  const parsed = declared!.split(",").map((n) => Number(n.trim()));
  expect(parsed).toEqual([...NEXT_IMAGE_QUALITIES]);
});

test("a width is snapped UP, never down", () => {
  // Down would be a blurry photo of somebody's food.
  expect(snapWidth(173)).toBe(256);
  expect(snapWidth(400)).toBe(640);
  expect(snapWidth(256)).toBe(256);
  expect(snapWidth(1)).toBe(16);
});

test("every snapped width is one Next accepts", () => {
  for (let px = 1; px <= 2100; px += 7) {
    expect(NEXT_IMAGE_WIDTHS).toContain(snapWidth(px) as never);
  }
});

test("an oversized slot lands on the largest allowed width rather than undefined", () => {
  expect(snapWidth(99_999)).toBe(3840);
});

test("density is applied, and capped at 3", () => {
  expect(pixelsFor(160, 2)).toBe(320);
  expect(pixelsFor(160, 3)).toBe(480);
  // A 4x display exists; 640px of a 160pt card is resolution nobody sees
  // and CPU the one-vCPU box spends encoding it.
  expect(pixelsFor(160, 4)).toBe(480);
});

test("a card-sized slot asks for a width the web already generates", () => {
  const url = thumbnailUrl("/uploads/abc.webp", { width: 160, scale: 3 });
  expect(url).toContain("w=640");
  expect(url).toContain("q=75");
  expect(url).toContain(encodeURIComponent("/uploads/abc.webp"));
});

test("anything the optimizer cannot take passes through untouched", () => {
  // `remotePatterns` is empty on purpose, so a foreign URL would only
  // buy a round trip to a 400.
  const foreign = "https://example.com/photo.jpg";
  expect(thumbnailUrl(foreign, { width: 160 })).toBe(foreign);
  expect(thumbnailUrl("/videos/reel.mp4", { width: 160 })).toBe("/videos/reel.mp4");
});
