import { SEASON, type SeasonPromo } from "@/lib/season";

/**
 * The home page's words an admin overrides from `/admin/collections/promo`
 * (2026-12-13). Stored server-side as `PlatformSetting.homeContent` and
 * cleaned there (`server/src/common/home-content.ts` — length caps, links
 * must be paths on this site). Pictures stay in `season.ts`.
 */
export interface HomePromoContent {
  eyebrow?: string;
  title?: string;
  body?: string;
  ctaLabel?: string;
  ctaHref?: string;
}

export interface HomeContent {
  heroTitle?: string;
  heroBody?: string;
  launchTitle?: string;
  launchBody?: string;
  launchCtaLabel?: string;
  bestsellersTitle?: string;
  justAddedTitle?: string;
  promos?: HomePromoContent[];
}

/** Mirrors the server's caps so the form stops where the server would refuse. */
export const HOME_TEXT_LIMITS = { short: 80, long: 240 } as const;

/** A path on this site — the server's `isSitePath`, for the form's hint before it saves. */
export function isSitePath(value: string): boolean {
  return /^\/(?![/\\])\S*$/.test(value);
}

/** The season's copy with the admin's overrides laid over it; a blank override keeps the default. */
export function resolveHomeCopy(content: HomeContent | undefined) {
  const c = content ?? {};
  return {
    hero: { title: c.heroTitle || SEASON.hero.title, body: c.heroBody || SEASON.hero.body },
    launch: {
      title: c.launchTitle || SEASON.launch.title,
      body: c.launchBody || SEASON.launch.body,
      cta: { ...SEASON.launch.cta, label: c.launchCtaLabel || SEASON.launch.cta.label },
    },
    bestsellersTitle: c.bestsellersTitle || SEASON.bestsellers.title,
    justAddedTitle: c.justAddedTitle || SEASON.justAdded.title,
    promos: SEASON.promos.map((promo, index): SeasonPromo => {
      const o = c.promos?.[index] ?? {};
      return {
        ...promo,
        eyebrow: o.eyebrow || promo.eyebrow,
        title: o.title || promo.title,
        body: o.body || promo.body,
        cta: { label: o.ctaLabel || promo.cta.label, href: o.ctaHref || promo.cta.href },
      };
    }),
  };
}
