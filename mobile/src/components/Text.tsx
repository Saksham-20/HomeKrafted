/**
 * Every word on every screen goes through here.
 *
 * Two rules are enforced by the props rather than by remembering them.
 *
 * **Gold never carries text.** `color` is a `TextColor`, and that union is
 * the curated subset in `theme/index.ts` — `gold`, `goldBright`,
 * `whatsapp` and `whatsappDeep` are simply not in it, so
 * `<Text color="gold">` resolves to `--hk-gold-text-sm`, the shade that
 * exists for exactly this. Reaching past it costs an explicit `style`
 * override, which `test/gold-never-text.spec.ts` then fails the build on.
 *
 * **Text scales with the OS setting.** `allowFontScaling` stays on —
 * refusing it is an accessibility failure, and unlike the web there is no
 * 16px-floor problem to solve because React Native does not zoom the
 * page. What a 200% Dynamic Type setting *does* break is a fixed-height
 * row, so `maxScale` is offered for those and used nowhere else (D7).
 */
import { Text as RNText, type StyleProp, type TextProps, type TextStyle } from "react-native";

import { textColors, useTypeScale, type TextColor, type TypeRole } from "@/theme";

export interface AppTextProps extends Omit<TextProps, "style"> {
  /**
   * Named `variant`, not `role` — React Native's own `TextProps.role` is
   * the ARIA role, and shadowing it would take the accessibility prop
   * away from every caller to save one word.
   */
  variant?: TypeRole;
  color?: TextColor;
  /** Only for text inside a height-constrained row. Body copy scales freely. */
  maxScale?: number;
  style?: StyleProp<TextStyle>;
}

export function Text({
  variant = "body",
  color = "ink",
  maxScale,
  style,
  ...rest
}: AppTextProps) {
  const scale = useTypeScale();
  return (
    <RNText
      {...rest}
      maxFontSizeMultiplier={maxScale}
      style={[scale[variant], { color: textColors[color] }, style]}
    />
  );
}
