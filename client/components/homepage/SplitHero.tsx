"use client";

import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ArrowRight, Snowflake } from "lucide-react";
import { ImageSlot } from "@/components/placeholder/ImageSlot";
import { FoodComingSoonTag } from "@/components/food/FoodComingSoonBanner";
import { Snowfall } from "@/components/season/Snowfall";
import { SnowToggle } from "@/components/season/SnowToggle";
import snowCap from "@/components/season/SnowCap.module.css";
import { SEASON } from "@/lib/season";
import { stepSpring } from "@/lib/spring";
import styles from "./SplitHero.module.css";

type Half = "food" | "gifts";

/**
 * The opening (2026-11-28): the season's sentence over the food/gifts
 * split — the diagonal doors from the page before the seasonal mockup
 * (`SplitPanels`, retired 2026-11-24), brought back as the hero and
 * weighted toward gifts.
 *
 * **Gifts lead.** They are the left half (2026-12-01), the seam rests at
 * 58%, so the gift half is the wider one, it is the half that is lit, and it is the only filled call
 * to action. Food is browsable but not yet buyable, so its half rests
 * frosted over and cold; leaning toward it thaws it for a look.
 *
 * **Winter is a window.** The split is one pane: snow on its top frame
 * (the shared `SnowCap` drawing; no sill since 2026-12-01), a white
 * mullion down the diagonal, hoarfrost gathering in the upper corners,
 * snow falling over the upper part of both photographs and fading out
 * before the words. The half you lean toward warms — lamp light, colour
 * back, frost receding — and the other cools to blue. Warm inside, cold
 * outside, as DESIGN.md has it for the rest of the page.
 *
 * Mechanics kept from `SplitPanels`: one `--hp-seam` percentage clips both
 * halves (clip-path, so the photographs never stretch), the middle third
 * of the stage is neutral so a pointer on its way past opens nothing,
 * focus counts as leaning, touch screens stay level (the stacked-panel
 * CLS finding), and under reduced motion nothing resizes — the halves
 * still warm and cool, as a cross-fade.
 *
 * **The seam is on a spring** (2026-11-28, Apple's fluid-interface rules):
 * it starts moving on the frame you lean, carries its speed when you
 * change your mind mid-sweep, and inside the neutral middle it drifts a
 * little toward the pointer — a hint of which half will open, before one
 * does. One number drives both clips, so the halves cannot drift apart.
 *
 * `id="hk-hero-section"` is what the header watches to decide when it has
 * scrolled past the hero.
 */
/** Left to right (gifts on the left since 2026-12-01, client) — also the tab order. */
const HALVES = [
  {
    key: "gifts" as const,
    href: "/gifts",
    title: "Handcrafted gifts",
    blurb: "Made by hand by independent HomeKrafters, and carefully packed and posted.",
    cta: "Browse gifts",
    src: "/images/site/split-gifts.jpg",
    alt: "A cup of lemon tea beside a basket of yarn, a macramé vase and an embroidery hoop",
  },
  {
    key: "food" as const,
    href: "/shop",
    title: "Homemade food",
    blurb: "Cooked this morning in a home kitchen near you — browse the kitchens, not a shelf.",
    cta: "Find a kitchen",
    src: "/images/site/split-food.jpg",
    alt: "A home-cooked thali of curries, rice and fresh roti on a wooden table",
  },
];

/** How far in from an edge the pointer has to be to lean toward that half: the middle third stays neutral. */
const LEAN = 0.34;

/** Where the seam rests and where it settles when a half opens, as % of the stage from the left (gifts' side). The CSS sizes each photograph to its open slice from these. */
const SEAM = { none: 58, gifts: 76, food: 37 } as const;

/** How far (% of the stage) the seam drifts toward the pointer inside the neutral middle. */
const HINT = 3;

/** When the seam may move at all: the side-by-side layout, motion allowed. */
const MOTION = "(prefers-reduced-motion: no-preference) and (min-width: 901px)";

/**
 * Drives `--hp-seam` on the stage from a critically damped spring,
 * written straight to the element so nothing re-renders per frame.
 * Returns `seek(target)`; a new target mid-flight bends the path.
 */
function useSeam(stage: RefObject<HTMLDivElement | null>) {
  const spring = useRef({
    at: SEAM.none as number,
    velocity: 0,
    target: SEAM.none as number,
    frame: 0,
    time: 0,
  });
  useEffect(() => () => cancelAnimationFrame(spring.current.frame), []);

  return useCallback(
    (target: number) => {
      const s = spring.current;
      s.target = target;
      if (s.frame || !window.matchMedia(MOTION).matches) return;
      s.time = performance.now();
      const step = (now: number) => {
        const next = stepSpring(s, s.target, Math.min(Math.max(now - s.time, 0) / 1000, 1 / 30));
        s.time = now;
        const settled = Math.abs(s.target - next.at) < 0.01 && Math.abs(next.velocity) < 0.05;
        s.at = settled ? s.target : next.at;
        s.velocity = settled ? 0 : next.velocity;
        stage.current?.style.setProperty("--hp-seam", `${s.at}%`);
        s.frame = settled ? 0 : requestAnimationFrame(step);
      };
      s.frame = requestAnimationFrame(step);
    },
    [stage],
  );
}

/** `hero` = the admin's wording over the season's (`lib/home-content.ts`); the season's when absent. */
export function SplitHero({ hero = SEASON.hero }: { hero?: { title: string; body: string } }) {
  const winter = SEASON.theme === "winter";
  const [active, setActive] = useState<Half | null>(null);
  const leaning = useRef<Half | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const seek = useSeam(stage);

  function lean(half: Half | null, seam: number = SEAM[half ?? "none"]) {
    leaning.current = half;
    setActive(half);
    seek(seam);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    // A tap fires a pointer event too; on touch the halves stay as they
    // rest. Stacked (900px and under), left/right means nothing.
    if (event.pointerType === "touch" || !window.matchMedia("(min-width: 901px)").matches) return;
    const box = stage.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const x = (event.clientX - box.left) / box.width;
    const half = x < LEAN ? "gifts" : x > 1 - LEAN ? "food" : null;
    // In the neutral middle, lean the seam a little toward the pointer.
    lean(half, half ? SEAM[half] : SEAM.none + ((0.5 - x) / (0.5 - LEAN)) * HINT);
  }

  return (
    <section id="hk-hero-section" className={styles.hero} aria-labelledby="hp-hero-title">
      <div className={clsx("container", "container-wide")}>
        <div
          ref={stage}
          className={clsx(styles.split, winter && [styles.winter, snowCap.cap])}
          onPointerMove={onPointerMove}
          onPointerLeave={() => lean(null)}
        >
          {/* The sentence (2026-12-01): lettered on the glass in the window's
              top-left, over a soft dark fade, no panel. First in the DOM so
              it is read before the doors. */}
          <div className={styles.band}>
            <h1 id="hp-hero-title" className={styles.title}>
              {hero.title}
            </h1>
            <p className={styles.lede}>{hero.body}</p>
          </div>

          <div className={styles.stage}>
            {HALVES.map(({ key, href, title, blurb, cta, src, alt }) => (
              <Link
                key={key}
                href={href}
                className={clsx(styles.panel, styles[key])}
                // `lead` is gifts at rest: lit, and the filled action.
                data-state={active === key ? "open" : active ? "shut" : key === "gifts" ? "lead" : "rest"}
                onFocus={() => lean(key)}
                onBlur={() => leaning.current === key && lean(null)}
              >
                {/* `alt=""`: the heading below names the half; the scene is
                  described once, for screen readers, in the span after.
                  `priority`: one of the two is the page's LCP either way. */}
                <ImageSlot
                  ratio="4/5"
                  label={`${title} photograph`}
                  alt=""
                  src={src}
                  sizes="(max-width: 900px) 100vw, 60vw"
                  quality={50}
                  className={styles.photo}
                  priority
                />
                <span className="hk-sr-only">{alt}</span>
                {winter && (
                  <>
                    <span className={styles.glow} aria-hidden="true" />
                    <span className={styles.frost} aria-hidden="true" />
                  </>
                )}

                <span className={styles.body}>
                  <span className={styles.name}>{title}</span>
                  {key === "food" && <FoodComingSoonTag className={styles.soonTag} />}
                  <span className={styles.blurb}>{blurb}</span>
                  <span className={styles.cta}>
                    <span>{cta}</span>
                    <span className={styles.ctaDisc} aria-hidden="true">
                      <ArrowRight className={styles.ctaIcon} />
                    </span>
                  </span>
                </span>
              </Link>
            ))}

            {winter && (
              <>
                <div className={styles.snow}>
                  <Snowfall variant="hero" count={60} seed={2026} />
                </div>
                {/* The window's catch (2026-12-01, client): a snowflake on the
                    middle of the mullion, placed from the same `--hp-seam`
                    the clips use, so it rides the spring with the line. */}
                <span className={styles.catch} aria-hidden="true">
                  <Snowflake className={styles.catchIcon} strokeWidth={1.6} />
                </span>
                <div className={styles.snowSwitch}>
                  <SnowToggle tone="glass" />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
