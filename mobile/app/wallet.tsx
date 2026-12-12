/**
 * The wallet — the balance, adding money, and the ledger.
 *
 * **Nothing on this screen credits anything, and it never says money
 * arrived until it has seen it.** The web's top-up resolves the moment
 * Razorpay's SDK reports success and then shows "Added ₹500 to your
 * wallet" — but the credit is applied by the `payment.captured`
 * **webhook**, which may not have landed. That is a claim the client
 * cannot make. Here the balance is read back (`confirmTopup`) and the
 * screen says one of two true things: it went up, or we are still
 * confirming.
 *
 * **The bonus is stated before paying and never after.** `topupBonus` is
 * the server's own rule, mirrored for the sentence under the amount
 * picker; the figure a wallet actually holds comes from `GET /wallet`.
 * Adding the two client-side is how a screen reports money nobody
 * credited.
 *
 * **"There is more" is the server's answer.** The ledger is cursor-paged
 * and `nextCursor: null` marks the last page — a client cannot tell a
 * full page from a final one, so nothing here counts rows to decide.
 *
 * **A failed read is a Notice with Try again, never the empty state.** A
 * zero balance is a real state and reads as zero; a ledger we could not
 * load must not read as a ledger with nothing in it.
 */
import { useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { apiErrorMessage } from "@shared/api/errors";
import { createRazorpayOrder } from "@shared/api/wallet";
import { formatCurrency, formatDate } from "@shared/format";
import {
  TOPUP_BONUS_THRESHOLD,
  TOPUP_OPTIONS,
  parseTopupAmount,
  topupBonus,
} from "@shared/wallet/topup";
import type { WalletTransaction } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Chip, ChipGroup } from "@/components/Chip";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { PaymentsUnavailableError, openRazorpay } from "@/payments/razorpay";
import { reportError } from "@/platform/reporter";
import { usePaymentsConfig, useTransactions, useWalletBalance } from "@/query/account";
import { confirmTopup } from "@/wallet/confirm-topup";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

type Outcome = { tone: "success" | "info" | "danger"; text: string };

export default function WalletScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user } = useAuth();
  const wallet = useWalletBalance(Boolean(user));
  const ledger = useTransactions(Boolean(user));
  const payments = usePaymentsConfig();

  const [picked, setPicked] = useState<number>(TOPUP_OPTIONS[0]);
  const [custom, setCustom] = useState("");
  const [amountError, setAmountError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const balance = wallet.data?.balance ?? 0;
  // `false` only once the server has said so — still loading must not read
  // as "adding money is off" and hide the control mid-render.
  const cardsOff = payments.data?.cardPaymentsEnabled === false;

  // A typed amount wins over a tile, and an unreadable one is neither.
  const typed = custom.trim() ? parseTopupAmount(custom) : undefined;
  const amount = custom.trim() ? typed : picked;
  const bonus = amount ? topupBonus(amount) : 0;

  async function addMoney() {
    if (busy) return;
    if (custom.trim() && typed === undefined) {
      setAmountError("Enter a whole number of rupees, or pick an amount above.");
      return;
    }
    if (!amount || amount <= 0) return;

    setAmountError(null);
    setOutcome(null);
    setBusy(true);
    // Read before the sheet opens: what we compare against afterwards.
    const before = balance;

    try {
      const order = await createRazorpayOrder({ purpose: "topup", amount });
      const result = await openRazorpay(order, `Add ${formatCurrency(amount)} to your wallet`);
      if (!result.completed) {
        reportError(new Error(result.reason), { where: "wallet.topup" });
        // Not "you cancelled": the sheet closes the same way for a
        // dismissal, a declined card and a timeout.
        setOutcome({ tone: "info", text: "The payment did not go through. Nothing was charged." });
        return;
      }

      const confirmation = await confirmTopup(before);
      await wallet.refetch();
      await ledger.refetch();
      setOutcome(
        confirmation.credited
          ? {
              tone: "success",
              text: `Your balance is now ${formatCurrency(confirmation.balance)}.`,
            }
          : {
              // The charge went through; the credit is the webhook's. This
              // is the honest sentence, and it is not an error.
              tone: "info",
              text: "Payment received — we are still confirming it with the bank. Your balance will update shortly.",
            },
      );
      setCustom("");
    } catch (cause) {
      if (cause instanceof PaymentsUnavailableError) {
        reportError(cause, { where: "wallet.payments" });
        setOutcome({
          tone: "danger",
          text: "Adding money is not set up on this deployment yet. Nothing was charged.",
        });
      } else {
        setOutcome({
          tone: "danger",
          text: apiErrorMessage(cause, "We could not start that payment. Nothing was charged."),
        });
      }
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <View style={styles.screen}>
        <EmptyState
          title="Sign in to see your wallet"
          body="Your balance and every transaction live with your account."
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
      </View>
    );
  }

  if (wallet.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="wallet" own="your wallet">
          <SkeletonBlock height={120} />
          <SkeletonBlock height={160} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  if (wallet.isError) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void wallet.refetch()}>
          {"We could not load your wallet. That is on us, not your connection."}
        </Notice>
      </View>
    );
  }

  const rows = ledger.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}
      data={rows}
      keyExtractor={(row) => row.id}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text variant="h1">Your wallet</Text>

          <Card style={styles.balanceCard}>
            <Eyebrow>Balance</Eyebrow>
            <Text variant="h1" color="onPine">
              {formatCurrency(balance)}
            </Text>
            {/* The server still returns `pendingCashback` and `lifetimeSaved`
                (an older build reads them) and neither is shown here: order
                cashback was removed 2026-09-19, so both are cashback-only
                figures that no longer grow. */}
          </Card>

          <Card style={styles.section}>
            <Eyebrow>Add money</Eyebrow>
            {cardsOff ? (
              <Notice tone="info">
                {"Adding money is not available yet — online payments are still being set up."}
              </Notice>
            ) : (
              <>
                <ChipGroup label="Amount">
                  {TOPUP_OPTIONS.map((option) => (
                    <Chip
                      key={option}
                      selected={!custom.trim() && option === picked}
                      onPress={() => {
                        setPicked(option);
                        setCustom("");
                        setAmountError(null);
                      }}
                    >
                      {formatCurrency(option)}
                    </Chip>
                  ))}
                </ChipGroup>
                <Field
                  label="Or another amount"
                  value={custom}
                  onChangeText={(text) => {
                    setCustom(text);
                    setAmountError(null);
                  }}
                  keyboardType="number-pad"
                  example="1500"
                  error={amountError}
                />
                <Text variant="small" color="muted">
                  {/* Stated before paying, and never repeated as a
                      balance afterwards — the server applies it at
                      capture and `GET /wallet` is what reports it. */}
                  {bonus > 0
                    ? `${formatCurrency(amount ?? 0)} adds ${formatCurrency(bonus)} extra.`
                    : `Top-ups above ${formatCurrency(TOPUP_BONUS_THRESHOLD)} earn 3% extra.`}
                </Text>
                <Button
                  variant="primary"
                  onPress={() => void addMoney()}
                  busy={busy}
                  disabled={!amount}
                >
                  {amount ? `Add ${formatCurrency(amount)}` : "Add money"}
                </Button>
              </>
            )}
            {outcome ? <Notice tone={outcome.tone}>{outcome.text}</Notice> : null}
          </Card>

          <Eyebrow>History</Eyebrow>
          {ledger.isError ? (
            <Notice tone="danger" onRetry={() => void ledger.refetch()}>
              {"We could not load your transactions. The balance above is still correct."}
            </Notice>
          ) : null}
        </View>
      }
      renderItem={({ item }) => <TransactionRow txn={item} />}
      ListEmptyComponent={
        ledger.isPending || ledger.isError ? null : (
          <EmptyState
            title="Nothing here yet"
            body="Refunds and any money you add will show up here."
          />
        )
      }
      ListFooterComponent={
        ledger.hasNextPage ? (
          <Button
            variant="secondary"
            onPress={() => void ledger.fetchNextPage()}
            busy={ledger.isFetchingNextPage}
            style={styles.more}
          >
            Show older
          </Button>
        ) : null
      }
    />
  );
}

/**
 * One ledger row. `direction` carries the sign — `amount` is always
 * positive — and `balanceAfter` is the server's running total, never
 * arithmetic done here.
 */
function TransactionRow({ txn }: { txn: WalletTransaction }) {
  const credit = txn.direction === "credit";
  return (
    <Card style={styles.row}>
      <View style={styles.rowText}>
        <Text variant="cardTitle" numberOfLines={2}>
          {txn.title}
        </Text>
        <Text variant="small" color="muted">
          {formatDate(txn.createdAt)}
        </Text>
      </View>
      <View style={styles.rowAmount}>
        <Text variant="body" color={credit ? "success" : "terracotta"}>
          {`${credit ? "+" : "−"}${formatCurrency(txn.amount)}`}
        </Text>
        <Text variant="small" color="muted">
          {formatCurrency(txn.balanceAfter)}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s4, gap: space.s3, paddingBottom: space.s8 },
  header: { gap: space.s4, paddingBottom: space.s2 },
  balanceCard: { gap: space.s1, backgroundColor: colors.pine },
  section: { gap: space.s3 },
  row: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  rowText: { flexShrink: 1, flexGrow: 1, gap: 2 },
  rowAmount: { alignItems: "flex-end", gap: 2 },
  more: { marginTop: space.s3 },
  gap: { marginTop: space.s3 },
});
