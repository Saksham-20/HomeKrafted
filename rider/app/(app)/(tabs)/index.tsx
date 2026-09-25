/**
 * Home (docs/RIDER-APP.md R5b): duty toggle, today's placeholders, cash
 * card, zone, an active-job card, and the offer modal. `RiderMe`
 * (`useRiderMe`, R5a) carries `cash`/`homeZoneId`/`isOnline`/
 * `deliveredCount` already; `useDuty`, `useCurrentOffer` and
 * `getActiveJob` are this milestone's additions.
 */
import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { useT } from "@/i18n";
import { useRiderMe } from "@/onboarding/useRiderMe";
import { useDuty } from "@/duty/useDuty";
import { useCurrentOffer } from "@/offers/useOfferPolling";
import { acceptOffer, declineOffer } from "@/api/offers";
import { getActiveJob } from "@/api/jobs";
import { getZones } from "@/api/rider";
import { ApiError } from "@/api/http";
import { formatCurrency } from "@/format";
import { flushQueue } from "@/location/queueStore";
import { Button } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { OfferModal } from "@/components/OfferModal";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { colors, radius, space } from "@/theme";
import type { RiderMe } from "@/api/types";

export default function HomeScreen() {
  const { data: me, loading, error, reload } = useRiderMe();

  if (error) {
    return (
      <View style={styles.center}>
        <Notice tone="danger" onRetry={reload}>
          {error}
        </Notice>
      </View>
    );
  }

  if (loading || !me) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.pine} size="large" />
      </View>
    );
  }

  return <HomeContent me={me} />;
}

function HomeContent({ me }: { me: RiderMe }) {
  const { t } = useT();
  const duty = useDuty(me.isOnline);
  const [dutyError, setDutyError] = useState<string | null>(null);

  const activeJobQuery = useQuery({
    queryKey: ["rider", "jobs", "active"],
    queryFn: getActiveJob,
    refetchInterval: 15_000,
  });
  const activeJob = activeJobQuery.data ?? null;

  const zonesQuery = useQuery({ queryKey: ["rider", "zones"], queryFn: getZones, staleTime: 5 * 60_000 });
  const zoneName = zonesQuery.data?.find((z) => z.id === me.homeZoneId)?.name;

  const offerEnabled = duty.isOnline && !activeJob;
  const offerQuery = useCurrentOffer(offerEnabled);
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);

  // A backlog from a previous shift (the phone was off, a tunnel) gets one
  // more chance to drain whenever a rider returns to this screen — not
  // only from the background task's own timer.
  useFocusEffect(
    useCallback(() => {
      void flushQueue();
    }, []),
  );

  async function onGoOnlinePress() {
    setDutyError(null);
    const outcome = await duty.goOnline();
    if (outcome.ok) return;
    if (outcome.reason === "needs_disclosure") {
      router.push("/disclosure");
      return;
    }
    setDutyError(outcome.message);
  }

  async function onGoOfflinePress() {
    setDutyError(null);
    const outcome = await duty.goOffline();
    if (!outcome.ok) setDutyError(outcome.message);
  }

  async function onAcceptOffer() {
    if (!offerQuery.data) return;
    setOfferBusy(true);
    setOfferError(null);
    try {
      const job = await acceptOffer(offerQuery.data.id);
      await activeJobQuery.refetch();
      router.push(`/job/${job.id}`);
    } catch (err) {
      // The offer may have just expired or gone to another rider — the
      // server's own sentence says which; the next 5s poll clears the
      // modal either way once `/offers/current` stops returning it.
      setOfferError(err instanceof ApiError ? err.message : t("duty.genericError"));
    } finally {
      setOfferBusy(false);
    }
  }

  async function onDeclineOffer() {
    if (!offerQuery.data) return;
    setOfferBusy(true);
    try {
      await declineOffer(offerQuery.data.id);
    } catch {
      // A decline that fails to reach the server just leaves the offer
      // live — the rider can decline again, or let the 45s timeout do it.
    } finally {
      setOfferBusy(false);
      void offerQuery.refetch();
    }
  }

  const cashProgress = me.cash.limit > 0 ? Math.min(1, me.cash.balance / me.cash.limit) : 0;

  return (
    <>
      <Screen>
        <View style={styles.wrap}>
          <View style={styles.card}>
            <View style={styles.row}>
              <View>
                <Text variant="h3">{duty.isOnline ? t("home.onlineStatus") : t("home.offlineStatus")}</Text>
                {duty.isOnline ? (
                  <Text variant="small" color="muted">
                    {t("home.onlineHint")}
                  </Text>
                ) : null}
              </View>
              <Button
                variant={duty.isOnline ? "secondary" : "primary"}
                busy={duty.busy}
                onPress={() => void (duty.isOnline ? onGoOfflinePress() : onGoOnlinePress())}
              >
                {duty.isOnline ? t("home.goOffline") : t("home.goOnline")}
              </Button>
            </View>
            {dutyError ? <Notice tone="danger">{dutyError}</Notice> : null}
          </View>

          {activeJob ? (
            <View style={styles.card}>
              <Text variant="cardTitle">{t("home.activeJobTitle")}</Text>
              <Button variant="primary" onPress={() => router.push(`/job/${activeJob.id}`)}>
                {t("home.activeJobContinue")}
              </Button>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text variant="cardTitle">{t("home.todayTitle")}</Text>
            <View style={styles.statRow}>
              <View style={styles.stat}>
                <Text variant="h3" maxScale={1}>
                  —
                </Text>
                <Text variant="small" color="muted">
                  {t("home.todayDeliveries")}
                </Text>
              </View>
              <View style={styles.stat}>
                <Text variant="h3" maxScale={1}>
                  —
                </Text>
                <Text variant="small" color="muted">
                  {t("home.todayPay")}
                </Text>
              </View>
            </View>
            <Text variant="small" color="muted">
              {t("home.todayPlaceholder")}
            </Text>
            <Text variant="small" color="ink2">
              {t("home.allTimeDeliveries")}: {me.deliveredCount}
            </Text>
          </View>

          <View style={styles.card}>
            <Text variant="cardTitle">{t("home.cashTitle")}</Text>
            <Text variant="h3" maxScale={1.2}>
              {formatCurrency(me.cash.balance)}
            </Text>
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${Math.round(cashProgress * 100)}%` }]} />
            </View>
            <Text variant="small" color="muted">
              {formatCurrency(me.cash.limit)} {t("home.cashOfLimit")}
            </Text>
          </View>

          <View style={styles.card}>
            <Text variant="cardTitle">{t("home.zoneTitle")}</Text>
            <Text variant="body" color="muted">
              {zoneName ?? t("home.zoneNotSet")}
            </Text>
          </View>
        </View>
      </Screen>

      {offerQuery.data && !activeJob ? (
        <OfferModal
          key={offerQuery.data.id}
          offer={offerQuery.data}
          onAccept={() => void onAcceptOffer()}
          onDecline={() => void onDeclineOffer()}
          busy={offerBusy}
          error={offerError}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, padding: space.s5 },
  wrap: { gap: space.s4, paddingTop: space.s5 },
  card: {
    gap: space.s2,
    padding: space.s4,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", gap: space.s3 },
  statRow: { flexDirection: "row", gap: space.s3 },
  stat: { flex: 1, alignItems: "center", gap: 2, paddingVertical: space.s3 },
  bar: { height: 8, borderRadius: 999, backgroundColor: colors.border, overflow: "hidden" },
  barFill: { height: "100%", backgroundColor: colors.pine },
});
