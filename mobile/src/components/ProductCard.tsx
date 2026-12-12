/**
 * The grid's primary object — ported rule by rule from
 * `components/ui/ProductCard.tsx`.
 *
 * **The stretched-link problem does not exist here, and the rule it
 * protected does.** On the web the card was a `<div role="button"
 * tabIndex={0} onClick>`, which is focusable and *not activatable*:
 * React's `onClick` on a div does not fire for Enter or Space, so every
 * product card on every grid was keyboard-dead until M22. The fix was a
 * real `<Link>` on the title with a `::after` covering the card, with the
 * two buttons lifted above it in z-order so they were not nested inside
 * the anchor.
 *
 * React Native has neither half of that problem — there is no keyboard
 * activation to miss, `onPress` is the only path, and the accessibility
 * tree is not HTML so a pressable containing pressables is not axe's
 * `nested-interactive`. So the card is one `Pressable` with the buttons
 * as ordinary children. What survives is the **reason**: a card with no
 * destination is not pressable (`onOpen` is what makes it one), and the
 * buttons stop propagation so pressing "add" never also opens the
 * listing.
 *
 * Four claims this card must not make, each carried over:
 *
 * * **No reviews is not a rating of zero.** `reviewCount: 0` renders
 *   "New", never "★ 0.0 (0)" — the worst possible score, shown to every
 *   listing on its first day.
 * * **Three prices exist and only two may be shown.** `salePrice` is
 *   what is paid and `price` is what it is struck against; `mrp` is
 *   dropped while a storefront sale runs, because two crossed-out
 *   numbers beside one real one reads as a trick. The arithmetic is
 *   server-side (`mapProduct`) — this component never computes a price.
 * * **The "N% off" pill is a fourth thing, and it is read, never
 *   derived.** `Product.discountPct` is set by the server or it is
 *   absent, and absent means no pill. The *purchase panel* falls back to
 *   `(mrp - price) / mrp` when the field is missing
 *   (`ProductPurchasePanel.tsx`), and a card that copied that fallback
 *   would print a percentage beside a storefront sale the kitchen never
 *   declared. The two-prices rule above says which numbers are shown;
 *   this says whether the pill is shown at all.
 * * **The pre-order badge reads the listing's own `prepTimeMins`**, via
 *   `preOrderLabel`, which never falls back to the kitchen's default. A
 *   badge every card carries is decoration.
 * * **"Added ✓" waits for the server.** `onAdd` is awaited by the caller;
 *   `added` only becomes true once the cart agrees, and a refusal arrives
 *   as `addError`. Sixteen live listings sit at `stock: 0`, so `soldOut`
 *   is a real state and not a theoretical one — a "+" that 400s and then
 *   says "✓" is what this card shipped until 2026-09-03.
 */
import { Pressable, StyleSheet, View } from "react-native";

import { dietOf } from "@shared/diet";
import { formatCurrency } from "@shared/format";
import { preOrderLabel } from "@shared/pre-order";
import type { Product } from "@shared/types";

import { colors, radius, space } from "@/theme";

import { Badge } from "./Chip";
import { DietDot } from "./DietDot";
import { Eyebrow } from "./Eyebrow";
import { ImageSlot } from "./ImageSlot";
import { IconButton, MIN_TAP } from "./Button";
import { Notice } from "./Notice";
import { Text } from "./Text";

export interface ProductCardProps {
  product: Product;
  /** The maker's display name. This card is presentational and does not fetch it. */
  makerName: string;
  /** What makes the card pressable. A card with no destination is not one. */
  onOpen?: () => void;
  /** The rendered card width in points — decides the optimizer's `w`. */
  width: number;
  wishlisted?: boolean;
  onToggleWishlist?: () => void;
  added?: boolean;
  onAdd?: () => void;
  /** Every size is out of stock. The "+" becomes a plain mark, not a button that 400s. */
  soldOut?: boolean;
  /** The server's refusal for the last press. Shown, never swallowed. */
  addError?: string | null;
  /** Marks top-reviewed / high-demand items with Amazon-style bestseller ribbon. */
  bestseller?: boolean;
}

export function ProductCard({
  product,
  makerName,
  onOpen,
  width,
  wishlisted = false,
  onToggleWishlist,
  added = false,
  onAdd,
  soldOut = false,
  addError = null,
  bestseller = false,
}: ProductCardProps) {
  const weight =
    product.weightOptions.find((w) => w.sku === product.defaultWeightSku) ??
    product.weightOptions[0];
  const image = product.images[0];
  const diet = dietOf(product);
  const preOrder = preOrderLabel(product);
  const paid = weight?.salePrice ?? weight?.price ?? 0;

  // Shown struck through, and only one of the two ever is. `salePrice`
  // means a storefront sale is running, which drops `mrp` entirely.
  const struck =
    weight?.salePrice !== undefined
      ? weight.price
      : weight && weight.mrp > weight.price
        ? weight.mrp
        : undefined;

  return (
    <Pressable
      onPress={onOpen}
      disabled={!onOpen}
      accessibilityRole={onOpen ? "link" : undefined}
      accessibilityLabel={onOpen ? `${product.name}, ${makerName}, ${formatCurrency(paid)}` : undefined}
      style={({ pressed }) => [styles.card, { width }, pressed && onOpen ? styles.pressed : null]}
    >
      <View>
        <ImageSlot
          src={image?.src}
          // The product's name, not the placeholder caption — a screen
          // reader hearing "MANGO THOKKU — HERO" has been read a filename.
          alt={product.name}
          label={image?.placeholder ?? product.name}
          width={width - space.s3 * 2}
          ratio={1}
        />
        {bestseller ? (
          <View style={styles.bestsellerBadge}>
            <Text variant="small" color="onPine" style={styles.bestsellerText}>
              BESTSELLER
            </Text>
          </View>
        ) : null}
        {preOrder ? (
          <View style={styles.preOrder}>
            {/* On the photograph rather than in the meta line: it changes
                whether somebody can have this today, and that is a
                decision made while scanning a grid. */}
            <Badge tone="pine">{preOrder}</Badge>
          </View>
        ) : null}
        {onToggleWishlist ? (
          <IconButton
            label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
            onPress={onToggleWishlist}
            style={styles.wishlist}
            icon={
              <Text variant="small" color={wishlisted ? "terracotta" : "muted"}>
                {wishlisted ? "♥" : "♡"}
              </Text>
            }
          />
        ) : null}
      </View>

      <View style={styles.content}>
        <Eyebrow>{makerName}</Eyebrow>

        <View style={styles.nameRow}>
          {diet ? <DietDot diet={diet} /> : null}
          <Text variant="cardTitle" numberOfLines={2} style={styles.name}>
            {product.name}
          </Text>
        </View>

        <Text variant="small" color="muted">
          {product.reviewCount > 0
            ? `★ ${product.rating.toFixed(1)} (${product.reviewCount})`
            : "New"}
          {weight ? ` · ${weight.label}` : ""}
        </Text>

        <View style={styles.priceRow}>
          <View style={styles.priceGroup}>
            <Text variant="cardTitle" color="terracotta">
              {formatCurrency(paid)}
            </Text>
            {struck !== undefined ? (
              <Text variant="small" color="muted" style={styles.struck}>
                {formatCurrency(struck)}
              </Text>
            ) : null}
            {product.discountPct !== undefined ? (
              <Badge tone="terracotta">{`${product.discountPct}% off`}</Badge>
            ) : null}
          </View>

          {soldOut ? (
            <Text variant="small" color="muted">
              Sold out
            </Text>
          ) : onAdd ? (
            <IconButton
              label={added ? `${product.name} added` : `Add ${product.name}`}
              onPress={onAdd}
              style={[styles.add, added ? styles.addOn : null]}
              icon={
                <Text variant="body" color={added ? "onPine" : "pine"}>
                  {added ? "✓" : "+"}
                </Text>
              }
            />
          ) : null}
        </View>

        {addError ? (
          <Notice tone="danger" style={styles.error}>
            {addError}
          </Notice>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.rLg,
    padding: space.s3,
    gap: space.s3,
  },
  pressed: { opacity: 0.9 },
  content: { gap: space.s1 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  name: { flexShrink: 1 },
  preOrder: { position: "absolute", left: space.s2, bottom: space.s2 },
  wishlist: {
    position: "absolute",
    right: 0,
    top: 0,
    backgroundColor: colors.surface,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: space.s1,
  },
  priceGroup: { flexDirection: "row", alignItems: "baseline", gap: space.s2, flexShrink: 1 },
  struck: { textDecorationLine: "line-through" },
  add: {
    width: MIN_TAP,
    height: MIN_TAP,
    borderWidth: 1,
    borderColor: colors.border2,
    backgroundColor: colors.surface,
  },
  addOn: { backgroundColor: colors.pine, borderColor: colors.pine },
  error: { marginTop: space.s2 },
  bestsellerBadge: {
    position: "absolute",
    left: space.s2,
    top: space.s2,
    backgroundColor: colors.terracotta,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.rSm,
    zIndex: 2,
  },
  bestsellerText: {
    fontSize: 9,
    fontWeight: "700",
  },
});
