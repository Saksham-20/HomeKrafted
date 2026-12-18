/**
 * HomeKrafter Kitchen Orders & KDS (Kitchen Display System).
 *
 * Live order feed filterable by fulfillment stage.
 * Zomato/Swiggy-style one-tap order advancement: Accept -> Pack -> Dispatch.
 */
import { useQuery } from "@tanstack/react-query";
import { getSellerListings } from "@shared/api/seller";
import { makerCopy, makerOrderAction, makerOrderStatus, orderKind } from "@shared/sell/kind-copy";
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { formatCurrency, formatDate } from "@shared/format";
import type { OrderStatus, ProductKind, SellerOrder } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Chip } from "@/components/Chip";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { ChevronRight, Clock, Receipt } from "@/components/icons";
import { useAdvanceSellerOrder, useMySeller, useSellerOrders } from "@/query/seller";
import { colors, radius, space } from "@/theme";

type Filter = OrderStatus | "all" | "open";

const OPEN_STATUSES: OrderStatus[] = ["placed", "confirmed", "packed"];

const FILTERS: { value: Filter; label: string }[] = [
  { value: "open", label: "Needs a hand" },
  { value: "all", label: "All" },
  { value: "placed", label: "Placed" },
  { value: "confirmed", label: "Confirmed" },
  { value: "packed", label: "Packed" },
  { value: "shipped", label: "Dispatched" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

export default function SellerOrdersScreen() {
  const { user } = useAuth();
  const sellerQuery = useMySeller(Boolean(user));
  const seller = sellerQuery.data;
  const vendorId = seller?.vendorId;
  const products = useQuery({
    queryKey: ["seller", "listings", vendorId],
    queryFn: () => getSellerListings(vendorId!),
    enabled: Boolean(vendorId),
  }).data;

  const ordersQuery = useSellerOrders(seller?.vendorId, 1);
  const advanceMutation = useAdvanceSellerOrder();

  const [filter, setFilter] = useState<Filter>("open");
  const [advancingId, setAdvancingId] = useState<string | null>(null);

  const orders = useMemo(() => ordersQuery.data?.items ?? [], [ordersQuery.data]);

  const matches = (order: SellerOrder, value: Filter) =>
    value === "all" ? true : value === "open" ? OPEN_STATUSES.includes(order.status) : order.status === value;

  const filtered = useMemo(() => orders.filter((o) => matches(o, filter)), [orders, filter]);

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.value, orders.filter((o) => matches(o, f.value)).length])),
    [orders],
  );

  const handleAdvance = async (order: SellerOrder) => {
    if (!seller?.vendorId) return;
    setAdvancingId(order.id);
    try {
      await advanceMutation.mutateAsync({ vendorId: seller.vendorId, orderId: order.id });
    } finally {
      setAdvancingId(null);
    }
  };

  const onRefresh = () => {
    void ordersQuery.refetch();
  };

  if (sellerQuery.isPending || ordersQuery.isPending) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <PageHeader eyebrow="HomeKrafter" title="Shop Orders" lead="Loading orders..." />
        <SkeletonBlock height={44} />
        <SkeletonBlock height={140} />
        <SkeletonBlock height={140} />
      </ScrollView>
    );
  }

  if (sellerQuery.isError || ordersQuery.isError || !seller) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Couldn't load orders"
          body="There was a problem fetching your shop orders."
          action={{ label: "Retry", onPress: onRefresh }}
        />
      </View>
    );
  }

  const copy = makerCopy(seller.specialties);
  const sellerKind = copy.food === copy.gifts ? undefined : copy.food ? "food" : "craft";

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={ordersQuery.isRefetching} onRefresh={onRefresh} tintColor={colors.pine} />}
    >
      <PageHeader
        eyebrow="HomeKrafter"
        title="Orders"
        lead={`Manage orders for your ${copy.products}.`}
      />

      {/* Horizontal Filter Tabs with Badge Counts */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {FILTERS.map((f) => {
          const count = counts[f.value] ?? 0;
          const selected = filter === f.value;
          return (
            <Chip
              key={f.value}
              selected={selected}
              onPress={() => setFilter(f.value)}
            >
              {`${f.value === "confirmed" || f.value === "packed" || f.value === "shipped" ? makerOrderStatus(f.value, sellerKind) : f.label} (${count})`}
            </Chip>
          );
        })}
      </ScrollView>

      {/* Orders List */}
      {filtered.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Receipt size={32} color={colors.muted} strokeWidth={1.5} />
          <Text variant="cardTitle">No orders in this stage</Text>
          <Text variant="small" color="muted">
            {filter === "open"
              ? "New orders appear here as soon as they’re placed."
              : "Try another status to see your other orders."}
          </Text>
        </Card>
      ) : (
        filtered.map((order) => {
          const isAdvancing = advancingId === order.id;
          const kind = orderKind(order.items, products);
          const campus = order.deliveryMode === "isb-campus";
          const nextAction = getNextActionLabel(order, kind, campus);

          return (
            <Card key={order.id} style={styles.orderCard}>
              {/* Card Header: Order Number, Date, Status Pill */}
              <View style={styles.orderHeader}>
                <View style={styles.orderNumberBox}>
                  <Text variant="cardTitle">{`${kind === "craft" ? "Gift order" : kind === "food" ? "Food order" : "Order"} #${order.orderNumber}`}</Text>
                  <View style={styles.timeBox}>
                    <Clock size={12} color={colors.muted} strokeWidth={1.8} />
                    <Text variant="small" color="muted">
                      {formatDate(order.placedAt)}
                    </Text>
                  </View>
                </View>
                <View style={[styles.statusBadge, getStatusStyle(order.status)]}>
                  <Text variant="small" color={getStatusTextColor(order.status)}>
                    {makerOrderStatus(order.status, kind, campus)}
                  </Text>
                </View>
              </View>

              {/* Items List Breakdown */}
              <View style={styles.itemsList}>
                {order.items.map((item, idx) => (
                  <View key={idx} style={styles.itemRow}>
                    <View style={styles.itemTitleBlock}>
                      <Text variant="body">
                        {`${item.quantity} × ${item.name}`}
                      </Text>
                    </View>
                    <Text variant="body" color="ink">
                      {formatCurrency(item.price * item.quantity)}
                    </Text>
                  </View>
                ))}
              </View>

              {/* Special Customer Cooking Notes / Gift Message */}
              {order.gift?.message ? (
                <View style={styles.notesBox}>
                  <Text variant="small" color="terracotta">
                    {`Note from customer: "${order.gift.message}"`}
                  </Text>
                </View>
              ) : null}

              {/* Subtotal & Action Controls */}
              <View style={styles.orderFooter}>
                <View>
                  <Text variant="small" color="muted">Your Share</Text>
                  <Text variant="cardTitle" color="pine">
                    {formatCurrency(order.itemsSubtotal)}
                  </Text>
                </View>

                <View style={styles.actionButtons}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View Order Details"
                    onPress={() => router.push(`/seller/orders/${order.id}` as never)}
                    style={styles.detailsBtn}
                  >
                    <Text variant="small" color="ink">Details</Text>
                    <ChevronRight size={14} color={colors.ink} strokeWidth={1.8} />
                  </Pressable>

                  {nextAction ? (
                    <Button
                      variant="primary"
                      onPress={() => void handleAdvance(order)}
                      disabled={isAdvancing}
                    >
                      {isAdvancing ? "Updating..." : nextAction}
                    </Button>
                  ) : null}
                </View>
              </View>
            </Card>
          );
        })
      )}
    </ScrollView>
  );
}

function getNextActionLabel(order: SellerOrder, kind?: ProductKind, campus = false): string | null {
  if (order.status === "placed") return makerOrderAction("confirmed", kind, campus);
  if (order.status === "confirmed") return makerOrderAction("packed", kind, campus);
  if (order.status === "packed" && !order.multiVendor) return makerOrderAction("shipped", kind, campus);
  return null;
}

function getStatusStyle(status: OrderStatus) {
  switch (status) {
    case "placed":
      return { backgroundColor: colors.surface2, borderColor: colors.terracotta };
    case "confirmed":
      return { backgroundColor: colors.surface2, borderColor: colors.pine };
    case "packed":
      return { backgroundColor: colors.surface2, borderColor: colors.pine };
    case "delivered":
      return { backgroundColor: colors.surface2, borderColor: colors.border };
    default:
      return { backgroundColor: colors.surface2, borderColor: colors.border };
  }
}

function getStatusTextColor(status: OrderStatus): "terracotta" | "pine" | "muted" | "ink" {
  switch (status) {
    case "placed":
      return "terracotta";
    case "confirmed":
    case "packed":
      return "pine";
    case "delivered":
      return "muted";
    default:
      return "ink";
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s4, gap: space.s4, paddingBottom: space.s8 },
  centred: { flex: 1, justifyContent: "center", padding: space.s4, backgroundColor: colors.bg },
  filterRow: {
    gap: space.s2,
    paddingVertical: space.s1,
  },
  emptyCard: {
    padding: space.s6,
    alignItems: "center",
    justifyContent: "center",
    gap: space.s2,
  },
  orderCard: {
    gap: space.s3,
    padding: space.s4,
  },
  orderHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: space.s2,
  },
  orderNumberBox: { gap: 2 },
  timeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s1,
  },
  statusBadge: {
    paddingHorizontal: space.s2,
    paddingVertical: 2,
    borderRadius: radius.rPill,
    borderWidth: 1,
  },
  itemsList: {
    gap: space.s2,
  },
  itemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  itemTitleBlock: { flex: 1, gap: 2 },
  notesBox: {
    backgroundColor: colors.surface2,
    padding: space.s2,
    borderRadius: radius.rSm,
    borderLeftWidth: 3,
    borderLeftColor: colors.terracotta,
  },
  orderFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.s3,
  },
  actionButtons: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
  },
  detailsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingHorizontal: space.s2,
    paddingVertical: space.s1,
    borderRadius: radius.rSm,
    backgroundColor: colors.surface2,
    minHeight: 44,
  },
});

