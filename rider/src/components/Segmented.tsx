/**
 * A two-way (or more) toggle — Today/Week on Earnings. `accessibilityRole
 * "radiogroup"` of `"radio"` buttons, the same shape `ChoiceGroup`/
 * `ChoiceRow` already use in this app for a value pick — never a tab list:
 * switching Today<->Week changes what a FILTER shows over the same
 * screen, it doesn't navigate to a different view (the portal kit's
 * radio-vs-tablist distinction, CLAUDE.md, carried into this app).
 */
import { Pressable, StyleSheet, View } from "react-native";

import { colors, radius, space } from "@/theme";
import { Text } from "./Text";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedProps<T extends string> {
  label: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

export function Segmented<T extends string>({ label, options, value, onChange }: SegmentedProps<T>) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.row}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            style={({ pressed }) => [
              styles.segment,
              selected ? styles.segmentOn : null,
              pressed && !selected ? styles.pressed : null,
            ]}
          >
            <Text variant="body" color={selected ? "onPine" : "ink2"}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", backgroundColor: colors.border, borderRadius: radius.rPill, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 44, paddingVertical: space.s2, borderRadius: radius.rPill, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: colors.pine },
  pressed: { opacity: 0.75 },
});
