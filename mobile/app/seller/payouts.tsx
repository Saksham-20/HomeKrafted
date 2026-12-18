/**
 * HomeKrafter Earnings & Settlements Ledger.
 *
 * Transparent financial overview showing accrued pending payouts, platform take rate,
 * GST on commission, and historical bank settlements with transfer reference IDs.
 */
import { makerCopy } from "@shared/sell/kind-copy";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";

import { formatCurrency, formatDate } from "@shared/format";
import type { PayoutStatus } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { ShieldCheck, Wallet } from "@/components/icons";
import { useMySeller, useSellerPayouts } from "@/query/seller";
import { colors, radius, space } from "@/theme";

export default function SellerPayoutsScreen() {
  const { user } = useAuth();
  const sellerQuery = useMySeller(Boolean(user));
  const seller = sellerQuery.data;

  const payoutsQuery = useSellerPayouts(seller?.id);
  const payouts = payoutsQuery.data ?? [];

  const pendingAmount = payouts
    .filter((p) => p.status === "pending")
    .reduce((sum, p) => sum + p.amount, 0);

  const totalPaid = payouts
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + p.amount, 0);

  const onRefresh = () => {
    void payoutsQuery.refetch();
  };

  if (sellerQuery.isPending || payoutsQuery.isPending) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <PageHeader eyebrow="Earnings" title="Payouts &amp; Settlements" lead="Loading your financial ledger..." />
        <SkeletonBlock height={100} />
        <SkeletonBlock height={140} />
      </ScrollView>
    );
  }

  if (sellerQuery.isError || payoutsQuery.isError || !seller) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Couldn't load payouts"
          body="There was an error fetching your earnings ledger."
          action={{ label: "Retry", onPress: onRefresh }}
        />
      </View>
    );
  }

  const commissionPct = seller.commission?.pct ?? 10;
  const commissionEnabled = seller.commission?.enabled ?? false;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={payoutsQuery.isRefetching} onRefresh={onRefresh} tintColor={colors.pine} />}
    >
      <PageHeader
        eyebrow="HomeKrafter Earnings"
        title="Payouts &amp; Settlements"
        lead={`Earnings from your ${makerCopy(seller?.specialties).products} settle to your verified bank account.`}
      />

      {/* Hero Financial Balance Card */}
      <Card style={styles.balanceCard}>
        <View style={styles.balanceHeader}>
          <Eyebrow color="pine">Pending Settlement</Eyebrow>
          <View style={styles.verifiedBadge}>
            <ShieldCheck size={14} color={colors.pine} strokeWidth={2} />
            <Text variant="small" color="pine">Direct Transfer</Text>
          </View>
        </View>
        <Text variant="h1" color="pine">
          {formatCurrency(pendingAmount)}
        </Text>
        <Text variant="small" color="muted">
          Settled directly via UPI or NEFT to your registered bank account.
        </Text>

        <View style={styles.totalRow}>
          <Text variant="small" color="muted">Total Settled to Date</Text>
          <Text variant="body" color="ink">{formatCurrency(totalPaid)}</Text>
        </View>
      </Card>

      {/* Commission Transparency Explanation (M37) */}
      <Notice tone="info">
        {`Platform fee: ${commissionPct}% ${
          commissionEnabled ? "take rate" : "(promotional 0% currently applied)"
        }. HomeKrafted deducts only the agreed platform fee and GST, passing the rest straight to you.`}
      </Notice>

      {/* Historical Payout Ledger */}
      <View style={styles.ledgerSection}>
        <Eyebrow>Settlement History</Eyebrow>

        {payouts.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Wallet size={32} color={colors.muted} strokeWidth={1.5} />
            <Text variant="cardTitle">No payouts yet</Text>
            <Text variant="small" color="muted">
              Completed orders will automatically generate scheduled settlement disbursements.
            </Text>
          </Card>
        ) : (
          payouts.map((payout) => (
            <Card key={payout.id} style={styles.payoutCard}>
              <View style={styles.payoutHeader}>
                <View style={styles.payoutMeta}>
                  <Text variant="cardTitle">{formatCurrency(payout.amount)}</Text>
                  <Text variant="small" color="muted">
                    {`Period: ${formatDate(payout.periodStart)} – ${formatDate(payout.periodEnd)}`}
                  </Text>
                </View>
                <View style={[styles.statusBadge, getPayoutStatusStyle(payout.status)]}>
                  <Text variant="small" color={getPayoutStatusColor(payout.status)}>
                    {formatPayoutStatus(payout.status)}
                  </Text>
                </View>
              </View>

              {payout.reference ? (
                <View style={styles.refRow}>
                  <Text variant="small" color="muted">Bank UTR / Reference:</Text>
                  <Text variant="small" color="ink">{payout.reference}</Text>
                </View>
              ) : null}

              {payout.grossAmount ? (
                <View style={styles.breakdownRow}>
                  <Text variant="small" color="muted">
                    {`Gross: ${formatCurrency(payout.grossAmount)} · Fee: ${formatCurrency(payout.commissionAmount ?? 0)}`}
                  </Text>
                </View>
              ) : null}
            </Card>
          ))
        )}
      </View>
    </ScrollView>
  );
}

function formatPayoutStatus(status: PayoutStatus): string {
  switch (status) {
    case "paid":
      return "Settled";
    case "pending":
      return "Processing";
    case "rejected":
      return "Declined";
    default:
      return status;
  }
}

function getPayoutStatusStyle(status: PayoutStatus) {
  switch (status) {
    case "paid":
      return { backgroundColor: colors.surface2, borderColor: colors.pine };
    case "pending":
      return { backgroundColor: colors.surface2, borderColor: colors.goldBorder };
    case "rejected":
      return { backgroundColor: colors.surface2, borderColor: colors.terracotta };
    default:
      return { backgroundColor: colors.surface2, borderColor: colors.border };
  }
}

function getPayoutStatusColor(status: PayoutStatus): "pine" | "muted" | "terracotta" | "ink" {
  switch (status) {
    case "paid":
      return "pine";
    case "pending":
      return "ink";
    case "rejected":
      return "terracotta";
    default:
      return "muted";
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s4, gap: space.s4, paddingBottom: space.s8 },
  centred: { flex: 1, justifyContent: "center", padding: space.s4, backgroundColor: colors.bg },
  balanceCard: {
    gap: space.s2,
    padding: space.s4,
    backgroundColor: colors.surface2,
    borderColor: colors.border,
  },
  balanceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  verifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.s2,
    marginTop: space.s2,
  },
  ledgerSection: { gap: space.s3 },
  emptyCard: {
    padding: space.s6,
    alignItems: "center",
    justifyContent: "center",
    gap: space.s2,
  },
  payoutCard: {
    gap: space.s2,
    padding: space.s3,
  },
  payoutHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  payoutMeta: { flex: 1, gap: 2 },
  statusBadge: {
    paddingHorizontal: space.s2,
    paddingVertical: 2,
    borderRadius: radius.rPill,
    borderWidth: 1,
  },
  refRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.s2,
  },
  breakdownRow: {
    paddingTop: 2,
  },
});

