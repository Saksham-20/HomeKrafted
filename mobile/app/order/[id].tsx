/**
 * One order — where it has got to, and what a buyer can still do.
 *
 * **An honest status timeline, and no map.** There is no rider GPS
 * anywhere: Shadowfax exposes none, and food is driven over by the
 * kitchen itself (`courier-eligibility.ts` books a rider for
 * `ProductKind.craft` only). So this shows stages and dates and never an
 * invented ETA. The stage labels are shared and must be true of a candle
 * as well as a curry — one pipeline carries both since M20, which is why
 * "Being made now" rather than "on the stove".
 *
 * **A parcel list is not an order status.** `getOrderConsignments`
 * answers `[]` for every order a courier does not carry, which is every
 * food order by design. Empty therefore means "the kitchen delivers this
 * itself" — never "we lost it" — and a failed parcel read leaves the
 * order's own stages standing rather than taking the screen down.
 *
 * **The two windows are shared policy, not this screen's arithmetic.**
 * Cancellation closes at `packed` because after that the cost lands on a
 * home cook; a return closes seven days after delivery. Both live in
 * `@shared/orders/resolution`, both take `now`, and **both are enforced
 * server-side** — this only decides what to offer.
 *
 * **A return moves no money.** It records the claim and hands it to a
 * person, because auto-refunding would make the most abusable path the
 * most frictionless one and the loss lands on a home cook. The copy says
 * so rather than implying a refund.
 *
 * **Cancel and return are an inline two-step with the reason in our own
 * type** — never `Alert.alert`, which cannot take a reason and blocks the
 * JS thread while it is up.
 */
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { apiErrorMessage } from "@shared/api/errors";
import { ORDER_STATUS_LABEL, getOrderStatusSteps } from "@shared/api/history";
import { getProductsByIds } from "@shared/api/products";
import { formatCurrency, formatDate } from "@shared/format";
import { deriveItemsKind, localizeOrderSteps, type CopyKind } from "@shared/kitchen-copy";
import {
  RETURN_WINDOW_DAYS,
  resolutionState,
  returnWindowClosesAt,
} from "@shared/orders/resolution";
import type { Consignment, Order } from "@shared/types";

import { Button } from "@/components/Button";
import { Badge } from "@/components/Chip";
import { Card } from "@/components/Card";
import { Eyebrow } from "@/components/Eyebrow";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { StatusTrail, type TrailStep } from "@/components/StatusTrail";
import { Text } from "@/components/Text";
import { useCart } from "@/cart/CartContext";
import { CompletePayment } from "@/orders/CompletePayment";
import { useCancelOrder, useConsignments, useOrder, useReorder, useRequestReturn } from "@/query/orders";
import { colors, radius, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

const PAYMENT_LABEL: Record<string, string> = {
  wallet: "Wallet",
  razorpay: "Card / UPI",
  cod: "Cash on delivery",
};

export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const order = useOrder(id);
  const parcels = useConsignments(id);

  if (order.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="order-detail" own="your order">
          <SkeletonBlock height={140} />
          <SkeletonBlock height={120} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  if (order.isError || !order.data) {
    return (
      <View style={styles.screen}>
        {/* "We could not load it" and "there is no such order" are not the
            same sentence, and the shared reader cannot tell them apart —
            it answers `undefined` for both. So this says the honest thing
            and offers the retry, rather than claiming a 404. */}
        <Notice tone="danger" onRetry={() => void order.refetch()}>
          {"We could not open that order. That is on us, not your connection."}
        </Notice>
        <Button variant="secondary" onPress={() => router.replace("/(tabs)/orders")}>
          Back to your orders
        </Button>
      </View>
    );
  }

  return <OrderDetail order={order.data} parcels={parcels} onChanged={() => void order.refetch()} />;
}

/**
 * What an already-resolved order says about its money.
 *
 * A cancellation with `refundStatus: "none"` is the case the old chain got
 * wrong: it fell through to "This refund is being processed." for an order
 * that was **never paid** — which is what every order returned to the cart
 * is — promising money nobody took. A paid cancellation is written
 * `refunded`, so `none` is usually an unpaid order; but an operator can
 * also cancel by hand without refunding, so this says only what is true
 * either way.
 */
function resolvedBody(order: Order): string {
  if (order.refundStatus === "refunded") return "The amount is back in your wallet.";
  if (order.refundStatus === "requested") {
    return "We have your request and somebody is looking at it. We will be in touch.";
  }
  if (order.status === "cancelled") {
    return "This order was cancelled. If anything was charged for it, you will see it returned to your wallet.";
  }
  return "This refund is being processed.";
}

function OrderDetail({
  order,
  parcels,
  onChanged,
}: {
  order: Order;
  parcels: ReturnType<typeof useConsignments>;
  onChanged: () => void;
}) {
  // Everything docked at the bottom of this screen — the cart bar while
  // the basket holds something. There is no tab bar under a pushed one.
  const dockPad = useDockPadding();
  const cart = useCart();
  const cancel = useCancelOrder();
  const requestReturn = useRequestReturn();
  const reorderMutation = useReorder();

  const [mode, setMode] = useState<"idle" | "cancel" | "return">("idle");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reorderNote, setReorderNote] = useState<string | null>(null);
  const [resolvedKind, setResolvedKind] = useState<CopyKind | undefined>(() =>
    deriveItemsKind(order.items),
  );

  useEffect(() => {
    const immediate = deriveItemsKind(order.items);
    if (immediate) {
      setResolvedKind(immediate);
      return;
    }
    if (!order.items.every((item) => item.productId || item.hamperId)) {
      setResolvedKind(undefined);
      return;
    }
    const productIds = Array.from(
      new Set(
        order.items
          .map((item) => item.productId)
          .filter((pid): pid is string => Boolean(pid)),
      ),
    );
    if (productIds.length === 0) {
      setResolvedKind(undefined);
      return;
    }
    let cancelled = false;
    getProductsByIds(productIds)
      .then((products) => {
        if (cancelled) return;
        const byId = new Map(products.map((product) => [product.id, product]));
        const derived = deriveItemsKind(
          order.items.map((item) => {
            if (item.hamperId) return { isHamper: true };
            const prod = item.productId ? byId.get(item.productId) : undefined;
            return { kind: prod?.kind, isHamper: prod?.isHamper };
          }),
        );
        setResolvedKind(derived);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [order.items]);

  const who = resolvedKind === "food" ? "kitchen" : resolvedKind === "craft" ? "maker" : "HomeKrafter";

  // Read once per render of this screen, never at module scope. Both
  // windows are a function of "now", and a value captured at import
  // outlives the window it describes.
  const state = resolutionState(order, new Date());
  const steps = localizeOrderSteps(getOrderStatusSteps(order.status), resolvedKind);
  const closesAt = returnWindowClosesAt(order);

  /*
    The delivery date the buyer picked at checkout, which was on the
    order payload from the day it shipped and on no screen in the app.
    `shipments` is one row per address, so a multi-address order has
    several; the **last** is when the order is finally complete, and
    quoting the earliest would tell somebody their gift has arrived when
    half of it has not. `deliveredAt` wins once it exists — that is what
    happened rather than what was promised.
  */
  const promised = order.shipments
    .map((shipment) => shipment.deliveryDate)
    .filter((date): date is string => Boolean(date))
    .sort()
    .at(-1);
  const arriving = order.deliveredAt ?? promised;

  /*
    The date rides on the stage it belongs to rather than in a line of
    its own: "Delivered · 07 Sep" is one fact, and split across two
    places it reads as two.
  */
  const trail: TrailStep[] = steps.map((step, i) => ({
    ...step,
    meta:
      i === 0
        ? formatDate(order.placedAt)
        : step.label === "Delivered" && order.deliveredAt
          ? formatDate(order.deliveredAt)
          : undefined,
  }));

  async function submit() {
    // Checked here and not only on the button's `disabled`. A disabled
    // prop is a rendering decision; this is the lock. A return with no
    // reason is a claim nobody can act on, and the server refuses it with
    // a 400 — meeting that after pressing send is a worse screen than not
    // sending.
    if (mode === "return" && !reason.trim()) return;

    setError(null);
    try {
      if (mode === "cancel") {
        // `reason` is optional on a cancellation: somebody calling off an
        // order a minute after checkout has usually just changed their mind.
        await cancel.mutateAsync({ id: order.id, reason: reason.trim() || undefined });
      } else {
        await requestReturn.mutateAsync({ id: order.id, reason: reason.trim() });
      }
      setMode("idle");
      setReason("");
      onChanged();
    } catch (cause) {
      setError(apiErrorMessage(cause, "We could not send that. Try again in a moment."));
    }
  }

  async function reorder() {
    setError(null);
    setReorderNote(null);
    try {
      const result = await reorderMutation.mutateAsync(order.id);
      // The cart is `CartContext`, not a query — reorder wrote to the
      // server cart and nothing else would notice.
      await cart.refresh();
      // Partial success is the NORMAL outcome: a home kitchen pauses
      // items, sells out and retires weights between one order and the
      // next. A reorder that quietly drops half the order is worse than
      // one that says which half.
      if (result.added.length === 0) {
        setReorderNote(
          result.skipped.length
            ? `Nothing could be added. ${result.skipped.map((s) => `${s.name}: ${s.reason}`).join(" · ")}`
            : "Nothing from this order is available right now.",
        );
        return;
      }
      setReorderNote(
        result.skipped.length
          ? `${result.added.length} back in your cart. Not available: ${result.skipped.map((s) => `${s.name} (${s.reason})`).join(", ")}.`
          : `${result.added.length} back in your cart.`,
      );
    } catch (cause) {
      setError(apiErrorMessage(cause, "We could not rebuild that order. Try again."));
    }
  }

  const busy = cancel.isPending || requestReturn.isPending;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}>
      <View style={styles.header}>
        <Eyebrow>{formatDate(order.placedAt)}</Eyebrow>
        <Text variant="h1">{`#${order.orderNumber}`}</Text>
        <Badge tone={state === "resolved" ? "terracotta" : "pine"}>
          {ORDER_STATUS_LABEL[order.status]}
        </Badge>
      </View>

      {/* Above the timeline on purpose: an unpaid order's only useful
          stage is the one the buyer can move, and checkout's own refusal
          copy sends them here to move it. */}
      <CompletePayment order={order} kind={resolvedKind} onUpdated={onChanged} />

      <Card style={styles.section}>
        <Eyebrow>Where it is</Eyebrow>
        {/* A connected rail, not five glyphs in a row of Text. The
            character version drew a filled disc above four hollow ones,
            which is a radio group's exact vocabulary on a screen where
            nothing is choosable — see `components/StatusTrail`. */}
        <StatusTrail steps={trail} />
        {arriving ? (
          <View style={styles.arriving}>
            <Text variant="cardTitle">
              {order.status === "delivered" ? "Delivered" : "Arriving"}
            </Text>
            <Text variant="cardTitle">{formatDate(arriving)}</Text>
          </View>
        ) : null}
      </Card>

      <ParcelSection parcels={parcels} />

      <Card style={styles.section}>
        <Eyebrow>
          {resolvedKind === "craft"
            ? "Gifts you ordered"
            : resolvedKind === "food"
              ? "Dishes you ordered"
              : "What you ordered"}
        </Eyebrow>
        {order.items.map((item) => (
          <View key={item.id} style={styles.item}>
            {/*
              The count as its own mark, not "× 1" trailing the name. A
              receipt is scanned down the quantity column, and a number
              set in the middle of a sentence cannot be scanned at all.
            */}
            <View style={styles.qtyChip}>
              <Text variant="small">{String(item.quantity)}</Text>
            </View>
            <View style={styles.itemBody}>
              <Text variant="body" numberOfLines={2}>
                {item.name}
              </Text>
              {item.giftWrap ? (
                <Text variant="small" color="muted">
                  Gift wrapped
                </Text>
              ) : null}
            </View>
            <Text variant="body">{formatCurrency(item.price * item.quantity)}</Text>
          </View>
        ))}
        {order.gift?.message ? (
          <Text variant="small" color="muted">
            {`Card: "${order.gift.message}"`}
          </Text>
        ) : null}
      </Card>

      <Card style={styles.section}>
        <Eyebrow>Payment</Eyebrow>
        <Line label="Subtotal" value={formatCurrency(order.subtotal)} />
        <Line
          label="Delivery"
          value={order.shippingFee === 0 ? "Free" : formatCurrency(order.shippingFee)}
        />
        <Line label="Total" value={formatCurrency(order.total)} strong />
        <Text variant="small" color="muted">
          {PAYMENT_LABEL[order.paymentMethod] ?? order.paymentMethod}
        </Text>
      </Card>

      {error ? <Notice tone="danger">{error}</Notice> : null}
      {reorderNote ? <Notice tone="info">{reorderNote}</Notice> : null}

      {state === "resolved" ? (
        <Card style={styles.section}>
          <Eyebrow>{order.status === "cancelled" ? "Cancelled" : "Return requested"}</Eyebrow>
          <Text variant="body" color="muted">
            {resolvedBody(order)}
          </Text>
          {order.refundReason ? (
            <Text variant="small" color="muted">
              {`You told us: ${order.refundReason}`}
            </Text>
          ) : null}
        </Card>
      ) : mode !== "idle" ? (
        <Card style={styles.section}>
          <Eyebrow>{mode === "cancel" ? "Cancel this order" : "Request a return"}</Eyebrow>
          {/* The sentence before the button, saying what it does. */}
          <Text variant="small" color="muted">
            {mode === "cancel"
              ? order.status === "pending-payment"
                ? // Nothing was captured for an unpaid order, so there is
                  // nothing to give back — and "anything you paid goes back
                  // to your wallet" invites the question of what was paid.
                  "This order has not been paid for, so nothing was charged and there is nothing to refund."
                : `The ${who} is told, and anything you paid goes back to your wallet.`
              : "This does not move any money — it records what happened and a person reads it. We will be in touch."}
          </Text>
          <Field
            label={mode === "cancel" ? "Anything we should know? (optional)" : "What went wrong?"}
            value={reason}
            onChangeText={setReason}
            multiline
            numberOfLines={3}
            error={
              mode === "return" && !reason.trim() && (requestReturn.isError || busy)
                ? "A return needs a reason — it is what the person reading it goes on."
                : null
            }
          />
          <View style={styles.row}>
            <Button
              variant="primary"
              onPress={() => void submit()}
              busy={busy}
              // A return without a reason is a claim nobody can act on.
              disabled={mode === "return" && !reason.trim()}
            >
              {mode === "cancel" ? "Cancel the order" : "Send the request"}
            </Button>
            <Button variant="secondary" onPress={() => setMode("idle")}>
              Keep it
            </Button>
          </View>
        </Card>
      ) : state !== "closed" ? (
        <Card style={styles.section}>
          <Eyebrow>Something wrong?</Eyebrow>
          <Text variant="small" color="muted">
            {state === "cancellable"
              ? resolvedKind === "food"
                ? "You can still cancel this — the kitchen has not packed it yet."
                : resolvedKind === "craft"
                  ? "You can still cancel this — the maker has not packed it yet."
                  : "You can still cancel this — nothing has been packed yet."
              : closesAt
                ? `Delivered orders can be returned within ${RETURN_WINDOW_DAYS} days — until ${formatDate(closesAt.toISOString())}.`
                : `Delivered orders can be returned within ${RETURN_WINDOW_DAYS} days.`}
          </Text>
          <Button
            variant="secondary"
            onPress={() => setMode(state === "cancellable" ? "cancel" : "return")}
          >
            {state === "cancellable" ? "Cancel this order" : "Request a return"}
          </Button>
        </Card>
      ) : null}

      <Button variant="secondary" onPress={() => void reorder()} busy={reorderMutation.isPending}>
        Order this again
      </Button>
    </ScrollView>
  );
}

/**
 * The courier's parcels, when a courier has any.
 *
 * A rider carries **gifts only** — the predicate is `Product.kind ===
 * 'craft'`, the same one `/gifts` browses on — so an empty list is the
 * common case and means the kitchen hands the parcel over itself. Saying
 * nothing at all there is right; saying "no tracking" would read as
 * something missing.
 */
function ParcelSection({ parcels }: { parcels: ReturnType<typeof useConsignments> }) {
  if (parcels.isPending) return null;

  if (parcels.isError) {
    return (
      <Notice tone="info" onRetry={() => void parcels.refetch()}>
        {"We could not load the courier's update. The stages above are still right."}
      </Notice>
    );
  }

  const rows = parcels.data ?? [];
  if (rows.length === 0) return null;

  return (
    <Card style={styles.section}>
      <Eyebrow>{rows.length === 1 ? "Parcel" : "Parcels"}</Eyebrow>
      {rows.map((parcel: Consignment) => (
        <View key={parcel.id} style={styles.line}>
          <Text variant="small" style={styles.lineName}>
            {/* The AWB is what a person quotes to the carrier. No map and
                no ETA: there is no rider GPS from any party. */}
            {parcel.awbNumber ? `AWB ${parcel.awbNumber}` : "Booking with the courier"}
          </Text>
          <Text variant="small" color="muted">
            {parcel.status}
          </Text>
        </View>
      ))}
    </Card>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <Text variant={strong ? "cardTitle" : "body"} color={strong ? "ink" : "muted"}>
        {label}
      </Text>
      <Text variant={strong ? "cardTitle" : "body"}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s4, gap: space.s4, paddingBottom: space.s8 },
  header: { gap: space.s2, alignItems: "flex-start" },
  section: { gap: space.s2 },
  arriving: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.s3,
    marginTop: space.s2,
  },
  item: { flexDirection: "row", alignItems: "flex-start", gap: space.s3 },
  itemBody: { flexShrink: 1, flexGrow: 1, gap: 2 },
  qtyChip: {
    // A fixed width, not a `minWidth`: this is a receipt mark rather than
    // a control, and the tap-target scan matches any `minWidth` under 44
    // wherever it appears — correctly, since source cannot tell the two
    // apart.
    width: 32,
    paddingVertical: 2,
    borderRadius: radius.rSm,
    backgroundColor: colors.surface3,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space.s3 },
  lineName: { flexShrink: 1, flexGrow: 1 },
  row: { flexDirection: "row", gap: space.s2 },
  gap: { marginTop: space.s3 },
});
