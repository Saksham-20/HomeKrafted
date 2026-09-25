/**
 * A checkbox — a value a later action commits, never a setting that takes
 * effect on touch (that's a `Toggle`, which this app has no use for yet).
 * Adapted from `mobile/src/components/Checkbox.tsx`, drawn with a plain
 * glyph instead of an icon import — the rider app carries no icon library
 * (docs/APP.md §4/§8's barrel-import cost is not worth paying for one
 * checkmark), so the mark is `Text`, sized and coloured like everything
 * else that reads through the theme.
 *
 * The whole row is the target, the box is drawn rather than focusable,
 * and the state is announced on the one control.
 */
import { Pressable, StyleSheet, View } from "react-native";

import { colors, radius, space } from "@/theme";
import { MIN_TAP } from "./Button";
import { Text } from "./Text";

export interface CheckboxProps {
  label: string;
  /** Why somebody would want this. Announced with the label. */
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}

export function Checkbox({ label, hint, value, onChange, disabled = false }: CheckboxProps) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled }}
      style={({ pressed }) => [styles.row, pressed && !disabled ? styles.pressed : null]}
    >
      <View style={[styles.box, value ? styles.boxOn : null, disabled ? styles.boxOff : null]} pointerEvents="none">
        {value ? (
          <Text variant="body" color="onPine" style={styles.mark} maxScale={1}>
            {"✓"}
          </Text>
        ) : null}
      </View>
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
    </Pressable>
  );
}

const BOX = 26;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.s3,
    minHeight: MIN_TAP,
    paddingVertical: space.s2,
  },
  box: {
    width: BOX,
    height: BOX,
    borderRadius: radius.rSm,
    borderWidth: 1.5,
    borderColor: colors.border2,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  boxOn: { backgroundColor: colors.pine, borderColor: colors.pine },
  boxOff: { opacity: 0.5 },
  mark: { lineHeight: BOX - 4, includeFontPadding: false },
  text: { flexShrink: 1, flexGrow: 1, gap: 2 },
  pressed: { opacity: 0.7 },
});
