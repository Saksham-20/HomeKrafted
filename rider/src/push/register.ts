/**
 * Telling the server where to send this rider's pushes (R6a; docs/RIDER-APP.md D7).
 *
 * `registerDeviceIfPossible` is called when the rider is approved and signed in, on
 * app start, on every return to the foreground, and when FCM rotates the token
 * (`usePushNotifications.ts`). It sends the token only when it has to — the same token for
 * the same rider is not sent again for 24 hours (`record.ts`) — and it never blocks
 * anything: what it returns is an outcome for a spec to read and for the caller to ignore.
 *
 * **Polling carries on whatever happens here.** Push is the fast path; the 5-second poll
 * (`offers/useOfferPolling.ts`) is what catches everything else and is never removed. So the
 * outcomes that mean "no push on this phone" are all quiet ones:
 *
 *  - **`unavailable`** — `getDevicePushTokenAsync()` rejected. The expected cause is a build
 *    with no `google-services.json` (`README.md`, "Push"): Firebase is not initialised, and
 *    `expo-notifications` rejects `E_REGISTRATION_FAILED` — "Unable to get Firebase Messaging
 *    instance. Did you configure `googleServicesFile` path in app config?" (read in
 *    `PushTokenModule.kt`). Running in Expo Go rejects too. That is a supported state, not a
 *    fault — one info-level line to the reporter, no error toast, no crash. The same code also
 *    comes back ("Fetching the token failed: …") for a moment when FCM cannot be reached, so this
 *    is retried on every foreground and only the *line* is once per process.
 *  - **`skipped`** — not Android (the server takes `"android"` and nothing else), not signed
 *    in as a rider, not approved, or the notification permission is not already granted.
 *
 * **It never asks for the permission.** Two things do, both in response to something the rider
 * did: the Account → Permissions screen, and `askForNotificationsOnce` (`askOnce.ts`), once, after
 * the first successful Go online — and that one calls back in here as soon as the answer is a yes.
 * Until a rider has granted it there is nothing to register for, and a prompt from a background
 * effect would arrive wherever the rider happened to be looking.
 *
 * **The channel comes before the token**, so by the time the server holds a token for this
 * phone the `offers` channel exists on it (`channel.ts`).
 *
 * **A refusal is reported, not swallowed.** A `PUT` that fails (offline, a 5xx, a 400) goes to
 * `reportError` and is retried at the next foreground; the record is written only after the
 * server said yes, so a failure can never make the app believe it is registered.
 *
 * The token is a credential-shaped identifier: never logged in full — a report carries at
 * most its last six characters.
 */
import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";

import { registerDevice } from "@/api/device";
import { getNotificationPermission } from "@/permissions/health";
import { getSessionUser } from "@/platform/session";
import { reportError, reportInfo } from "@/platform/reporter";

import { ensureOfferChannel } from "./channel";
import { isFresh, readRegistration, writeRegistration } from "./record";

export type SkipReason = "not_android" | "not_signed_in" | "not_approved" | "no_permission";

export type RegistrationOutcome =
  | { status: "registered" }
  /** The server already has this token for this rider, from less than a day ago. Nothing was sent. */
  | { status: "fresh" }
  | { status: "skipped"; reason: SkipReason }
  /** No token could be had — no Firebase in this build, or FCM unreachable. Polling carries on. */
  | { status: "unavailable" }
  /** The server refused the `PUT`, or it did not arrive. Reported; tried again next foreground. */
  | { status: "failed" };

export interface RegisterInput {
  /** From `RiderMe.status === "approved"` and the account not closed — the caller has the rider record. */
  approved: boolean;
  /**
   * A token FCM has just handed the token listener. Passed in because the listener's own
   * documentation forbids calling `getDevicePushTokenAsync` from inside it (it fires the
   * listener again); without it the token is asked for.
   */
  token?: string;
}

/** The last six characters, for a log line that can tell two tokens apart and cannot be replayed. */
export function tokenTail(token: string): string {
  return `…${token.slice(-6)}`;
}

/** At most 32 characters (the server's cap); `undefined` — omitted from the request — when the build cannot say. */
function appVersion(): string | undefined {
  try {
    const version = Constants.expoConfig?.version;
    return typeof version === "string" && version !== "" ? version.slice(0, 32) : undefined;
  } catch {
    return undefined;
  }
}

let unavailableLogged = false;

/** For a spec: the "logged once per process" latch is module state. */
export function resetPushUnavailableLatch(): void {
  unavailableLogged = false;
}

export async function registerDeviceIfPossible(input: RegisterInput, now: number = Date.now()): Promise<RegistrationOutcome> {
  if (Platform.OS !== "android") return { status: "skipped", reason: "not_android" };

  const user = getSessionUser();
  if (!user || user.role !== "rider") return { status: "skipped", reason: "not_signed_in" };
  if (!input.approved) return { status: "skipped", reason: "not_approved" };

  // Never prompt — the permissions screen and `askForNotificationsOnce` own that. Not granted means nothing to register for yet.
  let permission: Awaited<ReturnType<typeof getNotificationPermission>>;
  try {
    permission = await getNotificationPermission();
  } catch (err) {
    reportError(err, { where: "push.permission" });
    return { status: "failed" };
  }
  if (permission !== "granted") return { status: "skipped", reason: "no_permission" };

  // Before the token: the channel must exist on this phone by the time the server can push to it.
  // A failure here is reported and does not stop the registration — a push on Android's fallback
  // channel is quieter than intended, but still a push, and polling is there regardless.
  try {
    await ensureOfferChannel();
  } catch (err) {
    reportError(err, { where: "push.channel" });
  }

  let token = input.token;
  if (!token) {
    try {
      const native = await Notifications.getDevicePushTokenAsync();
      token = typeof native.data === "string" ? native.data : undefined;
    } catch (err) {
      if (!unavailableLogged) {
        unavailableLogged = true;
        reportInfo(
          "Push is unavailable on this build (no device token — expected without google-services.json, or in Expo Go). Offers are still polled every 5 seconds.",
          { where: "push.register", extra: { reason: err instanceof Error ? err.message : String(err) } },
        );
      }
      return { status: "unavailable" };
    }
  }
  if (!token) return { status: "unavailable" };

  const record = await readRegistration();
  if (isFresh(record, token, user.id, now)) return { status: "fresh" };

  try {
    await registerDevice({ token, platform: "android", appVersion: appVersion() });
  } catch (err) {
    reportError(err, { where: "push.register", extra: { token: tokenTail(token) } });
    return { status: "failed" };
  }

  try {
    await writeRegistration({ token, at: now, userId: user.id });
  } catch (err) {
    // The server has the token; the app just cannot remember that, so it will say so again next time. Harmless, but worth knowing.
    reportError(err, { where: "push.record", extra: { token: tokenTail(token) } });
  }
  return { status: "registered" };
}
