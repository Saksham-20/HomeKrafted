/**
 * The prominent in-app disclosure Play requires BEFORE the OS location prompt
 * (docs/RIDER-APP.md §1/§10 R5b; Play's background-location policy, read in
 * docs/RIDER-PLAY-LISTING.md §4). Full-screen, states what is collected, when, what
 * for, who sees it and how long it is kept, and that it stops on going offline.
 *
 * **This screen is the only place a location prompt is raised — the foreground one
 * as well as the background one.** Both entries lead here: Go online (`useDuty` returns
 * `needs_disclosure` whenever either permission is missing, and never asks itself) and
 * Account → App permissions → "Location — always" → Fix. **Continue** records the
 * acceptance (`@/location/disclosure`, per install) and then requests foreground, then
 * background (`requestLocationPermissions`); **Not now** — and the back gesture — request
 * nothing and record nothing. The request functions themselves refuse without a recorded
 * acceptance, so the ordering cannot be broken from another screen.
 *
 * Shown whenever a permission is still missing, not once ever: a rider who revoked
 * "Allow all the time" later, or declined the prompt, sees this again before the OS asks
 * again. When all permissions are already granted no prompt can appear and no disclosure
 * is needed — nothing routes here then.
 *
 * "Continue" returns to where the rider came from; they tap "Go online" again to start
 * a shift — a second tap is a small cost for not chaining an automatic retry across a
 * navigation boundary (a screen that's just been unmounted has nothing left to retry
 * into).
 *
 * **The words** (`disclosure.*` in `i18n/strings.ts`) say only what the product does:
 * the position goes to dispatch, to an SOS, and to staff who can see one delivery's route;
 * it is not shown to buyers or kitchens (`mapDeliveryForBuyer` returns no position). An
 * earlier version said "buyers can see your ETA" — no such surface exists. Hindi and
 * Punjabi are UNREVIEWED by a native speaker (see the comment on the strings).
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { useT } from "@/i18n";
import { recordDisclosureAccepted } from "@/location/disclosure";
import { requestLocationPermissions } from "@/location/service";
import { reportError } from "@/platform/reporter";
import { Button } from "@/components/Button";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { space } from "@/theme";

export default function DisclosureScreen() {
  const { t } = useT();
  const [busy, setBusy] = useState(false);

  async function onContinue() {
    setBusy(true);
    try {
      // The acceptance first: the request functions refuse without it.
      await recordDisclosureAccepted();
      await requestLocationPermissions();
    } catch (err) {
      // A prompt that fails is not a reason to strand the rider on this screen; Home says what is
      // still missing the next time they tap Go online.
      reportError(err, { where: "location.disclosure" });
    } finally {
      setBusy(false);
      router.back();
    }
  }

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <Button variant="primary" onPress={() => void onContinue()} busy={busy}>
            {t("disclosure.continue")}
          </Button>
          <Button variant="ghost" onPress={() => router.back()} disabled={busy}>
            {t("disclosure.notNow")}
          </Button>
        </View>
      }
    >
      <View style={styles.wrap}>
        <Text variant="h2" accessibilityRole="header">
          {t("disclosure.title")}
        </Text>

        <Section title={t("disclosure.what")} body={t("disclosure.whatBody")} />
        <Section title={t("disclosure.when")} body={t("disclosure.whenBody")} />
        <Section title={t("disclosure.why")} body={t("disclosure.whyBody")} />
        <Section title={t("disclosure.who")} body={t("disclosure.whoBody")} />

        <Text variant="body">{t("disclosure.stops")}</Text>
      </View>
    </Screen>
  );
}

function Section({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.section}>
      <Text variant="cardTitle">{title}</Text>
      <Text variant="body" color="muted">
        {body}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s5, paddingTop: space.s5 },
  section: { gap: space.s1 },
  footer: { gap: space.s3 },
});
