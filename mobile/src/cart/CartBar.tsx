/**
 * The cart, one press away from every shopper screen.
 *
 * The web renders this from `ConsumerChrome` while the cart holds
 * anything and hides it on `/cart` and `/checkout` — a bar offering to
 * take you to the page you are already on is noise. Same rule here, plus
 * one the web needed CSS for and this does not: on the web a page with
 * its own docked bottom bar publishes its height as `--hk-dock-h` so the
 * two stack instead of overlapping. There is one docked bar here, so the
 * offset comes from `dock.ts` rather than a measured custom property.
 *
 * **It only clears a tab bar where there is one.** It sat `aboveTabBar`
 * on every route, and a pushed screen has none — so on
 * `/account/notifications` it floated 112pt off the bottom edge with the
 * page's own content showing underneath it and continuing below, which
 * reads as a bug rather than a bar. Found in a screenshot; the tree could
 * not have shown it, because both things were laid out correctly and only
 * their relationship was wrong.
 *
 * It carries the count and the total, both straight off the server's
 * response. Nothing here adds a number.
 */
import { StyleSheet, View } from "react-native";
import { router, usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { formatCurrency } from "@shared/format";
import { deriveItemsKind } from "@shared/kitchen-copy";

import { Button } from "@/components/Button";
import { Text } from "@/components/Text";
import { CART_BAR_HIDDEN_ON, aboveTabBar, isTabRoute } from "@/components/dock";
import { colors, radius, space } from "@/theme";

import { useCart } from "./CartContext";

export function CartBar() {
  const cart = useCart();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();

  if (!cart.ready || cart.count === 0) return null;
  if (CART_BAR_HIDDEN_ON.some((route) => pathname.startsWith(route)) || pathname.startsWith("/seller")) return null;

  const cartKind = deriveItemsKind(cart.items);
  const countNoun =
    cartKind === "craft"
      ? cart.count === 1
        ? "gift"
        : "gifts"
      : cartKind === "food"
        ? cart.count === 1
          ? "dish"
          : "dishes"
        : cart.count === 1
          ? "item"
          : "items";

  return (
    <View
      style={[
        styles.bar,
        { bottom: isTabRoute(pathname) ? aboveTabBar(insets.bottom) : insets.bottom + space.s4 },
      ]}
      accessibilityRole="summary"
    >
      <View style={styles.text}>
        <Text variant="cardTitle" color="onPine">
          {`${cart.count} ${countNoun}`}
        </Text>
        <Text variant="small" color="onPine">
          {formatCurrency(cart.total)}
        </Text>
      </View>
      <Button variant="secondary" onPress={() => router.push("/cart")}>
        View cart
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: space.s4,
    right: space.s4,
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    paddingVertical: space.s3,
    paddingHorizontal: space.s4,
    borderRadius: radius.rPill,
    backgroundColor: colors.pine,
    // A dark surface, so the focus ring inside it must not be pine on
    // pine — 1.23:1. The token is set here and inherits.
    boxShadow: "0 6px 20px rgba(0,0,0,0.18)",
  },
  text: { flexGrow: 1, gap: 2 },
});
