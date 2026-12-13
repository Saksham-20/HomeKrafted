/**
 * The home page's words an admin can change without a deploy (2026-12-13).
 *
 * The page's defaults live in code (`client/lib/season.ts`); this is only
 * the overrides, stored as one JSON value in `PlatformSetting` under
 * `homeContent` and served on `GET /settings/public`. Pictures stay in code —
 * an image has to go through the asset pipeline, a sentence does not.
 *
 * `sanitiseHomeContent` is the one gate, used on write (where a bad value is
 * refused with a sentence) and on read (where a hand-edited or stale row is
 * cleaned rather than trusted). Two rules carry the weight:
 * - every string is trimmed and capped; an empty one means "use the default";
 * - a link must be a path on this site (`/gifts`, `/#winter-edit`) — never
 *   another origin, `//host`, or a `javascript:` URL. The home page is the
 *   most visited page, and an open redirect there is a phishing kit.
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
  /** Index-aligned with the page's two promo banners. */
  promos?: HomePromoContent[];
}

export const HOME_TEXT_LIMITS = {
  short: 80,
  long: 240,
} as const;

const SHORT_KEYS = ['heroTitle', 'launchTitle', 'launchCtaLabel', 'bestsellersTitle', 'justAddedTitle'] as const;
const LONG_KEYS = ['heroBody', 'launchBody'] as const;
export const MAX_HOME_PROMOS = 2;

/** A path on this site: starts with one `/`, no scheme, no `//host`, no backslash tricks. */
export function isSitePath(value: string): boolean {
  return /^\/(?![/\\])[^\s]*$/.test(value) && !/[\u0000-\u001f]/.test(value);
}

type Result = { ok: true; content: HomeContent } | { ok: false; error: string };

export function sanitiseHomeContent(input: unknown): Result {
  if (input === null || input === undefined) return { ok: true, content: {} };
  if (typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'Home page content must be an object.' };
  const source = input as Record<string, unknown>;
  const content: HomeContent = {};

  const text = (value: unknown, limit: number, label: string): string | undefined | { error: string } => {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string') return { error: `${label} must be text.` };
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (trimmed.length > limit) return { error: `${label} can be at most ${limit} characters.` };
    return trimmed;
  };

  for (const key of SHORT_KEYS) {
    const value = text(source[key], HOME_TEXT_LIMITS.short, key);
    if (typeof value === 'object') return { ok: false, error: value.error };
    if (value) content[key] = value;
  }
  for (const key of LONG_KEYS) {
    const value = text(source[key], HOME_TEXT_LIMITS.long, key);
    if (typeof value === 'object') return { ok: false, error: value.error };
    if (value) content[key] = value;
  }

  if (source.promos !== undefined && source.promos !== null) {
    if (!Array.isArray(source.promos) || source.promos.length > MAX_HOME_PROMOS) {
      return { ok: false, error: `There are ${MAX_HOME_PROMOS} promo banners.` };
    }
    const promos: HomePromoContent[] = [];
    for (const [index, raw] of source.promos.entries()) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        return { ok: false, error: `Promo banner ${index + 1} must be an object.` };
      }
      const promo = raw as Record<string, unknown>;
      const out: HomePromoContent = {};
      for (const [key, limit] of [
        ['eyebrow', HOME_TEXT_LIMITS.short],
        ['title', HOME_TEXT_LIMITS.short],
        ['body', HOME_TEXT_LIMITS.long],
        ['ctaLabel', HOME_TEXT_LIMITS.short],
        ['ctaHref', HOME_TEXT_LIMITS.short],
      ] as const) {
        const value = text(promo[key], limit, `Promo banner ${index + 1} ${key}`);
        if (typeof value === 'object') return { ok: false, error: value.error };
        if (value) out[key] = value;
      }
      if (out.ctaHref && !isSitePath(out.ctaHref)) {
        return { ok: false, error: `Promo banner ${index + 1} link must be a page on this site, starting with "/".` };
      }
      promos.push(out);
    }
    if (promos.some((promo) => Object.keys(promo).length > 0)) content.promos = promos;
  }

  return { ok: true, content };
}

/** For the stored row: a value that no longer passes is dropped, never served. */
export function parseStoredHomeContent(raw: string | undefined): HomeContent {
  if (!raw) return {};
  try {
    const result = sanitiseHomeContent(JSON.parse(raw));
    return result.ok ? result.content : {};
  } catch {
    return {};
  }
}
