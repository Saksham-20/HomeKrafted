/**
 * The offer modal's shrinking ring. `react-native-svg`'s `Circle` with a
 * `strokeDasharray`/`strokeDashoffset` pair is the standard technique for
 * a circular progress indicator with no bespoke native drawing — this app
 * carries no other vector-graphics dependency (`Checkbox.tsx`'s doc: "no
 * icon library"), so this is the one place that earns adding one.
 *
 * `progress` is 0 (just offered, ring full) to 1 (about to expire, ring
 * empty) — `src/offers/countdown.ts#progressFraction` is the pure source
 * for it; this component only draws.
 */
import { StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { colors } from "@/theme";

export interface CountdownRingProps {
  /** 0 (full) to 1 (empty). Not clamped here — the caller's math already does that. */
  progress: number;
  size?: number;
  strokeWidth?: number;
  trackColor?: string;
  fillColor?: string;
  children?: React.ReactNode;
}

export function CountdownRing({
  progress,
  size = 108,
  strokeWidth = 8,
  trackColor = colors.border2,
  fillColor = colors.pine,
  children,
}: CountdownRingProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={center} cy={center} r={radius} stroke={trackColor} strokeWidth={strokeWidth} fill="none" />
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={fillColor}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * progress}
          strokeLinecap="round"
          // The circle draws from 3 o'clock by default; this starts the
          // countdown at 12 o'clock, which is the reading most people
          // associate with a clock running down.
          rotation={-90}
          originX={center}
          originY={center}
        />
      </Svg>
      <View style={styles.center} pointerEvents="none">
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center" },
  center: { alignItems: "center", justifyContent: "center" },
});
