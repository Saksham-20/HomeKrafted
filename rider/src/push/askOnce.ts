/**
 * Ask for the notification permission once, in the normal flow — after the rider's first
 * SUCCESSFUL Go online (`app/(app)/(tabs)/index.tsx`).
 *
 * **Why here.** Until this, the only prompt was Account → App permissions → Notifications → Fix,
 * which a rider who never opens that screen never sees. On Android 13+ that means no offer
 * notification at all — and the push that rings the phone when the app is in the background is
 * what makes background location worth having (docs/RIDER-PLAY-LISTING.md §5.3). The moment
 * somebody has just gone online, waiting for an offer, is the moment the question makes sense; the
 * OS dialog is the whole ask, with no explanatory screen in front of it.
 *
 * **The rules, each pinned in `test/notificationAsk.spec.ts`:**
 *  - **Once ever.** A stamp is written to AsyncStorage BEFORE the dialog, so a rider who swipes
 *    the app away with the dialog open, or dismisses it without choosing, is not asked again on
 *    their next shift. If the stamp cannot be written the dialog is not shown at all: not being
 *    able to remember "asked" is not a licence to ask every time. The Permissions screen is still
 *    there for anybody who wants to change their mind.
 *  - **Only while the answer is still open.** Granted (always, on Android 12 and older) or already
 *    denied: nothing is asked and nothing is written.
 *  - **Never in the way.** The caller does not await this and it never throws — a rejected native
 *    call, a failed read, a failed write are all reported and swallowed, so going online cannot
 *    fail or wait on it. `requestNotificationPermission` creates the `offers` channel first, which
 *    Android 13+ needs before it will show the dialog.
 *  - **A grant registers the phone at once.** `registerDeviceIfPossible` otherwise runs only on
 *    the next return to the foreground; asking it now means the first shift after the grant is
 *    already reachable by push. `approved: true` is stated, not looked up: this runs only after
 *    the server accepted a go-online, which it does only for an approved rider.
 *
 * It is a fast path's prerequisite, not the fast path: polling carries on whatever the answer is.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

import { getNotificationPermission, requestNotificationPermission, type PermissionState } from "@/permissions/health";
import { reportError } from "@/platform/reporter";

import { registerDeviceIfPossible } from "./register";

export const NOTIFICATION_ASKED_KEY = "hkr_notification_asked_v1";

export type AskOutcome =
  | { asked: true; result: PermissionState }
  | { asked: false; reason: "already_asked" | "not_undetermined" | "could_not_record" | "error" };

async function wasAsked(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(NOTIFICATION_ASKED_KEY)) !== null;
  } catch {
    // Unreadable is "we do not know": treated as asked, so a broken store never turns into a prompt on every shift.
    return true;
  }
}

async function markAsked(now: Date): Promise<boolean> {
  try {
    await AsyncStorage.setItem(NOTIFICATION_ASKED_KEY, JSON.stringify({ asked: true, at: now.toISOString() }));
    return true;
  } catch (err) {
    reportError(err, { where: "push.ask" });
    return false;
  }
}

/** Never throws. The outcome is for a spec to read and for the caller to ignore. */
export async function askForNotificationsOnce(now: Date = new Date()): Promise<AskOutcome> {
  try {
    if (await wasAsked()) return { asked: false, reason: "already_asked" };
    if ((await getNotificationPermission()) !== "undetermined") return { asked: false, reason: "not_undetermined" };
    if (!(await markAsked(now))) return { asked: false, reason: "could_not_record" };

    const result = await requestNotificationPermission();
    if (result === "granted") {
      void registerDeviceIfPossible({ approved: true }).catch((err: unknown) =>
        reportError(err, { where: "push.register" }),
      );
    }
    return { asked: true, result };
  } catch (err) {
    reportError(err, { where: "push.ask" });
    return { asked: false, reason: "error" };
  }
}
