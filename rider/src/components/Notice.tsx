/**
 * An outcome, or a refusal. Copied from `mobile/src/components/Notice.tsx`.
 *
 * **A failed read is a Notice with Try again, never the empty state.**
 * **`onRetry` is a first-class prop.** `danger` announces itself
 * (`role="alert"`); `success` is polite.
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
      <Text variant="body" color={toneInk[tone]}>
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
  // Hardcoded with this comment rather than invented as a token name — no
  // `--hk-terracotta-tint` exists in `tokens.css` or the extend layer.
  // Mirrors `TransactionRow.module.css` on the web and
  // `mobile/src/components/Notice.tsx`.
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
