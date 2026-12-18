/**
 * HomeKrafter Menu & Availability Switchboard ("What am I making today?").
 *
 * Real-time instant toggles for dishes and snacks.
 * Switched-off items are immediately hidden from customer search and menus.
 */
import { makerCopy } from "@shared/sell/kind-copy";
import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";

import { formatCurrency } from "@shared/format";
import { makesFood } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { Card } from "@/components/Card";
import { Chip } from "@/components/Chip";
import { EmptyState } from "@/components/EmptyState";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { Toggle } from "@/components/Toggle";
import { SlidersHorizontal } from "@/components/icons";
import { useMySeller, useSellerAvailability, useToggleItemAvailability } from "@/query/seller";
import { colors, radius, space } from "@/theme";

type Filter = "all" | "listing" | "menu" | "soldout";

export default function SellerMenuScreen() {
  const { user } = useAuth();
  const sellerQuery = useMySeller(Boolean(user));
  const seller = sellerQuery.data;
  const copy = makerCopy(seller?.specialties);

  const availQuery = useSellerAvailability(seller?.vendorId, seller && (!copy.gifts || copy.food) ? seller.id : undefined);
  const toggleMutation = useToggleItemAvailability();

  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState<string | null>(null);

  const rawItems = useMemo(() => availQuery.data ?? [], [availQuery.data]);

  const items = useMemo(() => {
    if (filter === "all") return rawItems;
    if (filter === "listing") return rawItems.filter((i) => i.kind === "listing");
    if (filter === "menu") return rawItems.filter((i) => i.kind === "menu");
    if (filter === "soldout") return rawItems.filter((i) => !i.available);
    return rawItems;
  }, [rawItems, filter]);

  const handleToggle = async (item: { id: string; available: boolean; kind: "listing" | "menu" }) => {
    if (!seller) return;
    setError(null);
    try {
      await toggleMutation.mutateAsync({
        vendorId: seller.vendorId,
        sellerId: seller.id,
        itemId: item.id,
        nextState: !item.available,
        kind: item.kind,
      });
    } catch {
      setError("Failed to update availability. Please try again.");
    }
  };

  const onRefresh = () => {
    void availQuery.refetch();
  };

  if (sellerQuery.isPending || availQuery.isPending) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <PageHeader eyebrow="HomeKrafter" title="Stock &amp; Availability" lead="Loading inventory..." />
        <SkeletonBlock height={44} />
        <SkeletonBlock height={80} />
        <SkeletonBlock height={80} />
      </ScrollView>
    );
  }

  if (sellerQuery.isError || availQuery.isError || !seller) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Couldn't load listings"
          body="There was an error loading your listings and inventory."
          action={{ label: "Retry", onPress: onRefresh }}
        />
      </View>
    );
  }

  const sellsFood = makesFood(seller.specialties);
  const liveCount = rawItems.filter((i) => i.available).length;
  const soldOutCount = rawItems.filter((i) => !i.available).length;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={availQuery.isRefetching} onRefresh={onRefresh} tintColor={colors.pine} />}
    >
      <PageHeader
        eyebrow="What's available today?"
        title="Stock &amp; Availability"
        lead={`Update what’s in stock for your ${copy.products}.`}
      />

      {error ? <Notice tone="danger">{error}</Notice> : null}

      {/* Overview Stat Strip */}
      <View style={styles.statusStrip}>
        <View style={styles.statPill}>
          <Text variant="small" color="pine">{`🟢 ${liveCount} In Stock`}</Text>
        </View>
        <View style={styles.statPill}>
          <Text variant="small" color="terracotta">{`🔴 ${soldOutCount} Sold Out`}</Text>
        </View>
      </View>

      {/* Filter Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        <Chip selected={filter === "all"} onPress={() => setFilter("all")}>
          {`All (${rawItems.length})`}
        </Chip>
        <Chip selected={filter === "listing"} onPress={() => setFilter("listing")}>
          {copy.food && !copy.gifts ? "Food listings" : copy.gifts && !copy.food ? "Gift listings" : "Storefront listings"}
        </Chip>
        {sellsFood ? (
          <Chip selected={filter === "menu"} onPress={() => setFilter("menu")}>
            {"Snacks & WhatsApp"}
          </Chip>
        ) : null}
        <Chip selected={filter === "soldout"} onPress={() => setFilter("soldout")}>
          {`Sold Out (${soldOutCount})`}
        </Chip>
      </ScrollView>

      {/* Items Switchboard List */}
      {items.length === 0 ? (
        <Card style={styles.emptyCard}>
          <SlidersHorizontal size={32} color={colors.muted} strokeWidth={1.5} />
          <Text variant="cardTitle">No items in this filter</Text>
          <Text variant="small" color="muted">
            All your items are currently listed and configured.
          </Text>
        </Card>
      ) : (
        items.map((item) => (
          <Card key={item.id} style={styles.itemCard}>
            <View style={styles.itemTop}>
              <View style={styles.itemMeta}>
                <View style={styles.badgeRow}>
                  <Text variant="small" color={item.kind === "listing" ? "pine" : "terracotta"}>
                    {item.kind === "listing" ? "Storefront Listing" : "Snacks Menu"}
                  </Text>
                  <Text variant="small" color="muted">
                    {formatCurrency(item.price)}
                  </Text>
                </View>
                <Text variant="cardTitle">{item.name}</Text>
              </View>
            </View>

            <View style={styles.toggleRow}>
              <Toggle
                label={item.available ? "Currently in stock" : "Sold out today"}
                hint="Tap to toggle live availability"
                value={item.available}
                onChange={() => void handleToggle(item)}
                disabled={toggleMutation.isPending}
              />
            </View>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s4, gap: space.s4, paddingBottom: space.s8 },
  centred: { flex: 1, justifyContent: "center", padding: space.s4, backgroundColor: colors.bg },
  statusStrip: {
    flexDirection: "row",
    gap: space.s2,
  },
  statPill: {
    paddingHorizontal: space.s3,
    paddingVertical: space.s1,
    borderRadius: radius.rPill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterRow: {
    gap: space.s2,
    paddingVertical: space.s1,
  },
  emptyCard: {
    padding: space.s6,
    alignItems: "center",
    justifyContent: "center",
    gap: space.s2,
  },
  itemCard: {
    gap: space.s2,
    padding: space.s4,
  },
  itemTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  itemMeta: { flex: 1, gap: 2 },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
  },
  toggleRow: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.s2,
    marginTop: space.s1,
  },
});

