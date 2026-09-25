/**
 * Step 9 — the rider's home zone, `GET /rider/zones`. A separate fetch
 * from `GET /rider/me` (both go through their own loading/error state,
 * `StepGate` for the application and a local one here for the zone list),
 * because the two can fail independently and a zones outage should not
 * block reading an already-loaded application.
 */
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { getZones, updateApplication } from "@/api/rider";
import type { RiderMe, RiderZone } from "@/api/types";
import { useT } from "@/i18n";
import { Button } from "@/components/Button";
import { ChoiceGroup, ChoiceRow } from "@/components/ChoiceRow";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { StepGate } from "@/components/StepGate";
import { StepHeader } from "@/components/StepHeader";
import { colors, space } from "@/theme";

export default function ZoneStep() {
  return <StepGate>{(me) => <ZoneForm initialData={me} />}</StepGate>;
}

function ZoneForm({ initialData }: { initialData: RiderMe }) {
  const { t } = useT();
  const [zones, setZones] = useState<RiderZone[] | null>(null);
  const [zonesError, setZonesError] = useState<string | null>(null);
  const [zoneId, setZoneId] = useState(initialData.homeZoneId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getZones()
      .then((list) => {
        if (!cancelled) {
          // The server returns active zones only (`RiderService.zones`) and
          // sends no `isActive`; filtering on it emptied the list.
          setZones(list);
          setZonesError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setZonesError(err instanceof Error ? err.message : "We couldn't load the zone list.");
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const ready = zoneId.length > 0;

  async function onContinue() {
    setSaving(true);
    setError(null);
    try {
      await updateApplication({ homeZoneId: zoneId });
      router.push("/(onboarding)/kit");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't save — try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      footer={
        <Button onPress={onContinue} disabled={!ready || saving} busy={saving}>
          {t("common.continue")}
        </Button>
      }
    >
      <StepHeader step={8} total={10} title={t("zone.title")} subtitle={t("zone.subtitle")} />
      {error ? <Notice tone="danger">{error}</Notice> : null}

      {zonesError ? (
        <Notice tone="danger" onRetry={() => setReloadToken((n) => n + 1)}>
          {zonesError}
        </Notice>
      ) : zones === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.pine} />
        </View>
      ) : zones.length === 0 ? (
        <Notice tone="info">{t("zone.empty")}</Notice>
      ) : (
        <ChoiceGroup label={t("zone.title")}>
          {zones.map((zone) => (
            <ChoiceRow
              key={zone.id}
              title={zone.name}
              hint={zone.city}
              selected={zoneId === zone.id}
              onPress={() => setZoneId(zone.id)}
            />
          ))}
        </ChoiceGroup>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: space.s6, alignItems: "center" },
});
