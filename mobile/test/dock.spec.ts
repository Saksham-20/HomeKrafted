/**
 * How much room the docked furniture needs, and where it sits.
 *
 * Both halves were found in a screenshot rather than in the tree,
 * because both things were laid out correctly on their own and only
 * their relationship was wrong: the cart bar sat `aboveTabBar` on a
 * pushed screen that has no tab bar, hovering 112pt off the bottom with
 * page content visible underneath *and* below it; and fourteen screens
 * padded a flat `space.s8`, so the last row of each went under the bar
 * the moment somebody had a basket.
 */
import {
  CART_BAR_HEIGHT,
  CART_BAR_HIDDEN_ON,
  TAB_BAR_HEIGHT,
  aboveTabBar,
  isTabRoute,
  tabScrollPadding,
} from "@/components/dock";
import { space } from "@/theme";

// Below the imports and hoisted above them by babel, same as every other
// spec here. `dock.ts` reads the route to decide whether a tab bar is
// under the content; these four cases are pure arithmetic and never call
// the hook, but the module still pulls expo-router in at import.
jest.mock("expo-router", () => ({ usePathname: () => "/" }));

test("only the five tab roots have a tab bar under them", () => {
  for (const route of ["/", "/food", "/gifts", "/orders", "/account"]) {
    expect(isTabRoute(route)).toBe(true);
  }
  // A pushed screen, however deep, has none — including the ones that
  // live under a tab's own path.
  for (const route of ["/cart", "/checkout", "/account/notifications", "/order/o1", "/search"]) {
    expect(isTabRoute(route)).toBe(false);
  }
});

test("a bar above the tab bar clears its whole height, inset included", () => {
  // 34 is an iPhone home-indicator inset.
  expect(aboveTabBar(34)).toBe(34 + space.s2 + TAB_BAR_HEIGHT + space.s2);
  // And it is strictly more than the bar's own top edge, or it draws
  // over it — which is exactly what `bottom: 16` did.
  expect(aboveTabBar(34)).toBeGreaterThan(34 + TAB_BAR_HEIGHT);
});

test("a tab screen's scroll content ends clear of the bar it scrolls under", () => {
  expect(tabScrollPadding(34)).toBe(aboveTabBar(34));
  // A device with a button rather than an indicator still owes the bar.
  expect(tabScrollPadding(0)).toBeGreaterThan(TAB_BAR_HEIGHT);
});

test("the cart bar is not drawn on the two screens that are the cart", () => {
  // One list, read by the bar and by the padding that makes room for it.
  // Two copies is how a screen pads for furniture that is not there.
  expect(CART_BAR_HIDDEN_ON).toEqual(["/cart", "/checkout"]);
  expect(CART_BAR_HEIGHT).toBe(44 + space.s3 * 2);
});
