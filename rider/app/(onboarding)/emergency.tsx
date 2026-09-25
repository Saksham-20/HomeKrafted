/**
 * Step 4 — an emergency contact, and it has to be a different number from
 * the rider's own signed-in phone (the shape of mistake a copy-paste
 * makes, and the one the plan calls out by name).
 */
import { useState } from "react";
import { router } from "expo-router";

import { updateApplication } from "@/api/rider";
import type { RiderMe } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { isDistinctFromOwnPhone, looksLikeIndianMobile } from "@/onboarding/validators";
import { useT } from "@/i18n";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { StepGate } from "@/components/StepGate";
import { StepHeader } from "@/components/StepHeader";

export default function EmergencyStep() {
  return <StepGate>{(me) => <EmergencyForm initialData={me} />}</StepGate>;
}

function EmergencyForm({ initialData }: { initialData: RiderMe }) {
  const { t } = useT();
  const { user } = useAuth();
  const [name, setName] = useState(initialData.emergencyName ?? "");
  const [relation, setRelation] = useState(initialData.emergencyRelation ?? "");
  const [phone, setPhone] = useState(initialData.emergencyPhone ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const distinct = isDistinctFromOwnPhone(phone, user?.phone);
  const phoneShapeOk = looksLikeIndianMobile(phone);
  const phoneError = phone.length > 0 && !distinct ? t("emergency.samePhoneError") : null;

  const ready = name.trim().length > 0 && relation.trim().length > 0 && phoneShapeOk && distinct;

  async function onContinue() {
    setSaving(true);
    setError(null);
    try {
      await updateApplication({
        emergencyName: name.trim(),
        emergencyRelation: relation.trim(),
        emergencyPhone: phone.trim(),
      });
      router.push("/(onboarding)/vehicle");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't save — try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      footer={
        <Button onPress={onContinue} disabled={!ready || saving} busy={saving}>
          {t("common.continue")}
        </Button>
      }
    >
      <StepHeader step={3} total={10} title={t("emergency.title")} subtitle={t("emergency.subtitle")} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field label={t("emergency.name")} value={name} onChangeText={setName} autoCapitalize="words" />
      <Field label={t("emergency.relation")} value={relation} onChangeText={setRelation} />
      <Field
        label={t("emergency.phone")}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        error={phoneError}
      />
    </Screen>
  );
}
