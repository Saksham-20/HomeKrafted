/**
 * Going online, and the location disclosure that has to come before any location prompt
 * (Google Play: "must appear before an app's location runtime permission",
 * docs/RIDER-PLAY-LISTING.md §4.3).
 *
 * The REAL `useDuty`, the REAL `location/service` and the REAL acceptance record run here over a
 * fake `expo-location` that logs every call, so the sentences below are read off an ordered list
 * written by hand rather than off a mock's return values:
 *
 *  - a fresh install pressing Go online reaches NO prompt — foreground included, which the hook
 *    used to raise first — and is told to show the disclosure;
 *  - the disclosure's Continue (`recordDisclosureAccepted` + `requestLocationPermissions`) is what
 *    asks: foreground, then background;
 *  - the next Go online, on a phone with everything granted, goes straight through — the disclosure
 *    is not repeated (also after a restart, when only storage remembers it);
 *  - a permission that is STILL missing sends the rider back to the disclosure, even though they
 *    accepted it before (they revoked "Allow all the time", or declined once);
 *  - a prompt the OS will not show again is met with the "turn it on in Settings" sentence, not a
 *    disclosure that would lead nowhere.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import React, { act } from "react";

import { setDuty } from "@/api/duty";
import { translate } from "@/i18n";
import { useDuty, type UseDutyResult } from "@/duty/useDuty";
import { hasAcceptedDisclosure, recordDisclosureAccepted, resetDisclosureStateForTests } from "@/location/disclosure";
import { requestLocationPermissions } from "@/location/service";
import { renderScreen } from "./render";

jest.mock("@/api/duty", () => ({ setDuty: jest.fn() }));
jest.mock("@/location/queueStore", () => ({ flushQueue: jest.fn(async () => undefined) }));
jest.mock("@/location/task", () => ({ BACKGROUND_LOCATION_TASK: "hkr-background-location" }));

// The fake OS. `mock`-prefixed so the hoisted factory below may read them.
const mockOs = {
  fg: "undetermined",
  bg: "undetermined",
  fgCanAskAgain: true,
  bgCanAskAgain: true,
  answerFg: "granted",
  answerBg: "granted",
  running: false,
  log: [] as string[],
};
jest.mock("expo-location", () => ({
  PermissionStatus: { GRANTED: "granted", DENIED: "denied", UNDETERMINED: "undetermined" },
  Accuracy: { High: 4, Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: mockOs.fg, canAskAgain: mockOs.fgCanAskAgain })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({ status: mockOs.bg, canAskAgain: mockOs.bgCanAskAgain })),
  requestForegroundPermissionsAsync: jest.fn(async () => {
    mockOs.log.push("os:request-foreground");
    mockOs.fg = mockOs.answerFg;
    return { status: mockOs.fg, canAskAgain: mockOs.fgCanAskAgain };
  }),
  requestBackgroundPermissionsAsync: jest.fn(async () => {
    mockOs.log.push("os:request-background");
    mockOs.bg = mockOs.answerBg;
    return { status: mockOs.bg, canAskAgain: mockOs.bgCanAskAgain };
  }),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 30.7419, longitude: 76.7906 } })),
  hasStartedLocationUpdatesAsync: jest.fn(async () => mockOs.running),
  startLocationUpdatesAsync: jest.fn(async () => {
    mockOs.log.push("os:start-updates");
    mockOs.running = true;
  }),
  stopLocationUpdatesAsync: jest.fn(async () => {
    mockOs.running = false;
  }),
}));

const setDutyMock = setDuty as jest.Mock;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  resetDisclosureStateForTests();
  Object.assign(mockOs, {
    fg: "undetermined",
    bg: "undetermined",
    fgCanAskAgain: true,
    bgCanAskAgain: true,
    answerFg: "granted",
    answerBg: "granted",
    running: false,
    log: [],
  });
  setDutyMock.mockResolvedValue({ isOnline: true });
});

async function mountDuty(): Promise<{ goOnline: () => Promise<Awaited<ReturnType<UseDutyResult["goOnline"]>>>; isOnline: () => boolean }> {
  let latest!: UseDutyResult;
  function Probe() {
    latest = useDuty(false);
    return null;
  }
  await renderScreen(React.createElement(Probe));
  return {
    goOnline: async () => {
      let outcome!: Awaited<ReturnType<UseDutyResult["goOnline"]>>;
      await act(async () => {
        outcome = await latest.goOnline();
      });
      return outcome;
    },
    isOnline: () => latest.isOnline,
  };
}

/** What Continue asks the OS for, in this order and no other. */
const ASKED_IN_ORDER = ["os:request-foreground", "os:request-background"];

describe("a fresh install pressing Go online", () => {
  test("is sent to the disclosure and reaches NO location prompt — the foreground one included — and nothing goes to the server", async () => {
    const duty = await mountDuty();

    const outcome = await duty.goOnline();

    expect(outcome).toEqual({ ok: false, reason: "needs_disclosure" });
    expect(mockOs.log).toEqual([]);
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.requestBackgroundPermissionsAsync).not.toHaveBeenCalled();
    expect(setDutyMock).not.toHaveBeenCalled();
    expect(duty.isOnline()).toBe(false);
  });

  test("...and pressing it again, still before the disclosure, still prompts for nothing", async () => {
    const duty = await mountDuty();

    await duty.goOnline();
    await duty.goOnline();

    expect(mockOs.log).toEqual([]);
  });

  test("the whole first shift, in order: Go online -> disclosure -> Continue asks foreground then background -> Go online works", async () => {
    const duty = await mountDuty();

    expect(await duty.goOnline()).toEqual({ ok: false, reason: "needs_disclosure" });
    expect(mockOs.log).toEqual([]);

    // The disclosure screen's Continue.
    await recordDisclosureAccepted();
    await requestLocationPermissions();
    expect(mockOs.log).toEqual(ASKED_IN_ORDER);

    expect(await duty.goOnline()).toEqual({ ok: true });
    expect(setDutyMock).toHaveBeenCalledWith({ online: true, lat: 30.7419, lng: 76.7906 });
    expect(duty.isOnline()).toBe(true);
    // Location is started before the server is told (the existing rule), and no prompt came after Continue.
    expect(mockOs.log).toEqual([...ASKED_IN_ORDER, "os:start-updates"]);
  });

  test("'Not now': nothing was requested and nothing recorded, so the next Go online shows the disclosure again", async () => {
    const duty = await mountDuty();
    await duty.goOnline();

    // (Not now = the screen goes back and calls nothing.)

    await expect(hasAcceptedDisclosure()).resolves.toBe(false);
    expect(await duty.goOnline()).toEqual({ ok: false, reason: "needs_disclosure" });
    expect(mockOs.log).toEqual([]);
  });
});

describe("the second time, and every time after", () => {
  test("with everything granted the disclosure is not repeated and nothing is prompted", async () => {
    await recordDisclosureAccepted();
    Object.assign(mockOs, { fg: "granted", bg: "granted" });
    const duty = await mountDuty();

    expect(await duty.goOnline()).toEqual({ ok: true });

    expect(mockOs.log).toEqual(["os:start-updates"]);
  });

  test("...also after the app was restarted: only storage remembers, and permissions are granted, so it goes straight through", async () => {
    await recordDisclosureAccepted();
    Object.assign(mockOs, { fg: "granted", bg: "granted" });
    resetDisclosureStateForTests(); // a new process
    const duty = await mountDuty();

    expect(await duty.goOnline()).toEqual({ ok: true });
    expect(mockOs.log.filter((entry) => entry.startsWith("os:request"))).toEqual([]);
  });

  test("granted permissions with NO acceptance on record (granted in Settings, say): no prompt can appear, so no disclosure is forced", async () => {
    Object.assign(mockOs, { fg: "granted", bg: "granted" });
    const duty = await mountDuty();

    expect(await duty.goOnline()).toEqual({ ok: true });
  });
});

describe("a permission that is still missing sends the rider back to the disclosure — even after they accepted it", () => {
  test("background missing (they chose 'While using the app'): needs_disclosure again, and still no prompt from the hook", async () => {
    await recordDisclosureAccepted();
    Object.assign(mockOs, { fg: "granted", bg: "denied", bgCanAskAgain: true });
    const duty = await mountDuty();

    expect(await duty.goOnline()).toEqual({ ok: false, reason: "needs_disclosure" });
    expect(mockOs.log).toEqual([]);
  });

  test("foreground revoked in Settings later: needs_disclosure again", async () => {
    await recordDisclosureAccepted();
    Object.assign(mockOs, { fg: "denied", fgCanAskAgain: true, bg: "denied" });
    const duty = await mountDuty();

    expect(await duty.goOnline()).toEqual({ ok: false, reason: "needs_disclosure" });
    expect(mockOs.log).toEqual([]);
  });

  test("a rider who declined foreground at the disclosure and presses Go online again is shown it again, and Continue asks once more", async () => {
    const duty = await mountDuty();
    await recordDisclosureAccepted();
    mockOs.answerFg = "denied";
    await requestLocationPermissions();
    expect(mockOs.log).toEqual(["os:request-foreground"]);

    expect(await duty.goOnline()).toEqual({ ok: false, reason: "needs_disclosure" });

    mockOs.answerFg = "granted";
    await requestLocationPermissions();
    expect(mockOs.log).toEqual(["os:request-foreground", "os:request-foreground", "os:request-background"]);
    expect(await duty.goOnline()).toEqual({ ok: true });
  });
});

describe("a prompt the OS will not show again", () => {
  const SETTINGS_SENTENCE = translate("duty.foregroundDenied", "en");

  test("foreground denied for good: the 'turn it on in Settings' sentence, not a disclosure that leads nowhere", async () => {
    Object.assign(mockOs, { fg: "denied", fgCanAskAgain: false });
    const duty = await mountDuty();

    const outcome = await duty.goOnline();

    expect(outcome).toEqual({ ok: false, reason: "permission_denied", message: SETTINGS_SENTENCE });
    expect(SETTINGS_SENTENCE).toContain("Turn it on in Settings");
    expect(mockOs.log).toEqual([]);
    expect(setDutyMock).not.toHaveBeenCalled();
  });

  test("background denied for good (foreground held): the same sentence", async () => {
    Object.assign(mockOs, { fg: "granted", bg: "denied", bgCanAskAgain: false });
    const duty = await mountDuty();

    expect(await duty.goOnline()).toEqual({ ok: false, reason: "permission_denied", message: SETTINGS_SENTENCE });
  });

  test("the sentence is in the rider's language: Hindi and Punjabi carry it too", () => {
    expect(translate("duty.foregroundDenied", "hi")).not.toBe(SETTINGS_SENTENCE);
    expect(translate("duty.foregroundDenied", "pa")).not.toBe(SETTINGS_SENTENCE);
  });
});
