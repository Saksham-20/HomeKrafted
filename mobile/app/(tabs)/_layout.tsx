import { Tabs } from "expo-router";

// Never the barrel: `lucide-react-native` re-exports 3,616 icons and
// Metro does not tree-shake. See src/components/icons.ts.
import { Gift, House, Receipt, User, UtensilsCrossed } from "@/components/icons";

import { FloatingTabBar } from "@/components/FloatingTabBar";

/**
 * Five tabs, and two of them are the whole information architecture.
 *
 * **Food opens on kitchens, not dishes** (D1). `/shop` opens on kitchens
 * on the web because ordering cooked food is a decision about *who made
 * it* — five identical jars from five kitchens are five hygiene standards
 * and five delivery radii. A tab labelled Food that opened a dish grid
 * would quietly reverse the one decision that makes the food half honest.
 * The `?view=dishes` toggle ports as a control inside the screen, not as
 * the default.
 *
 * **Gifts stays a product grid**, and that asymmetry is deliberate.
 * Buying a candle is not a decision about the maker in the way ordering
 * dinner is. Don't "unify" the two browse models.
 *
 * **Home is not a port of the web landing page** (D2). The split-screen
 * hero's entire job is asking food-or-gifts, and this tab bar asks that
 * better in less space — so a Home tab repeating it is a screen with no
 * job. Home is the personalised surface: reorder first when there is
 * history, then occasions, then the reels rail.
 *
 * **Search and the cart live in headers, not tabs.** A five-tab bar is
 * the ceiling before labels start truncating, and neither is a
 * destination somebody navigates *to* — they are things you reach from
 * wherever you are. `CartBar` floats above this bar while the cart holds
 * anything, hidden on cart and checkout, exactly as on the web.
 *
 * There is no FAB. Nothing here has one primary action.
 *
 * **The bar floats** (`components/FloatingTabBar`), which is a layout
 * decision as much as a visual one: content scrolls underneath it rather
 * than stopping at it, so a phone screen keeps the last 80pt of its
 * height. Anything docked above it reads `components/dock.ts` for the
 * offset — there is no cascade here to publish a height into.
 */
export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Home", tabBarIcon: ({ color }) => <House color={color} size={20} /> }}
      />
      <Tabs.Screen
        name="food"
        options={{
          title: "Food",
          tabBarIcon: ({ color }) => <UtensilsCrossed color={color} size={20} />,
        }}
      />
      <Tabs.Screen
        name="gifts"
        options={{ title: "Gifts", tabBarIcon: ({ color }) => <Gift color={color} size={20} /> }}
      />
      <Tabs.Screen
        name="orders"
        options={{ title: "Orders", tabBarIcon: ({ color }) => <Receipt color={color} size={20} /> }}
      />
      <Tabs.Screen
        name="account"
        options={{ title: "Account", tabBarIcon: ({ color }) => <User color={color} size={20} /> }}
      />
    </Tabs>
  );
}
