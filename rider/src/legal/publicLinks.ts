/**
 * Links that must work BEFORE anybody is signed in — the sign-in screen is where a phone number is
 * first typed, and Google Play wants the privacy policy reachable in the app at that point
 * (docs/RIDER-PLAY-LISTING.md §10.2 item 13).
 *
 * `GET /rider/legal` is where every other screen gets the document addresses, and it is
 * `@Roles('rider')`: it answers a signed-in rider and nobody else, so it cannot supply this one.
 * The address is therefore built here, from the ORIGIN the API lives on — the same origin the server
 * puts in front of `/rider/privacy` (`server/src/rider/legal-versions.ts#buildRiderLegal`; the app is
 * served from one origin, so `SITE_URL` and the API host agree). Two consequences, both deliberate:
 *
 *  - **No hardcoded `homekrafted.in`.** A staging build points at its own API and so at its own
 *    pages, as the server's own answer does.
 *  - **No link that cannot open.** An `http://` origin (the Android emulator's `10.0.2.2:4000`, a
 *    LAN address) is not a public address, and `openDocument` refuses anything but https anyway; the
 *    answer is `null` and the screen draws nothing rather than a control that reports a failure.
 *
 * `test/loginPrivacyLink.spec.tsx` reads the path out of the server file, so the two cannot drift.
 */
import { API_ORIGIN } from "@/platform/env";

/** The path the server serves the rider Privacy Policy on. */
export const RIDER_PRIVACY_PATH = "/rider/privacy";

/** The rider Privacy Policy's public address, or `null` when this build's API is not on a public https origin. */
export function publicPrivacyUrl(origin: string = API_ORIGIN): string | null {
  return /^https:\/\/[^\s/]+$/i.test(origin) ? `${origin}${RIDER_PRIVACY_PATH}` : null;
}
