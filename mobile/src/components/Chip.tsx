/**
 * A filter pill and a status badge — two things, kept apart.
 *
 * `Chip` is **pressable and stateful**: it reports `aria-pressed` through
 * `accessibilityState.selected`, and a row of them is a
 * `accessibilityRole="group"`, never a tablist. The web kit's chip rows
 * claimed `role="tablist"` and axe called it critical — a tablist may
 * only contain tabs — and a `Chip` is also never a pager.
 *
 * `Badge` is **not pressable**: it states a fact (Pre-order, Sold out,
 * Pending review). Merging the two is how a status label becomes a
 * focusable control that does nothing.
 */
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { colors, radius, space } from "@/theme";

import { Text } from "./Text";
import { MIN_TAP } from "./Button";

export function ChipGroup({
  label,
  children,
  style,
}: {
  label: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View accessibilityRole="toolbar" accessibilityLabel={label} style={[styles.group, style]}>
      {children}
    </View>
  );
}

export function Chip({
  children,
  selected = false,
  disabled = false,
  icon,
  onPress,
}: {
  children: string;
  selected?: boolean;
  /** A zero-count facet is dimmed and disabled, and stays in place — never hidden. */
  disabled?: boolean;
  /**
   * Drawn before the label, never instead of it. A browse toolbar reads
   * as a toolbar rather than a line of blue words with a mark on each,
   * and the word is still what a screen reader announces.
   */
  icon?: React.ReactNode;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        styles.chip,
        selected ? styles.chipOn : null,
        disabled ? styles.chipOff : null,
        pressed && !disabled ? styles.pressed : null,
      ]}
    >
      {icon ? (
        <View
          style={styles.chipIcon}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {icon}
        </View>
      ) : null}
      <Text variant="small" color={selected ? "onPine" : "ink2"} maxScale={1.4}>
        {children}
      </Text>
    </Pressable>
  );
}

export type BadgeTone = "neutral" | "pine" | "terracotta" | "success";

export function Badge({ children, tone = "neutral" }: { children: string; tone?: BadgeTone }) {
  return (
    <View style={[styles.badge, badgeStyles[tone]]}>
      <Text variant="small" color={badgeInk[tone]} maxScale={1.3}>
        {children}
      </Text>
    </View>
  );
}

const badgeInk = {
  neutral: "ink2",
  pine: "onPine",
  terracotta: "terracotta",
  success: "success",
} as const;

const badgeStyles = StyleSheet.create({
  neutral: { backgroundColor: colors.surface3, borderColor: colors.border },
  pine: { backgroundColor: colors.pine, borderColor: colors.pine },
  // See Notice.tsx for why this tint is a local hardcode and not a token.
  terracotta: { backgroundColor: "#f6e7e0", borderColor: colors.border },
  success: { backgroundColor: colors.successTint, borderColor: colors.border },
});

const styles = StyleSheet.create({
  group: { flexDirection: "row", flexWrap: "wrap", gap: space.s2 },
  chip: {
    minHeight: MIN_TAP,
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
    justifyContent: "center",
    paddingHorizontal: space.s4,
    borderRadius: radius.rPill,
    borderWidth: 1,
    borderColor: colors.border2,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.pine, borderColor: colors.pine },
  chipOff: { opacity: 0.45 },
  pressed: { opacity: 0.82 },
  chipIcon: { marginLeft: -2 },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: space.s2,
    paddingVertical: 2,
    borderRadius: radius.rSm,
    borderWidth: 1,
  },
});
