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
    title: "Real Home Makers",
    subtitle: "Verified kitchens & artisans",
  },
  {
    icon: Clock,
    title: "Made to Order",
    subtitle: "Small batches, zero warehouse",
  },
  {
    icon: Leaf,
    title: "Thoughtful Craft",
    subtitle: "Wholesome & handmade materials",
  },
  {
    icon: Sparkles,
    title: "Packed with Care",
    subtitle: "From real homes across India",
  },
];

export function TrustBanner() {
  return (
    <View
      style={styles.card}
      accessibilityRole="summary"
      accessibilityLabel="HomeKrafted quality guarantee: real home makers, made to order, thoughtful craft, packed with care."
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
