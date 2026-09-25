/**
 * Balance-vs-limit bar, the blocked banner, the deposit flow, pending
 * deposits, the ledger and the settlement-mode toggle — docs/RIDER-APP.md
 * §2.4/R5c. `GET /rider/cash` is confirmed against
 * `server/src/rider/rider-cash.service.ts` (see the "R3 contract" block in
 * `@/api/types.ts` for the full reconciliation, including `settlementMode`
 * riding on THIS response rather than needing a second fetch).
 */
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { useT } from "@/i18n";
import { getCash, setSettlementMode } from "@/api/cash";
import { formatCurrency } from "@/format";
import { ApiError } from "@/api/http";
import { newTicketHref } from "@/support/categories";
import { BalanceBar } from "@/components/BalanceBar";
import { Button } from "@/components/Button";
import { ChoiceGroup, ChoiceRow } from "@/components/ChoiceRow";
import { DepositSheet } from "@/components/DepositSheet";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { colors, radius, space } from "@/theme";
import type { CashLedgerEntry, CashSettlementMode, PendingDeposit } from "@/api/types";

export default function CashScreen() {
  const { t } = useT();
  const query = useQuery({ queryKey: ["rider", "cash"], queryFn: () => getCash(1) });
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositNotice, setDepositNotice] = useState<string | null>(null);

  return (
    <Screen>
      <View style={styles.wrap}>
        <Text variant="h2" accessibilityRole="header">
          {t("cash.title")}
        </Text>

        {query.isError ? (
          <Notice tone="danger" onRetry={() => void query.refetch()}>
            {t("cash.loadError")}
          </Notice>
        ) : query.isPending ? (
          <ActivityIndicator color={colors.pine} />
        ) : (
          <>
            <View style={styles.card}>
              <Text variant="small" color="muted">
                {t("cash.balanceLabel")}
              </Text>
              <Text variant="h1" maxScale={1.2}>
                {formatCurrency(query.data.balance)}
              </Text>
              <BalanceBar balance={query.data.balance} limit={query.data.limit} blocked={query.data.codBlocked} />
              <Text variant="small" color="muted">
                {t("cash.limitLabel")}: {formatCurrency(query.data.limit)}
              </Text>
            </View>

            {query.data.codBlocked ? <Notice tone="danger">{t("cash.blockedBanner")}</Notice> : null}

            {depositNotice ? <Notice tone="success">{depositNotice}</Notice> : null}

            {depositOpen ? (
              <DepositSheet
                // What may still be sent: owed less deposits awaiting a check —
                // the server refuses anything more (`depositableAmount`).
                balance={Math.max(
                  0,
                  query.data.balance - query.data.pendingDeposits.reduce((sum, d) => sum + d.amount, 0),
                )}
                companyUpiId={query.data.companyUpiId}
                onCancel={() => setDepositOpen(false)}
                onDone={() => {
                  setDepositOpen(false);
                  setDepositNotice(t("cash.depositSuccess"));
                  void query.refetch();
                }}
              />
            ) : (
              <Button variant="primary" onPress={() => setDepositOpen(true)}>
                {t("cash.depositButton")}
              </Button>
            )}

            {query.data.pendingDeposits.length > 0 ? (
              <View style={styles.section}>
                <Text variant="cardTitle">{t("cash.pendingTitle")}</Text>
                {query.data.pendingDeposits.map((deposit) => (
                  <PendingDepositRow key={deposit.id} deposit={deposit} />
                ))}
              </View>
            ) : null}

            <SettlementModePicker mode={query.data.settlementMode} onSaved={() => void query.refetch()} />

            <View style={styles.section}>
              <Text variant="cardTitle">{t("cash.ledgerTitle")}</Text>
              {query.data.entries.items.length === 0 ? (
                <Text variant="body" color="muted">
                  {t("cash.ledgerEmpty")}
                </Text>
              ) : (
                query.data.entries.items.map((entry) => <LedgerRow key={entry.id} entry={entry} />)
              )}
            </View>

            {/* A deposit that did not show up, a balance that looks wrong: the ticket opens already filed under "Cash or a deposit" (R4). */}
            <Button variant="ghost" onPress={() => router.push(newTicketHref("cash"))}>
              {t("support.askAboutCash")}
            </Button>
          </>
        )}
      </View>
    </Screen>
  );
}

/**
 * Every row on `GET /rider/cash`'s `pendingDeposits` list is, by
 * construction, still `pending` (the service filters on that status
 * before mapping — see the "R3 contract" block in `@/api/types.ts`), so
 * there is nothing to switch on here; a verified or rejected deposit
 * stops being "pending" and drops out of this list, showing up instead as
 * a `deposit` (or nothing at all) in the ledger below.
 */
function PendingDepositRow({ deposit }: { deposit: PendingDeposit }) {
  const { t } = useT();
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text variant="body">{formatCurrency(deposit.amount)}</Text>
        <Text variant="small" color="muted">
          UTR {deposit.utr}
        </Text>
      </View>
      <Text variant="small" color="muted">
        {t("cash.depositStatus.pending")}
      </Text>
    </View>
  );
}

function LedgerRow({ entry }: { entry: CashLedgerEntry }) {
  const { t } = useT();
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text variant="body">{t(`cash.ledger.${entry.type}`)}</Text>
        <Text variant="small" color="muted">
          {new Date(entry.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
        </Text>
      </View>
      <Text variant="body" color={entry.amount < 0 ? "success" : "ink"}>
        {entry.amount < 0 ? "−" : "+"}
        {formatCurrency(Math.abs(entry.amount))}
      </Text>
    </View>
  );
}

function SettlementModePicker({ mode, onSaved }: { mode: CashSettlementMode; onSaved: () => void }) {
  const { t } = useT();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function choose(next: CashSettlementMode) {
    if (next === mode) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await setSettlementMode({ mode: next });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("duty.genericError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.section}>
      <Text variant="cardTitle">{t("cash.settlementTitle")}</Text>
      <ChoiceGroup label={t("cash.settlementTitle")}>
        <ChoiceRow
          title={t("cash.settlementDeduct")}
          hint={t("cash.settlementDeductBody")}
          selected={mode === "deduct_from_payout"}
          disabled={saving}
          onPress={() => void choose("deduct_from_payout")}
        />
        <ChoiceRow
          title={t("cash.settlementDeposit")}
          hint={t("cash.settlementDepositBody")}
          selected={mode === "deposit"}
          disabled={saving}
          onPress={() => void choose("deposit")}
        />
      </ChoiceGroup>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {saved && !saving ? (
        <Text variant="small" color="success">
          {t("cash.settlementSaved")}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4, paddingTop: space.s6 },
  card: {
    gap: space.s2,
    padding: space.s5,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  section: { gap: space.s3 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: space.s2,
    padding: space.s3,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rowText: { gap: 2, flexShrink: 1 },
});
