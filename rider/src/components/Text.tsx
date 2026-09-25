/**
 * Every word on every screen goes through here. Copied from
 * `mobile/src/components/Text.tsx` — same two rules.
 *
 * **Gold never carries text.** `color` is a `TextColor`, and `gold`,
 * `goldBright`, `whatsapp` and `whatsappDeep` are simply not in that
 * union, so `<Text color="gold">` resolves to `--hk-gold-text-sm`.
 *
 * **Text scales with the OS setting.** `allowFontScaling` stays on.
 * `maxScale` exists only for a fixed-height row (a button label), used
 * nowhere else.
 */
import { Text as RNText, type StyleProp, type TextProps, type TextStyle } from "react-native";

import { textColors, useTypeScale, type TextColor, type TypeRole } from "@/theme";

export interface AppTextProps extends Omit<TextProps, "style"> {
  /** Named `variant`, not `role` — React Native's own `TextProps.role` is the ARIA role. */
  variant?: TypeRole;
  color?: TextColor;
  /** Only for text inside a height-constrained row. Body copy scales freely. */
  maxScale?: number;
  style?: StyleProp<TextStyle>;
}

export function Text({ variant = "body", color = "ink", maxScale, style, ...rest }: AppTextProps) {
  const scale = useTypeScale();
  return (
    <RNText
      {...rest}
      maxFontSizeMultiplier={maxScale}
      style={[scale[variant], { color: textColors[color] }, style]}
    />
  );
}
