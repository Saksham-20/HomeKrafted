/**
 * A list of places to go — the account screen's whole structure.
 *
 * Every row on it was a `secondary` `Button`. On a white card a secondary
 * button is a white box with a hairline, so what a person actually saw
 * was **fourteen centred green words** stacked down the middle of the
 * screen with nothing saying they were rows, nothing saying where they
 * led, and a centre alignment that reads as a button which has lost its
 * fill. A settings list is a list: left-aligned, one per line, a mark at
 * the front and a chevron at the end.
 *
 * The chevron is the affordance and it is `accessibilityElementsHidden` —
 * the row is announced as a link with its own label, and "chevron right"
 * after every one of them is noise. The leading icon is decoration for
 * the same reason.
 *
 * Dividers are drawn between rows rather than around them, so the group
 * reads as one card and not as a stack of tiles.
 */
import { useState } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";

import { colors, space } from "@/theme";
import { usePressScale } from "@/motion";
import { ChevronRight } from "./icons";
import { MIN_TAP } from "./Button";
import { Text } from "./Text";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function LinkList({ children }: { children: React.ReactNode }) {
  return <View style={styles.list}>{children}</View>;
}

export function LinkRow({
  label,
  icon,
  meta,
  first = false,
  onPress,
}: {
  label: string;
  /** Drawn before the label. Decoration — the label is the name. */
  icon?: React.ReactNode;
  /** A count or a figure, drawn before the chevron. */
  meta?: string;
  /** No divider above the first row in a group. */
  first?: boolean;
  onPress: () => void;
}) {
  const press = usePressScale();
  const [pressed, setPressed] = useState(false);

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={() => {
        setPressed(true);
        press.onPressIn();
      }}
      onPressOut={() => {
        setPressed(false);
        press.onPressOut();
      }}
      accessibilityRole="link"
      accessibilityLabel={meta ? `${label}, ${meta}` : label}
      style={[
        styles.row,
        first ? null : styles.divided,
        pressed ? styles.pressed : null,
        { transform: [{ scale: press.scale }] },
      ]}
    >
      {icon ? (
        <View
          style={styles.icon}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {icon}
        </View>
      ) : null}
      <Text variant="body" style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      {meta ? (
        <Text variant="small" color="muted" numberOfLines={1}>
          {meta}
        </Text>
      ) : null}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <ChevronRight size={18} color={colors.muted} strokeWidth={1.8} />
      </View>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  list: { overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    minHeight: MIN_TAP + space.s2,
    paddingVertical: space.s2,
  },
  divided: { borderTopWidth: 1, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  icon: { width: 22, alignItems: "center" },
  label: { flexGrow: 1, flexShrink: 1 },
});
