/**
 * Reduced motion, the React Native half.
 *
 * On the web this is a CSS floor in `globals.css` plus `lib/motion.ts`
 * for the scripted half, and that split exists because
 * `element.scrollTo({ behavior: "smooth" })` is a script instruction that
 * ignores the media query completely. React Native has no CSS floor at
 * all, so **every** animation here is the scripted half: a component that
 * animates asks this and shortens to zero.
 *
 * `AccessibilityInfo.isReduceMotionEnabled()` is async and can change
 * while the app is open (iOS Settings is one swipe away), so this
 * subscribes rather than reading once at boot.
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

/**
 * A duration that honours the setting.
 *
 * Zero, not "shorter". The web floor removes the transition rather than
 * speeding it up, and a 40ms version of a slide is still a slide — it is
 * the movement that is the problem, not its length.
 */
export function useDuration(ms: number = duration): number {
  return useReducedMotion() ? 0 : ms;
}

/**
 * The press.
 *
 * A control that does not move under the thumb reads as unresponsive on a
 * phone in a way it never does under a mouse — there is no hover state to
 * have told you it was pressable, so the press itself is the whole
 * feedback. Both stores do this; it is not decoration.
 *
 * Three rules. **Transform and opacity only**, on the native driver, so a
 * busy list cannot make the press lag the finger. **Small** — 0.97, not
 * 0.9: a card that visibly shrinks looks like it is being dragged away.
 * And **reduced motion keeps the opacity and drops the scale**, because
 * the feedback is the point and the movement is the part somebody asked
 * us not to do.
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
