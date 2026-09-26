/**
 * `registerDeviceIfPossible` (`src/push/register.ts`, R6a) — when this phone tells the server
 * where to send a rider's pushes, and when it does not.
 *
 *  - It NEVER prompts: without the notification permission already granted, nothing is asked
 *    of the SDK and nothing is sent.
 *  - A build with no Firebase file rejects `getDevicePushTokenAsync` (E_REGISTRATION_FAILED). That is "push
 *    unavailable": silent (one info-level line per process, no error report, no throw), and
 *    polling carries on.
 *  - The same token for the same rider is not sent again for 24 hours (an injected clock;
 *    86 400 000 ms is 24 × 60 × 60 × 1000, and the boundary is checked either side of it); a
 *    rotated token, a different rider on the same phone, and a clock set back all re-send.
 *  - The channel is created BEFORE the token is asked for.
 *  - A failed `PUT` is reported and never remembered; the token is never reported in full.
 *
 * Every expected value is written out by hand.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

import { registerDevice } from "@/api/device";
import { getNotificationPermission } from "@/permissions/health";
import { getSessionUser } from "@/platform/session";
import { reportError, reportInfo } from "@/platform/reporter";
import { ensureOfferChannel } from "@/push/channel";
import { REGISTRATION_KEY, readRegistration } from "@/push/record";
import { registerDeviceIfPossible, resetPushUnavailableLatch, tokenTail } from "@/push/register";

jest.mock("expo-notifications", () => jest.requireActual("./notificationsMock").makeNotificationsMock());
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "0.1.0" } } }));
jest.mock("@/api/device", () => ({ registerDevice: jest.fn(async () => ({ registered: true })) }));
jest.mock("@/permissions/health", () => ({ getNotificationPermission: jest.fn(async () => "granted") }));
jest.mock("@/platform/session", () => ({ getSessionUser: jest.fn() }));
jest.mock("@/platform/reporter", () => ({ reportError: jest.fn(), reportInfo: jest.fn() }));
jest.mock("@/push/channel", () => ({ ensureOfferChannel: jest.fn(async () => undefined) }));

const permission = getNotificationPermission as jest.Mock;
const session = getSessionUser as jest.Mock;
const put = registerDevice as jest.Mock;
const channel = ensureOfferChannel as jest.Mock;
const getToken = Notifications.getDevicePushTokenAsync as jest.Mock;
const error = reportError as jest.Mock;
const info = reportInfo as jest.Mock;

const DAY = 86_400_000;
const T0 = 1_790_000_000_000; // an arbitrary instant; only differences matter
const TOKEN_A = "fcm-token-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA-a1b2c3";
const TOKEN_B = "fcm-token-BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB-d4e5f6";
const RIDER = { id: "u-rider-1", name: "Asha", role: "rider" };

let restoreOs: (() => void) | undefined;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  resetPushUnavailableLatch();
  restoreOs = jest.replaceProperty(Platform, "OS", "android").restore;
  session.mockReturnValue(RIDER);
  permission.mockResolvedValue("granted");
  getToken.mockResolvedValue({ type: "android", data: TOKEN_A });
});
afterEach(() => restoreOs?.());

describe("when it does nothing", () => {
  test("not on Android", async () => {
    restoreOs?.();
    restoreOs = jest.replaceProperty(Platform, "OS", "ios").restore;
    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "skipped", reason: "not_android" });
    expect(put).not.toHaveBeenCalled();
    expect(getToken).not.toHaveBeenCalled();
  });

  test("nobody is signed in, or the signed-in user is not a rider", async () => {
    session.mockReturnValue(null);
    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "skipped", reason: "not_signed_in" });
    session.mockReturnValue({ ...RIDER, role: "consumer" });
    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "skipped", reason: "not_signed_in" });
    expect(put).not.toHaveBeenCalled();
  });

  test("the rider is not approved — and the permission is not even looked at", async () => {
    await expect(registerDeviceIfPossible({ approved: false }, T0)).resolves.toEqual({ status: "skipped", reason: "not_approved" });
    expect(permission).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  test.each(["denied", "undetermined"])("the notification permission is %s: no prompt, no channel, no token asked for, nothing sent", async (state) => {
    permission.mockResolvedValue(state);
    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "skipped", reason: "no_permission" });
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(channel).not.toHaveBeenCalled();
    expect(getToken).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  test("a permission read that fails is reported and is not a registration", async () => {
    const boom = new Error("permissions module unavailable");
    permission.mockRejectedValueOnce(boom);
    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "failed" });
    expect(error).toHaveBeenCalledWith(boom, { where: "push.permission" });
    expect(put).not.toHaveBeenCalled();
  });
});

describe("the happy path", () => {
  test("sends the token once, with platform and the app's version, and remembers it for this rider", async () => {
    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "registered" });

    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith({ token: TOKEN_A, platform: "android", appVersion: "0.1.0" });
    await expect(readRegistration()).resolves.toEqual({ token: TOKEN_A, at: T0, userId: "u-rider-1" });
    expect(error).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });

  test("the channel is created BEFORE the token is asked for", async () => {
    const order: string[] = [];
    channel.mockImplementationOnce(async () => void order.push("channel"));
    getToken.mockImplementationOnce(async () => {
      order.push("token");
      return { type: "android", data: TOKEN_A };
    });
    put.mockImplementationOnce(async () => {
      order.push("put");
      return { registered: true };
    });
    await registerDeviceIfPossible({ approved: true }, T0);
    expect(order).toEqual(["channel", "token", "put"]);
  });

  test("a token FCM just rotated to is used as given — the SDK is not asked (its listener forbids that call)", async () => {
    await registerDeviceIfPossible({ approved: true, token: TOKEN_B }, T0);
    expect(getToken).not.toHaveBeenCalled();
    expect(put).toHaveBeenCalledWith({ token: TOKEN_B, platform: "android", appVersion: "0.1.0" });
  });

  test("a version longer than the server's 32 characters is cut, never sent whole", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const constants = require("expo-constants").default;
    const original = constants.expoConfig.version;
    constants.expoConfig.version = "1.2.3-".padEnd(40, "x");
    try {
      await registerDeviceIfPossible({ approved: true }, T0);
    } finally {
      constants.expoConfig.version = original;
    }
    const sent = put.mock.calls[0][0] as { appVersion: string };
    // "1.2.3-" is 6 characters, so 26 of the 34 x's survive: 6 + 26 = 32.
    expect(sent.appVersion).toBe(`1.2.3-${"x".repeat(26)}`);
    expect(sent.appVersion).toHaveLength(32);
  });

  test("a build that cannot say its version omits the field rather than sending a blank", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const constants = require("expo-constants").default;
    const original = constants.expoConfig;
    constants.expoConfig = null;
    try {
      await registerDeviceIfPossible({ approved: true }, T0);
    } finally {
      constants.expoConfig = original;
    }
    expect(Object.keys(JSON.parse(JSON.stringify(put.mock.calls[0][0])))).toEqual(["token", "platform"]);
  });
});

describe("no Firebase in this build: push is unavailable, quietly", () => {
  // The rejection `expo-notifications` really gives a build with no Firebase file (PushTokenModule.kt).
  const noFirebase = Object.assign(
    new Error("Unable to get Firebase Messaging instance. Did you configure `googleServicesFile` path in app config?"),
    { code: "E_REGISTRATION_FAILED" },
  );

  test("a rejected token is an outcome, not an error: nothing sent, nothing remembered, no error report", async () => {
    getToken.mockRejectedValue(noFirebase);
    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "unavailable" });

    expect(put).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    await expect(readRegistration()).resolves.toBeNull();
  });

  test("exactly one info line for the whole process, however many foregrounds retry", async () => {
    getToken.mockRejectedValue(noFirebase);
    await registerDeviceIfPossible({ approved: true }, T0);
    await registerDeviceIfPossible({ approved: true }, T0 + 1000);
    await registerDeviceIfPossible({ approved: true }, T0 + 2000);

    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0][1]).toEqual({
      where: "push.register",
      extra: { reason: "Unable to get Firebase Messaging instance. Did you configure `googleServicesFile` path in app config?" },
    });
    // ...but it does try again each time: the same rejection also happens for a moment when FCM is unreachable.
    expect(getToken).toHaveBeenCalledTimes(3);
  });

  test("it registers as soon as a token exists after all", async () => {
    getToken.mockRejectedValueOnce(noFirebase);
    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "unavailable" });
    await expect(registerDeviceIfPossible({ approved: true }, T0 + 1000)).resolves.toEqual({ status: "registered" });
    expect(put).toHaveBeenCalledTimes(1);
  });

  test("a token that is not a string is unavailable too", async () => {
    getToken.mockResolvedValue({ type: "android", data: { endpoint: "x" } });
    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "unavailable" });
    expect(put).not.toHaveBeenCalled();
  });
});

describe("the 24-hour de-dupe (an injected clock)", () => {
  test("the same token for the same rider is not sent again 23 h 59 min 59.999 s later", async () => {
    await registerDeviceIfPossible({ approved: true }, T0);
    await expect(registerDeviceIfPossible({ approved: true }, T0 + DAY - 1)).resolves.toEqual({ status: "fresh" });
    expect(put).toHaveBeenCalledTimes(1);
  });

  test("at exactly 24 hours it is sent again, and the record moves to the new time", async () => {
    await registerDeviceIfPossible({ approved: true }, T0);
    await expect(registerDeviceIfPossible({ approved: true }, T0 + DAY)).resolves.toEqual({ status: "registered" });
    expect(put).toHaveBeenCalledTimes(2);
    await expect(readRegistration()).resolves.toEqual({ token: TOKEN_A, at: T0 + DAY, userId: "u-rider-1" });
  });

  test("a rotated token is sent at once, well inside the day", async () => {
    await registerDeviceIfPossible({ approved: true }, T0);
    await expect(registerDeviceIfPossible({ approved: true, token: TOKEN_B }, T0 + 60_000)).resolves.toEqual({ status: "registered" });
    expect(put).toHaveBeenCalledTimes(2);
    expect(put.mock.calls[1][0]).toEqual({ token: TOKEN_B, platform: "android", appVersion: "0.1.0" });
  });

  test("a different rider on the same phone registers at once, though the token has not changed (the record is per rider)", async () => {
    await registerDeviceIfPossible({ approved: true }, T0);
    session.mockReturnValue({ ...RIDER, id: "u-rider-2" });
    await expect(registerDeviceIfPossible({ approved: true }, T0 + 60_000)).resolves.toEqual({ status: "registered" });
    expect(put).toHaveBeenCalledTimes(2);
    await expect(readRegistration()).resolves.toEqual({ token: TOKEN_A, at: T0 + 60_000, userId: "u-rider-2" });
  });

  test("a record from the future (the clock was set back) is not trusted: the token is sent again", async () => {
    await registerDeviceIfPossible({ approved: true }, T0);
    await expect(registerDeviceIfPossible({ approved: true }, T0 - 1)).resolves.toEqual({ status: "registered" });
    expect(put).toHaveBeenCalledTimes(2);
  });

  test("a damaged record is no record", async () => {
    await AsyncStorage.setItem(REGISTRATION_KEY, "{not json");
    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "registered" });
    await AsyncStorage.setItem(REGISTRATION_KEY, JSON.stringify({ token: TOKEN_A, at: "yesterday", userId: "u-rider-1" }));
    await expect(registerDeviceIfPossible({ approved: true }, T0 + 1)).resolves.toEqual({ status: "registered" });
    expect(put).toHaveBeenCalledTimes(2);
  });
});

describe("failures are reported, never swallowed, and never mistaken for success", () => {
  test("a refused PUT is reported with only the token's tail, and is not remembered — the next attempt sends again", async () => {
    const refusal = Object.assign(new Error("Request failed (503)"), { status: 503 });
    put.mockRejectedValueOnce(refusal);

    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "failed" });
    expect(error).toHaveBeenCalledWith(refusal, { where: "push.register", extra: { token: "…a1b2c3" } });
    await expect(readRegistration()).resolves.toBeNull();

    await expect(registerDeviceIfPossible({ approved: true }, T0 + 1000)).resolves.toEqual({ status: "registered" });
    expect(put).toHaveBeenCalledTimes(2);
  });

  test("the token never appears whole in anything reported", async () => {
    put.mockRejectedValueOnce(new Error("Request failed (400)"));
    await registerDeviceIfPossible({ approved: true }, T0);
    const everything = JSON.stringify([error.mock.calls, info.mock.calls]);
    expect(everything).not.toContain(TOKEN_A);
    expect(everything).toContain("…a1b2c3");
    expect(tokenTail(TOKEN_A)).toBe("…a1b2c3");
  });

  test("a channel that cannot be created is reported, and the registration still goes ahead", async () => {
    const boom = new Error("channel manager unavailable");
    channel.mockRejectedValueOnce(boom);
    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "registered" });
    expect(error).toHaveBeenCalledWith(boom, { where: "push.channel" });
    expect(put).toHaveBeenCalledTimes(1);
  });

  test("a record that cannot be written is reported; the registration itself stands", async () => {
    const boom = new Error("disk full");
    jest.spyOn(AsyncStorage, "setItem").mockRejectedValueOnce(boom);
    await expect(registerDeviceIfPossible({ approved: true }, T0)).resolves.toEqual({ status: "registered" });
    expect(error).toHaveBeenCalledWith(boom, { where: "push.record", extra: { token: "…a1b2c3" } });
  });
});
