/**
 * Quick category bubbles rail — the Swiggy/Zomato circular category explorer.
 */
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import {
  Flame,
  Gift,
  Leaf,
  PackageOpen,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
} from "@/components/icons";
import { MIN_TAP } from "@/components/Button";
import { colors, radius, space } from "@/theme";
import { Text } from "./Text";

export interface CategoryBubble {
  id: string;
  label: string;
  badge?: string;
  icon: typeof UtensilsCrossed;
  onPress: () => void;
}

interface QuickCategoryRailProps {
  onSelectCategory?: (id: string) => void;
  activeId?: string;
}

export function QuickCategoryRail({ onSelectCategory, activeId }: QuickCategoryRailProps) {
  const categories: CategoryBubble[] = [
    {
      id: "kitchens",
      label: "Kitchens",
      badge: "Local",
      icon: UtensilsCrossed,
      onPress: () => (onSelectCategory ? onSelectCategory("kitchens") : router.push("/(tabs)/food")),
    },
    {
      id: "bestsellers",
      label: "Bestsellers",
      badge: "Top",
      icon: Flame,
      onPress: () => (onSelectCategory ? onSelectCategory("bestsellers") : undefined),
    },
    {
      id: "pureveg",
      label: "Pure Veg",
      badge: "100%",
      icon: Leaf,
      onPress: () => (onSelectCategory ? onSelectCategory("pureveg") : router.push("/(tabs)/food")),
    },
    {
      id: "gifts",
      label: "Artisan Gifts",
      badge: "Pan-India",
      icon: Gift,
      onPress: () => (onSelectCategory ? onSelectCategory("gifts") : router.push("/(tabs)/gifts")),
    },
    {
      id: "hampers",
      label: "Hampers",
      icon: PackageOpen,
      onPress: () => router.push("/hamper"),
    },
    {
      id: "snacks",
      label: "Snacks",
      badge: "WhatsApp",
      icon: ShoppingBag,
      onPress: () => router.push("/snacks"),
    },
    {
      id: "festive",
      label: "Festive",
      icon: Sparkles,
      onPress: () => router.push("/collections"),
    },
  ];

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {categories.map((item) => {
          const Icon = item.icon;
          const isSelected = activeId === item.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`${item.label}${item.badge ? `, ${item.badge}` : ""}`}
              accessibilityState={{ selected: isSelected }}
              onPress={item.onPress}
              style={({ pressed }) => [
                styles.bubbleWrap,
                pressed ? styles.pressed : null,
              ]}
            >
              <View style={[styles.bubble, isSelected ? styles.bubbleSelected : null]}>
                <Icon
                  size={24}
                  color={isSelected ? colors.surface : colors.pine}
                  strokeWidth={2}
                />
                {item.badge ? (
                  <View style={styles.badge}>
                    <Text variant="small" color="onPine" style={styles.badgeText}>
                      {item.badge}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                variant="small"
                color={isSelected ? "pine" : "ink2"}
                style={[styles.label, isSelected ? styles.labelSelected : null]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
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
  bubbleWrap: {
    alignItems: "center",
    gap: space.s1,
    minHeight: MIN_TAP,
    minWidth: 56,
  },
  pressed: {
    opacity: 0.8,
  },
  bubble: {
    width: 56,
    height: 56,
    borderRadius: radius.rPill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  bubbleSelected: {
    backgroundColor: colors.pine,
    borderColor: colors.pine,
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -4,
    backgroundColor: colors.terracotta,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: radius.rPill,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: "700",
  },
  label: {
    fontSize: 12,
    textAlign: "center",
  },
  labelSelected: {
    fontWeight: "600",
  },
});
