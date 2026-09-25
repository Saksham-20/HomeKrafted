/**
 * Step 2 (of the ten `RiderMe`-backed steps) — four separate, timestamped
 * consents (docs/RIDER-APP.md §2.1). Full legal text is R4's job (`/rider/
 * terms`, `/rider/privacy`, not built yet); this screen states plainly
 * what each checkbox means, which is what the plan's draft asks for.
 */
import { useState } from "react";
import { router } from "expo-router";

import { submitConsents } from "@/api/rider";
import type { RiderMe } from "@/api/types";
import { RIDER_AGREEMENT_VERSION, RIDER_PRIVACY_VERSION } from "@/onboarding/legal-versions";
import { useT } from "@/i18n";
import { Button } from "@/components/Button";
import { Checkbox } from "@/components/Checkbox";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { StepGate } from "@/components/StepGate";
import { StepHeader } from "@/components/StepHeader";

export default function ConsentsStep() {
  return <StepGate>{(me) => <ConsentsForm initialData={me} />}</StepGate>;
}

function ConsentsForm({ initialData }: { initialData: RiderMe }) {
  const { t } = useT();
  const [agreement, setAgreement] = useState(Boolean(initialData.consents.agreementAcceptedAt));
  const [privacy, setPrivacy] = useState(Boolean(initialData.consents.privacyAcceptedAt));
  const [location, setLocation] = useState(Boolean(initialData.consents.locationConsentAt));
  const [bgv, setBgv] = useState(Boolean(initialData.consents.bgvConsentAt));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allChecked = agreement && privacy && location && bgv;

  async function onContinue() {
    setSaving(true);
    setError(null);
    try {
      await submitConsents({
        agreementVersion: RIDER_AGREEMENT_VERSION,
        privacyVersion: RIDER_PRIVACY_VERSION,
        location,
        bgv,
      });
      router.push("/(onboarding)/personal");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't save — try again.");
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
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Checkbox
        label={t("consents.agreement")}
        hint={t("consents.agreementBody")}
        value={agreement}
        onChange={setAgreement}
      />
      <Checkbox
        label={t("consents.privacy")}
        hint={t("consents.privacyBody")}
        value={privacy}
        onChange={setPrivacy}
      />
      <Checkbox
        label={t("consents.location")}
        hint={t("consents.locationBody")}
        value={location}
        onChange={setLocation}
      />
      <Checkbox label={t("consents.bgv")} hint={t("consents.bgvBody")} value={bgv} onChange={setBgv} />
      {!allChecked ? <Notice tone="info">{t("consents.mustAcceptAll")}</Notice> : null}
    </Screen>
  );
}
