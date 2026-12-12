/**
 * Two or three views of the same thing — the control the food tab needed.
 *
 * "See dishes" was a button whose label was the thing you would get if
 * you pressed it, so the screen never said which view you were in: the
 * word on screen was always the *other* one. A segmented control states
 * both options and marks the current one, which is the whole point of the
 * pattern and why iOS has had it since 2007.
 *
 * The thumb is one animated view sliding between equal-width slots —
 * transform only, on the native driver, so a busy list cannot make it
 * stutter. Under reduced motion it moves without travelling: the mark is
 * information, not decoration.
 *
 * It is a `tablist` of `tab`s rather than a radio group, because these
 * select a **view of the same data**; a radio group selects a *value*
 * (`ChoiceRow`). Screen readers announce the two differently and the
 * difference is real.
 */
import { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";

import { colors, radius, space } from "@/theme";
import { useReducedMotion } from "@/motion";
import { MIN_TAP } from "./Button";
import { Text } from "./Text";

export interface Segment<T extends string> {
  value: T;
  label: string;
}

export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
  label,
}: {
  segments: Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  /** What the group as a whole selects. Announced before the segments. */
  label: string;
}) {
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(
    0,
    segments.findIndex((s) => s.value === value),
  );
  const slot = width ? (width - PAD * 2) / segments.length : 0;
  const [slide] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!slot) return;
    const to = index * slot;
    if (reduced) {
      slide.setValue(to);
      return;
    }
    const animation = Animated.timing(slide, {
      toValue: to,
      duration: 220,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [index, slot, slide, reduced]);

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={styles.track}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {slot > 0 ? (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.thumb, { width: slot, transform: [{ translateX: slide }] }]}
        />
      ) : null}
      {segments.map((segment) => {
        const active = segment.value === value;
        return (
          <Pressable
            key={segment.value}
            onPress={() => onChange(segment.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={segment.label}
            style={styles.segment}
          >
            <Text variant="small" color={active ? "ink" : "muted"} numberOfLines={1}>
              {segment.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const PAD = 3;

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    alignItems: "center",
    padding: PAD,
    borderRadius: radius.rPill,
    backgroundColor: colors.surface3,
    borderWidth: 1,
    borderColor: colors.border,
  },
  thumb: {
    position: "absolute",
    left: PAD,
    top: PAD,
    bottom: PAD,
    borderRadius: radius.rPill,
    backgroundColor: colors.surface,
    boxShadow: "0 1px 3px rgba(43,36,28,0.12)",
  },
  segment: {
    flex: 1,
    minHeight: MIN_TAP - space.s2,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.s2,
  },
});
