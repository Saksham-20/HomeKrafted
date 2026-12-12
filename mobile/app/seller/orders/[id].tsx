/**
 * HomeKrafter Order Detail & Fulfillment Screen.
 *
 * Full itemized breakdown of a specific order with fulfillment progress rail
 * and one-tap status advancement.
 */
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { formatCurrency, formatDate } from "@shared/format";
import type { OrderStatus } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { SkeletonBlock } from "@/components/Skeleton";
import { StatusTrail, type TrailStep } from "@/components/StatusTrail";
import { Text } from "@/components/Text";
import { ArrowLeft } from "@/components/icons";
import { useAdvanceSellerOrder, useMySeller, useSellerOrder } from "@/query/seller";
import { colors, space } from "@/theme";

const FULFILLMENT_STAGES: { status: OrderStatus; label: string }[] = [
  { status: "placed", label: "Order Placed" },
  { status: "confirmed", label: "Kitchen Confirmed & Cooking" },
  { status: "packed", label: "Packed & Ready" },
  { status: "shipped", label: "Dispatched / Handed Over" },
  { status: "delivered", label: "Delivered to Customer" },
];

export default function SellerOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const sellerQuery = useMySeller(Boolean(user));
  const seller = sellerQuery.data;

  const orderQuery = useSellerOrder(seller?.vendorId, id);
  const advanceMutation = useAdvanceSellerOrder();
  const [error, setError] = useState<string | null>(null);

  const order = orderQuery.data;

  const handleAdvance = async () => {
    if (!seller?.vendorId || !order) return;
    setError(null);
    try {
      await advanceMutation.mutateAsync({ vendorId: seller.vendorId, orderId: order.id });
      void orderQuery.refetch();
    } catch {
      setError("Could not advance this order. Please try again.");
    }
  };

  if (sellerQuery.isPending || orderQuery.isPending) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <SkeletonBlock height={44} />
        <SkeletonBlock height={140} />
        <SkeletonBlock height={200} />
      </ScrollView>
    );
  }

  if (sellerQuery.isError || orderQuery.isError || !order) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Order not found"
          body="We couldn't load the details for this order."
          action={{ label: "Back to Orders", onPress: () => router.replace("/seller/orders" as never) }}
        />
      </View>
    );
  }

  const steps: TrailStep[] = buildSteps(order.status, order.placedAt);
  const nextAction = getNextActionLabel(order.status, order.multiVendor);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={orderQuery.isRefetching} onRefresh={() => void orderQuery.refetch()} tintColor={colors.pine} />}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to orders list"
        onPress={() => router.back()}
        style={styles.backLink}
      >
        <ArrowLeft size={16} color={colors.ink} strokeWidth={2} />
        <Text variant="small" color="ink">Back to Orders</Text>
      </Pressable>

      <PageHeader
        eyebrow="Order Details"
        title={`Order #${order.orderNumber}`}
        lead={`Placed on ${formatDate(order.placedAt)}`}
      />

      {error ? (
        <Notice tone="danger">{error}</Notice>
      ) : null}

      {/* Fulfillment Status Stepper */}
      <Card style={styles.card}>
        <Eyebrow color="pine">Fulfillment Journey</Eyebrow>
        <StatusTrail steps={steps} />
      </Card>

      {/* Customer Cooking Instructions */}
      {order.gift?.message ? (
        <Card style={styles.card}>
          <Eyebrow color="terracotta">Customer Special Instructions</Eyebrow>
          <Text variant="body">
            {`"${order.gift.message}"`}
          </Text>
        </Card>
      ) : null}

      {/* Items Ordered */}
      <Card style={styles.card}>
        <Eyebrow>Items to Prepare</Eyebrow>
        <View style={styles.itemsList}>
          {order.items.map((item, idx) => (
            <View key={idx} style={styles.itemRow}>
              <View style={styles.itemInfo}>
                <Text variant="body">{`${item.quantity} × ${item.name}`}</Text>
              </View>
              <Text variant="body" color="ink">
                {formatCurrency(item.price * item.quantity)}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.subtotalRow}>
          <Text variant="cardTitle">Your Earnings Share</Text>
          <Text variant="h2" color="pine">
            {formatCurrency(order.itemsSubtotal)}
          </Text>
        </View>
      </Card>

      {/* Multi-Vendor Order Explanation */}
      {order.multiVendor ? (
        <Notice tone="info">
          This order contains items from another artisan or kitchen. Dispatch and courier tracking are coordinated centrally by HomeKrafted.
        </Notice>
      ) : null}

      {/* Action Button */}
      {nextAction ? (
        <Button
          variant="primary"
          onPress={() => void handleAdvance()}
          disabled={advanceMutation.isPending}
        >
          {advanceMutation.isPending ? "Updating status..." : nextAction}
        </Button>
      ) : null}
    </ScrollView>
  );
}

function buildSteps(currentStatus: OrderStatus, placedAt: string): TrailStep[] {
  const currentIndex = FULFILLMENT_STAGES.findIndex((s) => s.status === currentStatus);
  return FULFILLMENT_STAGES.map((stage, idx) => {
    const done = currentIndex >= idx;
    const current = currentIndex === idx;
    return {
      label: stage.label,
      done,
      current,
      meta: idx === 0 ? formatDate(placedAt) : undefined,
    };
  });
}

function getNextActionLabel(status: OrderStatus, multiVendor: boolean): string | null {
  if (status === "placed") return "Accept Order & Start Prep";
  if (status === "confirmed") return "Mark Order as Packed & Ready";
  if (status === "packed" && !multiVendor) return "Handover to Courier / Dispatched";
  return null;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s4, gap: space.s4, paddingBottom: space.s8 },
  centred: { flex: 1, justifyContent: "center", padding: space.s4, backgroundColor: colors.bg },
  backLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s1,
    minHeight: 44,
  },
  card: {
    gap: space.s3,
    padding: space.s4,
  },
  itemsList: {
    gap: space.s3,
  },
  itemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  itemInfo: { flex: 1, gap: 2 },
  subtotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.s3,
    marginTop: space.s2,
  },
});

