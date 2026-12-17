/**
 * One listing.
 *
 * **The breadcrumb reads `Product.kind`, and the web's is hardcoded.**
 * `app/product/[slug]/page.tsx` renders `Home / Homemade Food{category}`
 * for every listing in the catalogue, so a candle reached from /gifts is
 * headed "Homemade Food / Candles" on its own page. `kind` has split the
 * catalogue in two since M20; the breadcrumb never noticed.
 *
 * **`getProduct` swallows, so `undefined` is ambiguous** — it is both
 * "no such listing" and "the request failed" (`products.ts`: a mock
 * branch, then a try/catch that returns `undefined`). This screen treats
 * it as not-found and says exactly that. It does **not** claim a
 * connection problem: `docs/ERROR-HANDLING.md`'s rule is to name the
 * right party, and from here we cannot tell which happened. The
 * reachability shim is what answers that question, not this screen.
 *
 * **The maker's name comes from the cached vendors list**, which is
 * `take: 60` and unpaginated server-side. A miss renders no maker line
 * rather than "undefined" — the same choice `buildKitchens` makes when it
 * drops a listing whose kitchen is absent.
 *
 * Buying is A4. `PurchasePanel` renders no add control without an
 * `onAdd`, which is the rule the "Make it a gift" block broke for months:
 * three things that looked like controls and did nothing.
 */
import { useLocalSearchParams, router } from "expo-router";
import { useEffect, useMemo } from "react";
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";

import { addToCartErrorMessage } from "@shared/cart/add-error";
import { dietOf } from "@shared/diet";
import type { Product } from "@shared/types";

import { DietDot } from "@/components/DietDot";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { ImageSlot } from "@/components/ImageSlot";
import { MakerPortrait } from "@/components/MakerPortrait";
import { Notice } from "@/components/Notice";
import { PurchasePanel } from "@/components/PurchasePanel";
import { productSpecs } from "@shared/product/specs";
import { similarProducts } from "@shared/similar-products";
import { ProductCard } from "@/components/ProductCard";
import { useLocation } from "@/location/LocationContext";
import { useAllProducts, useVendors } from "@/query/catalogue";
import { rememberViewedProduct } from "@/recently-viewed";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { useCart } from "@/cart/CartContext";
import { useProduct, useVendorById } from "@/query/storefront";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

/** "Homemade Food" or "Handcrafted Gifts" — read, never assumed. */
function verticalOf(product: Product): string {
  return product.kind === "craft" ? "Handcrafted Gifts" : "Homemade Food";
}

export default function ProductScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const cart = useCart();
  const query = useProduct(slug);
  const product = query.data;
  const vendor = useVendorById(product?.vendorId).data;
  const { width } = useWindowDimensions();
  const { coords } = useLocation();
  const all = useAllProducts(coords);
  const vendors = useVendors();

  // "You looked at these" on the home tab, kept on this phone only.
  useEffect(() => {
    if (product?.id) void rememberViewedProduct(product.id);
  }, [product?.id]);

  // The web's "More like this" (`@shared/similar-products`).
  const similar = useMemo(
    () => (product ? similarProducts(product, all.data ?? []) : []),
    [product, all.data],
  );
  const makerName = (vendorId: string) => (vendors.data ?? []).find((v) => v.id === vendorId)?.name ?? "";

  if (query.isPending) {
    return (
      <ScrollView contentContainerStyle={[styles.screen, { paddingBottom: dockPad }]}>
        <Skeleton surface="product">
          <SkeletonBlock height={280} />
          <SkeletonBlock height={28} style={styles.gap} />
          <SkeletonBlock height={20} width="60%" style={styles.gap} />
        </Skeleton>
      </ScrollView>
    );
  }

  if (query.error) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void query.refetch()}>
          {"We could not load this listing. That is on us."}
        </Notice>
      </View>
    );
  }

  if (!product) {
    return (
      <View style={styles.screen}>
        <EmptyState
          title="We could not find that listing"
          body="It may have been taken down, or the link may be old. The catalogue is still here."
          action={{ label: "Browse food", onPress: () => router.replace("/(tabs)/food") }}
          secondaryAction={{ label: "Browse gifts", onPress: () => router.replace("/(tabs)/gifts") }}
        />
      </View>
    );
  }

  const diet = dietOf(product);
  const specs = productSpecs(product, vendor ? [vendor.name, vendor.location].filter(Boolean).join(", ") : undefined);
  const image = product.images[0];

  return (
    <ScrollView contentContainerStyle={[styles.screen, { paddingBottom: dockPad }]}>
      <Text variant="small" color="muted">
        {/* `kind`, not a fixed segment. Half the catalogue is craft. */}
        {`Home · ${verticalOf(product)}`}
      </Text>

      <ImageSlot
        src={image?.src}
        alt={product.name}
        label={image?.placeholder ?? product.name}
        width={320}
        ratio={1}
      />

      {/*
        The diet mark sits **above** the name, not beside it. Beside a
        two-line display heading it centred itself in the left gutter,
        outside the text column, reading as a stray icon rather than a
        label on the dish. Its own row keeps it on the same left edge as
        everything else and leaves the heading whole.
      */}
      {diet ? (
        <View style={styles.titleRow}>
          <DietDot diet={diet} />
        </View>
      ) : null}
      <Text variant="h1" style={styles.title}>
        {product.name}
      </Text>

      <Text variant="small" color="muted">
        {/* No reviews is not a rating of zero — "★ 0.0 (0)" is the worst
            possible score, shown to every listing on its first day. */}
        {product.reviewCount > 0
          ? `★ ${product.rating.toFixed(1)} (${product.reviewCount})`
          : "New listing"}
      </Text>

      <PurchasePanel
        product={product}
        onAdd={async (sku, quantity, personalisation) => {
          try {
            await cart.addItem(product.id, sku, quantity, personalisation);
          } catch (cause) {
            // Re-thrown as the buyer-facing sentence. The panel shows it
            // where "Added ✓" would have gone; the server's own wording
            // names a SKU, which is a database key, not copy.
            throw new Error(addToCartErrorMessage(cause));
          }
        }}
      />

      {vendor ? (
        <View style={styles.maker}>
          <MakerPortrait vendor={vendor} size={48} />
          <View style={styles.makerWho}>
            <Eyebrow>Made by</Eyebrow>
            <Text
              variant="cardTitle"
              onPress={() => router.push(`/storefront/${vendor.slug}`)}
              accessibilityRole="link"
            >
              {vendor.name}
            </Text>
            {/* A coarse area label. The pickup address is private and is
                readable on exactly two web surfaces; this is not one. */}
            <Text variant="small" color="muted">
              {vendor.location}
            </Text>
          </View>
        </View>
      ) : null}

      {product.description ? (
        <View style={styles.group}>
          <Eyebrow>About this</Eyebrow>
          <Text variant="body">{product.description}</Text>
        </View>
      ) : null}

      {/* The web's Details list, same rows (`@shared/product/specs`) — label
          declarations and who sells it, as the E-Commerce Rules ask. */}
      {specs.length > 0 ? (
        <View style={styles.group}>
          <Eyebrow>Details</Eyebrow>
          {specs.map((row) => (
            <View key={row.k} style={styles.specRow}>
              <Text variant="small" color="muted" style={styles.specKey}>
                {row.k}
              </Text>
              <Text variant="body" style={styles.specValue}>
                {row.v}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {similar.length >= 2 ? (
        <View style={styles.group}>
          <Eyebrow>More like this</Eyebrow>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.similarRail}>
            {similar.map((item) => (
              <ProductCard
                key={item.id}
                product={item}
                makerName={makerName(item.vendorId)}
                width={Math.min(180, Math.floor((width - space.s4 * 3) / 2))}
                onOpen={() => router.push(`/product/${item.slug}`)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: space.s4, gap: space.s4, backgroundColor: colors.bg },
  gap: { marginTop: space.s3 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  title: { flexShrink: 1 },
  maker: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.s4,
  },
  makerWho: { gap: 2, flexShrink: 1 },
  group: { gap: space.s2 },
  specRow: { flexDirection: "row", gap: space.s3 },
  similarRail: { gap: space.s3 },
  specKey: { width: 120 },
  specValue: { flex: 1 },
});
