/**
 * The loading/error boilerplate every onboarding step needs before it can
 * render its form, factored out once rather than copied into ten files.
 * **A failed read is a `Notice` with Try again, never the empty state** —
 * the same rule the portal kit and every consumer store on the web
 * carries, and the reason this exists rather than each screen writing its
 * own `if (loading) …` branch and eventually forgetting the error one.
 */
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { useRiderMe } from "@/onboarding/useRiderMe";
import type { RiderMe } from "@/api/types";
import { colors, space } from "@/theme";

import { Notice } from "./Notice";

export interface StepGateProps {
  children: (me: RiderMe, helpers: { reload: () => void }) => React.ReactNode;
}

export function StepGate({ children }: StepGateProps) {
  const { data, loading, error, reload } = useRiderMe();

  if (error) {
    return (
      <View style={styles.center}>
        <Notice tone="danger" onRetry={reload}>
          {error}
        </Notice>
      </View>
    );
  }

  if (loading || !data) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.pine} size="large" />
      </View>
    );
  }

  return <>{children(data, { reload })}</>;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, padding: space.s5 },
});
