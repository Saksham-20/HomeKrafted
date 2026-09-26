/**
 * Home (docs/RIDER-APP.md R5b): duty toggle, today's placeholders, cash
 * card, zone, an active-job card, and the offer modal. `RiderMe`
 * (`useRiderMe`, R5a) carries `cash`/`homeZoneId`/`isOnline`/
 * `deliveredCount` already; `useDuty`, `useCurrentOffer` and
 * `getActiveJob` are this milestone's additions.
 *
 * R4 adds four things, all of them "the app must not believe a stale
 * `RiderMe`":
 *  - **SOS while online** — the same `SosButton` the job screen pins, here
 *    for a rider who is online and waiting (`POST /rider/sos` takes no job).
 *  - **A pending deletion request** disables Go online up front, says why,
 *    and links to Your data where it is cancelled. The server refuses too
 *    (a 409 on `POST /rider/duty` and on accepting an offer, with its own
 *    sentence, shown verbatim) — so a refusal here also re-reads the rider,
 *    because the request may have been filed from another phone.
 *  - **Quiet re-reads** of `GET /rider/me` on foreground and every minute
 *    (`useKeepRiderMeFresh`), so a rider deactivated while the app is open
 *    reaches the closed-account screen without waiting for their token to
 *    expire. The duty state follows them too: `useDuty(isOnDuty(me))` takes
 *    the server's answer whenever it changes — on duty means online AND still
 *    approved AND no deletion request, the server's own rule for keeping a
 *    position — so a rider the server forced offline (suspended, or a deletion
 *    request filed from another phone) sees "You're offline" and loses SOS and
 *    offer polling, and the location service is stopped — not left running
 *    under a stale "You're online". A read that still says `isOnline` but no
 *    longer says approved, or carries a deletion request, stops it too; and a
 *    screen that opens on an off-duty answer stops a service the OS kept
 *    alive. A read that FAILS is not an answer and stops nothing.
 *  - **A closed account** never renders this screen's controls: it hands
 *    back to the status screen and stops the location service, which a
 *    deactivation on the server does not stop on the phone.
 *
 * Going online is where two permission questions are handled, in this order and
 * never in this file's own words: a missing location permission sends the rider to
 * the disclosure (`needs_disclosure` → `/disclosure`, whose Continue is the only thing that
 * asks — `useDuty` reads permissions and never requests them), and the first SUCCESSFUL
 * go-online asks for notifications once (`askForNotificationsOnce`, fire-and-forget).
 */
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Redirect, router, useFocusEffect } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { isAccountClosed } from "@/account/closed";
import { useT } from "@/i18n";
import { useRiderMe } from "@/onboarding/useRiderMe";
import { isOnDuty } from "@/duty/onDuty";
import { useDuty } from "@/duty/useDuty";
import { useCurrentOffer } from "@/offers/useOfferPolling";
import { acceptOffer, declineOffer } from "@/api/offers";
import { getActiveJob } from "@/api/jobs";
import { ACTIVE_JOB_QUERY_KEY } from "@/jobs/queryKey";
import { getZones } from "@/api/rider";
import { ApiError } from "@/api/http";
import { formatCurrency } from "@/format";
import { flushQueue } from "@/location/queueStore";
import { stopBackgroundLocation } from "@/location/service";
import { useKeepRiderMeFresh } from "@/onboarding/useKeepRiderMeFresh";
import { askForNotificationsOnce } from "@/push/askOnce";
import { Button, MIN_TAP } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { OfferModal } from "@/components/OfferModal";
import { Screen } from "@/components/Screen";
import { SosButton } from "@/components/SosButton";
import { Text } from "@/components/Text";
import { colors, radius, space } from "@/theme";
import type { RiderMe } from "@/api/types";

export default function HomeScreen() {
  const { data: me, loading, error, reload, refresh } = useRiderMe();
  // Foreground and every minute: a deactivation lands on the server first.
  useKeepRiderMeFresh(refresh);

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

  // A closed account never reaches the go-online control (R4). The gate
  // routes a cold start; this covers a rider whose account was closed
  // while the app was already open on this tab.
  if (isAccountClosed(me)) return <ClosedAccountRedirect />;

  return <HomeContent me={me} onMeStale={refresh} />;
}

/**
 * The closed-account hand-off. Closing an account does not reach the phone:
 * the foreground service that keeps sending this rider's position (with its
 * persistent "You're online" notification) goes on until something stops
 * it, and a rider whose engagement has ended must not still be tracked. So
 * the location service is stopped here, once, on the way to the status
 * screen — the same thing Your data does after a deletion request.
 */
function ClosedAccountRedirect() {
  useEffect(() => {
    void stopBackgroundLocation().catch(() => undefined);
  }, []);
  return <Redirect href="/(onboarding)/status" />;
}

/**
 * Space to leave above the first card while the SOS button is pinned
 * top-right (`SosButton`: `top: space.s4`, one tap target tall). The screen
 * already pads its content by `space.s5`, so this is what makes the first
 * card start a `space.s2` gap below the button instead of under it.
 */
const SOS_CLEARANCE = space.s4 + MIN_TAP + space.s2 - space.s5;

function HomeContent({ me, onMeStale }: { me: RiderMe; onMeStale: () => void }) {
  const { t } = useT();
  // `isOnDuty(me)` is the server's answer (online, approved, no deletion
  // request) and `useDuty` follows it when it CHANGES. That is why a duty
  // change of the rider's own asks for a fresh read (`onMeStale`, below): `me`
  // still says what it said before they pressed the button, and a later
  // "offline" forced by the server would arrive as offline-after-offline — no
  // change, nothing followed.
  const duty = useDuty(isOnDuty(me));
  const [dutyError, setDutyError] = useState<string | null>(null);

  const activeJobQuery = useQuery({
    queryKey: ACTIVE_JOB_QUERY_KEY,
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
    if (outcome.ok) {
      onMeStale();
      // The notification question, asked once ever and only while it is still open. Not awaited
      // and never allowed to throw: going online is done and does not depend on the answer.
      try {
        void askForNotificationsOnce().catch(() => undefined);
      } catch {
        // Not even a synchronous failure may reach the rider (`test/home.spec.tsx`).
      }
      return;
    }
    if (outcome.reason === "needs_disclosure") {
      router.push("/disclosure");
      return;
    }
    // The server's sentence, verbatim. A 409 also says what Home showed was
    // stale (a deletion request filed from another phone, an account no
    // longer approved): read the rider again so the state matches it.
    if (outcome.reason === "server" && outcome.status === 409) onMeStale();
    setDutyError(outcome.message);
  }

  async function onGoOfflinePress() {
    setDutyError(null);
    const outcome = await duty.goOffline();
    if (outcome.ok) onMeStale();
    else setDutyError(outcome.message);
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
      // "You have asked us to close your account…" is a 409 too: the rider
      // is holding an offer the request should have withdrawn.
      if (err instanceof ApiError && err.status === 409) onMeStale();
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

  // A pending deletion request forced the rider offline (R4); until it is
  // cancelled the app does not offer to go back on duty, and says why.
  const deletionPending = Boolean(me.deletionRequestedAt) && !duty.isOnline;

  const cashProgress = me.cash.limit > 0 ? Math.min(1, me.cash.balance / me.cash.limit) : 0;

  // SOS is there whenever the rider is online — waiting or holding a job.
  const showSos = duty.isOnline;

  return (
    <View style={styles.root}>
      <Screen>
        <View style={[styles.wrap, showSos ? styles.wrapBelowSos : null]}>
          {deletionPending ? (
            <View style={styles.deletionNotice}>
              <Notice tone="info">{t("data.homeNotice")}</Notice>
              <Button variant="secondary" onPress={() => router.push("/account/data")}>
                {t("data.homeOpenData")}
              </Button>
            </View>
          ) : null}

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
                disabled={deletionPending}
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

      {showSos ? <SosButton jobId={activeJob?.id} /> : null}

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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  deletionNotice: { gap: space.s3 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, padding: space.s5 },
  wrap: { gap: space.s4, paddingTop: space.s5 },
  wrapBelowSos: { paddingTop: SOS_CLEARANCE },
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
