/**
 * HomeKrafter Order Detail & Fulfillment Screen.
 *
 * Full itemized breakdown of a specific order with fulfillment progress rail
 * and one-tap status advancement.
 */
import { useQuery } from "@tanstack/react-query";
import { getSellerListings } from "@shared/api/seller";
import { makerOrderAction, makerOrderStatus, orderKind } from "@shared/sell/kind-copy";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { formatCurrency, formatDate } from "@shared/format";
import type { OrderStatus, ProductKind } from "@shared/types";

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

const FULFILLMENT_STAGES: OrderStatus[] = ["placed", "confirmed", "packed", "shipped", "delivered"];

export default function SellerOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const sellerQuery = useMySeller(Boolean(user));
  const seller = sellerQuery.data;
  const vendorId = seller?.vendorId;
  const products = useQuery({
    queryKey: ["seller", "listings", vendorId],
    queryFn: () => getSellerListings(vendorId!),
    enabled: Boolean(vendorId),
  }).data;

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

  const kind = orderKind(order.items, products);
  const campus = order.deliveryMode === "isb-campus";
  const steps: TrailStep[] = buildSteps(order.status, order.placedAt, kind, campus);
  const nextAction = getNextActionLabel(order.status, order.multiVendor, kind, campus);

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
        title={`${kind === "craft" ? "Gift order" : kind === "food" ? "Food order" : "Order"} #${order.orderNumber}`}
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
        <Eyebrow>{kind === "food" ? "Your food" : kind === "craft" ? "Your gifts" : "Your items"}</Eyebrow>
        <View style={styles.itemsList}>
          {order.items.map((item, idx) => (
            <View key={idx} style={styles.itemRow}>
              <View style={styles.itemInfo}>
                <Text variant="body">{`${item.quantity} × ${item.name}`}</Text>
                {item.giftWrap && <Text variant="small" color="muted">Gift wrap requested</Text>}
                {item.personalisation && (
                  <Text variant="small" color="muted">{`Personalisation: “${item.personalisation}”`}</Text>
                )}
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
          {`This order includes another HomeKrafter’s items. Homekrafted coordinates ${kind === "craft" && !campus ? "shipping" : kind === "food" ? "delivery" : "fulfilment"} for the whole order.`}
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

function buildSteps(currentStatus: OrderStatus, placedAt: string, kind?: ProductKind, campus = false): TrailStep[] {
  const currentIndex = FULFILLMENT_STAGES.indexOf(currentStatus);
  return FULFILLMENT_STAGES.map((stage, idx) => {
    const done = currentIndex >= idx;
    const current = currentIndex === idx;
    return {
      label: makerOrderStatus(stage, kind, campus),
      done,
      current,
      meta: idx === 0 ? formatDate(placedAt) : undefined,
    };
  });
}

function getNextActionLabel(status: OrderStatus, multiVendor: boolean, kind?: ProductKind, campus = false): string | null {
  if (status === "placed") return makerOrderAction("confirmed", kind, campus);
  if (status === "confirmed") return makerOrderAction("packed", kind, campus);
  if (status === "packed" && !multiVendor) return makerOrderAction("shipped", kind, campus);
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

