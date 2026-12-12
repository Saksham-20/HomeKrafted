/**
 * A labelled switch. The phone's answer to the web kit's checkbox rows.
 *
 * **A `Switch` and a checkbox are not the same control, and the
 * difference matters for one of these.** A switch takes effect
 * immediately; a checkbox states a value that a later Save commits. Every
 * use here is the first kind — ticking "gift wrap" changes what the order
 * will be, and there is no Save between the tick and Place order — so a
 * switch is the honest widget. If a form ever needs the second kind, it
 * needs a checkbox, not this with different copy.
 *
 * **The whole row is the target.** A 24px switch is under the 44×44 floor
 * on its own, and on a phone the label is what people actually press.
 * `accessibilityRole="switch"` plus `checked` is what makes one
 * announcement out of the pair, rather than a label and an unrelated
 * control beside it.
 */
import { Pressable, StyleSheet, Switch, View } from "react-native";

import { colors, space } from "@/theme";
import { MIN_TAP } from "./Button";

import { Text } from "./Text";

export interface ToggleProps {
  label: string;
  /** Why somebody would want this. Announced with the label. */
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}

export function Toggle({ label, hint, value, onChange, disabled = false }: ToggleProps) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled }}
      style={({ pressed }) => [styles.row, pressed && !disabled ? styles.pressed : null]}
    >
      <View style={styles.text}>
        <Text variant="body" color={disabled ? "muted" : "ink"}>
          {label}
        </Text>
        {hint ? (
          <Text variant="small" color="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      {/*
        Not focusable in its own right: the row already is, and two stops
        for one choice is how a screen-reader user hears the same control
        twice. `pointerEvents="none"` keeps the press on the row so the
        target stays the full width.
      */}
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
        <Switch
          value={value}
          disabled={disabled}
          trackColor={{ true: colors.pine, false: colors.border2 }}
          thumbColor={colors.surface}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    minHeight: MIN_TAP,
    paddingVertical: space.s1,
  },
  text: { flexShrink: 1, flexGrow: 1, gap: 2 },
  pressed: { opacity: 0.7 },
});
