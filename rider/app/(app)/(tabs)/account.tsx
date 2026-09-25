/**
 * The settings list (docs/RIDER-APP.md R5c): profile, the digital ID card
 * and documents (their own screens), vehicle/bank/zone change (a support
 * call — no ticket route exists for a rider yet, see the build report),
 * language, a notification-sound test, permission health (already real,
 * R5b), help, legal, download-my-data and delete-account (both "coming
 * soon" — the R4 routes don't exist yet, so these show a real explanation
 * rather than a dead button), and sign out (already real, R5b).
 */
import { useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/auth/AuthContext";
import { useT, LANGUAGES } from "@/i18n";
import { useRiderMe } from "@/onboarding/useRiderMe";
import { getZones } from "@/api/rider";
import { useOfferRing } from "@/audio/ring";
import { SUPPORT_PHONE_TEL, SUPPORT_PHONE_DISPLAY, RIDER_TERMS_URL, RIDER_PRIVACY_URL } from "@/support/contact";
import { Button } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { SettingsRow, SettingsSection } from "@/components/SettingsRow";
import { Text } from "@/components/Text";
import { colors, space } from "@/theme";

/** Last 4 digits only, for a glance — the rider's own `/rider/me` view already carries the full number unmasked (nothing to hide from its owner), this is purely a "don't leave it sitting fully visible on a settings list" choice. */
function maskAccount(value: string): string {
  const last4 = value.slice(-4);
  return `${"•".repeat(Math.max(value.length - 4, 0))}${last4}`;
}

export default function AccountScreen() {
  const { t, language, setLanguage } = useT();
  const { user, signOut } = useAuth();
  const me = useRiderMe();
  const zonesQuery = useQuery({ queryKey: ["rider", "zones"], queryFn: getZones, staleTime: 5 * 60_000 });
  const zoneName = zonesQuery.data?.find((z) => z.id === me.data?.homeZoneId)?.name;

  const [ringing, setRinging] = useState(false);
  useOfferRing(ringing);

  const [showData, setShowData] = useState(false);
  const [showDelete, setShowDelete] = useState(false);

  function callSupport() {
    void Linking.openURL(`tel:${SUPPORT_PHONE_TEL}`);
  }

  function playTestRing() {
    setRinging(true);
    setTimeout(() => setRinging(false), 3000);
  }

  const bankLine = me.data?.upiId
    ? me.data.upiId
    : me.data?.bankAccountNumber
      ? maskAccount(me.data.bankAccountNumber)
      : undefined;

  return (
    <Screen footer={<Button variant="secondary" onPress={() => void signOut()}>{t("common.signOut")}</Button>}>
      <View style={styles.wrap}>
        <Text variant="h2" accessibilityRole="header">
          {t("account.title")}
        </Text>

        {me.error ? (
          <Notice tone="danger" onRetry={me.reload}>
            {me.error}
          </Notice>
        ) : me.loading || !me.data ? (
          <ActivityIndicator color={colors.pine} />
        ) : (
          <>
            <SettingsSection title={t("account.profileSection")}>
              <SettingsRow title={me.data.fullName ?? "—"} value={user?.phone} />
              <SettingsRow title={t("account.rideId")} value={me.data.id} />
              <SettingsRow title={t("account.zone")} value={zoneName ?? t("home.zoneNotSet")} />
              <SettingsRow title={t("account.vehicle")} value={me.data.vehicleType ? t(`vehicle.${me.data.vehicleType}`) : "—"} />
              {bankLine ? <SettingsRow title={t("account.bankUpi")} value={bankLine} /> : null}
            </SettingsSection>

            <SettingsSection title={t("account.moreSection")}>
              <SettingsRow title={t("account.idCardLink")} onPress={() => router.push("/account/id-card")} />
              <SettingsRow title={t("account.documentsLink")} onPress={() => router.push("/account/documents")} />
            </SettingsSection>

            <SettingsSection title={t("account.requestChangeSection")}>
              <View style={styles.sectionBody}>
                <Text variant="body" color="muted">
                  {t("account.requestChangeBody")}
                </Text>
                <Button variant="secondary" onPress={callSupport} hint={SUPPORT_PHONE_DISPLAY}>
                  {t("account.callSupport")}
                </Button>
              </View>
            </SettingsSection>

            <SettingsSection title={t("account.languageSection")}>
              {LANGUAGES.map((lang) => (
                <SettingsRow
                  key={lang.code}
                  title={lang.nativeLabel}
                  value={lang.code === language ? "✓" : undefined}
                  onPress={() => setLanguage(lang.code)}
                />
              ))}
            </SettingsSection>

            <SettingsSection title={t("account.soundSection")}>
              <View style={styles.sectionBody}>
                <Button variant="secondary" onPress={playTestRing} disabled={ringing}>
                  {ringing ? t("account.playingRing") : t("account.playTestRing")}
                </Button>
              </View>
            </SettingsSection>

            <SettingsSection title={t("permissions.title")}>
              <SettingsRow title={t("home.checkPermissions")} onPress={() => router.push("/permissions")} />
            </SettingsSection>

            <SettingsSection title={t("account.helpSection")}>
              <SettingsRow title={t("help.title")} onPress={() => router.push("/account/help")} />
            </SettingsSection>

            <SettingsSection title={t("account.legalSection")}>
              <SettingsRow title={t("account.termsLink")} onPress={() => void WebBrowser.openBrowserAsync(RIDER_TERMS_URL)} />
              <SettingsRow title={t("account.privacyLink")} onPress={() => void WebBrowser.openBrowserAsync(RIDER_PRIVACY_URL)} />
            </SettingsSection>

            <SettingsSection title={t("account.dataSection")}>
              <SettingsRow title={t("account.downloadData")} onPress={() => setShowData((v) => !v)} />
              {showData ? (
                <View style={styles.sectionBody}>
                  <Notice tone="info">{t("account.comingSoon")}</Notice>
                  <Button variant="secondary" onPress={callSupport}>
                    {t("account.callSupport")}
                  </Button>
                </View>
              ) : null}
              <SettingsRow title={t("account.deleteAccount")} danger onPress={() => setShowDelete((v) => !v)} />
              {showDelete ? (
                <View style={styles.sectionBody}>
                  <Notice tone="danger">{t("account.deleteAccountBody")}</Notice>
                  <Button variant="danger" onPress={callSupport}>
                    {t("account.callSupport")}
                  </Button>
                </View>
              ) : null}
            </SettingsSection>
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4, paddingTop: space.s6 },
  sectionBody: { gap: space.s3, padding: space.s4 },
});
