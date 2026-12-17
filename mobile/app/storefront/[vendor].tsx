/**
 * A kitchen's shop page.
 *
 * **Four reads, settled independently — this is the one place the web's
 * shape is not ported.** `app/storefront/[vendor]/page.tsx` awaits them
 * in a single `Promise.all`, and they do not fail alike: only
 * `getVendorProfile` swallows, `getVendorAvailability` never rejects at
 * all, and `getProductsByVendor` and `getVendorReviews` throw. So one
 * slow reviews call takes the kitchen's whole page rather than costing it
 * a review list. Here each is its own query and each renders or fails on
 * its own — a section at a time, which is also what "an empty profile
 * renders as a shorter page, not an empty one" already asks for.
 *
 * **Profile before products, on purpose.** The thing somebody is deciding
 * on a home-kitchen storefront is not "which jar" but "do I want food
 * from this person's house". The grid is the second question.
 *
 * Three claims this screen must not make:
 *
 * * **`reviewCount: 0` is "New kitchen"**, never 0.0 out of five.
 * * **The trust score is never a bare number.** The tier plus the signals,
 *   met and unmet — a platform-invented metric with no working shown is
 *   one nobody can act on.
 * * **The pickup address is private.** `VendorProfile.pickup*` is
 *   readable on exactly two web surfaces and this is neither; the buyer
 *   gets `vendor.location`, a coarse area label, and `fssaiNumber` is
 *   absent from the public payload by construction. Pinned by
 *   `test/vendor-privacy.spec.ts`.
 *
 * Two things here are corrections rather than ports, both flagged by the
 * contract's verify pass and both marked at the line.
 */
import { useLocalSearchParams, router } from "expo-router";
import { FlatList, StyleSheet, View, useWindowDimensions } from "react-native";

import { formatCurrency } from "@shared/format";
import type { Review, VendorProfile } from "@shared/types";
import {
  deliveredLabel,
  showsCancellationRate,
  tenureLabel,
} from "@shared/vendor/trust-display";

import { Badge, Chip, ChipGroup } from "@/components/Chip";
import { Card } from "@/components/Card";
import { useAddToCart } from "@/cart/useAddToCart";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { MakerPortrait } from "@/components/MakerPortrait";
import { Notice } from "@/components/Notice";
import { ProductCard } from "@/components/ProductCard";
import { Skeleton, SkeletonBlock, GRID_COLUMNS } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { StatStrip } from "@/components/StatStrip";
import { TrustList } from "@/components/TrustList";
import {
  useVendorBySlug,
  useVendorProducts,
  useVendorProfile,
  useVendorReviews,
} from "@/query/storefront";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

export default function StorefrontScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { vendor: slug } = useLocalSearchParams<{ vendor: string }>();
  const { width } = useWindowDimensions();
  const addToCart = useAddToCart();

  const vendorQuery = useVendorBySlug(slug);
  const vendor = vendorQuery.data;
  const profile = useVendorProfile(slug);
  const products = useVendorProducts(vendor?.id);
  const reviews = useVendorReviews(vendor?.id);

  const cardWidth = width - space.s4 * 2;
  const gridWidth = Math.floor((cardWidth - space.s3 * (GRID_COLUMNS - 1)) / GRID_COLUMNS);

  if (vendorQuery.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="storefront">
          <SkeletonBlock height={140} />
          <SkeletonBlock height={24} width="50%" style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  if (vendorQuery.error) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void vendorQuery.refetch()}>
          {"We could not load this HomeKrafter. That is on us."}
        </Notice>
      </View>
    );
  }

  if (!vendor) {
    return (
      <View style={styles.screen}>
        <EmptyState
          title="We could not find that HomeKrafter"
          body="They may have closed their shop, or the link may be old."
          action={{ label: "Browse food", onPress: () => router.replace("/(tabs)/food") }}
          secondaryAction={{ label: "Browse gifts", onPress: () => router.replace("/(tabs)/gifts") }}
        />
      </View>
    );
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.who}>
        {/* MakerPortrait, never `avatarSrc` — ten seeded storefronts once
            pointed at one file, so two kitchens rendered under the same
            stock photograph of the same woman. */}
        <MakerPortrait vendor={vendor} size={72} />
        <View style={styles.whoText}>
          <Text variant="h1">{vendor.name}</Text>
          <Text variant="small" color="muted">
            {vendor.location}
          </Text>
          <Text variant="small" color="muted">
            {vendor.reviewCount > 0
              ? `★ ${vendor.rating.toFixed(1)} (${vendor.reviewCount})`
              : "New HomeKrafter"}
          </Text>
        </View>
      </View>

      {vendor.bio ? <Text variant="body">{vendor.bio}</Text> : null}

      {profile.data ? <ProfileSections profile={profile.data} /> : null}

      <Eyebrow>What they make</Eyebrow>
      {products.error ? (
        // Its own failure, its own notice. On the web this rejection took
        // the whole page with it.
        <Notice tone="danger" onRetry={() => void products.refetch()}>
          {"We could not load this shop's listings."}
        </Notice>
      ) : null}
    </View>
  );

  return (
    <FlatList
      data={products.data ?? []}
      keyExtractor={(item) => item.id}
      numColumns={GRID_COLUMNS}
      columnWrapperStyle={styles.row}
      contentContainerStyle={[styles.list, { paddingBottom: dockPad }]}
      ListHeaderComponent={header}
      renderItem={({ item }) => (
        <ProductCard
          product={item}
          makerName={vendor.name}
          width={gridWidth}
          onOpen={() => router.push(`/product/${item.slug}`)}
          onAdd={() => void addToCart.add(item)}
          added={addToCart.isAdded(item)}
          soldOut={addToCart.soldOut(item)}
          addError={addToCart.errorFor(item)}
        />
      )}
      ListEmptyComponent={
        products.isPending ? null : products.error ? null : (
          <EmptyState
            title="Nothing listed yet"
            body="This HomeKrafter has not put anything up for sale. Follow them and you will hear when they do."
          />
        )
      }
      ListFooterComponent={
        <ReviewList
          reviews={reviews.data ?? []}
          failed={Boolean(reviews.error)}
          onRetry={() => void reviews.refetch()}
        />
      }
    />
  );
}

function ProfileSections({ profile }: { profile: VendorProfile }) {
  const { stats, trust } = profile;
  return (
    <View style={styles.group}>
      {profile.tagline ? <Text variant="body">{profile.tagline}</Text> : null}
      {profile.story ? <Text variant="body">{profile.story}</Text> : null}

      {profile.knownFor.length > 0 ? (
        <ChipGroup label="Known for">
          {profile.knownFor.map((item) => (
            <Chip key={item} onPress={() => {}}>
              {item}
            </Chip>
          ))}
        </ChipGroup>
      ) : null}

      <View style={styles.badges}>
        {/* The verified FACT, never the licence number — `fssaiNumber` is
            absent from the public payload by construction. */}
        {profile.fssaiVerified ? <Badge tone="success">FSSAI verified</Badge> : null}
        {profile.identityVerified ? <Badge tone="success">Identity verified</Badge> : null}
        {profile.addressVerified ? <Badge tone="success">Address verified</Badge> : null}
      </View>

      {stats.ordersDelivered > 0 ? (
        /*
          THREE cells, not two. "On Homekrafted" is unconditional inside
          this gate — a kitchen that has shipped anything shows how long
          it has been here — and `null` cancellation is an unknown rate
          rather than a perfect one, so it is omitted rather than printed
          as 0%.

          **And a rate over a tiny denominator is omitted too**
          (`showsCancellationRate`). This block rendered "50% Cancelled"
          in the same weight as the rating, under a real person's name and
          face, off two orders. See `@shared/vendor/trust-display` — the
          rule is shared so the web cannot disagree with the app about a
          number that is somebody's reputation.
        */
        <StatStrip
          stats={[
            {
              label: deliveredLabel(stats.ordersDelivered),
              value: String(stats.ordersDelivered),
            },
            { label: "On Homekrafted", value: tenureLabel(stats.monthsActive) },
            {
              label: "Orders cancelled",
              value: showsCancellationRate(stats.cancellationRate, stats.ordersDelivered)
                ? `${Math.round(stats.cancellationRate * 100)}%`
                : "",
            },
          ]}
        />
      ) : null}

      {/* The tier plus the signals, never a bare score. */}
      <TrustList tier={trust.tier} signals={trust.signals} />

      {profile.minOrderValue != null ? (
        <Text variant="small" color="muted">
          {`Minimum order ${formatCurrency(profile.minOrderValue)}`}
        </Text>
      ) : null}

      {/*
        CORRECTION. The web renders custom orders only as
        `acceptsCustomOrders && customOrderPolicy && …`, so a kitchen that
        ticked the box and wrote no policy text says nothing about custom
        orders anywhere on the page — the boolean alone is not a rendered
        fact, unlike every other policy row, which needs only its own
        string. The fact is what a buyer acts on; the policy is the
        detail, and its absence is not a reason to withhold the offer.
      */}
      {profile.acceptsCustomOrders ? (
        <View style={styles.group}>
          <Eyebrow>Custom orders</Eyebrow>
          <Text variant="body">
            {profile.customOrderPolicy ?? "This maker takes custom orders — message them to ask."}
          </Text>
        </View>
      ) : null}

      {profile.cancellationPolicy ? <Policy title="Cancellations" body={profile.cancellationPolicy} /> : null}
      {profile.returnPolicy ? <Policy title="Returns" body={profile.returnPolicy} /> : null}
      {profile.packagingNote ? <Policy title="Packaging" body={profile.packagingNote} /> : null}
      {profile.hygieneNote ? <Policy title="Hygiene" body={profile.hygieneNote} /> : null}
    </View>
  );
}


function Policy({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.group}>
      <Eyebrow>{title}</Eyebrow>
      <Text variant="body">{body}</Text>
    </View>
  );
}

function ReviewList({
  reviews,
  failed,
  onRetry,
}: {
  reviews: Review[];
  failed: boolean;
  onRetry: () => void;
}) {
  if (failed) {
    return (
      <Notice tone="danger" onRetry={onRetry} style={styles.reviewsBlock}>
        {"We could not load the reviews. The rest of this page is fine."}
      </Notice>
    );
  }
  if (reviews.length === 0) return null;

  return (
    <View style={styles.reviewsBlock}>
      <Eyebrow>What buyers said</Eyebrow>
      {reviews.map((review) => (
        <Card key={review.id} style={styles.review}>
          <Text variant="small" color="muted">
            {`★ ${review.rating} · ${review.userName}${review.verifiedPurchase ? " · verified" : ""}`}
          </Text>
          {review.title ? <Text variant="cardTitle">{review.title}</Text> : null}
          <Text variant="body">{review.body}</Text>
          {/*
            CORRECTION. `sellerReply` is written and displayed read-only in
            `/seller/reviews` and rendered on NO buyer-facing surface, so
            a HomeKrafter can answer a review that nobody who reads the
            review will ever see. Shown here. The web owes the same.
          */}
          {review.sellerReply ? (
            <View style={styles.reply}>
              <Eyebrow>Reply from the maker</Eyebrow>
              <Text variant="body">{review.sellerReply.body}</Text>
            </View>
          ) : null}
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: space.s4, backgroundColor: colors.bg },
  gap: { marginTop: space.s3 },
  list: { padding: space.s4, gap: space.s4 },
  row: { gap: space.s3 },
  header: { gap: space.s4, paddingBottom: space.s3 },
  who: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  whoText: { gap: 2, flexShrink: 1 },
  group: { gap: space.s2 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: space.s2 },
  stat: { gap: 2 },
  reviewsBlock: { gap: space.s3, paddingTop: space.s5 },
  review: { gap: space.s2 },
  reply: {
    gap: space.s1,
    borderLeftWidth: 2,
    borderLeftColor: colors.border2,
    paddingLeft: space.s3,
  },
});
