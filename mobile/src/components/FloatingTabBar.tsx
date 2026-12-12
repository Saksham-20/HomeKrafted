/**
 * The tab bar, floating.
 *
 * A detached, inset, fully-rounded bar is the 2026 idiom on both stores —
 * Zomato, Swiggy, Airbnb and Instagram have all moved the same way — and
 * the reason it reads as modern is not the rounding: it is that the bar
 * stops pretending to be part of the device. Content scrolls *under* it,
 * which gives a phone-sized screen back the last 80pt of its height, and
 * the bar itself becomes an object with a state rather than a strip with
 * five words on it.
 *
 * Four decisions worth keeping:
 *
 * **The active pill is one animated view, not five.** It translates
 * between equal-width slots, so adding a tab changes one constant and
 * nothing about the animation. Transform and opacity only — both run on
 * the native driver, so a slow JS frame cannot make the bar stutter under
 * the thumb that caused it.
 *
 * **Every label stays.** The fashionable version hides the inactive
 * labels and expands the active one; it looks excellent in a portfolio
 * and it costs a first-time visitor the map of the app. Five short words
 * fit at 402pt with room to spare.
 *
 * **The whole slot is the target, and it is 44pt.** The pill is
 * decoration drawn behind it; the `Pressable` is the full slot height, so
 * nothing depends on hitting the drawing.
 *
 * **Reduced motion moves it without animating it.** The pill still marks
 * the active tab — it is information, not decoration — it simply arrives
 * rather than travels. Same rule as everything else here: zero, not
 * shorter, because it is the movement that is the problem.
 */
import { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, duration, radius, space, useTypeScale } from "@/theme";
import { useReducedMotion } from "@/motion";
import { MIN_TAP } from "./Button";
import { TAB_BAR_HEIGHT, TAB_BAR_INSET } from "./dock";
import { Text } from "./Text";

const SIDE_INSET = space.s4;

/**
 * Only what this bar reads.
 *
 * The full `BottomTabBarProps` lives at
 * `expo-router/build/react-navigation/bottom-tabs`, which is a compiled
 * path inside another package's build output — importing it makes a
 * patch release of expo-router able to break the typecheck. This is
 * structural, so the real props still satisfy it.
 */
type TabIconProps = { focused: boolean; color: string; size: number };
export interface TabBarProps {
  state: { index: number; routes: { key: string; name: string }[] };
  descriptors: Record<
    string,
    { options: { title?: string; tabBarIcon?: (props: TabIconProps) => React.ReactNode } }
  >;
  /*
    `emit` is generic over a literal event-name union and returns an
    `EventArg` whose `defaultPrevented` is set at runtime rather than
    declared — no structural signature satisfies it in both directions.
    So the shape is left open and the two events are spelled at the call
    sites, which is where a typo would actually cost something.
  */
  navigation: {
    emit: (event: never) => unknown;
    navigate: (name: never) => void;
  };
}

export function FloatingTabBar({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const scale = useTypeScale();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();

  const count = state.routes.length;
  const barWidth = width - SIDE_INSET * 2;
  const slot = barWidth / count;

  // Lazy initialiser rather than `useRef(new Animated.Value(…)).current`:
  // that idiom reads a ref during render, which the compiler's lint rule
  // refuses. Both create the value once; only this one is legal here.
  const [slide] = useState(() => new Animated.Value(state.index * slot));

  useEffect(() => {
    const to = state.index * slot;
    if (reduced) {
      slide.setValue(to);
      return;
    }
    const animation = Animated.spring(slide, {
      toValue: to,
      useNativeDriver: true,
      // Critically damped enough not to wobble: a bar that bounces under
      // a thumb reads as unfinished rather than lively.
      damping: 18,
      stiffness: 190,
      mass: 0.7,
    });
    animation.start();
    return () => animation.stop();
  }, [slide, slot, state.index, reduced]);

  return (
    <View
      style={[styles.wrap, { bottom: insets.bottom + TAB_BAR_INSET }]}
      pointerEvents="box-none"
    >
      <View style={styles.bar} accessibilityRole="tablist">
        <Animated.View
          // Purely decorative: the announcement comes from the tab itself.
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.pill,
            { width: slot - space.s2, transform: [{ translateX: slide }] },
          ]}
        />
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label = options.title ?? route.name;
          const focused = state.index === index;
          const color = focused ? colors.pine : colors.muted;

          return (
            <Pressable
              key={route.key}
              onPress={() => {
                const event = navigation.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                } as never) as { defaultPrevented?: boolean };
                if (!focused && !event.defaultPrevented) {
                  navigation.navigate(route.name as never);
                }
              }}
              onLongPress={() =>
                navigation.emit({ type: "tabLongPress", target: route.key } as never)
              }
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              style={[styles.slot, { width: slot }]}
            >
              {options.tabBarIcon?.({ focused, color, size: 20 })}
              <Text
                variant="small"
                style={[styles.label, { color, fontFamily: scale.small.fontFamily }]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: SIDE_INSET,
    right: SIDE_INSET,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    height: TAB_BAR_HEIGHT,
    borderRadius: radius.rPill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    // Lifted, not floated on nothing: the shadow is what says the content
    // is passing underneath rather than ending here.
    boxShadow: "0 10px 28px rgba(43,36,28,0.14)",
    overflow: "hidden",
  },
  pill: {
    position: "absolute",
    left: space.s1,
    top: space.s1,
    bottom: space.s1,
    borderRadius: radius.rPill,
    backgroundColor: colors.pineTint,
  },
  slot: {
    minHeight: MIN_TAP,
    height: TAB_BAR_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  label: { fontSize: 11 },
});

/** Exported for the spec: the tempo the pill is tuned against. */
export const TAB_PILL_DURATION = duration;
