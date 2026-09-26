/**
 * The one `setNotificationHandler` — what the system does with a notification that arrives
 * while the app is OPEN (R6a). Installed once at the top of `app/_layout.tsx`, at module
 * scope, so it is in place before any notification can arrive.
 *
 * The decision is `handlers.ts#foregroundBehaviorFor`: an `offer` shows nothing and plays
 * nothing (the offer modal already rings — two rings is the bug), a job push shows a banner,
 * an unknown one shows nothing. The handler must answer within three seconds or the
 * notification is dropped, so it does no I/O — it parses and returns.
 *
 * **It never throws.** A throw here is a notification handled by neither rule; a malformed
 * payload is `HIDDEN` and a failure inside is reported and answered the same way.
 */
import * as Notifications from "expo-notifications";

import { reportError } from "@/platform/reporter";

import { HIDDEN, foregroundBehaviorFor, parsePushData } from "./handlers";

export function installNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      try {
        return foregroundBehaviorFor(parsePushData(notification.request.content.data));
      } catch (err) {
        reportError(err, { where: "push.foreground" });
        return { ...HIDDEN };
      }
    },
    handleError: (notificationId, error) => {
      reportError(error, { where: "push.foreground", extra: { notificationId } });
    },
  });
}
