/**
 * An outcome, or a refusal — and the retry the web never had.
 *
 * Two rules from the review land here.
 *
 * **A failed read is a Notice with Try again, never the empty state.** On
 * the web an effect's rejection reaches no error boundary, so a screen
 * that only had an empty branch fell through to "nothing here yet" over
 * real data — and the admin clients still compute `initialLoad` in a way
 * that renders "we couldn't load this" and "no accounts match these
 * filters" at once. The app ports the rule, not that code (DS-6). Flaky
 * connections make this far more frequent on a phone than it ever was on
 * a desktop.
 *
 * **`onRetry` is a first-class prop.** Four consumer error strings on the
 * web say "reload the page", which is not a thing an app has — and
 * underneath the copy the real gap was that the consumer error flow had
 * no retry affordance at all, because on the web reloading was free
 * (DS-5). Every error string is swept for that phrase before it is
 * copied.
 *
 * `danger` announces itself (`role="alert"`); `success` is polite. That
 * asymmetry is deliberate — an error interrupts, a confirmation does not.
 */
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { colors, radius, space } from "@/theme";

import { Button } from "./Button";
import { Text } from "./Text";

export type NoticeTone = "danger" | "success" | "info";

export interface NoticeProps {
  tone?: NoticeTone;
  title?: string;
  children: string;
  /** Renders "Try again". A failed read owes one. */
  onRetry?: () => void;
  retryLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Notice({
  tone = "info",
  title,
  children,
  onRetry,
  retryLabel = "Try again",
  style,
}: NoticeProps) {
  return (
    <View
      accessibilityRole={tone === "danger" ? "alert" : undefined}
      accessibilityLiveRegion={tone === "danger" ? "assertive" : "polite"}
      style={[styles.base, toneStyles[tone], style]}
    >
      {title ? (
        <Text variant="cardTitle" color={toneInk[tone]}>
          {title}
        </Text>
      ) : null}
      <Text variant="small" color={toneInk[tone]}>
        {children}
      </Text>
      {onRetry ? (
        <Button variant="secondary" onPress={onRetry} style={styles.action}>
          {retryLabel}
        </Button>
      ) : null}
    </View>
  );
}

const toneInk = {
  danger: "terracotta",
  success: "success",
  info: "ink2",
} as const;

const toneStyles = StyleSheet.create({
  // Hardcoded with this comment rather than invented as a token name:
  // there is no `--hk-terracotta-tint` in `tokens.css` or the extend
  // layer, and the repo's rule for a missing value is to hardcode it
  // locally and flag it, never to mint a name and drop it into the
  // design system. The web does the same in `TransactionRow.module.css`.
  // `textColors.terracotta` is the AA-safe shade for words on this tint.
  danger: { backgroundColor: "#f6e7e0", borderColor: colors.terracotta },
  success: { backgroundColor: colors.successTint, borderColor: colors.success },
  info: { backgroundColor: colors.surface, borderColor: colors.border },
});

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    borderRadius: radius.rMd,
    padding: space.s4,
    gap: space.s2,
  },
  action: { alignSelf: "flex-start", marginTop: space.s1 },
});
