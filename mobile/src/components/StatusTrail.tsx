/**
 * Where an order has got to, drawn as a rail rather than a list.
 *
 * **The glyphs it replaces were a radio group.** The first version wrote
 * `● Order received` / `○ Being made now` as characters inside a `Text`,
 * which is the exact vocabulary of a single-choice control — a filled
 * disc beside four hollow ones — on a screen where nothing is choosable.
 * A person reads that as "pick one" for as long as it takes them to try.
 * A connected rail says the opposite with the same ink: the stages are
 * one sequence, and the order is somewhere along it.
 *
 * **The connector is drawn, not implied by spacing.** A column of dots
 * with air between them is still five separate things; the line is what
 * makes them one journey, and it is the whole reason this is a component
 * rather than four style rules.
 *
 * **A rate is never implied.** No progress bar, no percentage, no ETA —
 * the stages are discrete facts a kitchen recorded, and there is no rider
 * GPS from any party to interpolate between them. The line behind an
 * unreached stage is deliberately the same hairline as the one behind a
 * reached one: it is the track, not a fill.
 *
 * **Reached, current and still to come are three states, not two.**
 * `getOrderStatusSteps` marks `current` as well as `done`, and collapsing
 * them loses the only thing a buyer opens this screen to find out.
 */
import { StyleSheet, View } from "react-native";

import { Text } from "./Text";
import { colors, radius, space } from "@/theme";

export interface TrailStep {
  label: string;
  done: boolean;
  current?: boolean;
  /** A date or a short fact under the label — only where one is known. */
  meta?: string;
}

const RAIL = 22;
const DOT = 10;
const RING = 20;

export function StatusTrail({ steps }: { steps: TrailStep[] }) {
  return (
    <View
      /* One announcement for the whole thing. Read row by row it is five
         disconnected words; read as a list it is a position in a
         sequence, which is the fact being conveyed. */
      accessibilityRole="list"
      accessibilityLabel={`Order progress: ${
        steps.find((s) => s.current)?.label ?? steps.filter((s) => s.done).at(-1)?.label ?? steps[0]?.label ?? ""
      }`}
    >
      {steps.map((step, i) => {
        const first = i === 0;
        const last = i === steps.length - 1;
        // A segment is lit only where **both** dots it joins were
        // reached, so the rail stops exactly at the current stage. The
        // first version lit the segment leaving the last reached dot,
        // which drew the track half a step into a stage the order has
        // not got to — a rate, implied by a line.
        const litAbove = Boolean(steps[i - 1]?.done && step.done);
        const litBelow = Boolean(step.done && steps[i + 1]?.done);
        return (
          <View key={step.label} style={styles.row} accessibilityRole="text">
            <View style={styles.rail}>
              <View
                style={[
                  styles.line,
                  styles.lineAbove,
                  first && styles.hidden,
                  litAbove ? styles.lineLit : null,
                ]}
              />
              <View
                style={[
                  styles.line,
                  styles.lineBelow,
                  last && styles.hidden,
                  litBelow ? styles.lineLit : null,
                ]}
              />
              {step.current ? (
                <View style={styles.ring}>
                  <View style={[styles.dot, styles.dotDone]} />
                </View>
              ) : (
                <View style={[styles.dot, step.done ? styles.dotDone : styles.dotToCome]} />
              )}
            </View>
            <View style={styles.body}>
              <Text
                variant={step.current ? "cardTitle" : "body"}
                color={step.done || step.current ? "ink" : "muted"}
              >
                {step.label}
              </Text>
              {step.meta ? (
                <Text variant="small" color="muted">
                  {step.meta}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // No `minHeight`: the row is a label, not a control, and the a11y
  // floor scan cannot tell those apart — it matches any `minHeight`
  // under 44 anywhere, and failing closed is the right direction for it.
  // The body's own vertical padding sets the rhythm instead.
  row: { flexDirection: "row", gap: space.s3 },
  rail: { width: RAIL, alignItems: "center", justifyContent: "center" },
  // Absolute so the dot stays centred on the row whatever the label wraps
  // to — a rail that drifts with the text is worse than no rail.
  line: { position: "absolute", width: 2, backgroundColor: colors.border2, left: RAIL / 2 - 1 },
  lineAbove: { top: 0, bottom: "50%" },
  lineBelow: { top: "50%", bottom: 0 },
  lineLit: { backgroundColor: colors.pine },
  hidden: { opacity: 0 },
  dot: { width: DOT, height: DOT, borderRadius: radius.rPill },
  dotDone: { backgroundColor: colors.pine },
  dotToCome: { backgroundColor: colors.bg, borderWidth: 2, borderColor: colors.border2 },
  // The halo is what makes "you are here" findable at a glance, without
  // a second colour or a word like "current".
  ring: {
    width: RING,
    height: RING,
    borderRadius: radius.rPill,
    backgroundColor: colors.pineTint,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { flexShrink: 1, flexGrow: 1, paddingVertical: space.s2, gap: 2 },
});
