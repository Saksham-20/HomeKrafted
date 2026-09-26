/**
 * The foreground handler (`src/push/foreground.ts`, R6a) — what the system does with a
 * notification that arrives while the app is OPEN. Installed once at module scope in
 * `app/_layout.tsx`; the spec installs it against a recording stand-in for
 * `setNotificationHandler`, takes the handler out, and calls it with notifications of each
 * type, exactly as the SDK would.
 *
 * The rule (CONTRACT decision 3; `handlers.ts`): an `offer` shows no banner and plays no
 * sound — the modal already rings through `expo-audio`, and two rings is the bug; the two
 * job types show a banner. An unknown payload shows nothing. The handler must answer
 * within the SDK's three seconds, so it does no I/O, and it must never throw.
 */
import * as Notifications from "expo-notifications";

import { installNotificationHandler } from "@/push/foreground";
import { reportError } from "@/platform/reporter";

jest.mock("expo-notifications", () => jest.requireActual("./notificationsMock").makeNotificationsMock());
jest.mock("@/platform/reporter", () => ({ reportError: jest.fn() }));

type Handler = {
  handleNotification: (n: unknown) => Promise<Record<string, boolean>>;
  handleError: (id: string, err: Error) => void;
};

function installedHandler(): Handler {
  installNotificationHandler();
  const set = Notifications.setNotificationHandler as jest.Mock;
  expect(set).toHaveBeenCalledTimes(1);
  return set.mock.calls[0][0] as Handler;
}

const notification = (data: unknown) => ({ request: { identifier: "n1", content: { data } } });

beforeEach(() => {
  jest.clearAllMocks();
});

describe("the foreground handler, per type", () => {
  test("an offer: no banner, no list entry, no sound, no badge", async () => {
    const handler = installedHandler();
    await expect(handler.handleNotification(notification({ type: "offer", offerId: "o1", expiresAt: "2026-09-26T09:00:45.000Z" }))).resolves.toEqual({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
  });

  test("a job assigned: a banner, in the list, with the sound (an Android banner is a non-silent notification)", async () => {
    const handler = installedHandler();
    await expect(handler.handleNotification(notification({ type: "job_assigned", jobId: "j1" }))).resolves.toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    });
  });

  test("a job cancelled: the same banner", async () => {
    const handler = installedHandler();
    await expect(handler.handleNotification(notification({ type: "job_cancelled", jobId: "j1" }))).resolves.toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    });
  });

  test("an unknown type, and a malformed payload, show nothing", async () => {
    const handler = installedHandler();
    const nothing = { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false };
    await expect(handler.handleNotification(notification({ type: "payout_paid" }))).resolves.toEqual(nothing);
    await expect(handler.handleNotification(notification(undefined))).resolves.toEqual(nothing);
    await expect(handler.handleNotification(notification({ type: "job_assigned", jobId: "../x" }))).resolves.toEqual(nothing);
  });
});

describe("the foreground handler never throws", () => {
  test("a notification with no request at all is answered as nothing, and reported", async () => {
    const handler = installedHandler();
    await expect(handler.handleNotification({})).resolves.toEqual({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
    expect(reportError).toHaveBeenCalledTimes(1);
    expect((reportError as jest.Mock).mock.calls[0][1]).toEqual({ where: "push.foreground" });
  });

  test("the SDK's own error callback reaches the reporter with the notification's id", () => {
    const handler = installedHandler();
    const err = new Error("timed out");
    handler.handleError("n9", err);
    expect(reportError).toHaveBeenCalledWith(err, { where: "push.foreground", extra: { notificationId: "n9" } });
  });
});
