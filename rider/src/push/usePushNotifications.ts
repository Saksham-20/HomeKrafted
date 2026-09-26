/**
 * Push, for the approved rider on screen (R6a) — mounted once, in `app/(app)/_layout.tsx`,
 * which only a signed-in rider the gate sent to `/(app)` ever reaches. The behaviour is
 * `startPush.ts`; this is the part that knows about React, Expo and the router.
 *
 * "Approved" is `RiderMe.status === "approved"` and the account not closed, read from the
 * same `GET /rider/me` the other screens read (`useRiderMe`). Push starts when that becomes true
 * and stops when it stops being true — a rider who is not approved is never offered anything,
 * so there is nothing to register for and nothing to act on.
 *
 * **The read is kept fresh** (`useKeepRiderMeFresh`: on every return to the foreground and once
 * a minute while on screen — the same quiet re-read Home does, so a duplicate of one cheap
 * request). Two reasons, both about this layout's own instance of the read: a first read that
 * failed (a lift, a tunnel at start-up) is tried again instead of leaving push off for the whole
 * session, and an approval withdrawn or an account closed while the app is open is noticed here
 * too.
 *
 * Nothing here shows anything and no string is added: the only visible text push adds is the
 * notification itself, written by the server.
 */
import { useEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { router } from "expo-router";
import * as Notifications from "expo-notifications";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { isAccountClosed } from "@/account/closed";
import { useKeepRiderMeFresh } from "@/onboarding/useKeepRiderMeFresh";
import { useRiderMe } from "@/onboarding/useRiderMe";

import { registerDeviceIfPossible } from "./register";
import { startPush, type PushDeps } from "./startPush";

/** The real dependencies. Exported so the wiring can be read as one piece, and mocked as one. */
export function realPushDeps(queryClient: Pick<QueryClient, "invalidateQueries">, approved: boolean): PushDeps {
  return {
    queryClient,
    navigate: (href) => router.navigate(href as never),
    defaultActionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
    addReceivedListener: (listener) => Notifications.addNotificationReceivedListener(listener),
    addResponseListener: (listener) => Notifications.addNotificationResponseReceivedListener(listener),
    addTokenListener: (listener) => Notifications.addPushTokenListener(listener),
    getLastResponse: () => Notifications.getLastNotificationResponse(),
    clearLastResponse: () => Notifications.clearLastNotificationResponse(),
    onForeground: (callback) => {
      // `inactive` is the iOS shade and the app switcher; coming back from either is a foreground.
      let previous: AppStateStatus = AppState.currentState;
      const subscription = AppState.addEventListener("change", (next) => {
        if (next === "active" && previous !== "active") callback();
        previous = next;
      });
      return () => subscription.remove();
    },
    register: ({ token }) => registerDeviceIfPossible({ approved, token }),
  };
}

export function usePushNotifications(): void {
  const queryClient = useQueryClient();
  const { data: me, refresh } = useRiderMe();
  useKeepRiderMeFresh(refresh);
  const approved = me?.status === "approved" && !isAccountClosed(me);

  useEffect(() => {
    if (!approved) return;
    return startPush(realPushDeps(queryClient, true));
  }, [approved, queryClient]);
}
