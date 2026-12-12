/**
 * What a kitchen has earned, and what it has not — the storefront's most
 * important block, and the one that looked worst.
 *
 * It rendered as a plain column of small text with an **ASCII mark glued
 * to the front of each sentence** — `✓` for earned and `·` for not — at
 * the same size and nearly the same colour. On a device the two are hard
 * to tell apart at a glance, which is the entire job; and a screen reader
 * read the character out, so "check Well reviewed" and "middle dot
 * Identity verified" were the announcements.
 *
 * So: a real icon, sized and coloured, with the state also carried by
 * **grouping** — everything earned first, then a labelled group of what
 * is still to come. Colour is never the only indicator, and the icons are
 * `accessibilityElementsHidden` because the row states its own status in
 * words.
 *
 * **The order is earned-first on purpose.** A new kitchen is the normal
 * case here — `docs/APP.md` §5c's rule that an empty profile renders as a
 * *shorter* page, not an empty one — and leading with six things somebody
 * has not done yet reads as a warning about them rather than a list of
 * what is checked.
 */
import { StyleSheet, View } from "react-native";

import { colors, radius, space } from "@/theme";
import { Check, Circle } from "./icons";
import { Eyebrow } from "./Eyebrow";
import { Text } from "./Text";

export interface TrustSignal {
  key: string;
  label: string;
  earned: boolean;
}

export function TrustList({ tier, signals }: { tier: string; signals: TrustSignal[] }) {
  const earned = signals.filter((s) => s.earned);
  const pending = signals.filter((s) => !s.earned);

  return (
    <View style={styles.block}>
      <Eyebrow>{`Trust · ${tier}`}</Eyebrow>

      {earned.map((signal) => (
        <Row key={signal.key} label={signal.label} earned />
      ))}

      {pending.length > 0 ? (
        <>
          {/*
            Named rather than implied: a muted row with a hollow ring
            beside a filled one is a difference somebody has to work out,
            and the sentence costs one line.
          */}
          <Text variant="small" color="muted" style={styles.pendingHead}>
            {earned.length > 0 ? "Not yet" : "Nothing checked yet"}
          </Text>
          {/*
            **Every signal still shows** — that is the standing rule, and
            the reason the score is never a bare number. But five full
            rows of hollow circles under two ticks reads as a warning
            about a kitchen rather than a list of what is checked, and a
            new kitchen is the normal case here. Wrapped outline pills say
            the same thing in two lines instead of five, and they are not
            pressable: a fact, not a control.
          */}
          <View style={styles.pendingRow}>
            {pending.map((signal) => (
              <View key={signal.key} style={styles.pendingChip}>
                <Text variant="small" color="muted" maxScale={1.3}>
                  {signal.label}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

function Row({ label, earned }: { label: string; earned: boolean }) {
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={earned ? `${label}, checked` : `${label}, not yet`}
    >
      <View
        style={[styles.mark, earned ? styles.markOn : null]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {earned ? (
          <Check size={12} color={colors.surface} strokeWidth={3} />
        ) : (
          <Circle size={10} color={colors.muted} strokeWidth={2} />
        )}
      </View>
      <Text variant="body" color={earned ? "ink" : "muted"} style={styles.label}>
        {label}
      </Text>
    </View>
  );
}

const MARK = 20;

const styles = StyleSheet.create({
  block: { gap: space.s2 },
  pendingHead: { marginTop: space.s2 },
  pendingRow: { flexDirection: "row", flexWrap: "wrap", gap: space.s2 },
  pendingChip: {
    paddingVertical: 5,
    paddingHorizontal: space.s3,
    borderRadius: radius.rPill,
    borderWidth: 1,
    borderColor: colors.border2,
    backgroundColor: colors.surface3,
  },
  row: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  mark: {
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border2,
    backgroundColor: colors.surface,
  },
  markOn: { backgroundColor: colors.pine, borderColor: colors.pine },
  label: { flexShrink: 1 },
});
