/**
 * Step 6 — Aadhaar **last 4 digits only** (D12: UIDAI rules for
 * non-authorised entities — this app never asks for, and the server never
 * stores, a full Aadhaar number) plus PAN.
 */
import { useState } from "react";
import { router } from "expo-router";

import { updateApplication } from "@/api/rider";
import type { RiderMe } from "@/api/types";
import { AADHAAR_FULL_NUMBER_ERROR, isValidAadhaarLast4, isValidPan } from "@/onboarding/validators";
import { useT } from "@/i18n";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { StepGate } from "@/components/StepGate";
import { StepHeader } from "@/components/StepHeader";

export default function IdentityStep() {
  return <StepGate>{(me) => <IdentityForm initialData={me} />}</StepGate>;
}

function IdentityForm({ initialData }: { initialData: RiderMe }) {
  const { t } = useT();
  const [aadhaarLast4, setAadhaarLast4] = useState(initialData.aadhaarLast4 ?? "");
  const [pan, setPan] = useState(initialData.panNumber ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const aadhaarError =
    aadhaarLast4.length > 4 ? AADHAAR_FULL_NUMBER_ERROR : aadhaarLast4.length > 0 && !isValidAadhaarLast4(aadhaarLast4) ? "That's not 4 digits." : null;
  const panError = pan.length > 0 && !isValidPan(pan) ? "That doesn't look like a PAN number." : null;

  const ready = isValidAadhaarLast4(aadhaarLast4) && isValidPan(pan);

  async function onContinue() {
    setSaving(true);
    setError(null);
    try {
      await updateApplication({
        aadhaarLast4: aadhaarLast4.trim(),
        panNumber: pan.trim().toUpperCase(),
      });
      router.push("/(onboarding)/bank");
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
      <StepHeader step={5} total={10} title={t("identity.title")} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field
        label={t("identity.aadhaarLast4")}
        value={aadhaarLast4}
        onChangeText={(v) => setAadhaarLast4(v.replace(/\D/g, "").slice(0, 4))}
        keyboardType="number-pad"
        maxLength={4}
        help={t("identity.aadhaarHelper")}
        error={aadhaarError}
      />
      <Field
        label={t("identity.pan")}
        value={pan}
        onChangeText={setPan}
        autoCapitalize="characters"
        maxLength={10}
        error={panError}
      />
    </Screen>
  );
}
