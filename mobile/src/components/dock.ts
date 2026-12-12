/**
 * How much room the docked furniture takes at the bottom of a screen.
 *
 * The web solves this with a custom property: a page with its own docked
 * bar publishes its height as `--hk-dock-h` and the cart bar stacks above
 * it. There is no cascade here, so the two numbers live in one file and
 * every docked thing reads them.
 *
 * It matters more since the tab bar started floating. A floating bar is
 * inset from the bottom edge *and* from the sides, so "clear of the tab
 * bar" is no longer "sit at the bottom": `CartBar` was `bottom: 16` with
 * a comment claiming it cleared a bar whose own top edge was at 794 on an
 * 874pt window — it was drawing over it, and nobody saw because the bar
 * only appears with something in the basket.
 *
 * The second half of the same lesson, found in a screenshot: the cart bar
 * sat `aboveTabBar` on **every** screen, and a pushed screen has no tab
 * bar — so on `/account/notifications` it hovered 112pt off the bottom
 * with the page's own content visible underneath *and* below it, which
 * reads as a rendering fault rather than a docked bar. Where the bar sits
 * therefore depends on whether a tab bar is under it, and that is one
 * function here rather than a guess at each call site.
 */
import { usePathname } from "expo-router";

import { useCart } from "@/cart/CartContext";

import { useSafeAreaInsets } from "react-native-safe-area-context";

import { space } from "@/theme";

/** The floating tab bar's own height, not counting the safe-area inset. */
export const TAB_BAR_HEIGHT = 62;

/** The gap between the tab bar and the bottom safe area. */
export const TAB_BAR_INSET = space.s2;

/**
 * The cart bar's own height — `space.s3` of padding either side of a
 * 44pt control. A constant rather than a measurement for the same reason
 * `TAB_BAR_HEIGHT` is: there is no cascade here to publish it into.
 */
export const CART_BAR_HEIGHT = 44 + space.s3 * 2;

/**
 * The five tab roots. A screen outside them is pushed and has no tab
 * bar under it, so anything docked sits on the safe area instead.
 */
const TAB_ROOTS = new Set(["/", "/food", "/gifts", "/orders", "/account"]);

export function isTabRoute(pathname: string): boolean {
  return TAB_ROOTS.has(pathname);
}

/**
 * Routes that already are the cart, so the bar is not drawn on them —
 * one list, read by the bar and by the padding that makes room for it.
 * Two copies of this is how a screen pads for furniture that is not
 * there.
 */
export const CART_BAR_HIDDEN_ON = ["/cart", "/checkout"];

/**
 * What a bar docked *above* the tab bar should use as its `bottom`.
 * `safeBottom` is the home-indicator inset from `useSafeAreaInsets`.
 */
export function aboveTabBar(safeBottom: number): number {
  return safeBottom + TAB_BAR_INSET + TAB_BAR_HEIGHT + space.s2;
}

/**
 * What a *scroll view* inside a tab screen owes at the end of its
 * content, so the last row is not permanently under the floating bar.
 * A floating bar hides content in a way an opaque docked one does not —
 * the list scrolls under it rather than stopping at it.
 */
export function tabScrollPadding(safeBottom: number): number {
  return aboveTabBar(safeBottom);
}

/**
 * The bottom padding a tab screen's scroll content owes.
 *
 * A hook because the inset is only known at render — a device with a home
 * indicator and one with a button want different numbers, and the sweep
 * would otherwise find the last row of every tab screen permanently under
 * the bar.
 */
export function useTabScrollPadding(): number {
  const insets = useSafeAreaInsets();
  return tabScrollPadding(insets.bottom);
}

/**
 * Everything docked at the bottom of *this* screen, in points.
 *
 * One hook rather than a constant per screen, because both terms vary at
 * runtime: whether a tab bar is under the content (a pushed screen has
 * none) and whether the cart bar is up (only while the basket holds
 * something). Fourteen screens padded a flat `space.s8` and each one
 * hid its last row the moment somebody had a cart.
 */
export function useDockPadding(): number {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const cart = useCart();
  const cartShown =
    cart.ready &&
    cart.count > 0 &&
    !CART_BAR_HIDDEN_ON.some((route) => pathname.startsWith(route));
  const base = isTabRoute(pathname) ? tabScrollPadding(insets.bottom) : insets.bottom + space.s4;
  return base + (cartShown ? CART_BAR_HEIGHT + space.s3 : 0);
}
