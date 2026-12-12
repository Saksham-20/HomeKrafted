/**
 * The FSSAI-style diet mark — square outline, veg green, non-veg
 * terracotta, drawn beside the name where that scheme puts it.
 *
 * **It is only ever rendered from `dietOf()`.** That function answers
 * `undefined` for a listing nobody asked — a candle carries no dietary
 * tags, and so does a curry whose cook left the question blank — so a
 * card that has not been told draws nothing and matches neither browse
 * filter. Never `!dietary.includes("vegetarian") → non-veg`; that is the
 * shortcut `lib/diet.ts` exists to stop.
 *
 * The asymmetry is the design: a wrong green mark means somebody eats
 * something they would not have, a wrong red one is merely unhelpful.
 */
import { StyleSheet, View } from "react-native";

import type { DietType } from "@shared/types";
import { colors } from "@/theme";

export function DietDot({ diet, size = 16 }: { diet: DietType; size?: number }) {
  const veg = diet === "veg";
  const tint = veg ? colors.success : colors.terracotta;
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={veg ? "Vegetarian" : "Non-vegetarian"}
      style={[styles.box, { width: size, height: size, borderColor: tint }]}
    >
      <View style={[styles.glyph, { backgroundColor: tint }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 4,
    borderWidth: 1.5,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: { width: 7, height: 7, borderRadius: 3.5 },
});
