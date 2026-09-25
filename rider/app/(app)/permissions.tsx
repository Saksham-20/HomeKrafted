/**
 * The permission health check (docs/RIDER-APP.md R5b): location always,
 * notifications, battery optimisation. Reachable from Account
 * (`(tabs)/account.tsx`) and shown implicitly on the way to going online
 * (the disclosure screen covers the location half specifically).
 *
 * Battery optimisation has no readable status on this platform — see
 * `src/permissions/health.ts`'s own doc — so that row always offers the
 * "Turn off" button rather than a computed on/off state.
 */
import { useCallback, useEffect, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";

import { useT, type StringKey } from "@/i18n";
import {
  getLocationAlwaysState,
  getNotificationPermission,
  openBatteryOptimizationSettings,
  requestBackgroundPermission,
  requestForegroundPermission,
  requestNotificationPermission,
  type PermissionState,
} from "@/permissions/health";
import { Button } from "@/components/Button";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { colors, radius, space } from "@/theme";

export default function PermissionsScreen() {
  const { t } = useT();
  const [location, setLocation] = useState<PermissionState | null>(null);
  const [notifications, setNotifications] = useState<PermissionState | null>(null);

  const reload = useCallback(() => {
    void getLocationAlwaysState().then(setLocation);
    void getNotificationPermission().then(setNotifications);
  }, []);

  useEffect(reload, [reload]);
  // Re-check on return from the OS settings screen a "Fix" button opens —
  // there is no permission-change event to subscribe to, so re-reading on
  // focus is the only way this row ever reflects what the rider just did.
  useFocusEffect(reload);

  async function fixLocation() {
    await requestForegroundPermission();
    await requestBackgroundPermission();
    reload();
  }

  async function fixNotifications() {
    const result = await requestNotificationPermission();
    if (result === "denied") {
      // Once denied, the OS won't re-prompt — only its own settings screen can change it.
      void Linking.openSettings();
    }
    reload();
  }

  return (
    <Screen>
      <View style={styles.wrap}>
        <Text variant="h2" accessibilityRole="header">
          {t("permissions.title")}
        </Text>

        <Row
          title={t("permissions.locationAlways")}
          body={t("permissions.locationAlwaysBody")}
          state={location}
          actionLabel={t("permissions.fix")}
          onAction={() => void fixLocation()}
        />
        <Row
          title={t("permissions.notifications")}
          body={t("permissions.notificationsBody")}
          state={notifications}
          actionLabel={t("permissions.fix")}
          onAction={() => void fixNotifications()}
        />
        <Row
          title={t("permissions.battery")}
          body={t("permissions.batteryBody")}
          state={null}
          actionLabel={t("permissions.turnOn")}
          onAction={openBatteryOptimizationSettings}
        />
      </View>
    </Screen>
  );
}

function stateLabel(t: (key: StringKey) => string, state: PermissionState | null): string | null {
  if (state === "granted") return t("permissions.stateGranted");
  if (state === "denied") return t("permissions.stateDenied");
  if (state === "undetermined") return t("permissions.stateUndetermined");
  return null;
}

function Row({
  title,
  body,
  state,
  actionLabel,
  onAction,
}: {
  title: string;
  body: string;
  state: PermissionState | null;
  actionLabel: string;
  onAction: () => void;
}) {
  const { t } = useT();
  const label = stateLabel(t, state);
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <View style={styles.rowHeader}>
          <Text variant="cardTitle">{title}</Text>
          {label ? (
            <Text variant="small" color={state === "granted" ? "success" : "muted"}>
              {label}
            </Text>
          ) : null}
        </View>
        <Text variant="body" color="muted">
          {body}
        </Text>
      </View>
      {state !== "granted" ? (
        <Button variant="secondary" onPress={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4, paddingTop: space.s6 },
  row: {
    gap: space.s3,
    padding: space.s4,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rowText: { gap: space.s1 },
  rowHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});
