/**
 * The wiring of push into the app (R6a) — the things that, if forgotten, switch push off without
 * any test of the pieces noticing:
 *
 *  - `usePushNotifications` starts registration and the listeners for an approved rider whose
 *    account is open, and for nobody else; stops them on unmount; and re-registers when the app
 *    comes back to the foreground. A tap navigates through the real router's `navigate`.
 *  - `app/(app)/_layout.tsx` actually calls the hook (a layout that renders and forgets to call
 *    it registers nobody).
 *  - `app/_layout.tsx` installs the foreground handler at MODULE scope, not inside the component:
 *    a handler installed in an effect is not yet there for a notification that arrives during
 *    start-up, and the SDK's default for "no handler" is to show nothing.
 */
import fs from "fs";
import path from "path";
import React, { act } from "react";
import { AppState } from "react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";

import { getMe } from "@/api/rider";
import { registerDeviceIfPossible } from "@/push/register";
import { usePushNotifications } from "@/push/usePushNotifications";
import AppLayout from "../app/(app)/_layout";
import { makeRiderMe } from "./fixtures";
import { flush, renderScreen } from "./render";

jest.mock("expo-notifications", () => jest.requireActual("./notificationsMock").makeNotificationsMock());
jest.mock("expo-router", () => {
  const Stack = Object.assign(() => null, { Screen: () => null });
  return { router: { navigate: jest.fn() }, Stack };
});
jest.mock("@/api/rider", () => ({ getMe: jest.fn() }));
jest.mock("@/push/register", () => ({ registerDeviceIfPossible: jest.fn(async () => ({ status: "registered" })) }));

const getMeMock = getMe as jest.Mock;
const register = registerDeviceIfPossible as jest.Mock;
const N = Notifications as unknown as Record<string, jest.Mock>;

/**
 * Puts back `AppState.addEventListener` after a spec, by assignment (see home.spec.tsx for why not
 * `spyOn`). The hook has TWO foreground watchers — push's own and `useKeepRiderMeFresh`'s — so every
 * listener is kept and an event goes to all of them, as the real AppState would.
 */
function captureAppState() {
  const listeners: ((state: string) => void)[] = [];
  const remove = jest.fn();
  const original = AppState.addEventListener;
  AppState.addEventListener = ((_type: string, cb: (state: string) => void) => {
    listeners.push(cb);
    return { remove };
  }) as unknown as typeof AppState.addEventListener;
  return {
    emit: async (state: string) => {
      await act(async () => {
        for (const listener of listeners) listener(state);
      });
      await flush();
    },
    count: () => listeners.length,
    remove,
    restore: () => {
      AppState.addEventListener = original;
    },
  };
}

let appState: ReturnType<typeof captureAppState>;

function Probe() {
  usePushNotifications();
  return null;
}

beforeEach(() => {
  jest.clearAllMocks();
  appState = captureAppState();
  N.addNotificationReceivedListener.mockImplementation(() => ({ remove: jest.fn() }));
});
afterEach(() => appState.restore());

describe("usePushNotifications", () => {
  test("an approved rider with an open account: registers, and listens for notifications, responses and token rotation", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "approved" }));
    await renderScreen(<Probe />);
    await flush();

    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith({ approved: true, token: undefined });
    expect(N.addNotificationReceivedListener).toHaveBeenCalledTimes(1);
    expect(N.addNotificationResponseReceivedListener).toHaveBeenCalledTimes(1);
    expect(N.addPushTokenListener).toHaveBeenCalledTimes(1);
    expect(N.getLastNotificationResponse).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["under review", { status: "under_review" as const }],
    ["suspended", { status: "suspended" as const }],
    ["rejected", { status: "rejected" as const }],
    ["deactivated", { status: "deactivated" as const }],
    ["still called approved but with an exit date (closed)", { status: "approved" as const, exitedAt: "2026-09-20T00:00:00.000Z" }],
  ])("%s: nothing is registered and nothing is listened to", async (_name, overrides) => {
    getMeMock.mockResolvedValue(makeRiderMe(overrides));
    await renderScreen(<Probe />);
    await flush();

    expect(register).not.toHaveBeenCalled();
    expect(N.addNotificationReceivedListener).not.toHaveBeenCalled();
    expect(N.addPushTokenListener).not.toHaveBeenCalled();
  });

  test("returning to the foreground registers again; the first foreground event (already active) does not", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    await renderScreen(<Probe />);
    await flush();
    expect(register).toHaveBeenCalledTimes(1);

    await appState.emit("background");
    expect(register).toHaveBeenCalledTimes(1);
    await appState.emit("active");
    expect(register).toHaveBeenCalledTimes(2);
  });

  test("a first read of the rider that failed is tried again on the next foreground, and push starts once it answers", async () => {
    getMeMock.mockRejectedValueOnce(new Error("Network request failed"));
    getMeMock.mockResolvedValue(makeRiderMe({ status: "approved" }));
    await renderScreen(<Probe />);
    await flush();
    expect(register).not.toHaveBeenCalled();

    await appState.emit("background");
    await appState.emit("active");
    await flush();

    expect(getMeMock).toHaveBeenCalledTimes(2);
    expect(register).toHaveBeenCalledTimes(1);
  });

  test("unmounting removes what it added", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    const removeReceived = jest.fn();
    const removeResponse = jest.fn();
    const removeToken = jest.fn();
    N.addNotificationReceivedListener.mockReturnValue({ remove: removeReceived });
    N.addNotificationResponseReceivedListener.mockReturnValue({ remove: removeResponse });
    N.addPushTokenListener.mockReturnValue({ remove: removeToken });

    const { tree } = await renderScreen(<Probe />);
    await flush();
    await act(async () => {
      tree.unmount();
    });

    expect(removeReceived).toHaveBeenCalledTimes(1);
    expect(removeResponse).toHaveBeenCalledTimes(1);
    expect(removeToken).toHaveBeenCalledTimes(1);
    // Two foreground watchers were added (push's own, and the keep-fresh read's) and both are removed.
    expect(appState.count()).toBe(2);
    expect(appState.remove).toHaveBeenCalledTimes(2);
  });

  test("a tap on a job notification goes through the real router: router.navigate('/job/…')", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    await renderScreen(<Probe />);
    await flush();

    const onResponse = N.addNotificationResponseReceivedListener.mock.calls[0][0] as (r: unknown) => void;
    await act(async () => {
      onResponse({
        actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
        notification: { date: 1, request: { identifier: "n1", content: { data: { type: "job_assigned", jobId: "cm1job" } } } },
      });
    });

    expect(router.navigate).toHaveBeenCalledWith("/job/cm1job");
    expect(N.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  });
});

describe("the layouts", () => {
  test("app/(app)/_layout.tsx calls usePushNotifications (a layout that forgets registers nobody)", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    await renderScreen(<AppLayout />);
    await flush();
    expect(register).toHaveBeenCalledTimes(1);
  });

  test("app/_layout.tsx installs the foreground handler at module scope, before the component, not inside it", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../app/_layout.tsx"), "utf8");
    const lines = source.split("\n");
    const call = lines.findIndex((line) => line === "installNotificationHandler();");
    const component = lines.findIndex((line) => line.startsWith("export default function RootLayout"));
    expect(call).toBeGreaterThan(-1);
    expect(component).toBeGreaterThan(-1);
    expect(call).toBeLessThan(component);
    expect(source).toContain('import { installNotificationHandler } from "@/push/foreground";');
  });
});
