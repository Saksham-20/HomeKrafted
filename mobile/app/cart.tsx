/**
 * The cart.
 *
 * **Nothing on this screen computes a price.** `subtotal`, `shippingFee`,
 * and `total` come off the server's own response
 * (`resolveCartLine`), which is what stops a card, a cart and a checkout
 * disagreeing. `lib/cart/pricing.ts` exists and is shared, and it is the
 * *mirror* of the server's rules for copy like "free over ₹999" — not a
 * second place the sum is done.
 *
 * **A refusal is shown where the change would have gone.** Every mutation
 * rejects; `cartUpdateErrorMessage` maps it. The copy is deliberately not
 * `addToCartErrorMessage`'s — "sign in to add things to your cart" is the
 * wrong sentence for somebody removing one.
 *
 * **A failed read is a Notice with Try again, never the empty state.** On
 * a phone this matters more than it ever did on a desktop: "nothing here
 * yet" over a cart that has things in it is the portal kit's own rule,
 * and a flaky connection makes it far more frequent than a reload ever
 * did.
 *
 * **Three prices, two shown** — `listUnitPrice` struck against
 * `unitPrice`, and only when the server sent one, which it does only when
 * a storefront sale applied.
 */
import { useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cartUpdateErrorMessage } from "@shared/cart/add-error";
import { formatCurrency } from "@shared/format";
import { deriveItemsKind } from "@shared/kitchen-copy";
import type { ServerCartLine } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { Button, IconButton, MIN_TAP } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { ImageSlot } from "@/components/ImageSlot";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { ShoppingBag } from "@/components/icons";
import { HIT_SLOP_TAP_TARGET } from "@/components/tap-target";
import { useCart } from "@/cart/CartContext";
import { colors, space } from "@/theme";

/** How much of the list the docked bar covers, before the safe area. */
const DOCK_ROOM = 96;

export default function CartScreen() {
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const { user } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function change(item: ServerCartLine, next: number) {
    setError(null);
    setBusyId(item.id);
    try {
      if (next <= 0) await cart.removeItem(item.id);
      else await cart.updateQty(item.id, next);
    } catch (cause) {
      // Shown, never swallowed — a quantity the server refused must not
      // go up on screen anyway.
      setError(cartUpdateErrorMessage(cause));
    } finally {
      setBusyId(null);
    }
  }

  if (!cart.ready) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="cart" own="your cart">
          <SkeletonBlock height={88} />
          <SkeletonBlock height={88} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  if (cart.loadFailed) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void cart.refresh()}>
          {"We could not load your cart. That is on us, not your connection."}
        </Notice>
      </View>
    );
  }

  if (!user) {
    return (
      <View style={styles.screen}>
        <EmptyState
          title="Sign in to see your cart"
          body="Your cart lives with your account, so it is there on every device you sign in on."
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={cart.items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.list, cart.items.length > 0 ? { paddingBottom: DOCK_ROOM + insets.bottom } : null]}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text variant="h1">Your cart</Text>
            {error ? <Notice tone="danger">{error}</Notice> : null}
          </View>
        }
        renderItem={({ item }) => (
          /*
            Two rows, not three columns. Photo, name and price side by
            side with the stepper left the name about 130pt on a 393pt
            screen — "Festive Assorted Hamper" rendered as "Festive
            Assorted H…", and a cart that cannot say what is in it has
            failed at its one job. Dropping the controls to their own
            line gives the name the full width and buys the room for the
            remove control the row never had.
          */
          <Card style={styles.row}>
            <View style={styles.rowTop}>
              <ImageSlot
                src={item.imageSrc}
                alt={item.name}
                label={item.name}
                width={72}
                ratio={1}
              />
              <View style={styles.rowText}>
                <Text variant="cardTitle" numberOfLines={2}>
                  {item.name}
                </Text>
                <Text variant="small" color="muted">
                  {[item.weightLabel, item.giftWrap ? "gift wrapped" : null]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                <View style={styles.priceRow}>
                  <Text variant="cardTitle" color="terracotta">
                    {formatCurrency(item.lineTotal)}
                  </Text>
                  {/* Only when the server sent one, which it does only when a
                      storefront sale applied. Two crossed-out numbers beside
                      one real one reads as a trick. */}
                  {item.listUnitPrice !== undefined && item.listUnitPrice > item.unitPrice ? (
                    <Text variant="small" color="muted" style={styles.struck}>
                      {formatCurrency(item.listUnitPrice * item.quantity)}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>
            <View style={styles.rowFoot}>
              {/*
                Taking something out was reachable only by pressing − down
                to zero, which is a rule you have to already know. A 20pt
                line of text is not a tap target, so it pays for one with
                `hitSlop` and declares that with the testID the sweep
                reads — a taller box here would push the price around.
              */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${item.name}`}
                testID={HIT_SLOP_TAP_TARGET}
                hitSlop={{ top: 12, bottom: 12, left: 8, right: 12 }}
                disabled={busyId === item.id}
                onPress={() => void change(item, 0)}
              >
                <Text variant="small" color="muted">
                  Remove
                </Text>
              </Pressable>
              <View style={styles.stepper}>
                <IconButton
                  label={`One fewer ${item.name}`}
                  onPress={() => void change(item, item.quantity - 1)}
                  disabled={busyId === item.id}
                  icon={<Text variant="body">−</Text>}
                />
                <Text variant="body" style={styles.qty}>
                  {String(item.quantity)}
                </Text>
                <IconButton
                  label={`One more ${item.name}`}
                  onPress={() => void change(item, item.quantity + 1)}
                  // `maxQuantity` is the server's stock cap for a product
                  // line and absent for a hamper. Disabling at the cap beats
                  // a press that 400s with a SKU in the message.
                  disabled={
                    busyId === item.id ||
                    (item.maxQuantity !== undefined && item.quantity >= item.maxQuantity)
                  }
                  icon={<Text variant="body">+</Text>}
                />
              </View>
            </View>
          </Card>
        )}
        ListEmptyComponent={
          <EmptyState
            icon={<ShoppingBag size={30} color={colors.muted} strokeWidth={1.5} />}
            title="Nothing here yet"
            body="Add something from a HomeKrafter and it will show up here."
            action={{ label: "Browse food", onPress: () => router.push("/(tabs)/food") }}
            /* Both halves, because an empty cart says nothing about which
               of the two somebody came for. */
            secondaryAction={{
              label: "Browse gifts",
              onPress: () => router.push("/(tabs)/gifts"),
            }}
          />
        }
        ListFooterComponent={
          cart.items.length > 0 ? (
            /* The money in a card of its own. On the canvas beside white
               item cards it was the flattest thing on a screen whose
               subject it is. */
            <Card style={styles.summary}>
              <Eyebrow>Summary</Eyebrow>
              <Line label="Subtotal" value={formatCurrency(cart.subtotal)} />
              <Line
                label="Delivery"
                value={cart.shippingFee === 0 ? "Free" : formatCurrency(cart.shippingFee)}
              />
              {/* No "Free over ₹X" hint: the threshold is an admin setting the
                  server applies (`shippingFee` above is its answer), and the
                  app has no read of it. The constant this printed was removed
                  from the shared pricing module on 2026-09-15. */}
              <Line label="Total" value={formatCurrency(cart.total)} strong />
            </Card>
          ) : null
        }
      />
      {/*
        Docked, not the last thing in the list. Four items pushed
        "Checkout" past the fold and the only way to reach it was to
        scroll to the bottom of your own basket — the whole reason
        `--hk-dock-h` exists on the web. It carries the total with it, so
        the bar answers "how much" without a scroll either.
      */}
      {cart.items.length > 0 ? (() => {
        const cartKind = deriveItemsKind(cart.items);
        const countNoun =
          cartKind === "craft"
            ? cart.items.length === 1
              ? "gift"
              : "gifts"
            : cartKind === "food"
              ? cart.items.length === 1
                ? "dish"
                : "dishes"
              : cart.items.length === 1
                ? "item"
                : "items";
        return (
          <View style={[styles.dock, { paddingBottom: insets.bottom + space.s3 }]}>
            <View style={styles.dockText}>
              <Text variant="small" color="muted">
                {`${cart.items.length} ${countNoun}`}
              </Text>
              <Text variant="cardTitle">{formatCurrency(cart.total)}</Text>
            </View>
            <Button variant="primary" onPress={() => router.push("/checkout")} style={styles.dockCta}>
              Checkout
            </Button>
          </View>
        );
      })() : null}
    </View>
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
  list: { padding: space.s4, gap: space.s3 },
  header: { gap: space.s3, paddingBottom: space.s2 },
  gap: { marginTop: space.s3 },
  row: { gap: space.s3 },
  rowTop: { flexDirection: "row", alignItems: "flex-start", gap: space.s3 },
  rowFoot: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.s2,
  },
  rowText: { flexShrink: 1, flexGrow: 1, gap: 2 },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: space.s2 },
  struck: { textDecorationLine: "line-through" },
  stepper: { flexDirection: "row", alignItems: "center", gap: space.s1 },
  qty: { minWidth: MIN_TAP, textAlign: "center" },
  summary: { gap: space.s2, marginTop: space.s3 },
  dock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    paddingHorizontal: space.s4,
    paddingTop: space.s3,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  dockText: { gap: 0 },
  dockCta: { flexGrow: 1, flexShrink: 1 },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
});
