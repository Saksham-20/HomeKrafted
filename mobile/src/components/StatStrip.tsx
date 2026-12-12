/**
 * Three figures about a kitchen, in a row that reads as one object.
 *
 * They were three loose columns of text on the canvas: a bold number, a
 * muted word, and nothing tying them together or separating them from the
 * paragraph above. On a phone that reads as a sentence that lost its
 * formatting. A bordered strip with hairline dividers is the cheapest
 * thing that says "these three are a set, and they are facts rather than
 * prose" — and the figures take **mono**, which is this brand's receipt
 * type and exactly what it is for (see `DESIGN.md`).
 *
 * A cell with no value is not rendered. A dash under a heading is a
 * measurement nobody took, drawn as though somebody took it.
 */
import { StyleSheet, View } from "react-native";

import { colors, fonts, radius, space } from "@/theme";
import { Text } from "./Text";

export interface Stat {
  label: string;
  value: string;
  /** Said aloud instead of the figure when the figure alone is ambiguous. */
  a11yValue?: string;
}

export function StatStrip({ stats }: { stats: Stat[] }) {
  const shown = stats.filter((s) => s.value);
  if (shown.length === 0) return null;

  return (
    <View style={styles.strip} accessibilityRole="summary">
      {shown.map((stat, index) => (
        <View
          key={stat.label}
          style={[styles.cell, index > 0 ? styles.divided : null]}
          accessible
          accessibilityLabel={`${stat.a11yValue ?? stat.value} ${stat.label}`}
        >
          <Text variant="h3" style={styles.figure} numberOfLines={1} maxScale={1.4}>
            {stat.value}
          </Text>
          <Text variant="small" color="muted" numberOfLines={2} style={styles.label}>
            {stat.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: "row",
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  cell: {
    flex: 1,
    paddingVertical: space.s3,
    paddingHorizontal: space.s3,
    gap: 2,
  },
  divided: { borderLeftWidth: 1, borderLeftColor: colors.border },
  // Mono, because these are counts. The brand's receipt type is for
  // exactly this and the display face is for names and headings.
  figure: { fontFamily: `${fonts.mono}_500Medium`, fontSize: 22 },
  label: {},
});
