/**
 * The four things CSS does declaratively that React Native cannot, and
 * that `theme/index.ts` therefore resolves in code. Each is arithmetic, so
 * each is testable without a renderer.
 */

import { eyebrow, letterSpacing, resolvePx, resolveType, textColors } from "@/theme";
import { colors, misc, type } from "@/theme/tokens.generated";
import { loadingLine, loadingOwn } from "@/loading-copy";

describe("clamp() without a viewport unit", () => {
  test("holds the floor on a small phone", () => {
    // 4.4vw of a 320pt screen is 14.1 — the h1 must not render at 14.
    expect(resolvePx(type.h1.size, 320)).toBe(34);
  });

  test("tracks the width in between", () => {
    // 4.4% of 1000 = 44, inside [34, 58].
    expect(resolvePx(type.h1.size, 1000)).toBeCloseTo(44);
  });

  test("holds the ceiling on a tablet", () => {
    expect(resolvePx(type.h1.size, 2000)).toBe(58);
  });

  test("a fixed size ignores the viewport", () => {
    expect(resolvePx(type.body.size, 320)).toBe(15);
    expect(resolvePx(type.body.size, 2000)).toBe(15);
  });
});

describe("line-height is a ratio in CSS and pixels here", () => {
  test("multiplies against the RESOLVED size, not the floor", () => {
    // The order matters once a size can clamp: 44 * 1.04 = 45.76 -> 46.
    // Computing it against the min would give 35 at every width.
    expect(resolveType("h1", 1000).lineHeight).toBe(46);
    expect(resolveType("h1", 320).lineHeight).toBe(35);
  });

  test("rounds, because a fractional line height lands text off its box on Android", () => {
    expect(Number.isInteger(resolveType("body", 390).lineHeight)).toBe(true);
  });
});

describe("letter-spacing is em in CSS and pixels here", () => {
  test("0.16em of 11px is 1.76px", () => {
    expect(letterSpacing(misc.eyebrowSpacing, 11)).toBeCloseTo(1.76);
  });

  test("the eyebrow recipe carries the tracking, the mono family and the case", () => {
    const e = eyebrow(12);
    expect(e.fontFamily).toBe("IBMPlexMono_500Medium");
    expect(e.letterSpacing).toBeCloseTo(1.92);
    expect(e.textTransform).toBe("uppercase");
  });
});

describe("gold never carries text", () => {
  test("the fill shades are absent from the text set", () => {
    const values = Object.values(textColors) as string[];
    for (const fill of [colors.gold, colors.goldBright, colors.whatsapp, colors.whatsappDeep]) {
      expect(values).not.toContain(fill);
    }
  });

  test("asking for gold text gets the shade that exists for it", () => {
    expect(textColors.gold).toBe(colors.goldTextSm);
    expect(textColors.whatsapp).toBe(colors.whatsappText);
    expect(textColors.terracotta).toBe(colors.terracottaText);
  });

  test("the corrected muted value is what text gets", () => {
    // Not tokens.css's #8A8070, which is 3.50:1 on the canvas and is the
    // token 306 call sites on the web use for a maker line.
    expect(textColors.muted).toBe("#766c5d");
  });
});

describe("loading copy has two tiers", () => {
  test("a person's own records get a plain, specific line", () => {
    expect(loadingOwn("your orders")).toBe("Loading your orders…");
    expect(loadingLine("account/orders", { own: "your orders" })).toBe("Loading your orders…");
  });

  test("atmosphere elsewhere, and it never says Loading…", () => {
    const line = loadingLine("shop");
    expect(line).not.toBe("Loading…");
    expect(line.length).toBeGreaterThan(8);
  });

  test("the same surface always gets the same line", () => {
    // The React #418 reason is gone (no SSR), but a line that changes on
    // every re-render while somebody watches it is still worse.
    expect(loadingLine("shop")).toBe(loadingLine("shop"));
    expect(loadingLine("gifts")).toBe(loadingLine("gifts"));
  });
});
