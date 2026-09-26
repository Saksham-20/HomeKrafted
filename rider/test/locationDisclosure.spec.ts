/**
 * The location disclosure's acceptance record (`src/location/disclosure.ts`) and the gate it puts in
 * front of the only two functions that can raise a location prompt (`src/location/service.ts`).
 *
 * The rule (Google Play, docs/RIDER-PLAY-LISTING.md §4.1): the prominent disclosure "must appear
 * before an app's location runtime permission". So:
 *  - with no acceptance on record, `requestForegroundPermission` and `requestBackgroundPermission`
 *    never reach the OS — they answer with the permission's current state;
 *  - with one, they do;
 *  - the record survives a restart, an unreadable record is "not accepted", and a failed write does
 *    not strand the rider (the acceptance is also held in memory).
 *
 * `expo-location` is a fake that logs every call in order, so "foreground, then background, and
 * neither before the acceptance" is read off a list written by hand.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";

import {
  DISCLOSURE_STORAGE_KEY,
  hasAcceptedDisclosure,
  parseDisclosureRecord,
  recordDisclosureAccepted,
  resetDisclosureStateForTests,
} from "@/location/disclosure";
import {
  isLocationPromptBlocked,
  requestBackgroundPermission,
  requestForegroundPermission,
  requestLocationPermissions,
} from "@/location/service";
import { reportError } from "@/platform/reporter";

jest.mock("@/location/task", () => ({ BACKGROUND_LOCATION_TASK: "hkr-background-location" }));
jest.mock("@/platform/reporter", () => ({ reportError: jest.fn() }));
jest.mock("expo-location", () => ({
  PermissionStatus: { GRANTED: "granted", DENIED: "denied", UNDETERMINED: "undetermined" },
  getForegroundPermissionsAsync: jest.fn(),
  getBackgroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  requestBackgroundPermissionsAsync: jest.fn(),
}));

const getFg = Location.getForegroundPermissionsAsync as jest.Mock;
const getBg = Location.getBackgroundPermissionsAsync as jest.Mock;
const requestFg = Location.requestForegroundPermissionsAsync as jest.Mock;
const requestBg = Location.requestBackgroundPermissionsAsync as jest.Mock;

const NOW = new Date("2026-09-26T10:30:00.000Z");

/** What the fake OS currently holds. The request functions move it, the way a rider's answer would. */
let os: { fg: string; bg: string; fgCanAskAgain: boolean; bgCanAskAgain: boolean; answerFg: string; answerBg: string };
let log: string[];

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  resetDisclosureStateForTests();
  log = [];
  os = { fg: "undetermined", bg: "undetermined", fgCanAskAgain: true, bgCanAskAgain: true, answerFg: "granted", answerBg: "granted" };
  getFg.mockImplementation(async () => ({ status: os.fg, canAskAgain: os.fgCanAskAgain }));
  getBg.mockImplementation(async () => ({ status: os.bg, canAskAgain: os.bgCanAskAgain }));
  requestFg.mockImplementation(async () => {
    log.push("os:request-foreground");
    os.fg = os.answerFg;
    return { status: os.fg, canAskAgain: os.fgCanAskAgain };
  });
  requestBg.mockImplementation(async () => {
    log.push("os:request-background");
    os.bg = os.answerBg;
    return { status: os.bg, canAskAgain: os.bgCanAskAgain };
  });
});

describe("the acceptance record", () => {
  test("a fresh install has not accepted", async () => {
    await expect(hasAcceptedDisclosure()).resolves.toBe(false);
  });

  test("recording it writes a boolean with a stamp, under the versioned key, and reads back true", async () => {
    await recordDisclosureAccepted(NOW);

    expect(DISCLOSURE_STORAGE_KEY).toBe("hkr_location_disclosure_v1");
    expect(JSON.parse((await AsyncStorage.getItem(DISCLOSURE_STORAGE_KEY)) as string)).toEqual({
      accepted: true,
      at: "2026-09-26T10:30:00.000Z",
    });
    await expect(hasAcceptedDisclosure()).resolves.toBe(true);
  });

  test("it survives a restart: a new process (the in-memory latch gone) still reads it from storage", async () => {
    await recordDisclosureAccepted(NOW);
    resetDisclosureStateForTests();

    await expect(hasAcceptedDisclosure()).resolves.toBe(true);
  });

  test.each([
    ["nothing stored", null],
    ["an empty string", ""],
    ["a bare true", "true"],
    ["an empty object", "{}"],
    ["accepted: false", '{"accepted":false,"at":"2026-09-26T10:30:00.000Z"}'],
    ["no stamp", '{"accepted":true}'],
    ["a blank stamp", '{"accepted":true,"at":""}'],
    ["a truthy non-boolean", '{"accepted":"yes","at":"2026-09-26T10:30:00.000Z"}'],
    ["garbage", "not json {"],
  ])("%s is not an acceptance", (_name, raw) => {
    expect(parseDisclosureRecord(raw)).toBeNull();
  });

  test("a stored record that is not one is not an acceptance: the rider sees the disclosure again", async () => {
    await AsyncStorage.setItem(DISCLOSURE_STORAGE_KEY, "garbage");

    await expect(hasAcceptedDisclosure()).resolves.toBe(false);
  });

  test("an unreadable store is 'not accepted', never a throw", async () => {
    // `AsyncStorage`'s jest mock is already a `jest.fn`: a `*Once` answer is consumed by the next call
    // and nothing is restored (`mockRestore` on it would wipe its implementation for every later test).
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error("disk"));

    await expect(hasAcceptedDisclosure()).resolves.toBe(false);
  });

  test("a store that cannot be written does not strand the rider: it is reported, and the acceptance still holds for this process", async () => {
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error("disk full"));

    await expect(recordDisclosureAccepted(NOW)).resolves.toBeUndefined();

    expect(reportError).toHaveBeenCalledTimes(1);
    await expect(hasAcceptedDisclosure()).resolves.toBe(true);
    // ...and the next launch, which has only storage to go on, shows the screen once more.
    resetDisclosureStateForTests();
    await expect(hasAcceptedDisclosure()).resolves.toBe(false);
  });
});

describe("the gate on the two functions that can raise a location prompt", () => {
  test("with no acceptance on record the foreground request never reaches the OS — it answers with the current state", async () => {
    os.fg = "undetermined";
    await expect(requestForegroundPermission()).resolves.toBe("undetermined");
    os.fg = "denied";
    await expect(requestForegroundPermission()).resolves.toBe("denied");

    expect(requestFg).not.toHaveBeenCalled();
  });

  test("...and neither does the background request", async () => {
    os.bg = "undetermined";
    await expect(requestBackgroundPermission()).resolves.toBe("undetermined");
    os.bg = "denied";
    await expect(requestBackgroundPermission()).resolves.toBe("denied");

    expect(requestBg).not.toHaveBeenCalled();
  });

  test("with an acceptance on record each one asks, and reports what the rider chose", async () => {
    await recordDisclosureAccepted(NOW);

    os.answerFg = "denied";
    await expect(requestForegroundPermission()).resolves.toBe("denied");
    os.answerBg = "granted";
    await expect(requestBackgroundPermission()).resolves.toBe("granted");

    expect(requestFg).toHaveBeenCalledTimes(1);
    expect(requestBg).toHaveBeenCalledTimes(1);
  });

  test("an acceptance left in storage by a previous launch opens the gate too", async () => {
    await recordDisclosureAccepted(NOW);
    resetDisclosureStateForTests();

    await requestForegroundPermission();

    expect(requestFg).toHaveBeenCalledTimes(1);
  });
});

describe("requestLocationPermissions — what Continue does", () => {
  test("with no acceptance it prompts for NOTHING, whatever the state — the disclosure has not been shown", async () => {
    await expect(requestLocationPermissions()).resolves.toEqual({ foreground: "undetermined", background: "undetermined" });

    expect(log).toEqual([]);
  });

  test("after the acceptance: foreground first, then background, one after the other", async () => {
    await recordDisclosureAccepted(NOW);

    await expect(requestLocationPermissions()).resolves.toEqual({ foreground: "granted", background: "granted" });

    expect(log).toEqual(["os:request-foreground", "os:request-background"]);
  });

  test("foreground already granted: only the missing background choice is asked for", async () => {
    await recordDisclosureAccepted(NOW);
    os.fg = "granted";

    await requestLocationPermissions();

    expect(log).toEqual(["os:request-background"]);
  });

  test("both already granted: nothing is asked", async () => {
    await recordDisclosureAccepted(NOW);
    os.fg = "granted";
    os.bg = "granted";

    await expect(requestLocationPermissions()).resolves.toEqual({ foreground: "granted", background: "granted" });

    expect(log).toEqual([]);
  });

  test("foreground refused: background is not asked for (Android offers it only once foreground is held) and the result says so", async () => {
    await recordDisclosureAccepted(NOW);
    os.answerFg = "denied";

    await expect(requestLocationPermissions()).resolves.toEqual({ foreground: "denied", background: "undetermined" });

    expect(log).toEqual(["os:request-foreground"]);
  });

  test("background refused (a rider who chose 'While using the app'): reported as denied, nothing more is asked", async () => {
    await recordDisclosureAccepted(NOW);
    os.answerBg = "denied";

    await expect(requestLocationPermissions()).resolves.toEqual({ foreground: "granted", background: "denied" });

    expect(log).toEqual(["os:request-foreground", "os:request-background"]);
  });
});

describe("isLocationPromptBlocked — a disclosure is never put in front of a prompt that cannot appear", () => {
  test.each([
    ["fresh install (never asked)", { fg: "undetermined", fgCanAskAgain: true }, false],
    ["denied once, the OS will ask again", { fg: "denied", fgCanAskAgain: true }, false],
    ["denied and the OS will not ask again", { fg: "denied", fgCanAskAgain: false }, true],
    ["denied, and the platform did not say either way", { fg: "denied", fgCanAskAgain: undefined as unknown as boolean }, false],
    ["undetermined and canAskAgain false is not a denial", { fg: "undetermined", fgCanAskAgain: false }, false],
    ["foreground granted, background never asked", { fg: "granted", bg: "undetermined", bgCanAskAgain: true }, false],
    ["foreground granted, background denied but askable", { fg: "granted", bg: "denied", bgCanAskAgain: true }, false],
    ["foreground granted, background denied for good", { fg: "granted", bg: "denied", bgCanAskAgain: false }, true],
    ["everything granted", { fg: "granted", bg: "granted" }, false],
  ])("%s", async (_name, state, expected) => {
    Object.assign(os, state);

    await expect(isLocationPromptBlocked()).resolves.toBe(expected);
  });

  test("a foreground that cannot be asked again wins over the background's state — background is meaningless without it", async () => {
    Object.assign(os, { fg: "denied", fgCanAskAgain: false, bg: "granted" });

    await expect(isLocationPromptBlocked()).resolves.toBe(true);
    expect(getBg).not.toHaveBeenCalled();
  });

  test("an unreadable state is 'not blocked' (show the disclosure), never a throw", async () => {
    getFg.mockRejectedValueOnce(new Error("native module unavailable"));

    await expect(isLocationPromptBlocked()).resolves.toBe(false);
  });
});
