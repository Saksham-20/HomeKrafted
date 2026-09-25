/**
 * The Cash tab's "I'll deposit" flow (docs/RIDER-APP.md §2.4/§10 R5c):
 * amount, the company UPI ID with a copy button and a `upi://pay` intent,
 * then the UTR the rider gets back from their UPI app. An inline panel
 * rather than a native `Modal` — same "portal kit" shape the rest of this
 * app follows for a decision that needs a few steps
 * (`no window.prompt/confirm … an inline two-step in our own type"`,
 * `SosButton.tsx`'s own doc one layer up).
 *
 * Three steps, one component, so the amount typed in step 1 is still
 * there if the rider backs out of their UPI app and returns: `amount` →
 * `pay` (shows the ID, offers the intent + copy) → `utr` (enters what
 * their UPI app gave back, submits).
 */
import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import * as Clipboard from "expo-clipboard";

import { colors, radius, space } from "@/theme";
import { useT } from "@/i18n";
import { buildUpiDepositIntentUrl, isValidDepositAmount, isValidUtr, sanitizeUtrInput } from "@/cash/ledger";
import { createDeposit } from "@/api/cash";
import { ApiError } from "@/api/http";
import type { DepositResult } from "@/api/types";

import { Button } from "./Button";
import { Field } from "./Field";
import { Notice } from "./Notice";
import { Text } from "./Text";

export interface DepositSheetProps {
  balance: number;
  /** `null` when nothing is configured on `/admin/settings` yet — see `CashSummary.companyUpiId`'s own doc in `@/api/types.ts`. */
  companyUpiId: string | null;
  onDone: (deposit: DepositResult) => void;
  onCancel: () => void;
}

type Step = "amount" | "pay" | "utr";

export function DepositSheet({ balance, companyUpiId, onDone, onCancel }: DepositSheetProps) {
  const { t } = useT();
  const [step, setStep] = useState<Step>("amount");
  const [amountText, setAmountText] = useState(String(Math.round(balance)));
  const [utr, setUtr] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = Number(amountText.replace(/[^0-9]/g, ""));
  const amountValid = isValidDepositAmount(amount, balance);

  async function copyUpiId() {
    if (!companyUpiId) return;
    await Clipboard.setStringAsync(companyUpiId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function openUpiApp() {
    if (!companyUpiId) return;
    void Linking.openURL(buildUpiDepositIntentUrl({ companyUpiId, amount })).catch(() => undefined);
  }

  async function submit() {
    if (!isValidUtr(utr)) return;
    setBusy(true);
    setError(null);
    try {
      const result = await createDeposit({ amount, utr });
      onDone(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("duty.genericError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.panel}>
      {step === "amount" ? (
        <>
          <Text variant="cardTitle">{t("cash.deposit.amountTitle")}</Text>
          <Field
            label={t("cash.deposit.amountLabel")}
            help={t("cash.deposit.amountHelp")}
            value={amountText}
            onChangeText={(text) => setAmountText(text.replace(/[^0-9]/g, ""))}
            keyboardType="number-pad"
          />
          <View style={styles.row}>
            <Button variant="secondary" onPress={onCancel} style={styles.flex}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" disabled={!amountValid} onPress={() => setStep("pay")} style={styles.flex}>
              {t("common.continue")}
            </Button>
          </View>
        </>
      ) : null}

      {step === "pay" ? (
        <>
          <Text variant="cardTitle">{t("cash.deposit.payTitle")}</Text>
          {companyUpiId ? (
            <>
              <Text variant="body" color="muted">
                {t("cash.deposit.payBody")}
              </Text>
              <View style={styles.upiRow}>
                <Text variant="body" style={styles.flex}>
                  {companyUpiId}
                </Text>
                <Button variant="secondary" onPress={() => void copyUpiId()}>
                  {copied ? t("cash.deposit.copied") : t("cash.deposit.copy")}
                </Button>
              </View>
              <Button variant="primary" onPress={openUpiApp}>
                {t("cash.deposit.openUpiApp")}
              </Button>
            </>
          ) : (
            <Notice tone="info">{t("cash.deposit.noUpiId")}</Notice>
          )}
          <View style={styles.row}>
            <Button variant="secondary" onPress={() => setStep("amount")} style={styles.flex}>
              {t("common.back")}
            </Button>
            <Button variant="primary" onPress={() => setStep("utr")} style={styles.flex}>
              {t("cash.deposit.havePaid")}
            </Button>
          </View>
        </>
      ) : null}

      {step === "utr" ? (
        <>
          <Text variant="cardTitle">{t("cash.deposit.utrTitle")}</Text>
          <Text variant="body" color="muted">
            {t("cash.deposit.utrBody")}
          </Text>
          <Field
            label={t("cash.deposit.utrLabel")}
            help={t("cash.deposit.utrHelp")}
            example="123456789012"
            value={utr}
            onChangeText={(text) => setUtr(sanitizeUtrInput(text))}
            keyboardType="number-pad"
            maxLength={12}
          />
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <View style={styles.row}>
            <Button variant="secondary" onPress={() => setStep("pay")} style={styles.flex} disabled={busy}>
              {t("common.back")}
            </Button>
            <Button
              variant="primary"
              disabled={!isValidUtr(utr)}
              busy={busy}
              onPress={() => void submit()}
              style={styles.flex}
            >
              {t("cash.deposit.submit")}
            </Button>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: space.s3,
    padding: space.s4,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: "row", gap: space.s3 },
  flex: { flex: 1 },
  upiRow: { flexDirection: "row", alignItems: "center", gap: space.s3 },
});
