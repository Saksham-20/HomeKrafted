/**
 * PromoCarousel — high-impact hero promotional banners (Swiggy / Amazon style).
 */
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";

import { MIN_TAP } from "@/components/Button";
import { colors, radius, space } from "@/theme";
import { Text } from "./Text";
import { Eyebrow } from "./Eyebrow";

export interface PromoBanner {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  actionLabel: string;
  onPress: () => void;
  accent: "pine" | "terracotta" | "gold";
}

interface PromoCarouselProps {
  seasonalBanner?: {
    name: string;
    countdown: string;
    tagline?: string;
    onPress: () => void;
  } | null;
}

export function PromoCarousel({ seasonalBanner }: PromoCarouselProps) {
  const { width } = useWindowDimensions();
  const cardWidth = width - space.s4 * 2;

  const banners: PromoBanner[] = [
    ...(seasonalBanner
      ? [
          {
            id: "seasonal",
            eyebrow: seasonalBanner.countdown,
            title: seasonalBanner.name,
            description:
              seasonalBanner.tagline ??
              "Pre-order traditional sweets & artisan gift boxes before batches fill up.",
            actionLabel: "Explore Special →",
            onPress: seasonalBanner.onPress,
            accent: "gold" as const,
          },
        ]
      : []),
    {
      id: "kitchens",
      eyebrow: "COOKED FRESH TO ORDER",
      title: "Real Home Kitchens",
      description: "Authentic meals cooked by verified neighbourhood cooks after you order.",
      actionLabel: "Find Kitchens Near You →",
      onPress: () => router.push("/(tabs)/food"),
      accent: "pine",
    },
    {
      id: "crafts",
      eyebrow: "PAN-INDIA COURIER",
      title: "Handcrafted gifts",
      description: "Handmade ceramic pottery, scented soy candles & curated festival hampers.",
      actionLabel: "Shop Handcrafted gifts →",
      onPress: () => router.push("/(tabs)/gifts"),
      accent: "terracotta",
    },
  ];

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        decelerationRate="fast"
        snapToInterval={cardWidth + space.s3}
      >
        {banners.map((banner) => {
          const isPine = banner.accent === "pine";
          const isGold = banner.accent === "gold";

          const bg = isPine
            ? colors.pineDeep
            : isGold
              ? colors.goldTint
              : colors.surface;

          const textColor = isPine ? "onPine" : "ink";
          const descColor = isPine ? "footerInk" : "muted";
          const linkColor = isPine ? "onPine" : "pine";

          return (
            <Pressable
              key={banner.id}
              accessibilityRole="link"
              accessibilityLabel={`${banner.eyebrow}. ${banner.title}. ${banner.description}. ${banner.actionLabel}`}
              onPress={banner.onPress}
              style={({ pressed }) => [
                styles.card,
                { width: cardWidth, backgroundColor: bg },
                isGold ? styles.goldBorder : isPine ? null : styles.defaultBorder,
                pressed ? styles.pressed : null,
              ]}
            >
              <View style={styles.content}>
                <Eyebrow color={isPine ? "onPine" : "gold"}>
                  {banner.eyebrow}
                </Eyebrow>
                <Text variant="h3" color={textColor} numberOfLines={1}>
                  {banner.title}
                </Text>
                <Text variant="small" color={descColor} numberOfLines={2} style={styles.desc}>
                  {banner.description}
                </Text>
                <View style={styles.actionRow}>
                  <Text variant="small" color={linkColor} style={styles.actionText}>
                    {banner.actionLabel}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: -space.s4,
  },
  scroll: {
    paddingHorizontal: space.s4,
    gap: space.s3,
  },
  card: {
    borderRadius: radius.rLg,
    padding: space.s4,
    minHeight: MIN_TAP,
    justifyContent: "center",
  },
  goldBorder: {
    borderWidth: 1,
    borderColor: colors.goldBorder,
  },
  defaultBorder: {
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: {
    opacity: 0.9,
  },
  content: {
    gap: space.s1,
  },
  desc: {
    lineHeight: 18,
  },
  actionRow: {
    marginTop: space.s2,
    flexDirection: "row",
    alignItems: "center",
  },
  actionText: {
    fontWeight: "600",
  },
});
