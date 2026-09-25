/**
 * Your data (docs/RIDER-APP.md R4; the DPDP rights of access and erasure).
 *
 * **A copy.** `GET /rider/me/export` (throttled, 3 an hour) and the OS
 * share sheet. A 429 is said in a sentence, not retried.
 *
 * **Deleting the account is a request, not an act.** Filing it
 * (`POST /rider/me/deletion-request`) takes the rider offline and hands
 * the rest to an admin; nothing is erased by this screen. The server
 * refuses — 409, with the specific thing in the sentence: cash owed, a job
 * in flight, a payout or a deposit waiting — and that sentence is shown
 * verbatim, never paraphrased into "something went wrong". What the copy
 * says about retention is deliberately vague ("some records we are
 * required to keep will be retained"): how long is a legal decision that
 * has not been made, and the app must not state a number nobody chose.
 *
 * The confirmation is an inline two-step, not `Alert.alert` — same as SOS
 * and every destructive choice in the portal kit.
 *
 * **Asking and cancelling share one budget of six an hour** (a 429 from
 * either route): every ask that is not already standing pages the admins who
 * hold `riders`. A 429 is said in a plain sentence — nothing was changed —
 * never as the client's generic "Too many requests. Try again in about 60
 * minute(s)", which reads like the app broke.
 *
 * After a request is filed or cancelled the app stops the location
 * service (the server has forced the rider offline) and tells every
 * mounted `useRiderMe` to re-read, so Home stops saying "You're online".
 */
import { useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { cancelDeletion, DELETION_REASON_MAX, getMyExport, requestDeletion } from "@/api/dataRights";
import { ApiError } from "@/api/http";
import type { RiderDataExport, RiderMe } from "@/api/types";
import { shareExport } from "@/account/shareExport";
import { formatDate } from "@/format";
import { useT } from "@/i18n";
import { fill } from "@/i18n/format";
import { stopBackgroundLocation } from "@/location/service";
import { notifyRiderMeChanged } from "@/onboarding/meEvents";
import { useRiderMe } from "@/onboarding/useRiderMe";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { colors, radius, space } from "@/theme";

export default function YourDataScreen() {
  const { t } = useT();
  const me = useRiderMe();

  return (
    <Screen>
      <View style={styles.wrap}>
        <Text variant="h2" accessibilityRole="header">
          {t("data.title")}
        </Text>

        <CopySection />

        {me.data ? (
          <DeletionSection me={me.data} />
        ) : me.error ? (
          <Notice tone="danger" onRetry={me.reload} retryLabel={t("common.tryAgain")}>
            {t("data.loadError")}
          </Notice>
        ) : (
          <ActivityIndicator color={colors.pine} />
        )}
      </View>
    </Screen>
  );
}

type CopyState =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "shared" }
  | { kind: "dismissed" }
  | { kind: "error"; message: string };

function CopySection() {
  const { t } = useT();
  const [state, setState] = useState<CopyState>({ kind: "idle" });
  // A copy already fetched whose share sheet failed. The server throttles
  // the export to three an hour, and a failure on THIS phone is not the
  // server's to charge for: pressing again re-shares what we hold instead
  // of spending another request. Cleared the moment a share goes through
  // (or is dismissed), so the next press asks for a fresh copy.
  const unsharedExport = useRef<RiderDataExport | null>(null);

  async function onCopy() {
    setState({ kind: "busy" });
    let data = unsharedExport.current;
    if (!data) {
      try {
        data = await getMyExport();
      } catch (err) {
        setState({
          kind: "error",
          message: err instanceof ApiError ? (err.status === 429 ? t("data.exportThrottled") : err.message) : t("duty.genericError"),
        });
        return;
      }
    }
    try {
      const outcome = await shareExport(data, t("data.shareTitle"));
      unsharedExport.current = null;
      setState({ kind: outcome });
    } catch {
      unsharedExport.current = data;
      setState({ kind: "error", message: t("data.exportShareFailed") });
    }
  }

  return (
    <View style={styles.card}>
      <Text variant="cardTitle">{t("data.copyTitle")}</Text>
      <Text variant="body" color="muted">
        {t("data.copyBody")}
      </Text>
      {state.kind === "error" ? <Notice tone="danger">{state.message}</Notice> : null}
      {state.kind === "shared" ? <Notice tone="success">{t("data.copyReady")}</Notice> : null}
      {state.kind === "dismissed" ? <Notice tone="info">{t("data.copyDismissed")}</Notice> : null}
      {state.kind === "busy" ? (
        <Text variant="small" color="muted" accessibilityLiveRegion="polite">
          {t("data.copying")}
        </Text>
      ) : null}
      <Button variant="secondary" onPress={() => void onCopy()} busy={state.kind === "busy"}>
        {t("data.copyButton")}
      </Button>
    </View>
  );
}

function DeletionSection({ me }: { me: RiderMe }) {
  const { t } = useT();
  // The server's own sentence (a 409 naming the cash owed, the job in flight,
  // the payout or deposit waiting) verbatim; a 429 as our plain one; anything
  // that is not a server answer as the generic line.
  function deletionErrorMessage(err: unknown): string {
    if (err instanceof ApiError && err.status === 429) return t("data.deletionThrottled");
    return err instanceof Error ? err.message : t("duty.genericError");
  }
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelledNotice, setCancelledNotice] = useState(false);
  // What this screen just did, ahead of the re-read: `undefined` means
  // "nothing yet — believe `me`", a string or `null` is the answer to
  // believe until `me` catches up.
  const [override, setOverride] = useState<string | null | undefined>(undefined);

  const requestedAt = override !== undefined ? override : (me.deletionRequestedAt ?? null);

  async function onRequest() {
    setBusy(true);
    setError(null);
    try {
      const result = await requestDeletion(reason);
      setOverride(result.requestedAt);
      setConfirming(false);
      setCancelledNotice(false);
      // The server forced the rider offline; make the phone agree.
      await stopBackgroundLocation().catch(() => undefined);
      notifyRiderMeChanged();
    } catch (err) {
      setError(deletionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onCancel() {
    setBusy(true);
    setError(null);
    try {
      await cancelDeletion();
      setOverride(null);
      setCancelledNotice(true);
      notifyRiderMeChanged();
    } catch (err) {
      setError(deletionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text variant="cardTitle">{t("data.deleteTitle")}</Text>
      <Text variant="body" color="muted">
        {t("data.deleteBody")}
      </Text>

      {error ? <Notice tone="danger">{error}</Notice> : null}
      {cancelledNotice && !requestedAt ? <Notice tone="success">{t("data.cancelled")}</Notice> : null}

      {requestedAt ? (
        <>
          <Notice tone="info" title={fill(t("data.requestedOn"), { date: formatDate(requestedAt) })}>
            {t("data.requestedBody")}
          </Notice>
          <Button variant="secondary" onPress={() => void onCancel()} busy={busy}>
            {t("data.cancelRequest")}
          </Button>
        </>
      ) : confirming ? (
        <>
          <Notice tone="danger" title={t("data.confirmTitle")}>
            {t("data.confirmBody")}
          </Notice>
          <Field
            label={t("data.reasonLabel")}
            value={reason}
            onChangeText={setReason}
            multiline
            maxLength={DELETION_REASON_MAX}
            editable={!busy}
          />
          <View style={styles.row}>
            <Button variant="secondary" onPress={() => setConfirming(false)} disabled={busy} style={styles.flex}>
              {t("data.keepAccount")}
            </Button>
            <Button variant="danger" onPress={() => void onRequest()} busy={busy} style={styles.flex}>
              {t("data.confirmRequest")}
            </Button>
          </View>
        </>
      ) : (
        <Button
          variant="danger"
          onPress={() => {
            setError(null);
            setCancelledNotice(false);
            setConfirming(true);
          }}
        >
          {t("data.deleteButton")}
        </Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4, paddingTop: space.s6 },
  card: {
    gap: space.s3,
    padding: space.s4,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: "row", gap: space.s3 },
  flex: { flex: 1 },
});
