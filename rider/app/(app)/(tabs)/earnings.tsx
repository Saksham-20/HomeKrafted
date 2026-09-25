/**
 * Today/week earnings, per-job pay breakdown, payout history with a
 * reference — docs/RIDER-APP.md R5c. `GET /rider/earnings?from&to` is
 * confirmed against `server/src/rider/rider-cash.service.ts` (see the "R3
 * contract" block in `@/api/types.ts`); fetched once for the current
 * Mon-Sun week and grouped client-side into "today" vs "week" by
 * `@/earnings/grouping.ts`, so switching the segmented control never
 * re-fetches.
 */
import { useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { useT } from "@/i18n";
import { getEarnings } from "@/api/earnings";
import { currentWeekRange, groupEarnings } from "@/earnings/grouping";
import { formatCurrency } from "@/format";
import { newTicketHref } from "@/support/categories";
import { Button } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { Segmented } from "@/components/Segmented";
import { Text } from "@/components/Text";
import { colors, radius, space } from "@/theme";
import type { EarningsJobRow, EarningsSummary, PayoutRow } from "@/api/types";

type Period = "today" | "week";

export default function EarningsScreen() {
  const { t } = useT();
  const [period, setPeriod] = useState<Period>("today");
  // Captured once per mount rather than re-read every render — the week
  // range this screen fetches over shouldn't shift under the rider's
  // thumb while they're looking at it.
  const now = useMemo(() => new Date(), []);
  const range = useMemo(() => currentWeekRange(now), [now]);

  const query = useQuery({
    queryKey: ["rider", "earnings", range.from, range.to],
    queryFn: () => getEarnings(range.from, range.to),
  });

  return (
    <Screen>
      <View style={styles.wrap}>
        <Text variant="h2" accessibilityRole="header">
          {t("earnings.title")}
        </Text>

        {query.isError ? (
          <Notice tone="danger" onRetry={() => void query.refetch()}>
            {t("earnings.loadError")}
          </Notice>
        ) : query.isPending ? (
          <ActivityIndicator color={colors.pine} />
        ) : (
          <EarningsBody summary={query.data} period={period} onPeriodChange={setPeriod} now={now} />
        )}
      </View>
    </Screen>
  );
}

function EarningsBody({
  summary,
  period,
  onPeriodChange,
  now,
}: {
  summary: EarningsSummary | null;
  period: Period;
  onPeriodChange: (period: Period) => void;
  now: Date;
}) {
  const { t } = useT();
  const group = groupEarnings(summary?.jobs ?? [], now);
  const jobs = period === "today" ? group.today : group.week;
  const total = period === "today" ? group.todayTotal : group.weekTotal;

  return (
    <>
      <Segmented
        label={t("earnings.title")}
        value={period}
        onChange={onPeriodChange}
        options={[
          { value: "today", label: t("earnings.today") },
          { value: "week", label: t("earnings.week") },
        ]}
      />

      <View style={styles.totalCard}>
        <Text variant="small" color="muted">
          {t("earnings.totalLabel")}
        </Text>
        <Text variant="h1" maxScale={1.2}>
          {formatCurrency(total)}
        </Text>
        <Text variant="small" color="muted">
          {jobs.length} {t("earnings.deliveriesCount")}
        </Text>
      </View>

      {jobs.length === 0 ? (
        <Text variant="body" color="muted">
          {period === "today" ? t("earnings.noJobsToday") : t("earnings.noJobsWeek")}
        </Text>
      ) : (
        <View style={styles.list}>
          {jobs.map((job) => (
            <EarningsJobCard key={job.jobNumber} job={job} />
          ))}
        </View>
      )}

      <Text variant="cardTitle">{t("earnings.payoutsTitle")}</Text>
      {!summary?.payouts.length ? (
        <Text variant="body" color="muted">
          {t("earnings.noPayouts")}
        </Text>
      ) : (
        <View style={styles.list}>
          {summary.payouts.map((payout) => (
            <PayoutCard key={payout.id} payout={payout} />
          ))}
        </View>
      )}

      {/* A payout that looks short or late: the ticket opens already filed under "Payout or earnings" (R4). */}
      <Button variant="ghost" onPress={() => router.push(newTicketHref("earnings"))}>
        {t("support.askAboutPayout")}
      </Button>
    </>
  );
}

function EarningsJobCard({ job }: { job: EarningsJobRow }) {
  const { t } = useT();
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.flexShrink}>
          <Text variant="body">{job.jobNumber}</Text>
          <Text variant="small" color="muted" numberOfLines={1}>
            {job.pickupArea} → {job.dropArea}
          </Text>
        </View>
        <Text variant="cardTitle">{formatCurrency(job.totalPay)}</Text>
      </View>
      <View style={styles.breakdownRow}>
        <Text variant="small" color="muted">
          {t("earnings.breakdownBase")} {formatCurrency(job.basePay)}
        </Text>
        <Text variant="small" color="muted">
          {t("earnings.breakdownDistance")} {formatCurrency(job.distancePay)}
        </Text>
        {job.waitPay > 0 ? (
          <Text variant="small" color="muted">
            {t("earnings.breakdownWait")} {formatCurrency(job.waitPay)}
          </Text>
        ) : null}
        {job.incentivePay > 0 ? (
          <Text variant="small" color="success">
            {t("earnings.breakdownIncentive")} {formatCurrency(job.incentivePay)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function PayoutCard({ payout }: { payout: PayoutRow }) {
  const { t } = useT();
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text variant="body">
          {t("earnings.payoutPeriod")} {new Date(payout.periodStart).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
        </Text>
        <Text variant="small" color={payout.status === "paid" ? "success" : payout.status === "rejected" ? "terracotta" : "muted"}>
          {t(`earnings.payoutStatus.${payout.status}`)}
        </Text>
      </View>
      <View style={styles.cardHeader}>
        <Text variant="small" color="muted">
          {t("earnings.payoutNet")}
        </Text>
        <Text variant="cardTitle">{formatCurrency(payout.net)}</Text>
      </View>
      {payout.reference ? (
        <Text variant="small" color="muted">
          {t("earnings.payoutReference")}: {payout.reference}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4, paddingTop: space.s6 },
  totalCard: {
    gap: space.s1,
    padding: space.s5,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  list: { gap: space.s3 },
  card: {
    gap: space.s2,
    padding: space.s4,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.s2 },
  flexShrink: { flexShrink: 1 },
  breakdownRow: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
});
