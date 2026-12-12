/**
 * Trust and quality assurance strip — the Amazon A-to-z meets Zomato
 * hygiene promise for HomeKrafted.
 */
import { StyleSheet, View } from "react-native";

import { Award, Clock, Leaf, Sparkles } from "@/components/icons";
import { colors, radius, space } from "@/theme";
import { Text } from "./Text";

interface TrustItem {
  icon: typeof Award;
  title: string;
  subtitle: string;
}

const ITEMS: TrustItem[] = [
  {
    icon: Award,
    title: "100% Home Kitchens",
    subtitle: "Verified local home chefs",
  },
  {
    icon: Clock,
    title: "Cooked to Order",
    subtitle: "Fresh batches, zero storage",
  },
  {
    icon: Leaf,
    title: "Zero Preservatives",
    subtitle: "Pure wholesome ingredients",
  },
  {
    icon: Sparkles,
    title: "Handmade with Care",
    subtitle: "Authentic family recipes",
  },
];

export function TrustBanner() {
  return (
    <View
      style={styles.card}
      accessibilityRole="summary"
      accessibilityLabel="HomeKrafted quality guarantee: 100% home kitchens, cooked to order, zero preservatives, handmade with care."
    >
      <View style={styles.grid}>
        {ITEMS.map((item, index) => {
          const IconComponent = item.icon;
          return (
            <View key={index} style={styles.item}>
              <View style={styles.iconDisc}>
                <IconComponent size={18} color={colors.pine} strokeWidth={2} />
              </View>
              <View style={styles.textBox}>
                <Text variant="small" style={styles.title} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text variant="small" color="muted" style={styles.subtitle} numberOfLines={1}>
                  {item.subtitle}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.rLg,
    padding: space.s3,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: space.s3,
  },
  item: {
    width: "50%",
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
    paddingRight: space.s1,
  },
  iconDisc: {
    width: 34,
    height: 34,
    borderRadius: radius.rPill,
    backgroundColor: colors.pineTint,
    alignItems: "center",
    justifyContent: "center",
  },
  textBox: {
    flex: 1,
  },
  title: {
    fontWeight: "600",
  },
  subtitle: {
    fontSize: 11,
  },
});
