/**
 * A checkbox, and the reason it is not the switch it used to be.
 *
 * `Toggle` says in its own header that **a switch takes effect
 * immediately and a checkbox states a value a later Save commits** — and
 * then every gift option on the product panel and at checkout used the
 * switch. Ticking "gift wrap" does not wrap anything: it states an
 * intention that Place order commits, and it is abandoned if the buyer
 * walks away. That is the second kind, and iOS users read a switch as
 * "this is on now" — which is why a bill of them at checkout felt like a
 * settings screen rather than a form.
 *
 * So: `Checkbox` for a value a later action commits, `Toggle` for a
 * setting that saves on the spot (the notification preferences, and
 * nothing else today), `ChoiceRow` for one-of-several.
 *
 * The whole row is the target, the box is drawn rather than focusable,
 * and the announcement is one control with a state — not a label sitting
 * next to an unrelated widget.
 */
import { Pressable, StyleSheet, View } from "react-native";

import { colors, radius, space } from "@/theme";
import { Check } from "./icons";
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
      <View
        style={[styles.box, value ? styles.boxOn : null, disabled ? styles.boxOff : null]}
        pointerEvents="none"
      >
        {value ? <Check size={15} color={colors.surface} strokeWidth={3} /> : null}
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

const BOX = 22;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    minHeight: MIN_TAP,
    paddingVertical: space.s1,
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
  },
  boxOn: { backgroundColor: colors.pine, borderColor: colors.pine },
  boxOff: { opacity: 0.5 },
  text: { flexShrink: 1, flexGrow: 1, gap: 2 },
  pressed: { opacity: 0.7 },
});
