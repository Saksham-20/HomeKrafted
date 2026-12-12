/**
 * Choosing one of a short list — sort order, a delivery slot, a size.
 *
 * **React Native has no `<select>`, and that changes the right answer.**
 * The web's `SortSelect` is a styled pill around a *native* select, and
 * the standing instruction there is "don't swap in a custom listbox" —
 * because the native control is the one that already works with every
 * assistive technology, opens as the platform's own picker, and cannot be
 * got subtly wrong. That instruction is about not replacing a working
 * native control with a hand-rolled one.
 *
 * There is no native control to keep here. So this opens the platform's
 * own modal surface — a `Sheet` — rather than drawing an absolutely
 * positioned listbox and reimplementing focus, dismissal and roving
 * selection. Same reasoning, different platform: use the thing the OS
 * already knows how to present.
 *
 * The trigger states the **current value**, not just the label. A control
 * reading "Sort" tells somebody nothing about what they are looking at;
 * "Sort · Nearest first" does.
 */
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { colors, radius, space } from "@/theme";

import { MIN_TAP } from "./Button";
import { Sheet } from "./Sheet";
import { Text } from "./Text";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  /** A zero-count facet is dimmed and stays in place — never dropped from the list. */
  disabled?: boolean;
}

export interface SelectProps<T extends string> {
  label: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
}

export function Select<T extends string>({ label, value, options, onChange }: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        // The value, not just the label — "Sort" alone says nothing about
        // what is on screen.
        accessibilityLabel={`${label}: ${current?.label ?? "not set"}`}
        accessibilityHint="Opens a list of choices"
        style={({ pressed }) => [styles.trigger, pressed ? styles.pressed : null]}
      >
        <Text variant="small" color="ink2" maxScale={1.4}>
          {label} · {current?.label ?? "—"}
        </Text>
      </Pressable>

      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <View>
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <Pressable
                key={option.value}
                disabled={option.disabled}
                onPress={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                accessibilityRole="menuitem"
                accessibilityState={{ selected, disabled: option.disabled }}
                style={({ pressed }) => [
                  styles.row,
                  pressed && !option.disabled ? styles.pressed : null,
                  option.disabled ? styles.rowOff : null,
                ]}
              >
                <Text variant="body" color={selected ? "pine" : "ink"}>
                  {option.label}
                </Text>
                {selected ? (
                  <Text variant="body" color="pine">
                    ✓
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    minHeight: MIN_TAP,
    justifyContent: "center",
    paddingHorizontal: space.s4,
    borderRadius: radius.rPill,
    borderWidth: 1,
    borderColor: colors.border2,
    backgroundColor: colors.surface,
  },
  row: {
    minHeight: MIN_TAP,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: space.s2,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  rowOff: { opacity: 0.45 },
  pressed: { opacity: 0.82 },
});
