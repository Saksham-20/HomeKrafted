/**
 * The three families, loaded per weight.
 *
 * The body face is **Hanken Grotesk** since 2026-09-16 (DESIGN.md
 * typography); it was IBM Plex Sans. The names here have to match what
 * `scripts/generate-theme.mjs` writes into `tokens.generated.ts`, which
 * derives them from the quoted family in `client/styles/tokens.extend.css`
 * — so a swap is those three files together or none of them.
 *
 * **React Native has no font stack and no synthetic weights.** `fontFamily`
 * takes one name, and on Android pairing a custom family with
 * `fontWeight: "600"` silently renders the regular face — so every weight
 * is registered as its own family, named exactly as
 * `@expo-google-fonts/*` exports it. `scripts/generate-theme.mjs` builds
 * the same names from the CSS `font` shorthand, which is what keeps this
 * list and the type scale in step.
 *
 * Only the weights the token scale actually asks for are here. Fraunces
 * ships nine weights and both italics; loading all of them would be
 * ~1.5 MB of TTF in the binary for faces no screen uses.
 *
 * The one entry with no token behind it is the **italic**. The design uses
 * an italic terracotta accent word in the browse heroes and nowhere does
 * CSS express that as a custom property, so it is added here by hand with
 * this sentence rather than invented at a call site.
 */
import { Fraunces_400Regular } from "@expo-google-fonts/fraunces/400Regular";
import { Fraunces_600SemiBold } from "@expo-google-fonts/fraunces/600SemiBold";
import { Fraunces_600SemiBold_Italic } from "@expo-google-fonts/fraunces/600SemiBold_Italic";
import { Fraunces_700Bold } from "@expo-google-fonts/fraunces/700Bold";
import { IBMPlexMono_400Regular } from "@expo-google-fonts/ibm-plex-mono/400Regular";
import { IBMPlexMono_500Medium } from "@expo-google-fonts/ibm-plex-mono/500Medium";
import { HankenGrotesk_400Regular } from "@expo-google-fonts/hanken-grotesk/400Regular";
import { HankenGrotesk_500Medium } from "@expo-google-fonts/hanken-grotesk/500Medium";
import { HankenGrotesk_600SemiBold } from "@expo-google-fonts/hanken-grotesk/600SemiBold";

export const FONT_MAP = {
  Fraunces_400Regular,
  Fraunces_600SemiBold,
  Fraunces_600SemiBold_Italic,
  Fraunces_700Bold,
  HankenGrotesk_400Regular,
  HankenGrotesk_500Medium,
  HankenGrotesk_600SemiBold,
  IBMPlexMono_400Regular,
  IBMPlexMono_500Medium,
};

/** The italic face, which no token names. Used for the accent word only. */
export const DISPLAY_ITALIC = "Fraunces_600SemiBold_Italic";

export type LoadedFont = keyof typeof FONT_MAP;
