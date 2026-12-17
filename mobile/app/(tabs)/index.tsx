/**
 * Home — Zomato / Swiggy style direct discovery feed.
 *
 * Designed as a rich, content-first feed instead of a navigation menu:
 * - Hyperlocal delivery address header and instant search bar.
 * - Circular cuisine and category explorer ("What's on your mind?").
 * - Previously ordered & loved dishes ("Ordered again and again").
 * - Curated top home kitchens near you with live dish reels and ratings.
 * - Artisan handcrafted gifts and regional snack pantry.
 * - All primary navigation is anchored in the bottom tab bar.
 */
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";

import { countdownLabel, currentSeasonalOccasion } from "@shared/occasions";
import { buildKitchens, sortKitchens } from "@shared/kitchens";
import { isPurchasable } from "@shared/catalog-availability";
import { compareTopRated, diversifyByMaker, uncuratedRail } from "@shared/home-rails";
import { pickedForYou } from "@shared/similar-products";
import type { Product } from "@shared/types";
import { useRecentlyViewed } from "@/recently-viewed";

import { Card } from "@/components/Card";
import { Eyebrow } from "@/components/Eyebrow";
import { Notice } from "@/components/Notice";
import { ProductCard } from "@/components/ProductCard";
import { KitchenCard } from "@/components/KitchenCard";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { LocationSheet } from "@/location/LocationSheet";
import { useLocation } from "@/location/LocationContext";
import {
  useAllProducts,
  useCategories,
  useCollections,
  useOccasions,
  useVendors,
} from "@/query/catalogue";
import { colors, radius, space } from "@/theme";
import { useDockPadding } from "@/components/dock";
import {
  ChevronDown,
  ChevronRight,
  MapPin,
  Search,
  SlidersHorizontal,
  Sparkles,
  User,
} from "@/components/icons";
import { QuickCategoryRail } from "@/components/QuickCategoryRail";
import { PromoCarousel } from "@/components/PromoCarousel";
import { TrustBanner } from "@/components/TrustBanner";
import { MIN_TAP } from "@/components/Button";

/** Enough to fill a horizontal rail on mobile. */
const RAIL = 6;
const KITCHENS_LIMIT = 5;

export default function HomeScreen() {
  const dockPad = useDockPadding();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(180, Math.floor((width - space.s4 * 3) / 2));
  const fullWidth = width - space.s4 * 2;

  const { coords, area, ready: locationReady, source } = useLocation();
  const [locationOpen, setLocationOpen] = useState(false);

  const products = useAllProducts(coords);
  const vendors = useVendors();
  const occasions = useOccasions();
  const collections = useCollections();
  const categories = useCategories();

  const now = useMemo(() => new Date(), []);
  const seasonal = useMemo(
    () => currentSeasonalOccasion(occasions.data ?? [], now),
    [occasions.data, now],
  );

  const seasonalGuide = seasonal
    ? (collections.data ?? []).find((c) => c.occasionId === seasonal.occasion.id)
    : undefined;

  const vendorNameById = useMemo(
    () => new Map((vendors.data ?? []).map((v) => [v.id, v.name])),
    [vendors.data],
  );

  // "Ordered again and again" is a claim, so reviewed listings only — featured
  // first among them, then top-rated, at most two per maker — the web's
  // rails (`lib/home-rails.ts`). Buy rails offer only what can be bought.
  const loved = useMemo(
    () =>
      diversifyByMaker(
        (products.data ?? [])
          .filter((product) => product.reviewCount > 0 && isPurchasable(product))
          .sort(compareTopRated),
        RAIL,
      ),
    [products.data],
  );

  // The web's "You looked at these" and "Picked for you" (`ForYouRails`):
  // ids from this phone, resolved against the catalogue already loaded.
  const recent = useRecentlyViewed();
  const { viewed, picked } = useMemo(() => {
    const byId = new Map((products.data ?? []).map((p) => [p.id, p]));
    const all = recent.ids.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
    return { viewed: all.filter(isPurchasable), picked: pickedForYou(all, products.data ?? [], RAIL) };
  }, [recent.ids, products.data]);

  // Grouped kitchens for Zomato-style restaurant feed
  const kitchens = useMemo(() => {
    const list = buildKitchens(
      (products.data ?? []).filter((p) => p.reviewCount > 0),
      vendors.data ?? [],
      categories.data ?? [],
    );
    return sortKitchens(list, "most-loved");
  }, [products.data, vendors.data, categories.data]);

  // Handcrafted crafts and gifts
  const craftGifts = useMemo(
    () =>
      uncuratedRail(
        (products.data ?? []).filter((p) => (p.kind === "craft" || p.tags?.includes("Curated")) && isPurchasable(p)),
        RAIL,
      ),
    [products.data],
  );

  const loading = !locationReady || products.isPending || vendors.isPending;

  // Formatted location label
  const locationLabel = !locationReady
    ? "Locating..."
    : source === "gps"
      ? area
        ? `Near you · ${area.label}`
        : "Near you"
      : source === "area" && area
        ? `Delivering to ${area.label}`
        : "Showing everything";

  return (
    <ScrollView
      contentContainerStyle={[styles.screen, { paddingBottom: dockPad }]}
      showsVerticalScrollIndicator={false}
    >
      {/* 1. Zomato Top Bar: Location Header & Profile Button */}
      <View style={styles.headerBar}>
        <Pressable
          onPress={() => setLocationOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Delivering to ${locationLabel}. Tap to change address.`}
          style={({ pressed }) => [styles.locationBtn, pressed ? styles.pressed : null]}
        >
          <View style={styles.pinCircle}>
            <MapPin size={18} color={colors.pine} />
          </View>
          <View style={styles.locationTextWrap}>
            <View style={styles.locationTitleRow}>
              <Text variant="cardTitle" numberOfLines={1} style={styles.locationTitle}>
                {locationLabel}
              </Text>
              <ChevronDown size={14} color={colors.ink} />
            </View>
            <Text variant="small" color="muted" numberOfLines={1}>
              {source === "none" ? "Tap to set delivery address" : "Tricity Makers & Kitchens"}
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => router.push("/(tabs)/account")}
          accessibilityRole="link"
          accessibilityLabel="Open user profile and account"
          style={({ pressed }) => [styles.profileBtn, pressed ? styles.pressed : null]}
        >
          <User size={20} color={colors.pine} />
        </Pressable>
      </View>

      {/* 2. Zomato/Swiggy Search Input */}
      <Pressable
        onPress={() => router.push("/search")}
        accessibilityRole="search"
        accessibilityLabel="Search dishes, kitchens, and artisan gifts"
        style={({ pressed }) => [styles.searchBar, pressed ? styles.pressed : null]}
      >
        <Search size={18} color={colors.muted} />
        <Text variant="body" color="muted" style={styles.searchPlaceholder} numberOfLines={1}>
          {"Search 'dal makhani', 'mango pickle', 'candles'..."}
        </Text>
        <View style={styles.searchFilterAffordance}>
          <SlidersHorizontal size={14} color={colors.ink2} />
        </View>
      </Pressable>

      {/* 3. Swiggy Circular Cuisine / Category Rail ("What's on your mind?") */}
      <QuickCategoryRail />

      {/* 4. Hero Promo Banner Carousel */}
      <PromoCarousel
        seasonalBanner={
          seasonal
            ? {
                name: seasonal.occasion.name,
                countdown: countdownLabel(seasonal.days),
                tagline: seasonal.occasion.tagline,
                onPress: () =>
                  router.push(
                    seasonalGuide
                      ? `/guides/${seasonalGuide.slug}`
                      : `/collections/${seasonal.occasion.slug}`,
                  ),
              }
            : null
        }
      />

      {/* 5. Seasonal Occasion Card (when within 6-week seasonal window) */}
      {seasonal ? (
        <Card
          raised
          onPress={() =>
            router.push(
              seasonalGuide
                ? `/guides/${seasonalGuide.slug}`
                : `/collections/${seasonal.occasion.slug}`,
            )
          }
          label={`${seasonal.occasion.name}, ${countdownLabel(seasonal.days)}`}
          style={styles.seasonalBand}
        >
          <View style={styles.seasonalHeaderRow}>
            <Eyebrow color="gold">{countdownLabel(seasonal.days)}</Eyebrow>
            <Sparkles size={16} color={colors.goldTextSm} />
          </View>
          <Text variant="h3">{seasonal.occasion.name}</Text>
          {seasonal.occasion.tagline ? (
            <Text variant="small" color="muted">
              {seasonal.occasion.tagline}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {/* 6. Previously Ordered & Loved ("Ordered again and again" - Swiggy Reorder Rail) */}
      {loved.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitles}>
              <Eyebrow color="terracotta">Ordered again and again</Eyebrow>
              <Text variant="h3">Bestsellers & Customer Favorites</Text>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.rail}
          >
            {loved.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                bestseller
                makerName={vendorNameById.get(product.vendorId) ?? ""}
                width={cardWidth}
                onOpen={() => router.push(`/product/${product.slug}`)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {viewed.length >= 2 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitles}>
              <Text variant="h3">You looked at these</Text>
              <Text variant="small" color="muted">
                {"Only kept on this phone"}
              </Text>
            </View>
            <Pressable
              onPress={recent.clear}
              accessibilityRole="button"
              accessibilityLabel="Clear the products you looked at"
              style={styles.seeAllBtn}
            >
              <Text variant="small" color="pine" style={styles.seeAllText}>
                Clear
              </Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
            {viewed.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                makerName={vendorNameById.get(product.vendorId) ?? ""}
                width={cardWidth}
                onOpen={() => router.push(`/product/${product.slug}`)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {picked.length >= 4 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitles}>
              <Text variant="h3">Picked for you</Text>
            </View>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
            {picked.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                makerName={vendorNameById.get(product.vendorId) ?? ""}
                width={cardWidth}
                onOpen={() => router.push(`/product/${product.slug}`)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* 7. Top Home Kitchens Near You (Zomato Main Restaurant Feed) */}
      {products.error ? (
        <Notice tone="danger" onRetry={() => void products.refetch()}>
          {"We could not load the catalogue. That is on us."}
        </Notice>
      ) : loading ? (
        <Skeleton surface="home">
          <SkeletonBlock height={180} />
        </Skeleton>
      ) : kitchens.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitles}>
              <Text variant="h3">Top Home Kitchens</Text>
              <Text variant="small" color="muted">
                {"Homemade food cooked fresh to order by neighborhood chefs"}
              </Text>
            </View>
            <Pressable
              onPress={() => router.push("/(tabs)/food")}
              accessibilityRole="link"
              accessibilityLabel="View all home kitchens"
              style={styles.seeAllBtn}
            >
              <Text variant="small" color="pine" style={styles.seeAllText}>
                See all
              </Text>
              <ChevronRight size={14} color={colors.pine} />
            </Pressable>
          </View>

          <View style={styles.kitchensFeed}>
            {kitchens.slice(0, KITCHENS_LIMIT).map((kitchen) => (
              <KitchenCard
                key={kitchen.vendor.id}
                kitchen={kitchen}
                width={fullWidth}
                onOpenStorefront={() => router.push(`/storefront/${kitchen.vendor.slug}`)}
                onOpenDish={(slug) => router.push(`/product/${slug}`)}
              />
            ))}
          </View>
        </View>
      ) : null}

      {/* 8. Artisan Crafts & Handcrafted Gifts Rail */}
      {craftGifts.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitles}>
              <Text variant="h3">Artisan Creations</Text>
              <Text variant="small" color="muted">
                {"Handcrafted gifts from makers in Tricity"}
              </Text>
            </View>
            <Pressable
              onPress={() => router.push("/(tabs)/gifts")}
              accessibilityRole="link"
              accessibilityLabel="View all handcrafted gifts"
              style={styles.seeAllBtn}
            >
              <Text variant="small" color="pine" style={styles.seeAllText}>
                See all
              </Text>
              <ChevronRight size={14} color={colors.pine} />
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.rail}
          >
            {craftGifts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                makerName={vendorNameById.get(product.vendorId) ?? ""}
                width={cardWidth}
                onOpen={() => router.push(`/product/${product.slug}`)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* 9. Regional Snacks Pantry (WhatsApp Direct Order) */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitles}>
            <Text variant="h3">Traditional Snacks</Text>
            <Text variant="small" color="muted">
              {"Crispy namkeen, mathri & cookies from local kitchens"}
            </Text>
          </View>
        </View>

        <Card onPress={() => router.push("/snacks")} style={styles.snackCard}>
          <View style={styles.snackRow}>
            <View style={styles.snackInfo}>
              <Text variant="cardTitle">Regional Snacks Menu</Text>
              <Text variant="small" color="muted">
                {/* Contract copy required for direct WhatsApp order */}
                {"Pick a list and send it on WhatsApp."}
              </Text>
            </View>
            <View style={styles.orderPill}>
              <Text variant="small" color="whatsapp" style={styles.orderPillText}>
                Order on WhatsApp →
              </Text>
            </View>
          </View>
        </Card>
      </View>

      {/* 10. Quality Trust & Hygiene Guarantee Strip */}
      <TrustBanner />

      <LocationSheet open={locationOpen} onClose={() => setLocationOpen(false)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    paddingVertical: space.s4,
    paddingHorizontal: space.s4,
    gap: space.s5,
    backgroundColor: colors.bg,
    flexGrow: 1,
  },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
  },
  locationBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
    minHeight: MIN_TAP,
  },
  pinCircle: {
    width: 38,
    height: 38,
    borderRadius: radius.rPill,
    backgroundColor: colors.pineTint,
    alignItems: "center",
    justifyContent: "center",
  },
  locationTextWrap: {
    flex: 1,
  },
  locationTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s1,
  },
  locationTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  profileBtn: {
    width: MIN_TAP,
    height: MIN_TAP,
    borderRadius: radius.rPill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.rPill,
    paddingHorizontal: space.s3,
    minHeight: MIN_TAP,
    gap: space.s2,
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: 14,
  },
  searchFilterAffordance: {
    width: 28,
    height: 28,
    borderRadius: radius.rPill,
    backgroundColor: colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  seasonalBand: {
    gap: 2,
    backgroundColor: colors.goldTint,
    borderColor: colors.goldBorder,
  },
  seasonalHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  section: {
    gap: space.s3,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  sectionTitles: {
    flex: 1,
    gap: 2,
  },
  seeAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    minHeight: MIN_TAP,
    justifyContent: "center",
  },
  seeAllText: {
    fontWeight: "600",
  },
  rail: {
    marginHorizontal: -space.s4,
    paddingHorizontal: space.s4,
    gap: space.s3,
  },
  kitchensFeed: {
    gap: space.s4,
  },
  snackCard: {
    padding: space.s3,
  },
  snackRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s2,
  },
  snackInfo: {
    flex: 1,
    gap: 2,
  },
  orderPill: {
    backgroundColor: colors.whatsappTint,
    borderWidth: 1,
    borderColor: colors.whatsappBorder,
    paddingHorizontal: space.s3,
    paddingVertical: space.s2,
    borderRadius: radius.rPill,
  },
  orderPillText: {
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.85,
  },
});
