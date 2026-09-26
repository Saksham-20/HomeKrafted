/**
 * Everything that runs while an approved rider is on screen (R6a), as one function that
 * takes its dependencies and hands back a way to stop — no React, no Expo import, so a spec
 * can drive it with fakes and watch what it does. `usePushNotifications.ts` is the hook that
 * supplies the real ones.
 *
 * What it does, in the order it does it:
 *  1. **Registers** the device (`register.ts`) now, on every return to the foreground, and
 *     when FCM hands the token listener a new token. Every attempt is fire-and-forget and
 *     any rejection is reported — a registration problem never reaches the screen.
 *  2. **Listens for a notification that arrives while the app is open** and refreshes what it
 *     is about (`apply.ts#handleNotificationReceived`).
 *  3. **Listens for a tap** — and looks for one that *started* the app, since a rider who taps
 *     a notification on a closed app is handed it as the "last response". Either way a tap
 *     refreshes and opens the route in `handlers.ts`.
 *
 * **A tap is acted on once.** The same response can arrive twice (the live listener and the
 * cold-start read) and a screen that mounts again would find the last response still there; it
 * is remembered by the notification's identifier and date, and cleared from the native side once
 * handled. Only a plain tap counts — this app defines no notification action buttons, so any
 * other `actionIdentifier` is somebody else's business.
 *
 * Nothing here can throw into the caller: a handler that fails is reported and the rider
 * carries on with the poll.
 */
import { reportError } from "@/platform/reporter";

import { handleNotificationReceived, handleNotificationTap, type TapTargets } from "./apply";

interface Removable {
  remove: () => void;
}

interface NotificationLike {
  date?: number;
  request: { identifier: string; content: { data?: unknown } };
}

export interface ResponseLike {
  actionIdentifier: string;
  notification: NotificationLike;
}

export interface PushDeps extends TapTargets {
  /** `Notifications.DEFAULT_ACTION_IDENTIFIER` — a plain tap on the notification body. */
  defaultActionIdentifier: string;
  addReceivedListener: (listener: (notification: NotificationLike) => void) => Removable;
  addResponseListener: (listener: (response: ResponseLike) => void) => Removable;
  addTokenListener: (listener: (token: { data: unknown }) => void) => Removable;
  getLastResponse: () => ResponseLike | null;
  clearLastResponse: () => void;
  /** Calls back each time the app returns to the foreground; returns how to stop. */
  onForeground: (callback: () => void) => () => void;
  /** `registerDeviceIfPossible` with the rider's approval already applied. */
  register: (input: { token?: string }) => Promise<unknown>;
}

export function startPush(deps: PushDeps): () => void {
  let lastHandledTap: string | null = null;

  const attemptRegistration = (token?: string): void => {
    deps.register({ token }).catch((err: unknown) => reportError(err, { where: "push.register" }));
  };

  const onResponse = (response: ResponseLike): void => {
    try {
      if (response.actionIdentifier !== deps.defaultActionIdentifier) return;
      const { identifier, content } = response.notification.request;
      const key = `${identifier}@${response.notification.date ?? ""}`;
      if (key === lastHandledTap) return;
      lastHandledTap = key;
      handleNotificationTap(content.data, deps);
      deps.clearLastResponse();
    } catch (err) {
      reportError(err, { where: "push.tap" });
    }
  };

  attemptRegistration();
  const stopForeground = deps.onForeground(() => attemptRegistration());
  const tokenSubscription = deps.addTokenListener((token) => {
    if (typeof token.data === "string" && token.data !== "") attemptRegistration(token.data);
  });
  const receivedSubscription = deps.addReceivedListener((notification) => {
    try {
      handleNotificationReceived(notification.request.content.data, deps);
    } catch (err) {
      reportError(err, { where: "push.received" });
    }
  });
  const responseSubscription = deps.addResponseListener(onResponse);

  // A tap that opened the app from closed.
  const last = deps.getLastResponse();
  if (last) onResponse(last);

  return () => {
    stopForeground();
    tokenSubscription.remove();
    receivedSubscription.remove();
    responseSubscription.remove();
  };
}
