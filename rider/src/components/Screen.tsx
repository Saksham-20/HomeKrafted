/**
 * Every onboarding screen's shell: canvas background, keyboard-avoiding,
 * scrollable body, and an optional docked `footer` (almost always the
 * step's one primary `Button` — "one primary action per screen,"
 * docs/RIDER-APP.md §5).
 *
 * The top safe-area inset is applied once, in the root layout, around the
 * whole stack — not here — the same "in one place" fix `mobile/app/
 * _layout.tsx` made on 2026-09-06 rather than in twenty-eight files.
 * `Screen` only owns the bottom inset, because a docked footer needs it
 * and the root layout's `SafeAreaView` deliberately does not apply the
 * bottom edge (that would double up under a screen with no footer).
 */
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, space } from "@/theme";

export interface ScreenProps {
  children: React.ReactNode;
  /** Almost always one `Button`. Docked at the bottom, outside the scroll. */
  footer?: React.ReactNode;
  contentStyle?: ViewStyle;
}

export function Screen({ children, footer, contentStyle }: ScreenProps) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.flex}
    >
      <ScrollView
        contentContainerStyle={[styles.content, contentStyle]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {footer ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.s4 }]}>{footer}</View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s5, gap: space.s5, flexGrow: 1 },
  footer: {
    padding: space.s5,
    paddingTop: space.s4,
    backgroundColor: colors.bg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
