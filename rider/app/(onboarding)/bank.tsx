/**
 * Step 7 — where a rider gets paid: a bank account (typed twice, IFSC) or
 * a UPI ID. Either is complete on its own (`src/onboarding/
 * steps.ts#bankComplete`); the app remembers which mode was last used but
 * saves only the one that's filled in.
 */
import { useState } from "react";
import { router } from "expo-router";

import { updateApplication } from "@/api/rider";
import type { RiderMe } from "@/api/types";
import { accountNumbersMatch, isValidIfsc } from "@/onboarding/validators";
import { useT } from "@/i18n";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { StepGate } from "@/components/StepGate";
import { StepHeader } from "@/components/StepHeader";

export default function BankStep() {
  return <StepGate>{(me) => <BankForm initialData={me} />}</StepGate>;
}

function BankForm({ initialData }: { initialData: RiderMe }) {
  const { t } = useT();
  const [mode, setMode] = useState<"account" | "upi">(initialData.upiId ? "upi" : "account");
  const [accountName, setAccountName] = useState(initialData.bankAccountName ?? "");
  const [accountNumber, setAccountNumber] = useState(initialData.bankAccountNumber ?? "");
  const [accountNumberConfirm, setAccountNumberConfirm] = useState(initialData.bankAccountNumber ?? "");
  const [ifsc, setIfsc] = useState(initialData.bankIfsc ?? "");
  const [upiId, setUpiId] = useState(initialData.upiId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mismatchError =
    accountNumberConfirm.length > 0 && !accountNumbersMatch(accountNumber, accountNumberConfirm)
      ? t("bank.mismatch")
      : null;
  const ifscError = ifsc.length > 0 && !isValidIfsc(ifsc) ? "That doesn't look like an IFSC code." : null;

  const accountReady =
    accountName.trim().length > 0 && accountNumbersMatch(accountNumber, accountNumberConfirm) && isValidIfsc(ifsc);
  const upiReady = upiId.trim().length > 3 && upiId.includes("@");
  const ready = mode === "account" ? accountReady : upiReady;

  async function onContinue() {
    setSaving(true);
    setError(null);
    try {
      if (mode === "account") {
        await updateApplication({
          bankAccountName: accountName.trim(),
          bankAccountNumber: accountNumber.trim(),
          bankIfsc: ifsc.trim().toUpperCase(),
        });
      } else {
        await updateApplication({ upiId: upiId.trim() });
      }
      router.push("/(onboarding)/documents");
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
      <StepHeader step={6} total={10} title={t("bank.title")} />
      {error ? <Notice tone="danger">{error}</Notice> : null}

      {mode === "account" ? (
        <>
          <Field label={t("bank.accountName")} value={accountName} onChangeText={setAccountName} autoCapitalize="words" />
          <Field label={t("bank.accountNumber")} value={accountNumber} onChangeText={setAccountNumber} keyboardType="number-pad" />
          <Field
            label={t("bank.accountNumberConfirm")}
            value={accountNumberConfirm}
            onChangeText={setAccountNumberConfirm}
            keyboardType="number-pad"
            error={mismatchError}
          />
          <Field label={t("bank.ifsc")} value={ifsc} onChangeText={setIfsc} autoCapitalize="characters" error={ifscError} />
        </>
      ) : (
        <Field label={t("bank.upiId")} value={upiId} onChangeText={setUpiId} autoCapitalize="none" example="you@upi" />
      )}

      <Button variant="ghost" onPress={() => setMode(mode === "account" ? "upi" : "account")} disabled={saving}>
        {mode === "account" ? `${t("bank.or")} ${t("bank.upiId")}` : `${t("bank.or")} ${t("bank.accountName")}`}
      </Button>
    </Screen>
  );
}
