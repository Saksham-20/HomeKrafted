/**
 * Stars — read-only, or as the input on a review form.
 *
 * **The number is the accessible name, not the drawing.** Five separate
 * star glyphs announced one at a time is noise; the control announces
 * "4 out of 5" and the individual stars are decoration.
 *
 * **Never rendered for something nobody has rated.** A `rating` of 0 with
 * `reviewCount` 0 means "we were never told", and five empty stars reads
 * as a bad score. The caller decides that — this component draws what it
 * is given.
 */
import { Pressable, StyleSheet, View } from "react-native";

import { Star } from "@/components/icons";
import { Text } from "@/components/Text";
import { colors, space } from "@/theme";

export interface StarRatingProps {
  value: number;
  /** Turns it into the input. Each star becomes a 44pt target. */
  onChange?: (next: 1 | 2 | 3 | 4 | 5) => void;
  size?: number;
  /** Shown beside the stars, e.g. "18 reviews". */
  caption?: string;
}

const STARS = [1, 2, 3, 4, 5] as const;

export function StarRating({ value, onChange, size = 16, caption }: StarRatingProps) {
  const rounded = Math.round(value);

  if (!onChange) {
    return (
      <View style={styles.row} accessible accessibilityLabel={`${value.toFixed(1)} out of 5`}>
        <View style={styles.stars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {STARS.map((star) => (
            <Star
              key={star}
              size={size}
              color={star <= rounded ? colors.gold : colors.border}
              fill={star <= rounded ? colors.gold : "transparent"}
            />
          ))}
        </View>
        {caption ? (
          <Text variant="small" color="muted">
            {caption}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Your rating">
      {STARS.map((star) => (
        <Pressable
          key={star}
          onPress={() => onChange(star)}
          accessibilityRole="radio"
          accessibilityState={{ selected: star === value }}
          accessibilityLabel={`${star} ${star === 1 ? "star" : "stars"}`}
          // 44pt, the floor. A 16pt star is not a touch target.
          style={styles.target}
          hitSlop={6}
        >
          <Star
            size={size + 8}
            color={star <= rounded ? colors.gold : colors.border}
            fill={star <= rounded ? colors.gold : "transparent"}
          />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  stars: { flexDirection: "row", gap: 2 },
  target: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
