/**
 * Waiting, and the two decisions inside it.
 *
 * **One treatment: an opacity pulse, never a shimmer sweep.** The web kit
 * shipped both — `portal/LoadingRows` animates a gradient sweep and
 * `feedback/RouteSkeleton` explicitly refuses one, naming the shimmer
 * "the single most common AI-generated loading state tell". Two
 * contradictory treatments in one binary is worse than either; the pulse
 * is the reasoned one, and on Android a 200%-width gradient sweep is a
 * per-frame gradient recomposite on the most-rendered component in the
 * product (DS-3).
 *
 * **The slow line is a `setTimeout` here, and on the web it must not be.**
 * On the web it is a delayed CSS animation because the first version was a
 * client component with a timer that, throttled to the 8 kb/s connection
 * it existed for, never appeared — its own JS chunk was queued behind
 * everything else. In an app the bundle is already on the device before a
 * screen renders, so the timer is correct and the CSS trick has nothing to
 * be clever about. Left unsaid, an implementer reads the web comment and
 * ships nothing (DS-4).
 *
 * The four decided numbers travel with it: **four seconds**, muted, hidden
 * from the screen reader (the skeleton already announces the wait once,
 * and a second announcement of the same fact is noise), and **its space is
 * reserved** either way so nothing shifts when it lands.
 *
 * And it never blames the connection: we cannot tell from here whether it
 * is their network, our box or a slow query.
 */
import { useEffect, useState } from "react";
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { colors, radius, space } from "@/theme";
import { useReducedMotion } from "@/motion";
import { loadingLine } from "@/loading-copy";

import { Text } from "./Text";

/** When the "still going" line appears. */
export const SLOW_AFTER_MS = 4000;

const PULSE_MS = 900;

export function SkeletonBlock({
  height = 16,
  width,
  style,
}: {
  height?: number;
  width?: ViewStyle["width"];
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  // `useState` with a lazy initialiser rather than the usual
  // `useRef(new Animated.Value(…)).current`: that idiom reads a ref
  // during render, which the React Compiler's lint rule refuses. Both
  // create the value exactly once; only this one is legal to read here.
  const [pulse] = useState(() => new Animated.Value(0.5));

  useEffect(() => {
    if (reduced) {
      pulse.setValue(0.6);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: PULSE_MS, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.5, duration: PULSE_MS, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);

  return (
    <Animated.View
      style={[
        styles.block,
        { height, width: width ?? "100%", opacity: pulse },
        style,
      ]}
    />
  );
}

export interface SkeletonProps {
  /** Stable key for the loading line — a route name. Never random (React #418's rule, kept). */
  surface: string;
  /** Tier two: the person's own records. "your orders", "your wallet". */
  own?: string;
  children: React.ReactNode;
}

export function Skeleton({ surface, own, children }: SkeletonProps) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View accessibilityLiveRegion="polite" accessible accessibilityLabel={loadingLine(surface, { own })}>
      {children}
      <View style={styles.copy}>
        <Text variant="small" color="muted" accessibilityElementsHidden importantForAccessibility="no">
          {loadingLine(surface, { own })}
        </Text>
        {/* Reserved either way, so nothing shifts when it lands. Hidden
            from assistive tech — the region above already said it once. */}
        <Text
          variant="small"
          color="muted"
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={[styles.slow, slow ? styles.slowVisible : null]}
        >
          Still going — this one is taking longer than usual.
        </Text>
      </View>
    </View>
  );
}

/**
 * Two columns at phone widths, never one.
 *
 * Carried from `RouteSkeleton`'s measured rule: one card per screen is
 * 4,864px of scroll for six products, and the skeleton has to promise the
 * shape the real grid will take or the page jumps when it arrives.
 */
export const GRID_COLUMNS = 2;

const styles = StyleSheet.create({
  block: {
    backgroundColor: colors.border,
    borderRadius: radius.rSm,
  },
  copy: {
    marginTop: space.s4,
    gap: space.s1,
  },
  slow: { opacity: 0 },
  slowVisible: { opacity: 1 },
});
