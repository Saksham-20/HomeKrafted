/**
 * One of several — a radio, drawn as a card. Copied from
 * `mobile/src/components/ChoiceRow.tsx`. Used for vehicle type, kit size
 * and home zone — a `<select>`-shaped question a rider answers once and
 * rarely revisits, where every option is worth seeing at once rather than
 * hidden behind a picker (CLAUDE.md's "a radio group selects a value; a
 * tablist selects a view" — this is squarely the radio case).
 *
 * `ChoiceGroup` owns the `radiogroup` and its label; each `ChoiceRow` is a
 * `radio`. Selection is drawn twice — the ring and the pine border/tint —
 * because colour alone is never the only indicator.
 */
import { StyleSheet, Pressable, View } from "react-native";

import { colors, radius, space } from "@/theme";
import { MIN_TAP } from "./Button";
import { Text } from "./Text";

export function ChoiceGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
      {children}
    </View>
  );
}

export interface ChoiceRowProps {
  title: string;
  /** What picking this means. Announced with the title. */
  hint?: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** Drawn on the right. */
  meta?: string;
}

export function ChoiceRow({ title, hint, selected, onPress, disabled = false, meta }: ChoiceRowProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={title}
      accessibilityHint={hint}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        styles.row,
        selected ? styles.rowOn : null,
        disabled ? styles.rowOff : null,
        pressed && !disabled ? styles.pressed : null,
      ]}
    >
      <View style={[styles.ring, selected ? styles.ringOn : null]} pointerEvents="none">
        {selected ? <View style={styles.dot} /> : null}
      </View>
      <View style={styles.text}>
        <Text variant="cardTitle" color={disabled ? "muted" : "ink"}>
          {title}
        </Text>
        {hint ? (
          <Text variant="small" color="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      {meta ? (
        <Text variant="small" color="muted">
          {meta}
        </Text>
      ) : null}
    </Pressable>
  );
}

const RING = 24;

const styles = StyleSheet.create({
  group: { gap: space.s2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    minHeight: MIN_TAP,
    paddingVertical: space.s3,
    paddingHorizontal: space.s4,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rowOn: { borderColor: colors.pine, backgroundColor: colors.pineTint },
  rowOff: { opacity: 0.55 },
  pressed: { opacity: 0.8 },
  ring: {
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    borderWidth: 1.5,
    borderColor: colors.border2,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  ringOn: { borderColor: colors.pine },
  dot: {
    width: RING / 2,
    height: RING / 2,
    borderRadius: RING / 4,
    backgroundColor: colors.pine,
  },
  text: { flexShrink: 1, flexGrow: 1, gap: 2 },
});
