/**
 * Step 9 — T-shirt size for the kit (bag + shirt). Whether the kit is
 * free, a fee, or a refundable deposit is owner question #6 in
 * docs/RIDER-APP.md §8 — unanswered, so this screen asks size only and
 * says nothing about cost.
 */
import { useState } from "react";
import { router } from "expo-router";

import { updateApplication } from "@/api/rider";
import type { RiderMe } from "@/api/types";
import { useT } from "@/i18n";
import { Button } from "@/components/Button";
import { ChoiceGroup, ChoiceRow } from "@/components/ChoiceRow";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { StepGate } from "@/components/StepGate";
import { StepHeader } from "@/components/StepHeader";

const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];

export default function KitStep() {
  return <StepGate>{(me) => <KitForm initialData={me} />}</StepGate>;
}

function KitForm({ initialData }: { initialData: RiderMe }) {
  const { t } = useT();
  const [size, setSize] = useState(initialData.tshirtSize ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onContinue() {
    setSaving(true);
    setError(null);
    try {
      await updateApplication({ tshirtSize: size });
      router.push("/(onboarding)/review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't save — try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      footer={
        <Button onPress={onContinue} disabled={!size || saving} busy={saving}>
          {t("common.continue")}
        </Button>
      }
    >
      <StepHeader step={9} total={10} title={t("kit.title")} subtitle={t("kit.subtitle")} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <ChoiceGroup label={t("kit.title")}>
        {SIZES.map((option) => (
          <ChoiceRow key={option} title={option} selected={size === option} onPress={() => setSize(option)} />
        ))}
      </ChoiceGroup>
    </Screen>
  );
}
