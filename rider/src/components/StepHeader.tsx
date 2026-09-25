/**
 * "STEP 3 OF 10" plus the step's title and an optional one-line subtitle —
 * the top of every onboarding screen (docs/RIDER-APP.md R5a).
 *
 * The eyebrow is mono, uppercase, wide-tracked receipt type
 * (`theme#eyebrow()`) — CLAUDE.md: "mono is receipt type for counts and
 * eyebrows, never a form label." A thin progress rule sits under it; it
 * is decoration (`aria-hidden`), because the eyebrow text already states
 * the same fact in words a screen reader gets for free.
 */
import { StyleSheet, View } from "react-native";

import { colors, eyebrow, radius, space } from "@/theme";
import { Text } from "./Text";

export interface StepHeaderProps {
  step: number;
  total: number;
  title: string;
  subtitle?: string;
}

export function StepHeader({ step, total, title, subtitle }: StepHeaderProps) {
  return (
    <View style={styles.wrap}>
      <Text style={eyebrow()} color="muted" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {`STEP ${step} OF ${total}`}
      </Text>
      <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.fill, { width: `${Math.round((step / total) * 100)}%` }]} />
      </View>
      <Text
        variant="h2"
        accessibilityRole="header"
        accessibilityLabel={`Step ${step} of ${total}: ${title}`}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text variant="body" color="muted">
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s2 },
  track: {
    height: 4,
    borderRadius: radius.rPill,
    backgroundColor: colors.border,
    overflow: "hidden",
  },
  fill: { height: "100%", backgroundColor: colors.pine, borderRadius: radius.rPill },
});
