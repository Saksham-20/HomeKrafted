/**
 * Saved listings.
 *
 * **A failed read is never the empty state.** "Nothing saved yet" over
 * somebody's saved listings is the defect this codebase keeps
 * re-breaking; the store keeps `loadFailed` apart from empty and this
 * screen renders a Notice with Try again.
 *
 * **Sold out is a card state, not a hidden one.** `purchasableSku`
 * answering `null` means nothing here can be bought — the web threw that
 * away with `?? defaultWeightSku`, which posts the sold-out default and
 * 400s with "Only 0 in stock". Sixteen live listings sat at stock 0, so
 * it is not a rare branch.
 *
 * **The cart gets it before the wishlist loses it**, and the two failures
 * have separate vocabularies: one `try` around both put a refused
 * *unwishlist* into the cart's error copy — "sign in to add things to
 * your cart", said to somebody whose add just worked.
 *
 * **A saved id the catalogue read did not return is counted, not
 * dropped.** `GET /products` caps at 100 rows, so a long wishlist can
 * outrun it; silently rendering fewer cards than the account holds is
 * the shape of a bug nobody can see.
 */
import { useState } from "react";
import { FlatList, StyleSheet, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";

import { SOLD_OUT_COPY, addToCartErrorMessage } from "@shared/cart/add-error";
import { purchasableSku } from "@shared/cart/purchasable-sku";
import { wishlistErrorMessage } from "@shared/wishlist/wishlist-error";
import type { Product } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { useCart } from "@/cart/CartContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Notice } from "@/components/Notice";
import { ProductCard } from "@/components/ProductCard";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { PageHeader } from "@/components/PageHeader";
import { useLocation } from "@/location/LocationContext";
import { useAllProducts, useVendors } from "@/query/catalogue";
import { useWishlist } from "@/wishlist/WishlistContext";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

export default function WishlistScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user } = useAuth();
  const { coords } = useLocation();
  const { productIds, ready, loadFailed, remove, refresh } = useWishlist();
  const { addItem } = useCart();
  const catalogue = useAllProducts(coords);
  const vendors = useVendors();
  const { width } = useWindowDimensions();

  const [moved, setMoved] = useState<string[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const columns = width >= 700 ? 3 : 2;
  const cardWidth = Math.floor((width - space.s4 * 2 - space.s3 * (columns - 1)) / columns);

  if (!user) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Sign in to see what you saved"
          body="Your wishlist lives with your account, so it is there on every device you sign in on."
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
      </View>
    );
  }

  if (!ready || catalogue.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="wishlist" own="the things you saved">
          <SkeletonBlock height={180} />
          <SkeletonBlock height={180} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  if (loadFailed) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void refresh()}>
          {"We could not load your wishlist. That is on us, not your connection — nothing you saved has been lost."}
        </Notice>
      </View>
    );
  }

  if (catalogue.isError) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void catalogue.refetch()}>
          {"We have your saved list but could not load the listings on it. That is on us."}
        </Notice>
      </View>
    );
  }

  const products = catalogue.data ?? [];
  // Never a fallback name. `?? "Homekrafted"` names vd8 — a real
  // storefront — as the maker of somebody else's work (the M38b family of
  // rules); an empty string draws nothing.
  const vendorNameById = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));
  const items = products.filter((product) => productIds.includes(product.id));
  const unshown = productIds.length - items.length;

  async function moveToCart(product: Product) {
    setActionError(null);
    const sku = purchasableSku(product);
    if (!sku) {
      setActionError(`${product.name}: ${SOLD_OUT_COPY}`);
      return;
    }
    setBusyId(product.id);
    try {
      await addItem(product.id, sku, 1);
    } catch (cause) {
      setActionError(`${product.name}: ${addToCartErrorMessage(cause)}`);
      setBusyId(null);
      return;
    }
    try {
      // Its own catch and its own vocabulary — the cart already has it,
      // so a refused unwishlist must not be reported as a failed add.
      await remove(product.id);
      setMoved((current) => [...current, product.name]);
    } catch (cause) {
      setActionError(
        `${product.name} is in your cart. We could not take it off your wishlist: ${wishlistErrorMessage(cause)}`,
      );
    } finally {
      setBusyId(null);
    }
  }

  async function unsave(product: Product) {
    setActionError(null);
    setBusyId(product.id);
    try {
      await remove(product.id);
    } catch (cause) {
      setActionError(`${product.name}: ${wishlistErrorMessage(cause)}`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}
      data={items}
      key={columns}
      numColumns={columns}
      columnWrapperStyle={columns > 1 ? styles.row : undefined}
      keyExtractor={(product) => product.id}
      ListHeaderComponent={
        <View style={styles.header}>
          <PageHeader
            eyebrow="Account"
            title="Wishlist"
            meta={items.length === 1 ? "1 thing saved" : `${items.length} things saved`}
          />
          {unshown > 0 ? (
            <Notice tone="info">
              {`${unshown} more ${unshown === 1 ? "listing is" : "listings are"} on your wishlist and not shown here — they may no longer be on sale, or may be outside what we loaded.`}
            </Notice>
          ) : null}
          {actionError ? <Notice tone="danger">{actionError}</Notice> : null}
          {moved.length > 0 ? (
            <Notice tone="success">
              {`${moved.join(", ")} ${moved.length === 1 ? "is" : "are"} in your cart.`}
            </Notice>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <Card style={styles.empty}>
          <Text variant="h3">Nothing saved yet</Text>
          <Text variant="body" color="muted">
            {"Tap the heart on anything you want to come back to. It stays with your account."}
          </Text>
          {/*
            Every other empty state on these screens offers the next step
            — "Browse kitchens", "See meal plans" — and a simulator sweep
            found this one was the only dead end: nothing to press, and
            the instruction points at a heart that is on some other
            screen. DS-8's rule is that empty copy names the next action.
          */}
          <View style={styles.emptyActions}>
            <Button variant="secondary" onPress={() => router.push("/(tabs)/food")}>
              Browse food
            </Button>
            <Button variant="secondary" onPress={() => router.push("/(tabs)/gifts")}>
              Browse gifts
            </Button>
          </View>
        </Card>
      }
      renderItem={({ item }) => {
        const soldOut = purchasableSku(item) === null;
        return (
          <ProductCard
            product={item}
            makerName={vendorNameById.get(item.vendorId) ?? ""}
            width={cardWidth}
            onOpen={() => router.push(`/product/${item.slug}`)}
            wishlisted
            onToggleWishlist={() => void unsave(item)}
            soldOut={soldOut}
            onAdd={soldOut || busyId === item.id ? undefined : () => void moveToCart(item)}
          />
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centred: { flex: 1, backgroundColor: colors.bg, justifyContent: "center" },
  content: { padding: space.s4, gap: space.s3, paddingBottom: space.s8 },
  header: { gap: space.s1, marginBottom: space.s2 },
  row: { gap: space.s3 },
  gap: { marginTop: space.s3 },
  empty: { gap: space.s2, alignItems: "flex-start" },
  emptyActions: { flexDirection: "row", gap: space.s2, flexWrap: "wrap" },
});
