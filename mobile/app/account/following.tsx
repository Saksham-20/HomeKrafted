/**
 * Kitchens you follow.
 *
 * **Unfollowing is not optimistic.** The web filtered the row out, put it
 * back on failure and said nothing — a control that appeared to undo
 * itself. Here the mutation is awaited, the list is re-read from the
 * server, and a refusal is a Notice with the server's own sentence.
 *
 * **A failed read is a Notice with Try again, never the empty state.**
 * "You aren't following anyone yet" over a list of kitchens somebody
 * chose is the wrong answer, and on a phone the read fails often.
 */
import { useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { apiErrorMessage } from "@shared/api/errors";
import type { Vendor } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { MakerPortrait } from "@/components/MakerPortrait";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { PageHeader } from "@/components/PageHeader";
import { useFollowedVendors, useUnfollowVendor } from "@/query/profile";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

export default function FollowingScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user } = useAuth();
  const following = useFollowedVendors(Boolean(user));
  const unfollow = useUnfollowVendor();
  const [error, setError] = useState<string | null>(null);
  const [busySlug, setBusySlug] = useState<string | null>(null);

  if (!user) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Sign in to follow HomeKrafters"
          body="Following a HomeKrafter puts their new listings in front of you and keeps them one tap away."
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
      </View>
    );
  }

  if (following.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="following" own="the HomeKrafters you follow">
          <SkeletonBlock height={84} />
          <SkeletonBlock height={84} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  if (following.isError) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void following.refetch()}>
          {"We could not load the HomeKrafters you follow. That is on us, not your connection — you are still following every one of them."}
        </Notice>
      </View>
    );
  }

  async function stopFollowing(vendor: Vendor) {
    setError(null);
    setBusySlug(vendor.slug);
    try {
      await unfollow.mutateAsync(vendor.slug);
    } catch (cause) {
      setError(
        apiErrorMessage(
          cause,
          `We could not unfollow ${vendor.name}. Nothing has changed — try again.`,
        ),
      );
    } finally {
      setBusySlug(null);
    }
  }

  const rows = following.data ?? [];

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}
      data={rows}
      keyExtractor={(vendor) => vendor.id}
      ListHeaderComponent={
        <View style={styles.header}>
          <PageHeader
            eyebrow="Account"
            title="Following"
          />
          <Text variant="body" color="muted">
            {rows.length === 1 ? "1 HomeKrafter" : `${rows.length} HomeKrafters`}
          </Text>
          {error ? <Notice tone="danger">{error}</Notice> : null}
        </View>
      }
      ListEmptyComponent={
        <Card style={styles.empty}>
          <Text variant="h3">You aren&rsquo;t following anyone yet</Text>
          <Text variant="body" color="muted">
            {"Follow a HomeKrafter from their shop page and their new listings turn up here."}
          </Text>
          <Button variant="secondary" onPress={() => router.push("/(tabs)")}>
            Browse HomeKrafted
          </Button>
        </Card>
      }
      renderItem={({ item }) => (
        <Card style={styles.row}>
          <MakerPortrait vendor={item} size={44} />
          <View style={styles.rowBody}>
            <Text
              variant="cardTitle"
              onPress={() => router.push(`/storefront/${item.slug}`)}
              accessibilityRole="link"
            >
              {item.name}
            </Text>
            {/* A coarse area label, never the pickup address — that is
                readable on exactly two surfaces on the web and the app
                adds none (M36b). */}
            <Text variant="small" color="muted">
              {item.location}
            </Text>
            {/* Never "0.0 out of five" for a kitchen nobody has reviewed.
                Absence is not a rating (M51). */}
            <Text variant="small" color="muted">
              {item.reviewCount > 0
                ? `${item.rating.toFixed(1)} · ${item.reviewCount} ${item.reviewCount === 1 ? "review" : "reviews"}`
                : "New HomeKrafter"}
            </Text>
          </View>
          <Button
            variant="secondary"
            onPress={() => void stopFollowing(item)}
            disabled={busySlug === item.slug}
          >
            {busySlug === item.slug ? "…" : "Unfollow"}
          </Button>
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centred: { flex: 1, backgroundColor: colors.bg, justifyContent: "center" },
  content: { padding: space.s4, gap: space.s3, paddingBottom: space.s8 },
  header: { gap: space.s1, marginBottom: space.s2 },
  row: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  rowBody: { flex: 1, gap: 2 },
  gap: { marginTop: space.s3 },
  empty: { gap: space.s2, alignItems: "flex-start" },
});
