/**
 * A gift guide — a `Collection` with its own page.
 *
 * A guide is not only the curated ordering behind an occasion:
 * `occasionId` is optional and a standalone guide is normal. The two
 * routes stay separate for that reason — merging them would cap an
 * occasion at one guide for ever.
 *
 * Same location correction as `/collections/[occasion]`: the web's guide
 * page calls `getProducts()` with no `near` and can point at a listing
 * from a kitchen that does not deliver to the reader. It also pulls the
 * **whole occasions table** to resolve one back-link; here that is the
 * same cached query the hub and the filter sheet already hold, so the
 * back-link is free.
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
import { useAllProducts, useCollection, useOccasions, useVendors } from "@/query/catalogue";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

export default function GuideScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { width } = useWindowDimensions();
  const { coords, ready } = useLocation();

  const guide = useCollection(slug);
  const products = useAllProducts(coords);
  const vendors = useVendors();
  const occasions = useOccasions();

  const vendorNameById = useMemo(
    () => new Map((vendors.data ?? []).map((v) => [v.id, v.name])),
    [vendors.data],
  );

  const items = useMemo(() => {
    const byId = new Map((products.data ?? []).map((product) => [product.id, product]));
    // The merchandiser's order. A pick outside the fetched page is absent
    // rather than a gap; `pageSize` is capped at 100 server-side, so
    // completing a long collection needs a by-ids endpoint.
    return (guide.data?.productIds ?? []).map((id) => byId.get(id)).filter(Boolean);
  }, [guide.data, products.data]);

  // The back-link's occasion, off the cached list rather than its own fetch.
  const occasion = guide.data?.occasionId
    ? (occasions.data ?? []).find((o) => o.id === guide.data?.occasionId)
    : undefined;

  const cardWidth = width - space.s4 * 2;
  const gridWidth = Math.floor((cardWidth - space.s3 * (GRID_COLUMNS - 1)) / GRID_COLUMNS);
  const loading = !ready || guide.isPending || products.isPending || vendors.isPending;

  if (guide.error || products.error) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void products.refetch()}>
          {"We could not load this guide. That is on us."}
        </Notice>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="guide">
          <SkeletonBlock height={120} />
        </Skeleton>
      </View>
    );
  }

  if (!guide.data) {
    return (
      <View style={styles.screen}>
        <EmptyState
          title="We could not find that guide"
          body="Guides are put together by hand, and this one may have been retired."
          action={{ label: "See the occasions", onPress: () => router.replace("/collections") }}
        />
      </View>
    );
  }

  return (
    <FlatList
      data={items as NonNullable<(typeof items)[number]>[]}
      keyExtractor={(item) => item.id}
      numColumns={GRID_COLUMNS}
      columnWrapperStyle={styles.row}
      contentContainerStyle={[styles.list, { paddingBottom: dockPad }]}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text variant="h1">{guide.data.title}</Text>
          {guide.data.description ? (
            <Text variant="body" color="muted">
              {guide.data.description}
            </Text>
          ) : null}
          {occasion ? (
            <Text
              variant="small"
              color="pine"
              accessibilityRole="link"
              onPress={() => router.push(`/collections/${occasion.slug}`)}
            >
              {`Everything for ${occasion.name}`}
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
          title="Nothing in this guide reaches you"
          body="Every pick here is from a HomeKrafter that does not deliver to your area yet. Widening it may find some."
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
