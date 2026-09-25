/**
 * The prominent in-app disclosure Play requires BEFORE the OS background-
 * location prompt (docs/RIDER-APP.md §1/§10 R5b, Play's own background
 * location policy). Full-screen, states exactly what/when/why, and that it
 * stops on going offline. Shown every time background permission isn't
 * already granted when a rider tries to go online — not gated behind a
 * "seen once" flag, since a rider who revoked the permission later needs
 * to see this again before the OS asks a second time.
 *
 * "Continue" requests the OS permission right here and returns to Home;
 * the rider taps "Go online" again to actually start a shift — a second
 * tap is a small cost for not chaining an automatic retry across a
 * navigation boundary (a screen that's just been unmounted has nothing
 * left to retry into).
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { useT } from "@/i18n";
import { requestBackgroundPermission } from "@/location/service";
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
      await requestBackgroundPermission();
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
