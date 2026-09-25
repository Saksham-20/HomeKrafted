/**
 * Where this build points, and nothing else. Copied from
 * `mobile/src/platform/env.ts` — `rider/` does not compile `client/lib`
 * (docs/RIDER-APP.md D2), so this is a standalone file rather than an
 * aliased shim, but the reasoning is identical.
 *
 * `EXPO_PUBLIC_*` is **inlined by Metro at bundle time**: editing `.env`
 * and pressing `r` changes nothing. Restart with `--clear`.
 *
 * The default is production on purpose — `localhost:4000` works in a
 * simulator and fails on every real device, and a phone on wifi has its
 * own `localhost`.
 */

const DEFAULT_API_URL = "https://homekrafted.in/api/v1";

/** No trailing slash — every caller concatenates a leading-slash path. */
export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL).replace(/\/$/, "");

/**
 * The origin `API_BASE_URL` lives on, for the one thing served *outside*
 * the `/api/v1` prefix: the health probe (`server/src/main.ts` excludes
 * `health` and `health/db` from the prefix).
 *
 * Parsed by hand rather than with `new URL()` for the same reason the web
 * shim does: no polyfill dependency for one regex.
 */
export const API_ORIGIN = /^(https?:\/\/[^/]+)/.exec(API_BASE_URL)?.[1] ?? API_BASE_URL;
