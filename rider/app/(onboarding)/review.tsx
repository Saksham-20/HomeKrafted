/**
 * Step 10 — review everything and submit. `POST /rider/me/submit`
 * refuses (400) with `{ message, missing: string[] }` when something is
 * still incomplete (server-side, the authority); `incompleteSteps` gives
 * a same-shaped list from the data already on screen so the common case
 * needs no round trip to discover what's left.
 */
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useState } from "react";

import { submitApplication } from "@/api/rider";
import { ApiError } from "@/api/http";
import type { RiderMe } from "@/api/types";
import { incompleteSteps, ONBOARDING_STEPS, type OnboardingStep } from "@/onboarding/steps";
import { useT } from "@/i18n";
import { Button } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { StepGate } from "@/components/StepGate";
import { StepHeader } from "@/components/StepHeader";
import { Text } from "@/components/Text";
import { colors, radius, space } from "@/theme";

const STEP_TITLE_KEYS: Record<Exclude<OnboardingStep, "review">, string> = {
  consents: "consents.title",
  personal: "personal.title",
  emergency: "emergency.title",
  vehicle: "vehicle.title",
  identity: "identity.title",
  bank: "bank.title",
  documents: "documents.title",
  zone: "zone.title",
  kit: "kit.title",
};

export default function ReviewStep() {
  return <StepGate>{(me) => <ReviewForm initialData={me} />}</StepGate>;
}

function ReviewForm({ initialData }: { initialData: RiderMe }) {
  const { t } = useT();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>(incompleteSteps(initialData));

  const summary: { label: string; value: string }[] = [
    { label: t("personal.fullName"), value: initialData.fullName ?? "—" },
    { label: t("vehicle.title"), value: initialData.vehicleType ?? "—" },
    { label: t("identity.pan"), value: initialData.panNumber ?? "—" },
    {
      label: t("bank.title"),
      value: initialData.upiId ?? (initialData.bankAccountNumber ? `••••${initialData.bankAccountNumber.slice(-4)}` : "—"),
    },
    { label: t("documents.title"), value: `${initialData.documents.length} uploaded` },
  ];

  async function onSubmit() {
    setSubmitting(true);
    setError(null);
    try {
      await submitApplication();
      router.replace("/(onboarding)/status");
    } catch (err) {
      if (err instanceof ApiError && err.missing) {
        setMissing(err.missing);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "That didn't submit — try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen
      footer={
        <Button onPress={onSubmit} busy={submitting}>
          {t("review.submit")}
        </Button>
      }
    >
      <StepHeader step={10} total={10} title={t("review.title")} subtitle={t("review.subtitle")} />
      {error ? <Notice tone="danger">{error}</Notice> : null}

      {missing.length > 0 ? (
        <Notice tone="info" title={t("review.missingTitle")}>
          {missing
            .map((step) => (step in STEP_TITLE_KEYS ? t(STEP_TITLE_KEYS[step as keyof typeof STEP_TITLE_KEYS] as never) : step))
            .join(", ")}
        </Notice>
      ) : null}

      <View style={styles.card}>
        {summary.map((row) => (
          <View key={row.label} style={styles.row}>
            <Text variant="small" color="muted">
              {row.label}
            </Text>
            <Text variant="body">{row.value}</Text>
          </View>
        ))}
      </View>

      <View style={styles.editRow}>
        {ONBOARDING_STEPS.filter((s) => s !== "review").map((step) => (
          <Button key={step} variant="ghost" onPress={() => router.push(`/(onboarding)/${step}` as never)}>
            {`${t("review.edit")}: ${t(STEP_TITLE_KEYS[step] as never)}`}
          </Button>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.s3,
    padding: space.s4,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { gap: 2 },
  editRow: { gap: space.s1 },
});
