/**
 * The product-grid half of browse — `/gifts` and `/hamper` today.
 *
 * `/shop` is deliberately **not** built on this. Browsing food is
 * browsing cooks: it opens on kitchens, groups through `buildKitchens`,
 * and carries a view toggle none of these screens have. "Unifying" the
 * two browse models is the trade that throws away the only thing making
 * the food half honest, so the shared thing here is the grid, not the
 * concept.
 *
 * What is shared and what is passed in:
 *
 * * **The facets a product grid owns** — category, occasion, delivery,
 *   price, sale. Not dietary: a craft carries no dietary tags, so
 *   applying it filters to zero and decoding it without applying it is
 *   invisible state on a shared link (see `BrowseFacetsOwned`).
 * * **One shipping order.** `GiftsClient` builds its pills from a literal
 *   `['national','local']` while `SHIPPING_SCOPE_VALUES` is
 *   `['local','national']`, so the same two values have two orderings in
 *   one tree. Everything here reads the shared constant — one ordering,
 *   and the argument about which is friendlier to a gift shopper is then
 *   an argument about one line rather than a drift.
 * * **Both empty copies**, for the same reason `/shop` needs both: zero
 *   results with no filter active is a real state, and a screen carrying
 *   only the chip-join sentence shows a blank paragraph and a "Clear
 *   filters" button that does nothing.
 */
import { useState } from "react";
import { FlatList, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";

import { compareTopRated } from "@shared/home-rails";
import type { Category, Occasion, Product } from "@shared/types";

import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { Notice } from "@/components/Notice";
import { ProductCard } from "@/components/ProductCard";
import { Skeleton, SkeletonBlock, GRID_COLUMNS } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { Chip, ChipGroup } from "@/components/Chip";
import { Search, SlidersHorizontal, Truck } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { useAddToCart } from "@/cart/useAddToCart";
import { LocationBar } from "@/location/LocationBar";
import { LocationSheet } from "@/location/LocationSheet";
import { colors, radius, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

import { FilterSheet } from "./FilterSheet";
import { priceOf, useBrowseFilters } from "./useBrowseFilters";

/** 24 — a whole number of rows at every column count either product's grid produces. */
const STEP = 24;

export interface ProductGridScreenProps {
  title: string;
  lead: string;
  /** The word for one row, for the count line and the empty copy. */
  noun: { one: string; many: string };
  surface: string;
  products: Product[];
  categories: Category[];
  occasions: Occasion[];
  vendorNameById: Map<string, string>;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  /** What an unfiltered empty grid should offer. Location, for a delivery-filtered screen. */
  emptyBody: string;
  initialQuery?: string;
}

export function ProductGridScreen({
  title,
  lead,
  noun,
  surface,
  products,
  categories,
  occasions,
  vendorNameById,
  loading,
  error,
  onRetry,
  emptyBody,
  initialQuery,
}: ProductGridScreenProps) {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { width } = useWindowDimensions();
  const addToCart = useAddToCart();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [shown, setShown] = useState(0);

  const browse = useBrowseFilters({
    products,
    categories,
    occasions,
    initialQuery,
    // The two facets `/shop` owns and a product grid does not.
    facets: { dietary: false, view: false },
  });

  const limit = shown || STEP;
  const cardWidth = width - space.s4 * 2;
  const gridWidth = Math.floor((cardWidth - space.s3 * (GRID_COLUMNS - 1)) / GRID_COLUMNS);

  const sorted = [...browse.filtered].sort((a, b) => {
    if (browse.sort === "price-asc") return priceOf(a) - priceOf(b);
    if (browse.sort === "price-desc") return priceOf(b) - priceOf(a);
    // Absent distance sorts last — "we were not told where you are" is
    // not "far away", and sorting it as if it were hides real kitchens.
    if (browse.sort === "nearest")
      return (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
    // The default: featured first in the admin's order, then rating (as the web's /shop).
    return compareTopRated(a, b);
  });

  const header = (
    <View style={styles.header}>
      <PageHeader title={title} lead={lead} />

      {surface === "gifts" ? (
        <View style={styles.assuranceBadge}>
          <Truck size={14} color={colors.pine} />
          <Text variant="small" color="pine" style={styles.assuranceText}>
            {"Pan-India Courier · Handcrafted by Artisans"}
          </Text>
        </View>
      ) : null}

      {/* One cluster, spaced tighter than the blocks around it — see the
          food tab, which had the same four separate sections eating the
          first screenful before a single card appeared. */}
      <View style={styles.toolbar}>
        {/* This screen sends coordinates, so it says so. Four web surfaces
            filter on location and admit nothing. */}
        <LocationBar onPress={() => setLocationOpen(true)} />

        <ChipGroup label="Browse controls" style={styles.controls}>
          <Chip
            selected={browse.activeCount > 0}
            icon={
              <SlidersHorizontal
                size={15}
                color={browse.activeCount > 0 ? colors.onPine : colors.ink2}
                strokeWidth={1.9}
              />
            }
            onPress={() => setFiltersOpen(true)}
          >
            {browse.activeCount > 0 ? `Filters · ${browse.activeCount}` : "Filters"}
          </Chip>
          <Chip
            icon={<Search size={15} color={colors.ink2} strokeWidth={1.9} />}
            onPress={() => router.push("/search")}
          >
            Search
          </Chip>
        </ChipGroup>

        {(categories ?? []).length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryRow}
          >
            {(categories ?? []).map((cat) => {
              const isSelected = browse.selectedCategories.has(cat.id);
              return (
                <Chip
                  key={cat.id}
                  selected={isSelected}
                  onPress={() => browse.toggleCategory(cat.id)}
                >
                  {cat.name}
                </Chip>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      {!loading && !error ? (
        <Text variant="small" color="muted">
          {`${sorted.length} ${sorted.length === 1 ? noun.one : noun.many}`}
        </Text>
      ) : null}
    </View>
  );

  if (error) {
    return (
      <View style={styles.screen}>
        {header}
        {/* Never the empty state over a failed read. */}
        <Notice tone="danger" onRetry={onRetry}>
          {`We could not load the ${noun.many}. That is on us, not your connection.`}
        </Notice>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.screen}>
        {header}
        <Skeleton surface={surface}>
          <View style={styles.grid}>
            {Array.from({ length: 4 }, (_, i) => (
              <SkeletonBlock key={i} width={gridWidth} height={gridWidth + 96} />
            ))}
          </View>
        </Skeleton>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={sorted.slice(0, limit)}
        keyExtractor={(item) => item.id}
        numColumns={GRID_COLUMNS}
        columnWrapperStyle={styles.row}
        contentContainerStyle={[styles.list, { paddingBottom: dockPad }]}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <ProductCard
            product={item}
            bestseller={item.reviewCount > 0 && item.rating >= 4.5}
            makerName={vendorNameById.get(item.vendorId) ?? ""}
            width={gridWidth}
            onOpen={() => router.push(`/product/${item.slug}`)}
            onAdd={() => void addToCart.add(item)}
            added={addToCart.isAdded(item)}
            soldOut={addToCart.soldOut(item)}
            addError={addToCart.errorFor(item)}
          />
        )}
        ListEmptyComponent={
          browse.activeCount > 0 || browse.priceNarrowed ? (
            <EmptyState
              title="Nothing matches these filters"
              body={`Every filter narrows the same catalogue — loosen one and the ${noun.many} come back.`}
              action={{ label: "Clear filters", onPress: browse.clearFilters }}
            />
          ) : (
            <EmptyState
              title={`No ${noun.many} reach you yet`}
              body={emptyBody}
              action={{ label: "Change area", onPress: () => setLocationOpen(true) }}
            />
          )
        }
        ListFooterComponent={
          sorted.length > limit ? (
            <Button variant="secondary" onPress={() => setShown(limit + STEP)}>
              {`Show more (${sorted.length - limit} left)`}
            </Button>
          ) : null
        }
      />

      <FilterSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        browse={browse}
        categories={categories}
        occasions={occasions}
      />
      <LocationSheet open={locationOpen} onClose={() => setLocationOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { gap: space.s3, paddingBottom: space.s4 },
  assuranceBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
    backgroundColor: colors.pineTint,
    paddingHorizontal: space.s3,
    paddingVertical: 6,
    borderRadius: radius.rPill,
    alignSelf: "flex-start",
  },
  assuranceText: {
    fontWeight: "600",
  },
  controls: { flexDirection: "row", gap: space.s3, alignItems: "center" },
  categoryRow: { gap: space.s2, paddingTop: space.s1 },
  toolbar: { gap: space.s2 },
  list: { padding: space.s4, gap: space.s4 },
  row: { gap: space.s3 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
});
