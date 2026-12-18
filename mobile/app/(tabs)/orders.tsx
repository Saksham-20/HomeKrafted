/**
 * The buyer's orders.
 *
 * **It reads `getPlacedOrders`, not `getOrderHistory`.** The web's
 * aggregator exists to merge laundry bookings into the same list, and
 * laundry is withdrawn (M19) — its route 404s and its create endpoints
 * return 410. Pulling it in here would put a dead module's reader on the
 * app's hot path for a filter chip nobody can use. The **step logic** is
 * shared and imported unchanged (`getOrderStatusSteps`), so the stages an
 * app shows and the stages the web shows cannot drift.
 *
 * **Two label sets, and the list takes the plain one.**
 * `ORDER_STAGE_LABEL` is the kitchen diary and belongs to the detail
 * screen's timeline; `ORDER_STATUS_LABEL` is the plain operational set,
 * "for anywhere precision beats warmth", which is what a scan-down list
 * of orders is. Both are shared, so neither is re-worded here — and
 * both already carry the M20 rule that every stage word must be true of
 * a candle as well as a curry.
 *
 * **An unpaid order is the one row that needs the buyer to do
 * something.** "Payment pending" reads as a state somebody else is
 * working on, so the row says what it wants instead — the same correction
 * the web made on 2026-09-04.
 *
 * **A failed read is a Notice with Try again, never the empty state.**
 * "No orders yet" over somebody's order history is the portal kit's own
 * defect, and on a phone a flaky connection makes it far more frequent
 * than a reload ever did.
 */
import { FlatList, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { ORDER_STATUS_LABEL } from "@shared/api/history";
import { ORDER_STAGE_LABEL_CRAFT, ORDER_STAGE_LABEL_FOOD } from "@shared/kitchen-copy";
import { formatCurrency, formatDate } from "@shared/format";
import { needsPayment } from "@shared/orders/pending-payment";
import type { Order } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { Button } from "@/components/Button";
import { Badge } from "@/components/Chip";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { useOrders } from "@/query/orders";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

/**
 * What the row says the order is doing — and it takes the **plain** words,
 * not the warm ones.
 *
 * There are two label sets and the split is deliberate.
 * `ORDER_STAGE_LABEL` ("Being made now", "Packed with care") is the
 * kitchen diary and feeds the **timeline** on the detail screen;
 * `ORDER_STATUS_LABEL` keeps the plain operational words "for anywhere
 * precision beats warmth" — which a scan-down list of orders is. A row
 * saying "Being made now" beside a row saying "Cancelled" is warmth where
 * somebody is looking for a fact.
 *
 * The one exception is the row that needs the buyer: "Payment pending"
 * reads as a state somebody else is working on, so it says what it wants.
 * The web made the same correction on its own list on 2026-09-04.
 */
function stageOf(order: Order): string {
  // `needsPayment`, not the bare status: cash on delivery sits at
  // `pending-payment` by design and is not something the buyer owes a payment
  // on now (the server refuses to take it online).
  if (needsPayment(order)) return "Needs payment";
  // Food is cooked, a gift is made — when the whole order is one kind (2026-12-18).
  if (order.status === "confirmed" && order.itemsKind) {
    return (order.itemsKind === "food" ? ORDER_STAGE_LABEL_FOOD : ORDER_STAGE_LABEL_CRAFT).confirmed;
  }
  return ORDER_STATUS_LABEL[order.status];
}

/** One line naming what is in it, without listing a whole basket on a row. */
function summaryOf(order: Order): string {
  const [first, ...rest] = order.items;
  if (!first) return `${order.items.length} items`;
  const tag = order.itemsKind === "craft" ? "Gifts · " : order.itemsKind === "food" ? "Food · " : "";
  return tag + (rest.length ? `${first.name} and ${rest.length} more` : first.name);
}

/**
 * When it is due, which was on the payload from the day this list
 * shipped and on none of its rows.
 *
 * The **last** shipment, not the first: a multi-address order is not
 * finished until the final parcel lands, and quoting the earliest date
 * tells somebody their order has arrived when half of it has not.
 * `deliveredAt` supersedes it — what happened beats what was promised —
 * and an order nobody has dated says nothing rather than guessing.
 *
 * An **unpaid** order is not arriving either: the date was picked at
 * checkout and the kitchen has not been told to make anything, so
 * printing it beside "Needs payment" promises a delivery on the strength
 * of a payment that has not happened.
 */
const NOT_ARRIVING = new Set(["cancelled", "returned", "pending-payment"]);

function dueOf(order: Order): string | undefined {
  if (order.deliveredAt) return `Delivered ${formatDate(order.deliveredAt)}`;
  if (NOT_ARRIVING.has(order.status)) return undefined;
  const promised = order.shipments
    .map((shipment) => shipment.deliveryDate)
    .filter((date): date is string => Boolean(date))
    .sort()
    .at(-1);
  return promised ? `Arriving ${formatDate(promised)}` : undefined;
}

export default function OrdersTab() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user } = useAuth();
  const orders = useOrders(Boolean(user));

  if (!user) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Sign in to see your orders"
          body="Every order you place is here, with where it has got to."
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
      </View>
    );
  }

  if (orders.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="orders" own="your orders">
          <SkeletonBlock height={88} />
          <SkeletonBlock height={88} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  if (orders.isError) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void orders.refetch()}>
          {"We could not load your orders. That is on us, not your connection."}
        </Notice>
      </View>
    );
  }

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}
      data={orders.data ?? []}
      keyExtractor={(order) => order.id}
      refreshing={orders.isRefetching}
      onRefresh={() => void orders.refetch()}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text variant="h1">Your orders</Text>
        </View>
      }
      renderItem={({ item }) => {
        const unpaid = needsPayment(item);
        const closed = item.status === "cancelled" || item.status === "returned";
        const due = dueOf(item);
        return (
          <Card
            style={styles.row}
            // A card that navigates announces as a link, and `Card` owns
            // that — the row's own text is a number and a date, which is
            // not a name anybody can act on out of a rotor list.
            label={`Order ${item.orderNumber}, ${stageOf(item)}`}
            onPress={() => router.push(`/order/${item.id}`)}
          >
            <View style={styles.rowTop}>
              <Text variant="cardTitle">{`#${item.orderNumber}`}</Text>
              <Text variant="small" color="muted">
                {formatDate(item.placedAt)}
              </Text>
            </View>
            <Text variant="small" color="muted" numberOfLines={1}>
              {summaryOf(item)}
            </Text>
            <View style={styles.rowEnd}>
              {/* Terracotta for the two closed states and for the one
                  needing the buyer; pine for an order in flight. Never
                  gold — it carries no text anywhere. */}
              <Badge tone={unpaid || closed ? "terracotta" : "pine"}>{stageOf(item)}</Badge>
              <Text variant="body">{formatCurrency(item.total)}</Text>
            </View>
            {due ? (
              <Text variant="small" color="muted">
                {due}
              </Text>
            ) : null}
            {unpaid ? (
              /*
                The one row that wants something from the buyer, and until
                now the only way to act on it was to guess that the row
                was tappable. The badge names the state; this names the
                move. It opens the order rather than paying from here, and
                not because there is a choice to make: `paymentMethod` was
                fixed when the order was created, so the detail screen
                offers no wallet-or-card choice either. Detail is where the
                amount, Pay, and "Return items to cart" sit together
                (`CompletePayment`).

                An order whose items were returned to the cart is not on
                this list at all — the server drops it from `GET /orders`
                (`Order.abandonedAt`), and `useReturnToCart` invalidates
                this query — so a row here never needs to know about it.
              */
              <Button variant="secondary" onPress={() => router.push(`/order/${item.id}`)}>
                Pay now
              </Button>
            ) : null}
          </Card>
        );
      }}
      ListEmptyComponent={
        <EmptyState
          title="No orders yet"
          body="Anything you order shows up here, with its delivery date and where it has got to."
          action={{ label: "Browse the marketplace", onPress: () => router.push("/(tabs)") }}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centred: { flex: 1, backgroundColor: colors.bg, justifyContent: "center" },
  content: { padding: space.s4, gap: space.s3, paddingBottom: space.s8 },
  header: { paddingBottom: space.s2 },
  row: { gap: space.s2 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  rowEnd: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  gap: { marginTop: space.s3 },
});
