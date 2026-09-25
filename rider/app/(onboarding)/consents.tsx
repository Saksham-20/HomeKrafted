/**
 * Step 2 (of the ten `RiderMe`-backed steps) — four separate, timestamped
 * consents (docs/RIDER-APP.md §2.1).
 *
 * **The versions come from the server.** `GET /rider/legal` says which
 * Rider Agreement and Privacy Policy are in force, where to read them and
 * since when; this screen posts exactly those versions with the rider's
 * ticks. Until that answer is in hand every checkbox is disabled and
 * unchecked, and a failed read is a Notice with Try again — never a form
 * that looks ready and records a made-up version. The rider can read each
 * document before agreeing (`LegalLink`, with the address printed if the
 * phone cannot open it).
 */
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { ApiError } from "@/api/http";
import { submitConsents } from "@/api/rider";
import type { RiderMe } from "@/api/types";
import { formatDate } from "@/format";
import { fill } from "@/i18n/format";
import { useT } from "@/i18n";
import { useRiderLegal } from "@/legal/useRiderLegal";
import {
  allConsentsChecked,
  buildConsentsRequest,
  initialConsentChecks,
  legalVersionKey,
  type ConsentChecks,
} from "@/onboarding/consents";
import { Button } from "@/components/Button";
import { Checkbox } from "@/components/Checkbox";
import { LegalLink } from "@/components/LegalLink";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { StepGate } from "@/components/StepGate";
import { StepHeader } from "@/components/StepHeader";
import { Text } from "@/components/Text";
import { colors, space } from "@/theme";

export default function ConsentsStep() {
  return <StepGate>{(me) => <ConsentsForm initialData={me} />}</StepGate>;
}

/** Ticks the rider made, tagged with the documents they were made against — derived, not reset in an effect. */
interface Touched {
  key: string;
  values: Partial<ConsentChecks>;
}

function ConsentsForm({ initialData }: { initialData: RiderMe }) {
  const { t } = useT();
  const { legal, loading, error: legalError, reload: reloadLegal } = useRiderLegal();
  const [touched, setTouched] = useState<Touched>({ key: "", values: {} });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const key = legalVersionKey(legal);
  // A tick made against version A means nothing against version B: when
  // the documents in force change under an open screen, those ticks lapse.
  const overrides = touched.key === key ? touched.values : {};
  const checks: ConsentChecks = { ...initialConsentChecks(initialData.consents, legal), ...overrides };
  const ready = legal !== null;
  const allChecked = ready && allConsentsChecked(checks);

  function toggle(field: keyof ConsentChecks, value: boolean) {
    setTouched({ key, values: { ...overrides, [field]: value } });
  }

  async function onContinue() {
    if (!legal) return;
    setSaving(true);
    setError(null);
    try {
      await submitConsents(buildConsentsRequest(legal, checks));
      router.push("/(onboarding)/personal");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't save — try again.");
      // A 400 here means the server no longer recognises the versions this
      // screen sent — the documents changed while it was open. Ask again,
      // so the rider sees (and re-accepts) what is in force now.
      if (err instanceof ApiError && err.status === 400) reloadLegal();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      footer={
        <Button onPress={onContinue} disabled={!allChecked || saving} busy={saving}>
          {t("common.continue")}
        </Button>
      }
    >
      <StepHeader step={1} total={10} title={t("consents.title")} />
      {legalError ? (
        <Notice tone="danger" onRetry={reloadLegal} retryLabel={t("common.tryAgain")}>
          {t("consents.legalError")}
        </Notice>
      ) : loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.pine} />
          <Text variant="small" color="muted">
            {t("consents.loadingLegal")}
          </Text>
        </View>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <Checkbox
        label={t("consents.agreement")}
        hint={t("consents.agreementBody")}
        value={checks.agreement}
        onChange={(v) => toggle("agreement", v)}
        disabled={!ready}
      />
      {legal ? (
        <>
          <LegalLink label={t("consents.readAgreement")} url={legal.agreementUrl} />
          <Text variant="small" color="muted">
            {fill(t("consents.versionLine"), {
              version: legal.agreementVersion,
              date: legal.effectiveDate ? formatDate(legal.effectiveDate) : "—",
            })}
          </Text>
        </>
      ) : null}

      <Checkbox
        label={t("consents.privacy")}
        hint={t("consents.privacyBody")}
        value={checks.privacy}
        onChange={(v) => toggle("privacy", v)}
        disabled={!ready}
      />
      {legal ? (
        <>
          <LegalLink label={t("consents.readPrivacy")} url={legal.privacyUrl} />
          <Text variant="small" color="muted">
            {fill(t("consents.versionLine"), {
              version: legal.privacyVersion,
              date: legal.effectiveDate ? formatDate(legal.effectiveDate) : "—",
            })}
          </Text>
        </>
      ) : null}

      <Checkbox
        label={t("consents.location")}
        hint={t("consents.locationBody")}
        value={checks.location}
        onChange={(v) => toggle("location", v)}
        disabled={!ready}
      />
      <Checkbox
        label={t("consents.bgv")}
        hint={t("consents.bgvBody")}
        value={checks.bgv}
        onChange={(v) => toggle("bgv", v)}
        disabled={!ready}
      />
      {ready && !allChecked ? <Notice tone="info">{t("consents.mustAcceptAll")}</Notice> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { flexDirection: "row", alignItems: "center", gap: space.s3 },
});
