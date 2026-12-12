/**
 * A white card on the canvas — the surface every list item sits on.
 *
 * White-first, warmth accent-only: `--hk-surface` with a 1px
 * `--hk-border`, never a beige or cream fill. The shadow is the token's
 * `boxShadow`, spread included — the New Architecture supports it on both
 * platforms, and the negative spread is what makes these shadows tight
 * rather than a grey cloud. The legacy `shadowOffset`/`elevation` triple
 * is generated beside it for anything that cannot take `boxShadow`.
 */
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { colors, radius, shadow, space } from "@/theme";

export function Card({
  children,
  raised = false,
  onPress,
  label,
  style,
}: {
  children: React.ReactNode;
  raised?: boolean;
  /**
   * Makes the whole card the control. A card with no destination stays a
   * plain `View` — the same rule `ProductCard` follows, and the reason
   * there is no `disabled` here: nothing to disable.
   */
  onPress?: () => void;
  /**
   * The accessible name, when the card's own text is not it.
   *
   * A card that navigates is a **link**, not a `role="button"` div. On
   * the web that distinction was load-bearing for a different reason —
   * React's `onClick` on a div does not fire for Enter or Space, so every
   * product grid was focusable and un-openable until M22 — and here it is
   * about what a screen reader announces and what its rotor lists.
   */
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const body = [styles.base, raised ? styles.raised : null, style];
  if (!onPress) return <View style={body}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={label}
      style={({ pressed }) => [...body, pressed ? styles.pressed : null]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.rLg,
    padding: space.s4,
  },
  raised: { boxShadow: shadow.card.boxShadow },
  pressed: { opacity: 0.9 },
});
