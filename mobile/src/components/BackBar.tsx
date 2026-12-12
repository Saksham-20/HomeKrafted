import { Pressable, StyleSheet, View } from "react-native";
import { router, usePathname } from "expo-router";

import { colors, space } from "@/theme";
import { ArrowLeft } from "@/components/icons";
import { MIN_TAP } from "@/components/Button";
import { Text } from "@/components/Text";

/**
 * The way back off a stack screen, in one place.
 *
 * Both layouts run `headerShown: false`, and a simulator sweep found the
 * consequence: of the 24 screens pushed on the root stack, **exactly one**
 * (`/forgot-password`, which happens to end in a "Back to sign in"
 * button) offered any control to leave. A sighted iOS user still has the
 * interactive pop gesture, so this was invisible in a screenshot — but a
 * VoiceOver user has no gesture and no control, and on Android the
 * hardware key is the only door. It is systemic rather than per-screen,
 * so it is fixed beside the safe-area inset rather than in 24 files.
 *
 * **A tab root is not a stack screen**, and its "back" would be either
 * nothing or a jump out of the tab the person just chose — so the five
 * tab paths render no bar. `/set-password` renders none either: the
 * forced-change gate in the root layout would redirect straight back, and
 * a control that visibly does nothing is worse than no control.
 *
 * **A deep link has no history**, and that is exactly the case where a
 * way out matters most — an order link from an email opens `/order/x`
 * with nothing behind it. So the press falls back to Home rather than
 * being disabled, and `canGoBack()` is read in the handler rather than at
 * render, because it is not reactive.
 */
const TAB_ROOTS = new Set(["/", "/food", "/gifts", "/orders", "/account"]);
const NO_BAR = new Set(["/set-password"]);

export function BackBar() {
  const pathname = usePathname();
  if (TAB_ROOTS.has(pathname) || NO_BAR.has(pathname)) return null;

  return (
    <View style={styles.bar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/");
        }}
        style={styles.press}
      >
        <ArrowLeft size={20} color={colors.ink} strokeWidth={1.8} />
        <Text variant="body">Back</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.bg, paddingHorizontal: space.s4 },
  press: {
    minHeight: MIN_TAP,
    flexDirection: "row",
    alignItems: "center",
    gap: space.s1,
    alignSelf: "flex-start",
    paddingRight: space.s2,
  },
});
