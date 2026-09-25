/**
 * The landing screen for every status that isn't "still filling in the
 * form" or "approved" (both of which the gate at `app/index.tsx` routes
 * around this screen entirely). Three real states: under review,
 * rejected (with the reason, verbatim — CLAUDE.md M22 — and a way back
 * into the form), and suspended/deactivated (contact support, no way
 * back in).
 */
import { Redirect, router } from "expo-router";

import type { RiderMe } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { useT } from "@/i18n";
import { Button } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { StepGate } from "@/components/StepGate";
import { Text } from "@/components/Text";
import { space } from "@/theme";
import { StyleSheet, View } from "react-native";

export default function StatusScreen() {
  return <StepGate>{(me, { reload }) => <StatusView data={me} onReload={reload} />}</StepGate>;
}

function StatusView({ data, onReload }: { data: RiderMe; onReload: () => void }) {
  const { t } = useT();
  const { signOut } = useAuth();

  if (data.status === "approved") return <Redirect href="/(app)" />;

  if (data.status === "under_review") {
    return (
      <Screen footer={<Button variant="secondary" onPress={onReload}>{t("common.tryAgain")}</Button>}>
        <View style={styles.center}>
          <Text variant="h2" accessibilityRole="header">
            {t("status.underReviewTitle")}
          </Text>
          <Text variant="body" color="muted">
            {t("status.underReviewBody")}
          </Text>
        </View>
      </Screen>
    );
  }

  if (data.status === "rejected") {
    return (
      <Screen
        footer={
          <Button onPress={() => router.push("/(onboarding)/review")}>{t("status.fix")}</Button>
        }
      >
        <View style={styles.center}>
          <Text variant="h2" accessibilityRole="header">
            {t("status.rejectedTitle")}
          </Text>
          <Text variant="body" color="muted">
            {t("status.rejectedBody")}
          </Text>
          {data.statusNote ? <Notice tone="danger">{data.statusNote}</Notice> : null}
        </View>
      </Screen>
    );
  }

  // suspended | deactivated
  return (
    <Screen footer={<Button variant="secondary" onPress={() => void signOut()}>{t("common.signOut")}</Button>}>
      <View style={styles.center}>
        <Text variant="h2" accessibilityRole="header">
          {t("status.suspendedTitle")}
        </Text>
        <Text variant="body" color="muted">
          {t("status.suspendedBody")}
        </Text>
        {data.statusNote ? <Notice tone="info">{data.statusNote}</Notice> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { gap: space.s3, paddingTop: space.s6 },
});
