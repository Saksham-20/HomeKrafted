/**
 * "Always one tap away" (docs/RIDER-APP.md §2.5): pinned top-right on the job
 * screen, and on Home while the rider is online and waiting — `POST
 * /rider/sos` takes no `jobId` at all, and an emergency does not wait for an
 * order. The same component, the same rules, in both places.
 * `src/sos/triggerSos.ts` is the actual logic (send-then-fallback,
 * directly unit-tested); this component is the confirm step, the honest
 * outcome, and the real side effects it injects: `POST /rider/sos` and
 * the dialler.
 *
 * The confirm step is an inline two-step, not `Alert.alert` — the same
 * shape CLAUDE.md's portal kit requires for a decision that needs
 * confirming ("no `window.prompt`/`window.confirm`… an inline two-step in
 * our own type"). An `Alert` here would also block on the OS's own
 * dialog, which is exactly the kind of extra step an emergency control
 * should not add.
 *
 * **Three outcomes, each stated plainly, none of them silent** (R4):
 * - sent — "Alert sent to Homekrafted", and a way to call the emergency
 *   number the server named (which is the rider's own emergency contact
 *   when they gave one at onboarding, else the platform's — so 112 is
 *   offered alongside it whenever the two differ);
 * - already sent — the server had this rider's SOS, still open, from the
 *   last ten minutes and notified no one a second time, so the screen says
 *   "already sent a moment ago" instead of pretending a fresh alert;
 * - not sent — the screen says NOBODY has been alerted, offers Call 112
 *   and Try again on the spot. The 112 number is a constant here, never
 *   read from the server: an emergency does not wait on our own API.
 *
 * It never asks for a high-accuracy fix first (`getQuickFix`), and never
 * waits more than `SOS_FIX_WAIT_MS` for any: with no position the SOS goes
 * without one and the server uses the rider's newest ping — never 0,0.
 * The send itself is capped too (`sendSos`, 10 s), so a stalled connection
 * ends in the "not sent" outcome and its 112 fallback rather than in
 * "Sending…" — and while it is sending, Call 112 is already on screen, so the
 * rider is never left with a spinner and no way to reach help. A rider who
 * presses it during the send has opened the dialler themselves, so a send
 * that then fails does not throw it up over the screen a second time.
 */
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { colors, radius, shadow, space } from "@/theme";
import { useT } from "@/i18n";
import { fill } from "@/i18n/format";
import { sendSos } from "@/api/sos";
import type { SosResponse } from "@/api/types";
import { dialPhone } from "@/platform/links";
import { EMERGENCY_NUMBER, SOS_FIX_WAIT_MS, triggerSos } from "@/sos/triggerSos";
import { getQuickFix } from "@/location/service";
import { newTicketHref } from "@/support/categories";
import { Button } from "./Button";
import { Notice } from "./Notice";
import { Text } from "./Text";

export interface SosButtonProps {
  jobId?: string;
}

type Phase = "idle" | "confirm" | "sending" | "sent" | "failed";

export function SosButton({ jobId }: SosButtonProps) {
  const { t } = useT();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<SosResponse | null>(null);
  // The dialler opens by itself on the FIRST failure of a press only. A
  // rider stuck offline who taps Try again should not have the dialler
  // thrown up over the screen on every attempt; the Call 112 button is
  // always there. "A press" is confirm -> Send SOS and its retries: this
  // component stays mounted on the job screen for the whole job, so a flag
  // that outlived the press would leave a later SOS, pressed offline with
  // no signal, with no automatic 112 at all — the case it exists for.
  const autoDialled = useRef(false);

  async function send(retry = false) {
    if (!retry) autoDialled.current = false;
    setPhase("sending");
    setError(null);
    const fix = await getQuickFix(SOS_FIX_WAIT_MS);
    const outcome = await triggerSos(
      { lat: fix?.lat, lng: fix?.lng, jobId },
      {
        send: sendSos,
        dial: async (number) => {
          if (autoDialled.current) return;
          autoDialled.current = true;
          await dialPhone(number);
        },
      },
    );
    if (outcome.sent) {
      setResponse(outcome.response);
      setPhase("sent");
    } else {
      setError(outcome.error);
      setPhase("failed");
    }
  }

  /** Call 112 while the alert is still on its way: never wait for our own server to give up first. */
  function callWhileSending() {
    autoDialled.current = true;
    void dialPhone(EMERGENCY_NUMBER);
  }

  function close() {
    setPhase("idle");
    setResponse(null);
    setError(null);
  }

  if (phase === "idle") {
    return (
      <Button variant="danger" onPress={() => setPhase("confirm")} hint={t("sos.hint")} style={styles.pinned}>
        {t("sos.button")}
      </Button>
    );
  }

  const emergency = response?.emergencyContactPhone || EMERGENCY_NUMBER;

  return (
    <View style={[styles.panel, styles.pinnedPanel]}>
      {phase === "confirm" ? (
        <>
          <Text variant="cardTitle">{t("sos.confirmTitle")}</Text>
          <Text variant="body" color="muted">
            {t("sos.confirmBody")}
          </Text>
          <View style={styles.row}>
            <Button variant="secondary" onPress={close} style={styles.flex}>
              {t("common.cancel")}
            </Button>
            <Button variant="danger" onPress={() => void send()} style={styles.flex}>
              {t("sos.send")}
            </Button>
          </View>
        </>
      ) : null}

      {phase === "sending" ? (
        <>
          <Text variant="body" color="muted" accessibilityLiveRegion="polite">
            {t("sos.sending")}
          </Text>
          <Text variant="small" color="muted">
            {t("sos.sendingHint")}
          </Text>
          <Button variant="danger" onPress={callWhileSending}>
            {fill(t("sos.callNumber"), { phone: EMERGENCY_NUMBER })}
          </Button>
        </>
      ) : null}

      {phase === "sent" && response ? (
        <>
          <Notice tone="success" title={response.duplicate ? t("sos.duplicateTitle") : t("sos.sentTitle")}>
            {response.duplicate ? t("sos.duplicateBody") : t("sos.sentBody")}
          </Notice>
          <Button variant="danger" onPress={() => void dialPhone(emergency)}>
            {fill(t("sos.callNumber"), { phone: emergency })}
          </Button>
          {/* The server's number can be the rider's OWN emergency contact (given at onboarding); 112 is always one tap away as well. */}
          {emergency !== EMERGENCY_NUMBER ? (
            <Button variant="secondary" onPress={() => void dialPhone(EMERGENCY_NUMBER)}>
              {fill(t("sos.callNumber"), { phone: EMERGENCY_NUMBER })}
            </Button>
          ) : null}
          {response.supportPhone ? (
            <Button variant="secondary" onPress={() => void dialPhone(response.supportPhone as string)} hint={response.supportPhone}>
              {t("account.callSupport")}
            </Button>
          ) : null}
          <Button
            variant="secondary"
            onPress={() => {
              close();
              router.push(newTicketHref("sos"));
            }}
          >
            {t("sos.tellSupport")}
          </Button>
        </>
      ) : null}

      {phase === "failed" ? (
        <>
          <Notice tone="danger" title={t("sos.failedTitle")}>
            {error ? `${t("sos.failedBody")} ${error}` : t("sos.failedBody")}
          </Notice>
          <Button variant="danger" onPress={() => void dialPhone(EMERGENCY_NUMBER)}>
            {fill(t("sos.callNumber"), { phone: EMERGENCY_NUMBER })}
          </Button>
          <Button variant="primary" onPress={() => void send(true)}>
            {t("common.tryAgain")}
          </Button>
        </>
      ) : null}

      {phase !== "confirm" && phase !== "sending" ? (
        <Button variant="secondary" onPress={close}>
          {t("common.close")}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pinned: { position: "absolute", top: space.s4, right: space.s4, zIndex: 10 },
  pinnedPanel: { position: "absolute", top: space.s4, right: space.s4, left: space.s4, zIndex: 10 },
  panel: {
    gap: space.s3,
    padding: space.s4,
    borderRadius: radius.rMd,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: shadow.card.boxShadow,
  },
  row: { flexDirection: "row", gap: space.s3 },
  flex: { flex: 1 },
});
