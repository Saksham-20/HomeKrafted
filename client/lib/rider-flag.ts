/**
 * Is Homekrafted's own rider fleet switched on for this build?
 *
 * Off unless `NEXT_PUBLIC_RIDER_ENABLED=true` (owner, 2026-12-18): the
 * rider code ships to production with everything else, but nobody sees it
 * — no Fleet section in the admin nav, no rider settings, and the rider
 * admin pages and public `/rider/*` pages answer 404. Build-time, like
 * every `NEXT_PUBLIC_*`: flipping it needs a web rebuild. The server's own
 * `RIDER_DISPATCH_ENABLED` is the separate switch for actual dispatch.
 */
export const RIDER_ENABLED = process.env.NEXT_PUBLIC_RIDER_ENABLED === "true";
