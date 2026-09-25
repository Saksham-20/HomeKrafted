/**
 * The digital ID card (docs/RIDER-APP.md R5c) — name, rider ID, zone,
 * vehicle, status and a QR of the rider ID. **No photo**: `GET /rider/me`
 * never returns the selfie (it's a private KYC document, streamed only to
 * an admin — D11/R1's own doc), so there is nothing here to show but text
 * and a code, on purpose.
 */
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { SvgXml } from "react-native-svg";

import { useT, type StringKey } from "@/i18n";
import { useRiderMe } from "@/onboarding/useRiderMe";
import { getZones } from "@/api/rider";
import { riderIdQrPayload } from "@/account/idCard";
import { renderQrSvg } from "@/qr/renderQr";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { colors, radius, shadow, space } from "@/theme";

const QR_SIZE = 176;

export default function IdCardScreen() {
  const { t } = useT();
  const me = useRiderMe();
  const zonesQuery = useQuery({ queryKey: ["rider", "zones"], queryFn: getZones, staleTime: 5 * 60_000 });
  const zoneName = zonesQuery.data?.find((z) => z.id === me.data?.homeZoneId)?.name;

  const [qrSvg, setQrSvg] = useState<string | null>(null);
  useEffect(() => {
    if (!me.data) return;
    let cancelled = false;
    void renderQrSvg(riderIdQrPayload(me.data.id)).then((svg) => {
      if (!cancelled) setQrSvg(svg);
    });
    return () => {
      cancelled = true;
    };
  }, [me.data]);

  return (
    <Screen>
      <View style={styles.wrap}>
        <Text variant="h2" accessibilityRole="header">
          {t("idcard.title")}
        </Text>
        <Text variant="body" color="muted">
          {t("idcard.subtitle")}
        </Text>

        {me.error ? (
          <Notice tone="danger" onRetry={me.reload}>
            {me.error}
          </Notice>
        ) : me.loading || !me.data ? (
          <ActivityIndicator color={colors.pine} />
        ) : (
          <View style={styles.card}>
            <Text variant="h3">{me.data.fullName ?? "—"}</Text>
            <Row label={t("account.rideId")} value={me.data.id} />
            <Row label={t("account.zone")} value={zoneName ?? t("home.zoneNotSet")} />
            <Row label={t("account.vehicle")} value={me.data.vehicleType ? t(`vehicle.${me.data.vehicleType}`) : "—"} />
            <Row label={t("idcard.status")} value={statusLabel(me.data.status, t)} />

            <View style={styles.qrWrap}>
              {qrSvg ? (
                <SvgXml xml={qrSvg} width={QR_SIZE} height={QR_SIZE} />
              ) : (
                <ActivityIndicator color={colors.pine} />
              )}
            </View>
          </View>
        )}
      </View>
    </Screen>
  );
}

/** Only three of the five `RiderStatus` values have an existing dedicated string (the onboarding status screen's own titles); `approved` and `deactivated` fall back to the raw status — an ID card is only ever shown once approved, so that fallback is never actually reached in practice. */
function statusLabel(status: string, t: (key: StringKey) => string): string {
  if (status === "under_review") return t("status.underReviewTitle");
  if (status === "rejected") return t("status.rejectedTitle");
  if (status === "suspended") return t("status.suspendedTitle");
  return status;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="small" color="muted">
        {label}
      </Text>
      <Text variant="body">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4, paddingTop: space.s6 },
  card: {
    gap: space.s3,
    padding: space.s5,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    boxShadow: shadow.card.boxShadow,
  },
  row: { flexDirection: "row", justifyContent: "space-between", gap: space.s2 },
  qrWrap: { alignItems: "center", paddingTop: space.s3 },
});
