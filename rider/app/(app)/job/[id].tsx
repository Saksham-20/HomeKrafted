/**
 * The job stepper (docs/RIDER-APP.md §2.3/R5b) — one screen, driven by
 * `job.status` through `src/jobs/steps.ts#primaryActionFor`, which is
 * ALWAYS exactly one primary action. "Navigate" and "Call" are utilities
 * beside it, never alternatives to it. No offline queue for transitions
 * (docs/RIDER-APP.md R5b): every action call shows the server/network
 * sentence and a retry on failure, never queues.
 *
 * `useKeepAwake()` runs for as long as this screen is mounted — exactly
 * "during a job," since the screen exists only while one is being worked.
 */
import { useEffect, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useKeepAwake } from "expo-keep-awake";

import { useT } from "@/i18n";
import { getActiveJob, arrivedPickup, arrivedDrop, confirmPickedUp, deliverJob, failJob } from "@/api/jobs";
import { ApiError } from "@/api/http";
import { getCurrentFix } from "@/location/service";
import { setCurrentJobId } from "@/location/currentJob";
import { hasProofTaken, clearProofState } from "@/jobs/proofState";
import { ACTIVE_JOB_QUERY_KEY } from "@/jobs/queryKey";
import { primaryActionFor } from "@/jobs/steps";
import { EMPTY_OTP, isCompleteOtp, joinOtp } from "@/jobs/otp";
import { formatCurrency } from "@/format";
import { Button } from "@/components/Button";
import { Checkbox } from "@/components/Checkbox";
import { Notice } from "@/components/Notice";
import { OtpInput } from "@/components/OtpInput";
import { ProofPhotoButton } from "@/components/ProofPhotoButton";
import { Screen } from "@/components/Screen";
import { SosButton } from "@/components/SosButton";
import { Text } from "@/components/Text";
import { colors, radius, space } from "@/theme";
import type { ActiveDeliveryJob } from "@/api/types";

const CANT_DELIVER_WAIT_MS = 10 * 60 * 1000;

/**
 * `POST /rider/jobs/:id/fail`'s `reason` — deliberately NOT run through
 * `t()`. It lands in `DeliveryJob.failureReason`, read by support/admin
 * staff regardless of which of the three languages the rider's own app
 * is displaying (`src/i18n`'s language is a per-rider UI preference, not
 * a translation service) — a Punjabi-language rider's reason must still
 * be legible to whoever picks up the ticket.
 */
const CUSTOMER_UNAVAILABLE_REASON = "Customer was called and did not answer within 10 minutes.";

export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useKeepAwake();

  const query = useQuery({ queryKey: ACTIVE_JOB_QUERY_KEY, queryFn: getActiveJob });

  if (query.isLoading) return null;

  if (query.error) {
    return (
      <View style={styles.center}>
        <Notice tone="danger" onRetry={() => void query.refetch()}>
          {query.error instanceof ApiError ? query.error.message : "We couldn't load this delivery."}
        </Notice>
      </View>
    );
  }

  const job = query.data;
  if (!job || (id && job.id !== id)) {
    return <NoActiveJob />;
  }

  return <JobStepper job={job} onRefetch={() => query.refetch()} />;
}

function NoActiveJob() {
  const { t } = useT();
  return (
    <View style={styles.center}>
      <Notice tone="info">{t("job.noActiveJob")}</Notice>
      <Button variant="secondary" onPress={() => router.replace("/(app)/(tabs)")} style={styles.gap}>
        {t("job.backHome")}
      </Button>
    </View>
  );
}

function JobStepper({ job, onRefetch }: { job: ActiveDeliveryJob; onRefetch: () => void }) {
  const { t } = useT();
  const queryClient = useQueryClient();

  const [pickupProof, setPickupProof] = useState(false);
  const [dropProof, setDropProof] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cantDeliver, setCantDeliver] = useState(false);
  const [terminal, setTerminal] = useState<"delivered" | "failed" | null>(null);

  useEffect(() => {
    void hasProofTaken(job.id, "pickup_rider").then(setPickupProof);
    void hasProofTaken(job.id, "drop").then(setDropProof);
  }, [job.id]);

  // Background location pings carry this job's id for as long as it's
  // being worked (`LocationPingDto.jobId`) — cleared the moment this
  // screen is left, whether by finishing the job or navigating away.
  useEffect(() => {
    void setCurrentJobId(job.id);
    return () => {
      void setCurrentJobId(null);
    };
  }, [job.id]);

  async function refetchJob() {
    await queryClient.invalidateQueries({ queryKey: ACTIVE_JOB_QUERY_KEY });
    onRefetch();
  }

  async function withBusy(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("duty.genericError"));
    } finally {
      setBusy(false);
    }
  }

  async function onArrivePickup() {
    await withBusy(async () => {
      const fix = await getCurrentFix();
      if (!fix) throw new ApiError(0, "NO_FIX", t("duty.noFix"));
      await arrivedPickup(job.id, fix);
      await refetchJob();
    });
  }

  async function onConfirmPickedUp() {
    await withBusy(async () => {
      await confirmPickedUp(job.id);
      await clearProofState(job.id, ["pickup_rider"]);
      await refetchJob();
    });
  }

  async function onArriveDrop() {
    await withBusy(async () => {
      const fix = await getCurrentFix();
      if (!fix) throw new ApiError(0, "NO_FIX", t("duty.noFix"));
      await arrivedDrop(job.id, fix);
      await refetchJob();
    });
  }

  if (terminal === "delivered") return <TerminalScreen title={t("job.deliveredTitle")} body={t("job.deliveredBody")} />;
  if (terminal === "failed") return <TerminalScreen title={t("job.failedTitle")} body={t("job.failedBody")} />;

  if (cantDeliver) {
    return (
      <CantDeliverPanel
        job={job}
        onCancel={() => setCantDeliver(false)}
        onFailed={() => setTerminal("failed")}
      />
    );
  }

  const primary = primaryActionFor(job.status, { hasPickupProof: pickupProof, hasDropProof: dropProof });
  const showCantDeliver = job.status === "picked_up" || job.status === "at_drop";

  return (
    <View style={styles.root}>
      <Screen
        footer={<PrimaryActionBar action={primary} busy={busy} onArrivePickup={onArrivePickup} onConfirmPickedUp={onConfirmPickedUp} onArriveDrop={onArriveDrop} />}
      >
        <View style={styles.wrap}>
          <Text variant="h2" accessibilityRole="header">
            {job.jobNumber}
          </Text>
          {job.pay !== undefined ? (
            <Text variant="body" color="muted">
              {t("job.payLabel")}: {formatCurrency(job.pay)}
            </Text>
          ) : null}

          {error ? <Notice tone="danger">{error}</Notice> : null}

          {job.pickup ? (
            <PickupCard pickup={job.pickup} />
          ) : job.drop ? (
            <DropCard drop={job.drop} codAmount={job.codAmount} />
          ) : null}

          {primary === "pickup_photo" ? (
            <ProofPhotoButton jobId={job.id} stage="pickup_rider" label={t("job.takePickupPhoto")} onDone={() => setPickupProof(true)} />
          ) : null}

          {primary === "drop_photo" ? (
            <ProofPhotoButton jobId={job.id} stage="drop" label={t("job.takeDropPhoto")} onDone={() => setDropProof(true)} />
          ) : null}

          {primary === "deliver" ? (
            <DeliverPanel
              job={job}
              busy={busy}
              onError={setError}
              onDelivered={() => {
                setTerminal("delivered");
              }}
            />
          ) : null}

          {showCantDeliver ? (
            <Button variant="ghost" onPress={() => setCantDeliver(true)}>
              {t("job.cantDeliver")}
            </Button>
          ) : null}
        </View>
      </Screen>
      <SosButton jobId={job.id} />
    </View>
  );
}

function PrimaryActionBar({
  action,
  busy,
  onArrivePickup,
  onConfirmPickedUp,
  onArriveDrop,
}: {
  action: ReturnType<typeof primaryActionFor>;
  busy: boolean;
  onArrivePickup: () => void;
  onConfirmPickedUp: () => void;
  onArriveDrop: () => void;
}) {
  const { t } = useT();
  // `pickup_photo`, `drop_photo` and `deliver` render their own primary
  // control inline (the camera tile / the OTP+confirm panel) — this bar
  // only covers the two plain "I have arrived" taps, so a footer button
  // never doubles up with the inline one above it.
  if (action === "arrive_pickup") {
    return (
      <Button variant="primary" busy={busy} onPress={onArrivePickup}>
        {t("job.arrivePickup")}
      </Button>
    );
  }
  if (action === "confirm_picked_up") {
    return (
      <Button variant="primary" busy={busy} onPress={onConfirmPickedUp}>
        {t("job.confirmPickedUp")}
      </Button>
    );
  }
  if (action === "arrive_drop") {
    return (
      <Button variant="primary" busy={busy} onPress={onArriveDrop}>
        {t("job.arriveDrop")}
      </Button>
    );
  }
  return null;
}

function PickupCard({ pickup }: { pickup: NonNullable<ActiveDeliveryJob["pickup"]> }) {
  const { t } = useT();
  return (
    <View style={styles.card}>
      <Text variant="cardTitle">{pickup.vendorName}</Text>
      {pickup.addressLine1 ? (
        <Text variant="body" color="muted">
          {[pickup.addressLine1, pickup.addressLine2, pickup.landmark].filter(Boolean).join(", ")}
        </Text>
      ) : null}
      <View style={styles.actionsRow}>
        <Button variant="secondary" onPress={() => void openNavigation(pickup.lat, pickup.lng)} style={styles.flex}>
          {t("common.navigate")}
        </Button>
        {pickup.phone ? (
          <Button variant="secondary" onPress={() => void Linking.openURL(`tel:${pickup.phone}`)} style={styles.flex}>
            {t("common.call")}
          </Button>
        ) : null}
      </View>
    </View>
  );
}

function DropCard({ drop, codAmount }: { drop: NonNullable<ActiveDeliveryJob["drop"]>; codAmount?: number }) {
  const { t } = useT();
  return (
    <View style={styles.card}>
      <Text variant="cardTitle">{drop.recipientFirstName}</Text>
      <Text variant="body" color="muted">
        {[drop.addressLine1, drop.addressLine2, drop.city].filter(Boolean).join(", ")}
      </Text>
      {drop.instructions ? (
        <Text variant="small" color="muted">
          {drop.instructions}
        </Text>
      ) : null}
      {codAmount !== undefined ? (
        <View style={styles.codBadge}>
          <Text variant="small" color="terracotta">
            {t("job.codToCollect")}: {formatCurrency(codAmount)}
          </Text>
        </View>
      ) : null}
      <View style={styles.actionsRow}>
        <Button variant="secondary" onPress={() => void openNavigation(drop.lat, drop.lng)} style={styles.flex}>
          {t("common.navigate")}
        </Button>
        <Button variant="secondary" onPress={() => void Linking.openURL(`tel:${drop.phone}`)} style={styles.flex}>
          {t("common.call")}
        </Button>
      </View>
    </View>
  );
}

function DeliverPanel({
  job,
  busy,
  onError,
  onDelivered,
}: {
  job: ActiveDeliveryJob;
  busy: boolean;
  onError: (message: string | null) => void;
  onDelivered: () => void;
}) {
  const { t } = useT();
  const [otp, setOtp] = useState<string[]>(EMPTY_OTP);
  const [cashCollected, setCashCollected] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const isCod = job.codAmount !== undefined;
  const canSubmit = isCompleteOtp(otp) && (!isCod || cashCollected) && !submitting && !busy;

  async function submit() {
    setSubmitting(true);
    onError(null);
    try {
      await deliverJob(job.id, { otp: joinOtp(otp), cashCollected });
      await clearProofState(job.id, ["drop"]);
      onDelivered();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : t("duty.genericError"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.card}>
      <OtpInput label={t("job.deliveryCode")} value={otp} onChange={setOtp} />
      <Text variant="small" color="muted">
        {t("job.deliveryCodeHelp")}
      </Text>
      {isCod ? (
        <Checkbox label={t("job.codConfirm")} value={cashCollected} onChange={setCashCollected} />
      ) : null}
      <Button variant="primary" disabled={!canSubmit} busy={submitting} onPress={() => void submit()}>
        {t("job.confirmDelivery")}
      </Button>
    </View>
  );
}

function CantDeliverPanel({
  job,
  onCancel,
  onFailed,
}: {
  job: ActiveDeliveryJob;
  onCancel: () => void;
  onFailed: () => void;
}) {
  const { t } = useT();
  const [callStartedAt, setCallStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [doorPhotoTaken, setDoorPhotoTaken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!callStartedAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [callStartedAt]);

  useEffect(() => {
    void hasProofTaken(job.id, "failed_attempt").then(setDoorPhotoTaken);
  }, [job.id]);

  function call() {
    if (!callStartedAt) setCallStartedAt(Date.now());
    if (job.drop?.phone) void Linking.openURL(`tel:${job.drop.phone}`);
  }

  const waitRemainingMs = callStartedAt ? Math.max(0, CANT_DELIVER_WAIT_MS - (now - callStartedAt)) : CANT_DELIVER_WAIT_MS;
  const waitOver = callStartedAt !== null && waitRemainingMs === 0;
  const minutes = Math.floor(waitRemainingMs / 60_000);
  const seconds = Math.floor((waitRemainingMs % 60_000) / 1000);

  async function markUnavailable() {
    setBusy(true);
    setError(null);
    try {
      // `FailJobDto`'s own comment: "sent to support on the delivery's
      // row, so it needs a real sentence" — never a terse reason code.
      await failJob(job.id, { reason: CUSTOMER_UNAVAILABLE_REASON });
      await clearProofState(job.id, ["failed_attempt"]);
      onFailed();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("duty.genericError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={styles.wrap}>
        <Text variant="h2" accessibilityRole="header">
          {t("job.cantDeliverTitle")}
        </Text>
        <Text variant="body" color="muted">
          {t("job.cantDeliverBody")}
        </Text>

        {error ? <Notice tone="danger">{error}</Notice> : null}

        <Button variant="secondary" onPress={call}>
          {t("job.callBuyer")}
        </Button>

        {callStartedAt ? (
          <View style={styles.card}>
            <Text variant="h3" maxScale={1}>
              {waitOver ? "0:00" : `${minutes}:${String(seconds).padStart(2, "0")}`}
            </Text>
            <Text variant="small" color="muted">
              {t("job.waitBeforeUnavailable")}
            </Text>
          </View>
        ) : null}

        {waitOver ? (
          <ProofPhotoButton jobId={job.id} stage="failed_attempt" label={t("job.doorPhoto")} onDone={() => setDoorPhotoTaken(true)} />
        ) : null}

        {waitOver && doorPhotoTaken ? (
          <Button variant="danger" busy={busy} onPress={() => void markUnavailable()}>
            {t("job.markUnavailable")}
          </Button>
        ) : null}

        <Button variant="ghost" onPress={onCancel} disabled={busy}>
          {t("job.cancelCantDeliver")}
        </Button>
      </View>
    </Screen>
  );
}

function TerminalScreen({ title, body }: { title: string; body: string }) {
  const { t } = useT();
  return (
    <View style={styles.center}>
      <Text variant="h2" accessibilityRole="header">
        {title}
      </Text>
      <Text variant="body" color="muted" style={styles.gap}>
        {body}
      </Text>
      <Button variant="primary" onPress={() => router.replace("/(app)/(tabs)")} style={styles.gap}>
        {t("job.backHome")}
      </Button>
    </View>
  );
}

/** `google.navigation:q=lat,lng`, falling back to a plain geo URL when the Maps intent itself isn't handled (no Google Maps installed). */
async function openNavigation(lat: number, lng: number): Promise<void> {
  const primary = `google.navigation:q=${lat},${lng}`;
  const fallback = `geo:${lat},${lng}?q=${lat},${lng}`;
  const canOpenPrimary = await Linking.canOpenURL(primary).catch(() => false);
  await Linking.openURL(canOpenPrimary ? primary : fallback);
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, padding: space.s5 },
  wrap: { gap: space.s4, paddingTop: space.s5 },
  gap: { marginTop: space.s3 },
  card: {
    gap: space.s3,
    padding: space.s4,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  actionsRow: { flexDirection: "row", gap: space.s3 },
  flex: { flex: 1 },
  codBadge: {
    alignSelf: "flex-start",
    paddingVertical: space.s1,
    paddingHorizontal: space.s3,
    borderRadius: 999,
    backgroundColor: "#f6e7e0",
  },
});
