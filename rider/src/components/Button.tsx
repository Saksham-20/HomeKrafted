/**
 * Every tap target. Copied and adapted from `mobile/src/components/Button.tsx`.
 *
 * **`MIN_TAP` is 56, not 44.** docs/RIDER-APP.md §5: "big targets for
 * gloves and sunlight: 56 px primary buttons." A rider is often wearing
 * gloves, holding a phone one-handed on a bike, or reading a screen in
 * direct sun — the web/shopper app's 44pt accessibility floor is a floor,
 * not the right target here.
 *
 * Three floor rules stay from the mobile app: 56×56 minimum whatever the
 * label, `accessibilityRole` on everything, and an icon-only button
 * cannot be constructed without a label.
 *
 * A busy button stays mounted and keeps its width; swapping the label for
 * a spinner reflows the row under the thumb that just pressed it.
 */
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useState } from "react";

import { colors, radius, space } from "@/theme";
import { usePressScale } from "@/motion";

import { Text } from "./Text";

/** 56, not the web/shopper app's 44 — see the file doc above. */
export const MIN_TAP = 56;

/** `Pressable` that can take an animated `transform`. */
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export interface ButtonProps {
  children: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  busy?: boolean;
  /** Says what the button does when the label alone does not. */
  hint?: string;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  children,
  onPress,
  variant = "primary",
  disabled = false,
  busy = false,
  hint,
  style,
}: ButtonProps) {
  const inert = disabled || busy;
  const press = usePressScale();
  const [pressed, setPressed] = useState(false);
  return (
    // The style is an array, not a function: `Animated.createAnimatedComponent`
    // silently drops the function form (mobile/src/components/Button.tsx
    // has the incident report), so the pressed state is held in local
    // state and the array stays static.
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
      disabled={inert}
      accessibilityRole="button"
      accessibilityState={{ disabled: inert, busy }}
      accessibilityHint={hint}
      style={[
        styles.base,
        variantStyles[variant],
        pressed && !inert ? styles.pressed : null,
        inert ? styles.inert : null,
        { transform: [{ scale: press.scale }] },
        style,
      ]}
    >
      <View style={styles.inner}>
        <Text
          variant="body"
          color={labelColor[variant]}
          maxScale={1.3}
          style={styles.label}
        >
          {children}
        </Text>
        {busy ? (
          <ActivityIndicator
            size="small"
            color={colors[variant === "primary" || variant === "danger" ? "surface" : "pine"]}
          />
        ) : null}
      </View>
    </AnimatedPressable>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
  style,
}: {
  icon: React.ReactNode;
  /** Required. An icon-only control with no name is announced as "button" and nothing else. */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.icon,
        pressed && !disabled ? styles.pressed : null,
        disabled ? styles.inert : null,
        style,
      ]}
    >
      {icon}
    </Pressable>
  );
}

const labelColor = {
  primary: "onPine",
  secondary: "pine",
  ghost: "pine",
  danger: "onPine",
} as const;

const variantStyles = StyleSheet.create({
  primary: { backgroundColor: colors.pine },
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border2,
  },
  ghost: { backgroundColor: "transparent" },
  danger: { backgroundColor: colors.terracotta },
});

const styles = StyleSheet.create({
  base: {
    minHeight: MIN_TAP,
    justifyContent: "center",
    paddingHorizontal: space.s5,
    borderRadius: radius.rPill,
  },
  inner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s2,
  },
  label: { textAlign: "center" },
  icon: {
    minWidth: MIN_TAP,
    minHeight: MIN_TAP,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.rPill,
  },
  pressed: { opacity: 0.82 },
  inert: { opacity: 0.5 },
});
