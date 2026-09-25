/**
 * "Always one tap away from the job screen" (docs/RIDER-APP.md §2.5).
 * `src/sos/triggerSos.ts` is the actual logic (send-then-fallback,
 * directly unit-tested); this component is the confirm step and the two
 * real side effects it injects: `POST /rider/sos` and `Linking.openURL`.
 *
 * The confirm step is an inline two-step, not `Alert.alert` — the same
 * shape CLAUDE.md's portal kit requires for a decision that needs
 * confirming ("no `window.prompt`/`window.confirm`… an inline two-step in
 * our own type"). An `Alert` here would also block on the OS's own
 * dialog, which is exactly the kind of extra step an emergency control
 * should not add.
 */
import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { colors, radius, shadow, space } from "@/theme";
import { useT } from "@/i18n";
import { sendSos } from "@/api/sos";
import { triggerSos } from "@/sos/triggerSos";
import { getQuickFix } from "@/location/service";
import { Button } from "./Button";
import { Notice } from "./Notice";
import { Text } from "./Text";

export interface SosButtonProps {
  jobId?: string;
}

type Phase = "idle" | "confirm" | "sending" | "sent" | "dialed";

export function SosButton({ jobId }: SosButtonProps) {
  const { t } = useT();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setPhase("sending");
    setError(null);
    const fix = await getQuickFix();
    const outcome = await triggerSos(
      { lat: fix?.lat, lng: fix?.lng, jobId },
      { send: sendSos, dial: (n) => Linking.openURL(`tel:${n}`) },
    );
    if (outcome.sent) {
      setPhase("sent");
    } else {
      setError(outcome.error);
      setPhase("dialed");
    }
  }

  if (phase === "idle") {
    return (
      <Button variant="danger" onPress={() => setPhase("confirm")} hint={t("sos.hint")} style={styles.pinned}>
        {t("sos.button")}
      </Button>
    );
  }

  return (
    <View style={[styles.panel, styles.pinnedPanel]}>
      {phase === "confirm" ? (
        <>
          <Text variant="cardTitle">{t("sos.confirmTitle")}</Text>
          <Text variant="body" color="muted">
            {t("sos.confirmBody")}
          </Text>
          <View style={styles.row}>
            <Button variant="secondary" onPress={() => setPhase("idle")} style={styles.flex}>
              {t("common.cancel")}
            </Button>
            <Button variant="danger" onPress={() => void send()} style={styles.flex}>
              {t("sos.send")}
            </Button>
          </View>
        </>
      ) : null}

      {phase === "sending" ? (
        <Text variant="body" color="muted">
          {t("sos.sending")}
        </Text>
      ) : null}

      {phase === "sent" ? (
        <Notice tone="success" title={t("sos.sentTitle")}>
          {t("sos.sentBody")}
        </Notice>
      ) : null}

      {phase === "dialed" ? (
        <Notice tone="danger" title={t("sos.failedTitle")}>
          {error ?? t("sos.failedBody")}
        </Notice>
      ) : null}

      {phase !== "confirm" && phase !== "sending" ? (
        <Button variant="secondary" onPress={() => setPhase("idle")}>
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
