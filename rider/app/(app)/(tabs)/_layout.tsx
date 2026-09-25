import type { ColorValue } from "react-native";
import { Tabs } from "expo-router";

import { useT } from "@/i18n";
import { colors } from "@/theme";
import { Text } from "@/components/Text";

/**
 * Home / Earnings / Cash / Account — docs/RIDER-APP.md R5b's tab shell.
 * No icon library (same reasoning as `Checkbox.tsx`'s drawn checkmark): a
 * plain emoji glyph, sized and coloured through `Text`, is the same
 * pragmatic call rather than pulling in `lucide-react-native` or similar
 * for four icons.
 */
export default function TabsLayout() {
  const { t } = useT();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.pine,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { borderTopColor: colors.border, height: 64, paddingBottom: 10, paddingTop: 8 },
        tabBarLabelStyle: { fontSize: 12 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t("tabs.home"), tabBarIcon: ({ color }) => <Glyph glyph="🏠" color={color} /> }}
      />
      <Tabs.Screen
        name="earnings"
        options={{ title: t("tabs.earnings"), tabBarIcon: ({ color }) => <Glyph glyph="💰" color={color} /> }}
      />
      <Tabs.Screen
        name="cash"
        options={{ title: t("tabs.cash"), tabBarIcon: ({ color }) => <Glyph glyph="💵" color={color} /> }}
      />
      <Tabs.Screen
        name="account"
        options={{ title: t("tabs.account"), tabBarIcon: ({ color }) => <Glyph glyph="👤" color={color} /> }}
      />
    </Tabs>
  );
}

function Glyph({ glyph }: { glyph: string; color: ColorValue }) {
  // `color` is what `tabBarIcon` hands every icon (active/inactive tint) —
  // accepted for the same signature `expo-router` expects, but an emoji
  // glyph can't actually be recoloured, so it's unused on purpose rather
  // than faked with an opacity trick that would look wrong either state.
  return (
    <Text variant="body" maxScale={1} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {glyph}
    </Text>
  );
}
