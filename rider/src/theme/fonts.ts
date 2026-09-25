/**
 * The families the rider app's type scale actually asks for, per weight.
 *
 * React Native has no font stack and no synthetic weights — `fontFamily`
 * takes one name, and on Android pairing a custom family with
 * `fontWeight: "600"` silently renders the regular face. So every weight
 * is registered as its own family, named exactly as `@expo-google-fonts/*`
 * exports it (same shape as `mobile/src/theme/fonts.ts`).
 *
 * Only four weights: `type` in `tokens.generated.ts` uses Fraunces 700
 * (h1) and 600 (h2/h3/cardTitle), and IBM Plex Sans 400 (body/small) —
 * there is no 500/600 body weight in the rider's type scale, unlike the
 * web/consumer app. `eyebrow()` in `theme/index.ts` hardcodes IBM Plex
 * Mono 500 for the "STEP 3 OF 10" receipt-style labels (`StepHeader`),
 * which is why it is loaded even though no `type` role names it. No
 * italic — the display-italic accent word is a marketing/browse-page
 * device (`DESIGN.md`), not part of this app's onboarding-and-job kit.
 */
import { Fraunces_600SemiBold } from "@expo-google-fonts/fraunces/600SemiBold";
import { Fraunces_700Bold } from "@expo-google-fonts/fraunces/700Bold";
import { IBMPlexMono_500Medium } from "@expo-google-fonts/ibm-plex-mono/500Medium";
import { IBMPlexSans_400Regular } from "@expo-google-fonts/ibm-plex-sans/400Regular";

export const FONT_MAP = {
  Fraunces_600SemiBold,
  Fraunces_700Bold,
  IBMPlexSans_400Regular,
  IBMPlexMono_500Medium,
};

export type LoadedFont = keyof typeof FONT_MAP;
