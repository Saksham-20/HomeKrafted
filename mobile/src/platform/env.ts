/**
 * Where this build points, and nothing else.
 *
 * `EXPO_PUBLIC_*` is **inlined by Metro at bundle time**, not read at
 * runtime: editing `.env` and pressing `r` changes nothing, and the
 * symptom is a device still talking to yesterday's API. Restart with
 * `--clear`. (docs/APP.md §8, failure catalogue.)
 *
 * The default is production on purpose. The alternative — defaulting to
 * `localhost:4000` — works in a simulator and fails on every real device,
 * which is the single most-asked question this file exists to answer:
 * a phone on wifi has its own `localhost`. See the three-row decision
 * table in docs/APP.md §3 (LAN IP / tunnel / staging).
 */

const DEFAULT_API_URL = "https://homekrafted.in/api/v1";

/** No trailing slash — every caller concatenates a leading-slash path. */
export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL).replace(/\/$/, "");

/**
 * The origin `API_BASE_URL` lives on, for the two things served *outside*
 * the `/api/v1` prefix: the health probe (`server/src/main.ts:88` excludes
 * `health` and `health/db` from the prefix) and the Next image optimizer.
 *
 * Parsed by hand rather than with `new URL()` — that constructor exists on
 * Hermes but the shared-boundary rules ban leaning on WHATWG URL under
 * `client/lib`, and a regex here needs no polyfill at all.
 */
export const API_ORIGIN = /^(https?:\/\/[^/]+)/.exec(API_BASE_URL)?.[1] ?? API_BASE_URL;

/**
 * Where thumbnails come from (F2/E2). The Next optimizer is public,
 * already caches for a week, and returns the same photograph fifty times
 * smaller — measured 295,956 bytes raw against 5,874 bytes at `w=256`.
 * The web app and the API share an origin today; if they ever split, this
 * is the one line that changes.
 */
export const WEB_ORIGIN = process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/$/, "") ?? API_ORIGIN;

/**
 * Hardcoded `false`, and it must stay a literal (DX-4).
 *
 * Every shared `lib/api` module branches on this before deciding
 * real-vs-mock. A literal makes the mock branch **statically dead**, so
 * Metro's minifier drops it and 204 KB of `lib/data` fixtures never reach
 * the phone. Reading it from an env var would keep the branch live and
 * ship the entire demo catalogue on a metered connection.
 */
export function isMockMode(): boolean {
  return false;
}
