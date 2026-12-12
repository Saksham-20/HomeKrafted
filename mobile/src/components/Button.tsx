/**
 * Every tap target.
 *
 * Three floor rules are in the component so no screen has to remember
 * them: **44×44 minimum** whatever the label is, **`accessibilityRole`
 * on everything** (a `View` with an `onPress` is announced as nothing),
 * and **an icon-only button cannot be constructed without a label** —
 * `IconButton` takes `label` as a required prop rather than an optional
 * `accessibilityLabel`, which is the same reason the web has
 * `<Button variant="icon">`.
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

export const MIN_TAP = 44;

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
  // A phone has no hover state, so the press *is* the feedback. Transform
  // and opacity only, native driver — see `usePressScale`.
  const press = usePressScale();
  const [pressed, setPressed] = useState(false);
  return (
    /*
      **The style is an array, not a function, and that is not a style
      choice.** `Animated.createAnimatedComponent(Pressable)` silently
      drops the function form — the first version of this kept it, every
      button in the app lost its background, and the product page's
      primary "Add to cart" rendered as pale `--hk-on-pine` text on the
      canvas at about 2:1. It looked disabled. So the pressed state is
      held here instead and the array is static.
    */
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
          // A button is a fixed-height row; body copy elsewhere scales freely.
          maxScale={1.4}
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
