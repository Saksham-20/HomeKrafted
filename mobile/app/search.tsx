/**
 * Search.
 *
 * **The query parameter is parsed defensively, because it is a URL.**
 * `/search?q=a&q=b` is a link anybody can construct or share; both Next
 * and expo-router hand a repeated parameter back as `string[]`. The web
 * route declares `{ q?: string }`, narrows nothing, and calls
 * `query.trim()` on it — a TypeError and a 500, on the one route whose
 * whole input is a raw URL. `firstParam` is the whole fix.
 *
 * **A snack-flagged listing arrives twice and is shown once.** See
 * `src/query/search.ts` — the two arms of the fan-out both return it,
 * with the same id, and the server's `total` counts it in both.
 *
 * **The opening screen offers shelves, not a sentence.** It rendered a
 * field and one line of italic-shaped copy over 1,400pt of empty canvas
 * — a screen that has asked a question and left the person to answer it
 * from memory. The chips are the live category table (`useCategories`),
 * never a hand-kept list of popular terms that goes stale, and pressing
 * one runs the search rather than navigating away: a suggestion should
 * demonstrate what the box does.
 *
 * **The field takes focus on open.** Search is the only screen with one
 * job, and making somebody tap a field they navigated to on purpose is a
 * tap nobody wanted.
 *
 * **Three sections, kitchens first.** The same reason `/shop` opens on
 * kitchens: on the food half, "who made it" is the decision. A vendor hit
 * is also the answer to the commonest real query on a marketplace this
 * size — somebody typing a kitchen's name because they ordered from them
 * once.
 */
import { useState } from "react";
import { FlatList, StyleSheet, View, useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import type { Product } from "@shared/types";

import { Card } from "@/components/Card";
import { Chip, ChipGroup } from "@/components/Chip";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Field } from "@/components/Field";
import { MakerPortrait } from "@/components/MakerPortrait";
import { Notice } from "@/components/Notice";
import { ProductCard } from "@/components/ProductCard";
import { Skeleton, SkeletonBlock, GRID_COLUMNS } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { useLocation } from "@/location/LocationContext";
import { useCategories, useVendors } from "@/query/catalogue";
import { firstParam, useSearch } from "@/query/search";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

export default function SearchScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const params = useLocalSearchParams<{ q?: string | string[] }>();
  const { width } = useWindowDimensions();
  const { coords } = useLocation();

  // Seeded from the link, then owned by the box. A deep link is a
  // starting point, not a lock.
  const [query, setQuery] = useState(() => firstParam(params.q));
  const results = useSearch(query, coords);
  const vendors = useVendors();
  const categories = useCategories();
  const vendorNameById = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));

  const cardWidth = width - space.s4 * 2;
  const gridWidth = Math.floor((cardWidth - space.s3 * (GRID_COLUMNS - 1)) / GRID_COLUMNS);
  const asked = query.trim().length > 0;

  const header = (
    <View style={styles.header}>
      <Field
        label="Search"
        value={query}
        onChangeText={setQuery}
        example="mango pickle, soy candle, Dadi's Kitchen"
        autoCorrect={false}
        autoFocus
        returnKeyType="search"
      />
      {asked && results.data ? (
        <Text variant="small" color="muted">
          {`${results.data.total} ${results.data.total === 1 ? "result" : "results"}`}
        </Text>
      ) : null}

      {results.data && results.data.vendors.length > 0 ? (
        <View style={styles.group}>
          <Eyebrow>HomeKrafters</Eyebrow>
          {results.data.vendors.map((vendor) => (
            <Card key={vendor.id} style={styles.vendorRow}>
              {/* MakerPortrait, never `avatarSrc` — pre-M28 rows share one
                  stock photograph and this is a list of several. */}
              <MakerPortrait vendor={vendor} size={44} />
              <View style={styles.vendorWho}>
                <Text
                  variant="cardTitle"
                  onPress={() => router.push(`/storefront/${vendor.slug}`)}
                  accessibilityRole="link"
                >
                  {vendor.name}
                </Text>
                <Text variant="small" color="muted">
                  {vendor.reviewCount > 0
                    ? `★ ${vendor.rating.toFixed(1)} (${vendor.reviewCount}) · ${vendor.location}`
                    : `New HomeKrafter · ${vendor.location}`}
                </Text>
              </View>
            </Card>
          ))}
        </View>
      ) : null}

      {results.data && results.data.products.length > 0 ? <Eyebrow>Listings</Eyebrow> : null}
    </View>
  );

  return (
    <View style={styles.screen}>
      <FlatList<Product>
        data={results.data?.products ?? []}
        keyExtractor={(item) => item.id}
        numColumns={GRID_COLUMNS}
        columnWrapperStyle={styles.row}
        contentContainerStyle={[styles.list, { paddingBottom: dockPad }]}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <ProductCard
            product={item}
            makerName={vendorNameById.get(item.vendorId) ?? ""}
            width={gridWidth}
            onOpen={() => router.push(`/product/${item.slug}`)}
          />
        )}
        ListEmptyComponent={
          !asked ? (
            <View style={styles.suggest}>
              <Eyebrow>Try a shelf</Eyebrow>
              <Text variant="small" color="muted">
                {"A gift, a dish, a maker, or the thing you ordered last time."}
              </Text>
              {/*
                The live category table, so a shelf an admin adds turns up
                here and a shelf they retire stops being offered. Pressing
                one fills the box and runs the search — it shows what the
                field is for rather than routing past it.
              */}
              <ChipGroup label="Popular shelves">
                {(categories.data ?? []).slice(0, 8).map((category) => (
                  <Chip key={category.id} onPress={() => setQuery(category.name)}>
                    {category.name}
                  </Chip>
                ))}
              </ChipGroup>
            </View>
          ) : results.isPending ? (
            <Skeleton surface="search">
              <SkeletonBlock height={72} />
              <SkeletonBlock height={72} style={styles.gap} />
            </Skeleton>
          ) : results.error ? (
            // Never the empty state over a failed read: "nothing matched"
            // is a claim about the catalogue, and we did not reach it.
            <Notice tone="danger" onRetry={() => void results.refetch()}>
              {"We could not run that search. That is on us."}
            </Notice>
          ) : results.data && results.data.total === 0 ? (
            <EmptyState
              title={`Nothing matched "${query.trim()}"`}
              body="Try fewer words, or browse the catalogue — there may be a HomeKrafter near you making something close."
              action={{ label: "Browse food", onPress: () => router.push("/(tabs)/food") }}
              secondaryAction={{ label: "Browse gifts", onPress: () => router.push("/(tabs)/gifts") }}
            />
          ) : null
        }
        ListFooterComponent={
          results.data && results.data.snacks.length > 0 ? (
            <View style={styles.group}>
              <Eyebrow>On the snacks menu</Eyebrow>
              {results.data.snacks.map((snack) => (
                <Card key={snack.id} style={styles.snackRow}>
                  <Text variant="cardTitle">{snack.name}</Text>
                  <Text variant="small" color="muted">
                    {/* Ordered over WhatsApp — there is no cart for snacks
                        on any surface, and saying so here is cheaper than
                        finding out at the end. */}
                    {"Ordered on WhatsApp"}
                  </Text>
                </Card>
              ))}
            </View>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { padding: space.s4, gap: space.s4 },
  row: { gap: space.s3 },
  header: { gap: space.s4, paddingBottom: space.s3 },
  group: { gap: space.s2 },
  gap: { marginTop: space.s3 },
  vendorRow: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  vendorWho: { gap: 2, flexShrink: 1 },
  snackRow: { gap: 2 },
  suggest: { gap: space.s3, paddingTop: space.s2 },
});
