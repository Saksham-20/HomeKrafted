/**
 * One row + one section, for the Account tab's settings list
 * (docs/RIDER-APP.md R5c). Copies the portal kit's shape one layer down —
 * a labelled group of rows, a chevron only on a row that navigates, never
 * on a row that's just a fact (CLAUDE.md's "no dead buttons": a row with
 * neither `onPress` nor a real inline control renders as plain text, not
 * as something tappable that does nothing).
 */
import { Pressable, StyleSheet, View } from "react-native";
import type { ReactNode } from "react";

import { colors, radius, space } from "@/theme";
import { Text } from "./Text";

export interface SettingsRowProps {
  title: string;
  value?: string;
  onPress?: () => void;
  hint?: string;
  danger?: boolean;
}

export function SettingsRow({ title, value, onPress, hint, danger = false }: SettingsRowProps) {
  const content = (
    <View style={styles.row}>
      <Text variant="body" color={danger ? "terracotta" : "ink"} style={styles.title}>
        {title}
      </Text>
      {value ? (
        <Text variant="small" color="muted" numberOfLines={1} style={styles.value}>
          {value}
        </Text>
      ) : null}
      {onPress ? (
        <Text variant="body" color="muted" maxScale={1}>
          {"›"}
        </Text>
      ) : null}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint}
      style={({ pressed }) => [pressed ? styles.pressed : null]}
    >
      {content}
    </Pressable>
  );
}

export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="small" color="muted" style={styles.sectionTitle}>
        {title}
      </Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.s2 },
  sectionTitle: { textTransform: "uppercase", letterSpacing: 0.5 },
  sectionBody: {
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
    minHeight: 56,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: { flex: 1 },
  value: { maxWidth: 150 },
  pressed: { opacity: 0.75 },
});
