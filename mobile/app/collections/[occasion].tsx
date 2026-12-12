/**
 * One occasion's grid, in the merchandiser's order where there is one.
 *
 * **This grid is delivery-filtered, and the web's is not.**
 * `/collections/[occasion]` and `/guides/[slug]` are the only two product
 * grids in the product that call `getProducts()` with no `near`, so they
 * can show a listing from a kitchen that does not deliver to the person
 * reading it. Location is still never a gate — no coordinates means the
 * server returns everything — but a shopping surface pointing at
 * something unbuyable is worse than a shorter curated list, and the empty
 * state names the reason and offers the picker.
 *
 * **A `Collection` is the curated ordering, and it is optional.** An
 * occasion with no guide behind it falls back to every listing tagged
 * with it. When there is one, `productIds` is a running order somebody
 * chose, so it is honoured — and a pick that is not in the fetched
 * catalogue is simply absent rather than rendered as a gap.
 *
 * `getProducts` is right here and wrong on `/shop`: an occasion
 * deliberately spans food and craft, which is the whole point of one.
 */
import { useMemo } from "react";
import { FlatList, StyleSheet, View, useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { EmptyState } from "@/components/EmptyState";
import { Notice } from "@/components/Notice";
import { ProductCard } from "@/components/ProductCard";
import { Skeleton, SkeletonBlock, GRID_COLUMNS } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { LocationBar } from "@/location/LocationBar";
import { useLocation } from "@/location/LocationContext";
import {
  useAllProducts,
  useCollectionByOccasion,
  useOccasion,
  useVendors,
} from "@/query/catalogue";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

export default function OccasionScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { occasion: slug } = useLocalSearchParams<{ occasion: string }>();
  const { width } = useWindowDimensions();
  const { coords, ready } = useLocation();

  const occasion = useOccasion(slug);
  const collection = useCollectionByOccasion(occasion.data?.id);
  const products = useAllProducts(coords);
  const vendors = useVendors();

  const vendorNameById = useMemo(
    () => new Map((vendors.data ?? []).map((v) => [v.id, v.name])),
    [vendors.data],
  );

  const items = useMemo(() => {
    const all = products.data ?? [];
    const id = occasion.data?.id;
    if (!id) return [];
    const tagged = all.filter((product) => product.occasionIds.includes(id));
    const curated = collection.data?.productIds;
    if (!curated?.length) return tagged;
    // The merchandiser's running order. A pick that is not in the fetched
    // catalogue is absent rather than a gap — `pageSize` is capped at 100
    // server-side, so a collection reaching past the first hundred cannot
    // be completed from here at all (it needs a by-ids endpoint).
    const byId = new Map(all.map((product) => [product.id, product]));
    const picked = curated.map((pid) => byId.get(pid)).filter(Boolean);
    return picked.length > 0 ? (picked as typeof tagged) : tagged;
  }, [products.data, collection.data, occasion.data]);

  const cardWidth = width - space.s4 * 2;
  const gridWidth = Math.floor((cardWidth - space.s3 * (GRID_COLUMNS - 1)) / GRID_COLUMNS);
  const loading = !ready || occasion.isPending || products.isPending || vendors.isPending;

  if (occasion.error || products.error) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void products.refetch()}>
          {"We could not load this occasion. That is on us."}
        </Notice>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="occasion">
          <SkeletonBlock height={120} />
        </Skeleton>
      </View>
    );
  }

  if (!occasion.data) {
    return (
      <View style={styles.screen}>
        <EmptyState
          title="We could not find that occasion"
          body="Occasions are set by hand and this one may have been rolled forward or removed."
          action={{ label: "See what's coming up", onPress: () => router.replace("/collections") }}
        />
      </View>
    );
  }

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      numColumns={GRID_COLUMNS}
      columnWrapperStyle={styles.row}
      contentContainerStyle={[styles.list, { paddingBottom: dockPad }]}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text variant="h1">{occasion.data.name}</Text>
          {occasion.data.tagline ? (
            <Text variant="body" color="muted">
              {occasion.data.tagline}
            </Text>
          ) : null}
          <LocationBar onPress={() => router.push("/collections")} />
        </View>
      }
      renderItem={({ item }) => (
        <ProductCard
          product={item}
          makerName={vendorNameById.get(item.vendorId) ?? ""}
          width={gridWidth}
          onOpen={() => router.push(`/product/${item.slug}`)}
        />
      )}
      ListEmptyComponent={
        <EmptyState
          title="Nothing tagged for this yet"
          body="Makers tag their own listings, and none near you has tagged one for this occasion. Widening your area may find some."
          action={{ label: "Browse gifts", onPress: () => router.push("/(tabs)/gifts") }}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: space.s4, backgroundColor: colors.bg },
  list: { padding: space.s4, gap: space.s4 },
  row: { gap: space.s3 },
  header: { gap: space.s3, paddingBottom: space.s4 },
});
