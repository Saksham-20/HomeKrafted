/**
 * HomeKrafter / Kitchen Portal layout.
 *
 * Dedicated shell for the seller half of the app.
 * Provides a top navigation header with a quick "Switch to Shopping" door,
 * kitchen online status indicator, and a clean Stack navigator.
 */
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Stack, router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Text } from "@/components/Text";
import { ArrowLeft, ShoppingBag } from "@/components/icons";
import { colors, radius, space } from "@/theme";

export default function SellerLayout() {
  const [isOnline, setIsOnline] = useState(true);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Top Header with Switch to Shopping & Online Toggle */}
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Switch to Shopping"
          onPress={() => router.replace("/(tabs)")}
          style={styles.backButton}
        >
          <ArrowLeft size={18} color={colors.ink} strokeWidth={2} />
          <ShoppingBag size={16} color={colors.ink} strokeWidth={1.8} />
          <Text variant="small" color="ink">Shopping</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isOnline ? "Kitchen is online. Tap to pause." : "Kitchen is paused. Tap to go live."}
          onPress={() => setIsOnline((prev) => !prev)}
          style={[styles.statusPill, isOnline ? styles.statusOnline : styles.statusOffline]}
        >
          <View style={[styles.statusDot, isOnline ? styles.dotOnline : styles.dotOffline]} />
          <Text variant="small" color={isOnline ? "pine" : "terracotta"}>
            {isOnline ? "Accepting orders" : "Kitchen paused"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.content}>
        <Stack screenOptions={{ headerShown: false }} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.s4,
    paddingVertical: space.s2,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.bg,
    minHeight: 48,
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
    minHeight: 44,
    minWidth: 44,
    paddingVertical: space.s1,
    paddingHorizontal: space.s2,
    borderRadius: radius.rPill,
    backgroundColor: colors.surface2,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
    paddingHorizontal: space.s3,
    paddingVertical: space.s1,
    borderRadius: radius.rPill,
    borderWidth: 1,
    minHeight: 44,
  },
  statusOnline: {
    backgroundColor: colors.surface2,
    borderColor: colors.border,
  },
  statusOffline: {
    backgroundColor: colors.surface2,
    borderColor: colors.border,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotOnline: {
    backgroundColor: colors.pine,
  },
  dotOffline: {
    backgroundColor: colors.terracotta,
  },
  content: { flex: 1 },
});
