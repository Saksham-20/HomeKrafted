/**
 * Food — and it opens on kitchens, not on dishes.
 *
 * **That asymmetry is the product, not a layout choice.** Ordering
 * cooked food is a decision about *who made it*: five identical jars from
 * five kitchens are five hygiene standards and five delivery radii.
 * Buying a candle is not that decision, which is why Gifts stays a
 * product grid. A tab labelled Food that opened a dish wall would quietly
 * reverse the one thing making the food half honest — and it would be an
 * easy reversal to make, because a grid of dishes is the thing every
 * delivery app ships.
 *
 * The dish view survives as a toggle rather than a deletion: "who has
 * ragi cookies" is a real question. It rides in the same browse state as
 * the filters and the sort, so switching keeps everything.
 *
 * Four claims this screen must not make, all of them inherited:
 *
 * * **"Pure veg" only when *every* listing is** (`buildKitchens`).
 * * **`reviewCount: 0` is "New kitchen"**, never 0.0 out of five.
 * * **A missing distance prints nothing and sorts last** — absent means
 *   "we were not told where you are", not "far away".
 * * **A card previews the *filtered* dishes.** Tick Pickles and the
 *   thumbnails are that kitchen's pickles; a preview reading the whole
 *   catalogue sends people into storefronts that do not sell what they
 *   ticked.
 *
 * **`buildKitchens` derives, it does not fetch.** It groups the listings
 * already loaded, so a kitchen appears exactly when it has something live
 * that reaches this buyer — the delivery-radius filtering is already done
 * by `GET /products?lat&lng`, and a `GET /kitchens` would duplicate that
 * judgement in a second place that can disagree with the first.
 */
import { useMemo, useState } from "react";
import { FlatList, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";

import { buildKitchens, sortKitchens, type Kitchen } from "@shared/kitchens";
import { compareTopRated } from "@shared/home-rails";
import type { Product } from "@shared/types";

import { Button } from "@/components/Button";
import { Chip, ChipGroup } from "@/components/Chip";
import { Search, SlidersHorizontal } from "@/components/icons";
import { EmptyState } from "@/components/EmptyState";
import { KitchenCard } from "@/components/KitchenCard";
import { Notice } from "@/components/Notice";
import { ProductCard } from "@/components/ProductCard";
import { Skeleton, SkeletonBlock, GRID_COLUMNS } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { useAddToCart } from "@/cart/useAddToCart";
import { FilterSheet } from "@/browse/FilterSheet";
import { useBrowseFilters } from "@/browse/useBrowseFilters";
import { LocationBar } from "@/location/LocationBar";
import { LocationSheet } from "@/location/LocationSheet";
import { useLocation } from "@/location/LocationContext";
import { useCategories, useFoodProducts, useOccasions, useVendors } from "@/query/catalogue";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";
import { SegmentedControl } from "@/components/SegmentedControl";
import { PageHeader } from "@/components/PageHeader";

/**
 * How many more rows a "Show more" press reveals.
 *
 * The web pages in 24 dishes and 9 kitchens — numbers chosen as a whole
 * number of rows at every column count its grid produces. Both still
 * divide cleanly here (2 columns for dishes, 1 for kitchens), so they are
 * kept: the counts stay comparable between the two products, and a
 * kitchen list that grew by 10 would leave an orphan row on the web's
 * three-wide grid if the number ever moved back.
 *
 * It grows a window rather than replacing one. Numbered pages are a
 * desktop affordance — on a phone, "page 3 of 7" is a control you have to
 * scroll back up to find.
 */
const DISH_STEP = 24;
const KITCHEN_STEP = 9;

export default function FoodScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { width } = useWindowDimensions();
  const { coords, ready: locationReady } = useLocation();

  const products = useFoodProducts(coords);
  const vendors = useVendors();
  const categories = useCategories();
  const occasions = useOccasions();

  const addToCart = useAddToCart();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [shown, setShown] = useState(0);

  const browse = useBrowseFilters({
    products: products.data ?? [],
    categories: (categories.data ?? []).filter((cat) => (cat.group ?? "food") === "food"),
    occasions: occasions.data ?? [],
  });

  const foodCategories = useMemo(
    () => (categories.data ?? []).filter((cat) => (cat.group ?? "food") === "food"),
    [categories.data],
  );

  const isKitchens = browse.view === "kitchens";
  const step = isKitchens ? KITCHEN_STEP : DISH_STEP;
  const limit = shown || step;

  const vendorNameById = useMemo(
    () => new Map((vendors.data ?? []).map((v) => [v.id, v.name])),
    [vendors.data],
  );

  const kitchens = useMemo(
    // Grouped out of the FILTERED listings, so the four thumbnails on a
    // card are four of the matches rather than four of the kitchen's
    // best-rated anything.
    () => sortKitchens(buildKitchens(browse.filtered, vendors.data ?? [], categories.data ?? []), browse.sort),
    [browse.filtered, browse.sort, vendors.data, categories.data],
  );

  const dishes = useMemo(() => {
    const list = [...browse.filtered];
    if (browse.sort === "price-asc") list.sort((a, b) => payable(a) - payable(b));
    else if (browse.sort === "price-desc") list.sort((a, b) => payable(b) - payable(a));
    else if (browse.sort === "nearest")
      // Absent sorts last. "We were not told where you are" is not "far".
      list.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
    // The default: featured first in the admin's order, then rating (as the web's /shop).
    else list.sort(compareTopRated);
    return list;
  }, [browse.filtered, browse.sort]);

  // One list, two element types. Declared as the union rather than left
  // to inference: `FlatList` picks its generic from `data`, and
  // `Kitchen[] | Product[]` narrows to whichever arm it saw first.
  const items: (Kitchen | Product)[] = isKitchens ? kitchens : dishes;
  const total = items.length;
  const cardWidth = width - space.s4 * 2;
  const gridWidth = Math.floor((cardWidth - space.s3 * (GRID_COLUMNS - 1)) / GRID_COLUMNS);

  const failed = products.error ?? vendors.error ?? categories.error ?? occasions.error;
  const loading =
    !locationReady || products.isPending || vendors.isPending || categories.isPending;

  const header = (
    <View style={styles.header}>
      <PageHeader
        title="Homemade food"
        lead="Cooked to order by home kitchens near you."
      />

      {/*
        Location, view and the two controls are one cluster, spaced
        tighter than the blocks around them. Given the screen's own gap
        each of the four read as a separate section, and the browse
        controls took the whole first screenful before a single kitchen
        appeared.
      */}
      <View style={styles.toolbar}>
      {/* Every screen that sends coordinates says so, and offers the way
          back to the picker. Six web surfaces filter on location and two
          admit it; four of them are quietly narrowed with nothing on
          screen naming why. */}
      <LocationBar onPress={() => setLocationOpen(true)} />

      {/*
        A segmented control, not a button whose label is the other view.
        "See dishes" never told anybody which view they were in — the word
        on screen was always the one they were not looking at, and the
        kitchens-first default (D1) is the decision that makes the food
        half honest, so it has to be legible.
      */}
      <SegmentedControl
        label="What this list shows"
        value={isKitchens ? "kitchens" : "dishes"}
        segments={[
          { value: "kitchens", label: "Kitchens" },
          { value: "dishes", label: "Dishes" },
        ]}
        onChange={(next) => {
          browse.setView(next);
          setShown(0);
        }}
      />

      {/*
        Pills, not two ghost buttons. Bare text links beside a segmented
        control read as a sentence somebody forgot to style, and on a
        browse screen these are the two controls people reach for — both
        stores put them in a toolbar of chips with a mark on each.
      */}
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
          selected={browse.selectedDietary.has("vegetarian")}
          onPress={() => browse.toggleDietary("vegetarian")}
        >
          {browse.selectedDietary.has("vegetarian") ? "Pure Veg ✓" : "🌱 Pure Veg"}
        </Chip>
        <Chip
          icon={<Search size={15} color={colors.ink2} strokeWidth={1.9} />}
          onPress={() => router.push("/search")}
        >
          Search
        </Chip>
      </ChipGroup>

      {foodCategories.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cuisineRow}
        >
          {foodCategories.map((cat) => {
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

      {!loading && !failed ? (
        <Text variant="small" color="muted">
          {isKitchens
            ? `${total} ${total === 1 ? "kitchen" : "kitchens"}`
            : `${total} ${total === 1 ? "dish" : "dishes"}`}
        </Text>
      ) : null}
    </View>
  );

  if (failed) {
    return (
      <View style={styles.screen}>
        {header}
        {/* A failed read is a Notice with Try again, never the empty
            state — "nothing here yet" over real data is the shape the
            portal kit's rule exists to stop. */}
        <Notice tone="danger" onRetry={() => void products.refetch()}>
          {"We could not load the kitchens. That is on us, not your connection."}
        </Notice>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.screen}>
        {header}
        <Skeleton surface="food">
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
        key={browse.view}
        data={items.slice(0, limit)}
        keyExtractor={(item) => (isKitchen(item) ? item.vendor.id : item.id)}
        numColumns={isKitchens ? 1 : GRID_COLUMNS}
        columnWrapperStyle={isKitchens ? undefined : styles.row}
        contentContainerStyle={[styles.list, { paddingBottom: dockPad }]}
        ListHeaderComponent={header}
        renderItem={({ item }) =>
          isKitchen(item) ? (
            <KitchenCard
              kitchen={item}
              width={cardWidth}
              onOpenStorefront={() => router.push(`/storefront/${item.vendor.slug}`)}
              onOpenDish={(slug) => router.push(`/product/${slug}`)}
            />
          ) : (
            <ProductCard
              product={item}
              makerName={vendorNameById.get(item.vendorId) ?? ""}
              width={gridWidth}
              onOpen={() => router.push(`/product/${item.slug}`)}
              onAdd={() => void addToCart.add(item)}
              added={addToCart.isAdded(item)}
              soldOut={addToCart.soldOut(item)}
              addError={addToCart.errorFor(item)}
            />
          )
        }
        ListEmptyComponent={
          /*
            Two copies, not one. `/shop` can reach zero with NO filter
            active — a kitchens view where every listing's vendor is
            missing from the sixty the API returns, since `buildKitchens`
            drops those rather than heading a card "undefined". A screen
            that only wrote the chip-join sentence renders a blank
            paragraph in the commonest cold-start case there is.
          */
          browse.activeCount > 0 || browse.priceNarrowed ? (
            <EmptyState
              title="Nothing matches these filters"
              body={
                isKitchens
                  ? "Every filter narrows the same catalogue — loosen one and the kitchens come back."
                  : "Every filter narrows the same catalogue — loosen one and the dishes come back."
              }
              action={{ label: "Clear filters", onPress: browse.clearFilters }}
            />
          ) : (
            <EmptyState
              title="No kitchens deliver here yet"
              body="We are still signing up home cooks in your area. Change your area to see who is cooking elsewhere in the tricity."
              action={{ label: "Change area", onPress: () => setLocationOpen(true) }}
            />
          )
        }
        ListFooterComponent={
          total > limit ? (
            <Button variant="secondary" onPress={() => setShown(limit + step)}>
              {`Show more (${total - limit} left)`}
            </Button>
          ) : null
        }
      />

      <FilterSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        browse={browse}
        categories={foodCategories}
        occasions={occasions.data ?? []}
      />
      <LocationSheet open={locationOpen} onClose={() => setLocationOpen(false)} />
    </View>
  );
}

/**
 * Which arm of the union this row is.
 *
 * On the field rather than on `view`, so the narrowing the renderer needs
 * and the value it renders come from the same place — a guard reading
 * outer state would still compile after somebody switched the arrays.
 */
function isKitchen(item: Kitchen | Product): item is Kitchen {
  return "vendor" in item;
}

/** What a listing costs — the payable figure, so a sale sorts on what is charged. */
function payable(product: Product): number {
  const weight =
    product.weightOptions.find((w) => w.sku === product.defaultWeightSku) ??
    product.weightOptions[0];
  return weight ? (weight.salePrice ?? weight.price) : 0;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { gap: space.s3, paddingBottom: space.s4 },
  toolbar: { gap: space.s2 },
  controls: { flexDirection: "row", gap: space.s3, alignItems: "center" },
  cuisineRow: { gap: space.s2, paddingTop: space.s1 },
  list: { padding: space.s4, gap: space.s4 },
  row: { gap: space.s3 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
});
