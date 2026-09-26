/**
 * The `offers` Android channel (`src/push/channel.ts`, R6a) — its exact arguments, that it
 * is Android-only, and the one rule about its id: a channel is frozen once it exists, so a
 * change of sound means a NEW id (`offers_v2`), never an edit. Also
 * `requestNotificationPermission`, which creates the channel first — the system prompt on
 * Android 13+ "will not appear until at least one notification channel is created".
 *
 * `Platform.OS` is "ios" under jest-expo, so the Android cases replace it for their duration.
 * The enum values are the SDK's own (MAX = 7, PRIVATE = 2, read from the real module by
 * `notificationsMock.ts`), and every other expected value is written out by hand from the contract.
 */
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

import { OFFER_CHANNEL_ID, OFFER_CHANNEL_SOUND, ensureOfferChannel } from "@/push/channel";
import { requestNotificationPermission } from "@/permissions/health";

jest.mock("expo-notifications", () => jest.requireActual("./notificationsMock").makeNotificationsMock());
jest.mock("expo-intent-launcher", () => ({ startActivityAsync: jest.fn(), ActivityAction: {} }));
jest.mock("@/location/service", () => ({
  getForegroundPermission: jest.fn(),
  getBackgroundPermission: jest.fn(),
  requestForegroundPermission: jest.fn(),
  requestBackgroundPermission: jest.fn(),
}));

const setChannel = Notifications.setNotificationChannelAsync as jest.Mock;
const requestPermission = Notifications.requestPermissionsAsync as jest.Mock;

let restoreOs: (() => void) | undefined;
function onPlatform(os: "android" | "ios"): void {
  const spy = jest.replaceProperty(Platform, "OS", os);
  restoreOs = () => spy.restore();
}

beforeEach(() => {
  jest.clearAllMocks();
});
afterEach(() => {
  restoreOs?.();
  restoreOs = undefined;
});

describe("ensureOfferChannel", () => {
  test("creates channel `offers` with the contract's settings", async () => {
    onPlatform("android");
    await ensureOfferChannel();

    expect(setChannel).toHaveBeenCalledTimes(1);
    const [id, config] = setChannel.mock.calls[0];
    expect(id).toBe("offers");
    expect(config).toEqual({
      name: "New delivery offers",
      description: "A ring when Homekrafted has a delivery for you, and notices about deliveries assigned to you or cancelled.",
      importance: 7, // AndroidImportance.MAX
      sound: "offer_ring.wav",
      vibrationPattern: [0, 240, 140, 240, 520],
      enableVibrate: true,
      lockscreenVisibility: 2, // AndroidNotificationVisibility.PRIVATE
      bypassDnd: false,
    });
  });

  test("is Android-only: nowhere else it does nothing", async () => {
    onPlatform("ios");
    await ensureOfferChannel();
    expect(setChannel).not.toHaveBeenCalled();
  });

  test("hands the native side an array it owns, not the shared constant", async () => {
    onPlatform("android");
    await ensureOfferChannel();
    const pattern = setChannel.mock.calls[0][1].vibrationPattern as number[];
    pattern.push(999);
    await ensureOfferChannel();
    expect(setChannel.mock.calls[1][1].vibrationPattern).toEqual([0, 240, 140, 240, 520]);
  });

  test("a failure of the native call reaches the caller (register.ts decides what to do with it)", async () => {
    onPlatform("android");
    setChannel.mockRejectedValueOnce(new Error("channel manager unavailable"));
    await expect(ensureOfferChannel()).rejects.toThrow("channel manager unavailable");
  });
});

describe("the channel id and its sound name are the ones the rest of the stack agrees on", () => {
  // CHANGING THIS TEST MEANS CHANGING THREE THINGS TOGETHER (see `channel.ts`): a channel is frozen
  // once it exists, so a new sound or importance is a NEW id — `offers_v2` — with the server's
  // `OFFERS_CHANNEL_ID` (`server/src/rider/rider-push.ts`) moved in the same release. Never edit
  // `offers` in place.
  test("the id is `offers`, the server's channel_id", () => {
    expect(OFFER_CHANNEL_ID).toBe("offers");
  });

  // The raw-resource name Android can hold: lowercase letters, digits, underscore, starting with a letter.
  test("the sound is an underscore-named file (Android raw resource names allow no hyphen)", () => {
    expect(OFFER_CHANNEL_SOUND).toBe("offer_ring.wav");
    expect(OFFER_CHANNEL_SOUND.replace(/\.wav$/, "")).toMatch(/^[a-z][a-z0-9_]*$/);
  });
});

describe("requestNotificationPermission creates the channel BEFORE it asks", () => {
  test("channel first, then the request, and the answer is the SDK's", async () => {
    onPlatform("android");
    const order: string[] = [];
    setChannel.mockImplementationOnce(async () => {
      order.push("channel");
      return null;
    });
    requestPermission.mockImplementationOnce(async () => {
      order.push("request");
      return { status: "granted" };
    });

    await expect(requestNotificationPermission()).resolves.toBe("granted");
    expect(order).toEqual(["channel", "request"]);
  });

  test("a channel that cannot be created does not stop the request from being made", async () => {
    onPlatform("android");
    setChannel.mockRejectedValueOnce(new Error("no channel manager"));
    requestPermission.mockResolvedValueOnce({ status: "denied" });

    await expect(requestNotificationPermission()).resolves.toBe("denied");
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });
});
