/**
 * Starting/stopping the background location updates, and the permission
 * reads `src/duty/useDuty.ts` and the permission-health screen both need.
 * The location permission PROMPTS live here too, but only the disclosure
 * screen (`app/(app)/disclosure.tsx`) may raise them — see
 * `requestForegroundPermission`. Importing `./task` (rather than just its exported constant)
 * is deliberate — it's what guarantees `TaskManager.defineTask` has run
 * before anything here tries to start the task, even though
 * `app/_layout.tsx` already imports it first for the same reason.
 */
import * as Location from "expo-location";

import { hasAcceptedDisclosure } from "./disclosure";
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

/**
 * **One of exactly two functions in the app that can raise a location prompt** (the other is
 * `requestBackgroundPermission`; `test/locationPromptGuard.spec.ts` fails the build if anything
 * else calls either, or calls `Location.request*` itself). Both refuse until the rider has
 * pressed Continue on the disclosure (`./disclosure.ts`): with no acceptance on record they
 * answer with the permission's CURRENT state and never reach the OS. Google Play requires the
 * prominent disclosure "before an app's location runtime permission" (docs/RIDER-PLAY-LISTING.md
 * §4.1), and a gate down here holds for every screen that will ever call this, not only for the
 * ones written by somebody who has read that section.
 *
 * The only caller is `requestLocationPermissions` below, reached from the disclosure's Continue.
 */
export async function requestForegroundPermission(): Promise<PermissionState> {
  if (!(await hasAcceptedDisclosure())) return getForegroundPermission();
  const { status } = await Location.requestForegroundPermissionsAsync();
  return toState(status);
}

/**
 * Android only reveals the "Allow all the time" option once the
 * foreground permission is already granted — the OS itself refuses a
 * background request otherwise, which is why `requestLocationPermissions`
 * always asks foreground first.
 */
export async function getBackgroundPermission(): Promise<PermissionState> {
  const { status } = await Location.getBackgroundPermissionsAsync();
  return toState(status);
}

/** Gated exactly like `requestForegroundPermission`, and for the same reason. */
export async function requestBackgroundPermission(): Promise<PermissionState> {
  if (!(await hasAcceptedDisclosure())) return getBackgroundPermission();
  const { status } = await Location.requestBackgroundPermissionsAsync();
  return toState(status);
}

export interface LocationPermissions {
  foreground: PermissionState;
  background: PermissionState;
}

/**
 * What the disclosure's **Continue** does once it has recorded the acceptance: ask for foreground
 * location, then — only if that was granted — for background. Each is skipped when it is already
 * granted, so a rider who only lacks "Allow all the time" is not shown a second foreground dialog.
 * The two are requested one after the other, never together: Android shows the background choice
 * only once foreground is held (Android 11+ sends the rider to the app's location settings page for
 * it; that page is the OS's own prompt for it).
 *
 * Nothing here decides whether the rider MAY be asked: that is the gate inside the two functions it
 * calls. Called with no acceptance on record it reads both states and prompts for neither.
 */
export async function requestLocationPermissions(): Promise<LocationPermissions> {
  let foreground = await getForegroundPermission();
  if (foreground !== "granted") foreground = await requestForegroundPermission();
  let background = await getBackgroundPermission();
  if (foreground === "granted" && background !== "granted") background = await requestBackgroundPermission();
  return { foreground, background };
}

/**
 * `true` when a location permission is missing AND the OS will not show its prompt again (denied
 * twice, or "Don't ask again"): only the phone's Settings can change it. Reading this never
 * prompts. Foreground is checked first, because a background request is meaningless without it.
 *
 * It exists so that a disclosure is never put in front of a prompt that cannot appear: the
 * rider would press Continue, see nothing happen and land back where they started. Callers send
 * them to Settings instead (`Linking.openSettings()`, or the "turn it on in Settings" sentence).
 * `canAskAgain` is what the OS reports; only an explicit `false` counts, so a platform that does
 * not report it is treated as "can ask" and the rider sees the disclosure, the safe direction.
 * Never throws: an unreadable state is "not blocked".
 */
export async function isLocationPromptBlocked(): Promise<boolean> {
  try {
    const foreground = await Location.getForegroundPermissionsAsync();
    if (foreground.status !== Location.PermissionStatus.GRANTED) {
      return foreground.status === Location.PermissionStatus.DENIED && foreground.canAskAgain === false;
    }
    const background = await Location.getBackgroundPermissionsAsync();
    return background.status === Location.PermissionStatus.DENIED && background.canAskAgain === false;
  } catch {
    return false;
  }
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
