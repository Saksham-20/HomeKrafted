/**
 * The settings list (docs/RIDER-APP.md R5c + R4): profile, the digital ID
 * card and documents (their own screens), vehicle/bank/zone change (a
 * support ticket), language, a notification-sound test, permission health,
 * help and tickets, legal, "Your data" (a copy of it, and a request to
 * close the account), and sign out.
 *
 * **Every phone number and legal link here comes from `GET /rider/legal`**
 * — the app carries no placeholder of either. A null `supportPhone` hides
 * "Call support" and leaves tickets; a failed legal read is a Notice with
 * Try again in the Legal section, never a row that opens a guessed URL.
 */
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/auth/AuthContext";
import { useT, LANGUAGES } from "@/i18n";
import { useRiderMe } from "@/onboarding/useRiderMe";
import { getZones } from "@/api/rider";
import { useOfferRing } from "@/audio/ring";
import { useRiderLegal } from "@/legal/useRiderLegal";
import { useOpenDocument } from "@/legal/useOpenDocument";
import { dialPhone } from "@/platform/links";
import { newTicketHref } from "@/support/categories";
import { Button } from "@/components/Button";
import { LegalUrlFallback } from "@/components/LegalLink";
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

  const { legal, loading: legalLoading, error: legalError, reload: reloadLegal } = useRiderLegal();
  const supportPhone = legal?.supportPhone ?? null;
  const documentLink = useOpenDocument();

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
                <Button variant="secondary" onPress={() => router.push(newTicketHref("changeRequest"))}>
                  {t("support.newTicket")}
                </Button>
                {supportPhone ? (
                  <Button variant="secondary" onPress={() => void dialPhone(supportPhone)} hint={supportPhone}>
                    {t("account.callSupport")}
                  </Button>
                ) : null}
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
              <SettingsRow title={t("support.myTickets")} onPress={() => router.push("/account/tickets")} />
            </SettingsSection>

            <SettingsSection title={t("account.legalSection")}>
              {legal ? (
                <>
                  <SettingsRow title={t("account.termsLink")} onPress={() => void documentLink.open(legal.agreementUrl)} />
                  <SettingsRow title={t("account.privacyLink")} onPress={() => void documentLink.open(legal.privacyUrl)} />
                </>
              ) : legalError ? (
                <View style={styles.sectionBody}>
                  <Notice tone="danger" onRetry={reloadLegal} retryLabel={t("common.tryAgain")}>
                    {t("legal.loadError")}
                  </Notice>
                </View>
              ) : legalLoading ? (
                <View style={styles.sectionBody}>
                  <ActivityIndicator color={colors.pine} />
                </View>
              ) : null}
            </SettingsSection>
            {documentLink.failedUrl ? <LegalUrlFallback url={documentLink.failedUrl} /> : null}

            <SettingsSection title={t("account.dataSection")}>
              <SettingsRow
                title={t("data.title")}
                value={me.data.deletionRequestedAt ? t("data.requestedShort") : undefined}
                onPress={() => router.push("/account/data")}
              />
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
