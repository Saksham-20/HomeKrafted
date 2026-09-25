/**
 * Reduced motion, the React Native half. Copied from `mobile/src/motion.ts`
 * — same reasoning: React Native has no CSS floor, so every animation here
 * is the scripted half, and a component that animates asks this and
 * shortens to zero.
 */
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated } from "react-native";

import { duration } from "./theme";

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (!cancelled) setReduced(value);
    });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);

  return reduced;
}

/** Zero, not "shorter" — the movement is the problem, not its length. */
export function useDuration(ms: number = duration): number {
  return useReducedMotion() ? 0 : ms;
}

/**
 * The press. Transform and opacity only, native driver, 0.97 not 0.9 (a
 * card that visibly shrinks reads as being dragged away), and reduced
 * motion keeps the opacity and drops the scale.
 */
export const PRESS_SCALE = 0.97;

export function usePressScale(): {
  scale: Animated.Value;
  onPressIn: () => void;
  onPressOut: () => void;
} {
  const reduced = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));

  const to = (value: number) =>
    Animated.spring(scale, {
      toValue: value,
      useNativeDriver: true,
      damping: 20,
      stiffness: 320,
      mass: 0.5,
    }).start();

  return {
    scale,
    onPressIn: () => to(reduced ? 1 : PRESS_SCALE),
    onPressOut: () => to(1),
  };
}
