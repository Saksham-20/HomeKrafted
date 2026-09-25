/**
 * Starting/stopping the background location updates, and the permission
 * reads/requests `src/duty/useDuty.ts` and the permission-health screen
 * both need. Importing `./task` (rather than just its exported constant)
 * is deliberate — it's what guarantees `TaskManager.defineTask` has run
 * before anything here tries to start the task, even though
 * `app/_layout.tsx` already imports it first for the same reason.
 */
import * as Location from "expo-location";

import { BACKGROUND_LOCATION_TASK } from "./task";

export type PermissionState = "granted" | "denied" | "undetermined";

function toState(status: Location.PermissionStatus): PermissionState {
  if (status === Location.PermissionStatus.GRANTED) return "granted";
  if (status === Location.PermissionStatus.DENIED) return "denied";
  return "undetermined";
}

export async function getForegroundPermission(): Promise<PermissionState> {
  const { status } = await Location.getForegroundPermissionsAsync();
  return toState(status);
}

export async function requestForegroundPermission(): Promise<PermissionState> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  return toState(status);
}

/**
 * Android only reveals the "Allow all the time" option once the
 * foreground permission is already granted — the OS itself refuses a
 * background request otherwise, which is why `useDuty.ts` always asks
 * foreground first.
 */
export async function getBackgroundPermission(): Promise<PermissionState> {
  const { status } = await Location.getBackgroundPermissionsAsync();
  return toState(status);
}

export async function requestBackgroundPermission(): Promise<PermissionState> {
  const { status } = await Location.requestBackgroundPermissionsAsync();
  return toState(status);
}

export async function isBackgroundLocationActive(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
  } catch {
    return false;
  }
}

export interface DutyNotificationCopy {
  title: string;
  body: string;
}

/**
 * `timeInterval`/`distanceInterval`/`accuracy` are docs/RIDER-APP.md
 * R5b's own numbers. `killServiceOnDestroy: false` keeps the OS from
 * silently ending updates if it decides to recycle the foreground service
 * — a rider mid-delivery does not get to notice their app "went quiet."
 */
export async function startBackgroundLocation(notification: DutyNotificationCopy): Promise<void> {
  if (await isBackgroundLocationActive()) return;
  await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 10_000,
    distanceInterval: 25,
    foregroundService: {
      notificationTitle: notification.title,
      notificationBody: notification.body,
      killServiceOnDestroy: false,
    },
  });
}

export async function stopBackgroundLocation(): Promise<void> {
  if (!(await isBackgroundLocationActive())) return;
  await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
}

/** "and a fix" — docs/RIDER-APP.md R5b: going online requires one before the duty call is even made. `null` on any failure (permission race, GPS cold-start timeout); the caller shows its own sentence rather than this function guessing one. */
export async function getCurrentFix(): Promise<{ lat: number; lng: number } | null> {
  try {
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    return null;
  }
}

/**
 * A position for an urgent action, in seconds rather than whenever GPS
 * settles. An SOS must not wait on a high-accuracy fix that can take half
 * a minute indoors: take the last known position if it is recent, otherwise
 * a balanced-accuracy read capped at `timeoutMs`, otherwise nothing — and
 * the caller sends without coordinates rather than inventing 0,0. The
 * budget has no default on purpose: a caller states how long its action
 * can afford to wait (the SOS: `SOS_FIX_WAIT_MS`), and a forgotten one is
 * a compile error rather than an alert held for eight seconds.
 */
export async function getQuickFix(timeoutMs: number): Promise<{ lat: number; lng: number } | null> {
  try {
    const last = await Location.getLastKnownPositionAsync({ maxAge: 2 * 60_000 });
    if (last) return { lat: last.coords.latitude, lng: last.coords.longitude };
  } catch {
    // fall through to a live read
  }
  const live = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
    .then((pos) => ({ lat: pos.coords.latitude, lng: pos.coords.longitude }))
    .catch(() => null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  return Promise.race([live, timeout]).finally(() => clearTimeout(timer));
}
