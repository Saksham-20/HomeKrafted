/**
 * The landing screen for every status that isn't "still filling in the
 * form" or "approved" (both of which the gate at `app/index.tsx` routes
 * around this screen entirely). Four real states: under review,
 * rejected (with the reason, verbatim — CLAUDE.md M22 — and a way back
 * into the form), suspended (a pause — contact support), and **closed**
 * (R4: deactivated by an admin, `src/account/closed.ts`).
 *
 * A closed account gets its own copy and is checked FIRST: it used to
 * share the suspended screen, which says "paused" to somebody whose
 * account is over. It still reaches support (a call if the platform has
 * published a number, a ticket regardless) and their own data — the right
 * to a copy of it does not end with the engagement — but never a
 * go-online control: this screen is not inside the tab shell, and
 * `(tabs)/index.tsx` sends a closed rider back here.
 */
import { Redirect, router } from "expo-router";

import type { RiderMe } from "@/api/types";
import { isAccountClosed } from "@/account/closed";
import { useAuth } from "@/auth/AuthContext";
import { useStopStrayTracking } from "@/duty/useStopStrayTracking";
import { useT } from "@/i18n";
import { useRiderLegal } from "@/legal/useRiderLegal";
import { dialPhone } from "@/platform/links";
import { newTicketHref } from "@/support/categories";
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
  // Every status this screen shows except "approved" (which redirects into the
  // tab shell, where `useDuty` owns tracking) is a rider who is not on duty.
  useStopStrayTracking(data.status !== "approved");

  if (isAccountClosed(data)) return <ClosedAccountView data={data} />;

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

  // suspended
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

/**
 * "Your rider account is closed." The admin's reason (`statusNote`) is
 * shown verbatim when there is one. Support is a ticket always and a call
 * only when `GET /rider/legal` has produced a number — the legal read
 * failing simply leaves the call button out; it never blocks the screen.
 */
function ClosedAccountView({ data }: { data: RiderMe }) {
  const { t } = useT();
  const { signOut } = useAuth();
  const { legal } = useRiderLegal();
  const supportPhone = legal?.supportPhone ?? null;

  return (
    <Screen footer={<Button variant="secondary" onPress={() => void signOut()}>{t("common.signOut")}</Button>}>
      <View style={styles.center}>
        <Text variant="h2" accessibilityRole="header">
          {t("status.closedTitle")}
        </Text>
        <Text variant="body" color="muted">
          {t("status.closedBody")}
        </Text>
        {data.statusNote ? <Notice tone="info">{data.statusNote}</Notice> : null}
        <Button variant="primary" onPress={() => router.push(newTicketHref("closedAccount"))}>
          {t("support.writeToSupport")}
        </Button>
        {supportPhone ? (
          <Button variant="secondary" onPress={() => void dialPhone(supportPhone)} hint={supportPhone}>
            {t("account.callSupport")}
          </Button>
        ) : null}
        <Button variant="secondary" onPress={() => router.push("/account/data")}>
          {t("data.title")}
        </Button>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { gap: space.s3, paddingTop: space.s6 },
});
