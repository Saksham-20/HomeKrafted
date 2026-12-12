/**
 * The mono, uppercase, wide-tracked label above a section — receipt type.
 *
 * It is a component rather than a style so the two rules attached to it
 * travel with it: it is **never a form label** (mono is for counts and
 * eyebrows; a portal screen that used it for field labels is what made
 * the web kit necessary), and since the 2026-08-08 audit it takes
 * `--hk-gold-text-sm` rather than `--hk-gold`, because an eyebrow labels
 * a section and that is words somebody reads.
 */
import type { StyleProp, TextStyle } from "react-native";

import { eyebrow, textColors, type TextColor } from "@/theme";

import { Text } from "./Text";

export interface EyebrowProps {
  children: string;
  color?: TextColor;
  size?: number;
  style?: StyleProp<TextStyle>;
}

export function Eyebrow({ children, color = "muted", size = 11, style }: EyebrowProps) {
  return (
    <Text
      // No `variant`: the eyebrow's family, size and tracking are one
      // recipe built from `--hk-eyebrow-spacing`, not a type role, and
      // there is no `--hk-eyebrow` shorthand token to generate one from.
      style={[eyebrow(size), { color: textColors[color] }, style]}
      // A section label inside a fixed header must not push the header
      // open at 200% Dynamic Type.
      maxScale={1.6}
    >
      {children}
    </Text>
  );
}
