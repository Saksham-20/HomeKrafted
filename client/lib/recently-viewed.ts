/**
 * "Recently viewed" (2026-12-13): the listings a shopper opened, newest
 * first, kept **on their own device** (localStorage on the web) and never
 * sent anywhere but as the `?ids=` of the shelf's own product read. Pure,
 * so the native app can share it.
 */
export const RECENTLY_VIEWED_KEY = "hk_recently_viewed";

/** How many are remembered. The shelf shows the live ones among them. */
export const MAX_RECENTLY_VIEWED = 12;

/** `id` moved to the front, duplicates dropped, capped. */
export function rememberViewed(list: readonly string[], id: string): string[] {
  return [id, ...list.filter((item) => item !== id)].slice(0, MAX_RECENTLY_VIEWED);
}

/** Whatever was stored, read defensively: anything but a list of short strings is an empty list. */
export function parseRecentlyViewed(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is string => typeof item === "string" && item.length > 0 && item.length <= 64)
      .slice(0, MAX_RECENTLY_VIEWED);
  } catch {
    return [];
  }
}
