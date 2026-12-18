/**
 * HomeKrafter Portal — Today / Kitchen Dashboard.
 *
 * One dashboard for every home cook: live daily orders, today's revenue,
 * batch capacity tracking, and direct access to KDS and menu availability.
 */
import { makerCopy } from "@shared/sell/kind-copy";
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { formatCurrency } from "@shared/format";

import { useAuth } from "@/auth/AuthContext";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { LinkList, LinkRow } from "@/components/LinkList";
import { WEB_ORIGIN } from "@/platform/env";
import { Eyebrow } from "@/components/Eyebrow";
import { PageHeader } from "@/components/PageHeader";
import { SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import {
  Bell,
  ChevronRight,
  Receipt,
  SlidersHorizontal,
  Star,
  User,
  Wallet,
} from "@/components/icons";
import { useMySeller, useSellerDashboard } from "@/query/seller";
import { colors, radius, space } from "@/theme";

export default function SellerDashboardScreen() {
  const { user } = useAuth();
  const sellerQuery = useMySeller(Boolean(user));
  const seller = sellerQuery.data;
  const dashboard = useSellerDashboard(seller);

  const snap = dashboard.data;
  const refreshing = dashboard.isRefetching || sellerQuery.isRefetching;

  const onRefresh = () => {
    void sellerQuery.refetch();
    void dashboard.refetch();
  };

  if (sellerQuery.isPending || dashboard.isPending) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <PageHeader eyebrow="HomeKrafter" title="Today's Shop" lead="Loading today's numbers..." />
        <View style={styles.statsGrid}>
          <SkeletonBlock height={80} style={styles.statCardSkeleton} />
          <SkeletonBlock height={80} style={styles.statCardSkeleton} />
          <SkeletonBlock height={80} style={styles.statCardSkeleton} />
          <SkeletonBlock height={80} style={styles.statCardSkeleton} />
        </View>
        <SkeletonBlock height={120} />
        <SkeletonBlock height={200} />
      </ScrollView>
    );
  }

  if (sellerQuery.isError || dashboard.isError || !seller) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Shop not found"
          body="We couldn't load your HomeKrafter dashboard. Please check your internet connection and try again."
          action={{ label: "Retry", onPress: onRefresh }}
        />
      </View>
    );
  }

  const copy = makerCopy(seller.specialties);
  const awaitingOrders = snap?.ordersAwaitingCount ?? 0;
  const todayOrders = snap?.todayOrdersCount ?? 0;
  const capacity = snap?.capacityPerDay ?? 0;
  const capacityPct = capacity > 0 ? Math.min(100, Math.round((todayOrders / capacity) * 100)) : 0;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.pine} />}
    >
      <PageHeader
        eyebrow="HomeKrafter"
        title={seller.displayName || user?.name || "Your Shop"}
        lead={copy.label ? `Today’s overview for your ${copy.products}.` : "Today’s shop overview."}
      />

      {/* Urgent / Awaiting Confirmation Strip (Zomato/Swiggy alert) */}
      {awaitingOrders > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${awaitingOrders} orders waiting to be confirmed. Tap to review.`}
          onPress={() => router.push("/seller/orders" as never)}
          style={styles.alertBanner}
        >
          <View style={styles.alertIcon}>
            <Bell size={18} color={colors.terracotta} strokeWidth={2} />
          </View>
          <View style={styles.alertText}>
            <Text variant="body" color="terracotta">
              {`${awaitingOrders} ${awaitingOrders === 1 ? "order" : "orders"} waiting to be confirmed`}
            </Text>
            <Text variant="small" color="muted">
              Tap to see and accept them
            </Text>
          </View>
          <ChevronRight size={18} color={colors.terracotta} strokeWidth={2} />
        </Pressable>
      ) : null}

      {/* Today's 4-Metric Grid (Amazon Seller glance) */}
      <View style={styles.statsGrid}>
        <Card style={styles.statCard}>
          <Eyebrow color="muted">{"Today's orders"}</Eyebrow>
          <Text variant="h2" color="ink">
            {String(todayOrders)}
          </Text>
          <Text variant="small" color="muted">
            Placed today
          </Text>
        </Card>

        <Card style={styles.statCard}>
          <Eyebrow color="muted">{"Today's sales"}</Eyebrow>
          <Text variant="h2" color="pine">
            {formatCurrency(snap?.todayRevenue ?? 0)}
          </Text>
          <Text variant="small" color="muted">
            Your share
          </Text>
        </Card>

        <Card style={styles.statCard}>
          <Eyebrow color="muted">Live Items</Eyebrow>
          <Text variant="h2" color="ink">
            {`${snap?.activeListingsCount ?? 0}/${snap?.listingsCount ?? 0}`}
          </Text>
          <Text variant="small" color="muted">
            Active today
          </Text>
        </Card>

        <Card style={styles.statCard}>
          <Eyebrow color="muted">Pending Payout</Eyebrow>
          <Text variant="h2" color="ink">
            {formatCurrency(snap?.pendingPayoutAmount ?? 0)}
          </Text>
          <Text variant="small" color="muted">
            Ready to settle
          </Text>
        </Card>
      </View>

      {/* Daily Cooking Capacity Meter (Swiggy / Small Batch Kitchen) */}
      {capacity > 0 ? (
        <Card style={styles.capacityCard}>
          <View style={styles.capacityHeader}>
            <View>
              <Eyebrow color="pine">{"Today's capacity"}</Eyebrow>
              <Text variant="cardTitle">
                {`${todayOrders} of ${capacity} orders today`}
              </Text>
            </View>
            <Text variant="small" color="muted">
              {`${capacityPct}% full`}
            </Text>
          </View>
          <View style={styles.progressBarBg}>
            <View style={[styles.progressBarFill, { width: `${capacityPct}%` }]} />
          </View>
          <Text variant="small" color="muted">
            Set on the website, under About you.
          </Text>
        </Card>
      ) : null}

      {/* Shortcuts */}
      <View style={styles.shortcutsGroup}>
        <Eyebrow>Your shop</Eyebrow>

        <Card
          style={styles.navRow}
          onPress={() => router.push("/seller/orders" as never)}
          label="Open orders"
        >
          <View style={styles.navRowLeft}>
            <View style={styles.navIconBox}>
              <Receipt size={20} color={colors.pine} strokeWidth={1.8} />
            </View>
            <View style={styles.navRowText}>
              <Text variant="cardTitle">Orders</Text>
              <Text variant="small" color="muted">
                {copy.food && !copy.gifts ? "Accept food orders and mark them ready for delivery." : copy.gifts && !copy.food ? "Accept gift orders and mark them packed for shipping." : "Accept new orders and update their status."}
              </Text>
            </View>
          </View>
          <ChevronRight size={18} color={colors.muted} strokeWidth={1.8} />
        </Card>

        <Card
          style={styles.navRow}
          onPress={() => router.push("/seller/menu" as never)}
          label="Open stock"
        >
          <View style={styles.navRowLeft}>
            <View style={styles.navIconBox}>
              <SlidersHorizontal size={20} color={colors.pine} strokeWidth={1.8} />
            </View>
            <View style={styles.navRowText}>
              <Text variant="cardTitle">In stock &amp; sold out</Text>
              <Text variant="small" color="muted">
                {`Manage availability for your ${copy.products}.`}
              </Text>
            </View>
          </View>
          <ChevronRight size={18} color={colors.muted} strokeWidth={1.8} />
        </Card>

        <Card
          style={styles.navRow}
          onPress={() => router.push("/seller/payouts" as never)}
          label="Open earnings and payouts"
        >
          <View style={styles.navRowLeft}>
            <View style={styles.navIconBox}>
              <Wallet size={20} color={colors.pine} strokeWidth={1.8} />
            </View>
            <View style={styles.navRowText}>
              <Text variant="cardTitle">Earnings &amp; Payouts</Text>
              <Text variant="small" color="muted">
                What each order earned you, and what has been paid out.
              </Text>
            </View>
          </View>
          <ChevronRight size={18} color={colors.muted} strokeWidth={1.8} />
        </Card>

        <Card
          style={styles.navRow}
          onPress={() => router.push("/seller/reviews" as never)}
          label="Open reviews"
        >
          <View style={styles.navRowLeft}>
            <View style={styles.navIconBox}>
              <Star size={20} color={colors.pine} strokeWidth={1.8} />
            </View>
            <View style={styles.navRowText}>
              <Text variant="cardTitle">Reviews</Text>
              <Text variant="small" color="muted">
                {`★ ${(snap?.rating ?? 0).toFixed(1)} rating · ${snap?.reviewCount ?? 0} customer reviews`}
              </Text>
            </View>
          </View>
          <ChevronRight size={18} color={colors.muted} strokeWidth={1.8} />
        </Card>

        <Card
          style={styles.navRow}
          onPress={() => router.push("/seller/profile" as never)}
          label="Open about you"
        >
          <View style={styles.navRowLeft}>
            <View style={styles.navIconBox}>
              <User size={20} color={colors.pine} strokeWidth={1.8} />
            </View>
            <View style={styles.navRowText}>
              <Text variant="cardTitle">About you</Text>
              <Text variant="small" color="muted">
                Your name, story and photo.
              </Text>
            </View>
          </View>
          <ChevronRight size={18} color={colors.muted} strokeWidth={1.8} />
        </Card>
      </View>

      {/* What the app does not have yet opens the web portal, which does. */}
      <Card style={styles.section}>
        <Eyebrow>On the website</Eyebrow>
        <Text variant="small" color="muted">
          Opens homekrafted.in. Sign in there with the same account.
        </Text>
        <LinkList>
          {WEB_PORTAL.map(({ label, path }, index) => (
            <LinkRow
              key={path}
              first={index === 0}
              label={label}
              onPress={() => void Linking.openURL(`${WEB_ORIGIN}${path}`)}
            />
          ))}
        </LinkList>
      </Card>
    </ScrollView>
  );
}

/** The web portal's screens the app has no copy of (`client/components/seller/SellerShell.tsx`). */
const WEB_PORTAL = [
  { label: "Products — add, edit, copy", path: "/seller/listings" },
  { label: "Shop page", path: "/seller/storefront" },
  { label: "Sales & trends", path: "/seller/analytics" },
  { label: "What's new", path: "/seller/whats-new" },
] as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s4, gap: space.s4, paddingBottom: space.s8 },
  section: { gap: space.s3 },
  centred: { flex: 1, justifyContent: "center", padding: space.s4, backgroundColor: colors.bg },
  alertBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    backgroundColor: colors.surface2,
    borderColor: colors.terracotta,
    borderWidth: 1.5,
    borderRadius: radius.rMd,
    padding: space.s3,
    minHeight: 44,
  },
  alertIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  alertText: { flex: 1, gap: 2 },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.s3,
  },
  statCard: {
    flex: 1,
    minWidth: "46%",
    gap: space.s1,
    padding: space.s3,
  },
  statCardSkeleton: {
    flex: 1,
    minWidth: "46%",
  },
  capacityCard: {
    gap: space.s2,
    backgroundColor: colors.surface2,
    borderColor: colors.border,
  },
  capacityHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  progressBarBg: {
    height: 8,
    backgroundColor: colors.border,
    borderRadius: 4,
    overflow: "hidden",
  },
  progressBarFill: {
    height: 8,
    backgroundColor: colors.pine,
    borderRadius: 4,
  },
  shortcutsGroup: { gap: space.s3 },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: space.s3,
    minHeight: 44,
  },
  navRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    flex: 1,
  },
  navIconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.rSm,
    backgroundColor: colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  navRowText: { flex: 1, gap: 2 },
});

