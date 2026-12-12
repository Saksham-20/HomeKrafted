/**
 * One home kitchen — who cooks, what they cook, and four of the things
 * they have live. The primary object of the Food tab (M51).
 *
 * **The Food tab opens on kitchens, and that asymmetry is the point.**
 * Ordering cooked food is a decision about *who made it* — five identical
 * jars from five kitchens are five hygiene standards and five delivery
 * radii. Buying a candle is not that decision, which is why Gifts stays a
 * product grid. A phone tab labelled Food that opened a dish grid would
 * quietly reverse the one decision that makes the food half honest (D1).
 *
 * **It shows the catalogue, not just the cook.** A card that only
 * introduced somebody is a directory entry: a buyer arriving hungry would
 * have to open a storefront to find out whether this kitchen sells
 * anything they want. The four dishes are real destinations, so the
 * shortest path from the food tab to a listing is still one press.
 *
 * **Never claim what the data does not say**, and all four of these are
 * the same rule:
 *
 * * `allVegetarian` is computed as *every* listing vegetarian — one
 *   untagged dish and the claim is not made. On a food platform this is
 *   the kind of wrong that reaches somebody's plate.
 * * `reviewCount: 0` renders "New kitchen", never 0.0 out of five.
 * * A missing `distanceKm` prints nothing. Absent means "we were not told
 *   where you are", never "far" — and location is never a gate.
 * * `MakerPortrait`, never `vendor.avatarSrc`: pre-M28 rows still hold a
 *   shared stock photograph of one woman, and this is a grid, where that
 *   renders as several different kitchens with the same face.
 *
 * **No whole-card press**, unlike `ProductCard`. The dish tiles are their
 * own destinations and a card-wide target would swallow every one of
 * them — the RN twin of the web's "no stretched link here".
 */
import { Pressable, StyleSheet, View } from "react-native";

import { HIT_SLOP_TAP_TARGET } from "@/components/tap-target";

import { formatCurrency } from "@shared/format";
import { listingPrice, type Kitchen } from "@shared/kitchens";

import { colors, radius, space } from "@/theme";

import { Badge } from "./Chip";
import { MIN_TAP } from "./Button";
import { Card } from "./Card";
import { ImageSlot } from "./ImageSlot";
import { MakerPortrait } from "./MakerPortrait";
import { Text } from "./Text";

/** Four fills the row at every width this grid reaches. */
const PREVIEW_DISHES = 4;

export interface KitchenCardProps {
  kitchen: Kitchen;
  onOpenStorefront: () => void;
  onOpenDish: (slug: string) => void;
  /** The card's rendered width in points — the dish tiles divide it. */
  width: number;
}

export function KitchenCard({ kitchen, onOpenStorefront, onOpenDish, width }: KitchenCardProps) {
  const { vendor, dishes, distanceLabel, fromPrice, makes, allVegetarian } = kitchen;
  const preview = dishes.slice(0, PREVIEW_DISHES);
  const rated = vendor.reviewCount > 0;
  const tileWidth = Math.floor((width - space.s3 * 2 - space.s2 * 3) / PREVIEW_DISHES);

  return (
    <Card style={[styles.card, { width }]}>
      <View style={styles.head}>
        {/* `alt=""` — the kitchen's name is the very next thing read. */}
        <MakerPortrait vendor={vendor} size={56} />
        <View style={styles.who}>
          {/*
            `hitSlop`, not a taller box: the kitchen's name sits on a
            baseline with the meta line under it, and padding it to 44pt
            would open a gap in the card. Slop grows the *touch* target
            without moving a pixel — measured on a simulator at 185×20,
            which is less than half the floor.
          */}
          <Pressable
            onPress={onOpenStorefront}
            accessibilityRole="link"
            hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
            testID={HIT_SLOP_TAP_TARGET}
          >
            <Text variant="cardTitle" numberOfLines={1}>
              {vendor.name}
            </Text>
          </Pressable>
          <Text variant="small" color="muted" numberOfLines={1}>
            {vendor.location}
            {distanceLabel ? ` · ${distanceLabel} away` : ""}
          </Text>
        </View>
        {rated ? (
          <View style={styles.ratingBadge}>
            <Text
              variant="small"
              color="pine"
              style={styles.ratingText}
              accessibilityLabel={`Rated ${vendor.rating.toFixed(1)} out of 5 from ${vendor.reviewCount} reviews`}
            >
              ★ {vendor.rating.toFixed(1)} ({vendor.reviewCount})
            </Text>
          </View>
        ) : (
          <View style={styles.newBadge}>
            <Text variant="small" color="muted">
              New kitchen
            </Text>
          </View>
        )}
      </View>

      {vendor.bio ? (
        <Text variant="small" color="ink3" numberOfLines={2}>
          {vendor.bio}
        </Text>
      ) : null}

      <View style={styles.tags}>
        {allVegetarian ? <Badge tone="success">Pure veg</Badge> : null}
        {makes.map((label) => (
          <Badge key={label}>{label}</Badge>
        ))}
        {vendor.discount ? (
          <Badge tone="terracotta">{`${vendor.discount.pct}% off everything`}</Badge>
        ) : null}
      </View>

      <Text variant="small" color="muted">
        {dishes.length} {dishes.length === 1 ? "dish" : "dishes"}
        {fromPrice !== undefined ? ` · from ${formatCurrency(fromPrice)}` : ""}
      </Text>

      <View style={styles.dishes}>
        {preview.map((dish) => (
          <Pressable
            key={dish.id}
            onPress={() => onOpenDish(dish.slug)}
            accessibilityRole="link"
            accessibilityLabel={`${dish.name}, ${formatCurrency(listingPrice(dish))}`}
            style={[styles.dish, { width: tileWidth }]}
          >
            <View style={styles.dishImageWrap}>
              <ImageSlot
                src={dish.images[0]?.src}
                alt=""
                label={dish.images[0]?.placeholder ?? dish.name}
                width={tileWidth}
                shape="square"
              />
            </View>
            <Text variant="small" numberOfLines={2} style={styles.dishName}>
              {dish.name}
            </Text>
            <Text variant="small" color="terracotta" style={styles.dishPrice}>
              {formatCurrency(listingPrice(dish))}
            </Text>
          </Pressable>
        ))}
      </View>

      <Pressable
        onPress={onOpenStorefront}
        accessibilityRole="link"
        accessibilityLabel={`See the full menu from ${vendor.name}`}
        style={styles.cta}
      >
        <Text variant="small" color="pine" style={styles.ctaText}>
          See their full menu →
        </Text>
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.s3,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.rLg,
  },
  head: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  who: { flex: 1, gap: 2 },
  ratingBadge: {
    backgroundColor: colors.pineTint,
    paddingHorizontal: space.s2,
    paddingVertical: 3,
    borderRadius: radius.rPill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ratingText: {
    fontWeight: "600",
  },
  newBadge: {
    backgroundColor: colors.surface2,
    paddingHorizontal: space.s2,
    paddingVertical: 3,
    borderRadius: radius.rPill,
  },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: space.s2 },
  dishes: { flexDirection: "row", gap: space.s2 },
  dish: { gap: space.s1 },
  dishImageWrap: {
    borderRadius: radius.rSm,
    overflow: "hidden",
  },
  dishName: {
    fontWeight: "500",
  },
  dishPrice: {
    fontWeight: "600",
  },
  cta: {
    minHeight: MIN_TAP,
    justifyContent: "center",
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    paddingTop: space.s3,
    borderRadius: radius.rSm,
  },
  ctaText: {
    fontWeight: "600",
  },
});
