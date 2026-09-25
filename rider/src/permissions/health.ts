/**
 * The permission health check (docs/RIDER-APP.md R5b): location always,
 * notifications, battery optimisation. `app/(app)/permissions.tsx` renders
 * three rows from these; `src/duty/useDuty.ts` reads the location half
 * directly rather than duplicating the permission calls.
 *
 * Battery optimisation has no readable status on Android from JS — there
 * is no Expo API that answers "is this app already exempt," only the
 * intent that asks the OS to exempt it (`expo-intent-launcher`,
 * `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` — the exact constant
 * docs/RIDER-APP.md R5b names). The row is offered unconditionally rather
 * than gated on a status this app cannot see.
 */
import { Platform } from "react-native";
import * as IntentLauncher from "expo-intent-launcher";
import * as Notifications from "expo-notifications";

import { getForegroundPermission, getBackgroundPermission, requestBackgroundPermission, requestForegroundPermission, type PermissionState } from "@/location/service";

export type { PermissionState } from "@/location/service";

export { getForegroundPermission, getBackgroundPermission, requestForegroundPermission, requestBackgroundPermission };

/** Both permissions this app calls "location always" — background alone isn't requestable without foreground first, but this app's own definition of "healthy" needs both granted. */
export async function getLocationAlwaysState(): Promise<PermissionState> {
  const [foreground, background] = await Promise.all([getForegroundPermission(), getBackgroundPermission()]);
  if (foreground === "granted" && background === "granted") return "granted";
  if (foreground === "denied" || background === "denied") return "denied";
  return "undetermined";
}

function toState(status: Notifications.PermissionStatus): PermissionState {
  if (status === Notifications.PermissionStatus.GRANTED) return "granted";
  if (status === Notifications.PermissionStatus.DENIED) return "denied";
  return "undetermined";
}

export async function getNotificationPermission(): Promise<PermissionState> {
  const { status } = await Notifications.getPermissionsAsync();
  return toState(status);
}

export async function requestNotificationPermission(): Promise<PermissionState> {
  const { status } = await Notifications.requestPermissionsAsync();
  return toState(status);
}

/**
 * Opens the OS dialog that asks to exempt this app from Doze/App Standby
 * battery optimisation — the thing that otherwise throttles the
 * background location task's delivery interval on some OEMs. A no-op on
 * iOS, which has no equivalent setting.
 */
export function openBatteryOptimizationSettings(): void {
  if (Platform.OS !== "android") return;
  void IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, {
    data: "package:in.homekrafted.rider",
  }).catch(() => {
    // Some OEM builds refuse the direct per-app intent; the general list
    // is a worse experience but still gets a rider to the right screen.
    void IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS).catch(
      () => undefined,
    );
  });
}
