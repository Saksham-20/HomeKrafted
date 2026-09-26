/**
 * Account -> App permissions (`app/(app)/permissions.tsx`) and its "Location — always" -> Fix.
 *
 * That button used to ask for foreground and then background location itself, with no disclosure —
 * a normal-usage path to the OS prompt that skipped the prominent disclosure Google Play requires
 * (docs/RIDER-PLAY-LISTING.md §4.3, problem 2). Now it opens the disclosure and asks for nothing;
 * where the OS will not show the prompt any more (denied for good) it opens the phone's Settings,
 * which is the only thing that can help, as the notifications row has always done.
 *
 * The real `location/service` and the real acceptance record run over a fake `expo-location`, so
 * "no prompt was raised" is a fact about the OS calls and not about a stubbed function.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import React from "react";
import { Linking } from "react-native";

import { recordDisclosureAccepted, resetDisclosureStateForTests } from "@/location/disclosure";
import PermissionsScreen from "../app/(app)/permissions";
import { allText, findControl, press, renderScreen } from "./render";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  useFocusEffect: () => undefined,
}));
jest.mock("@/location/task", () => ({ BACKGROUND_LOCATION_TASK: "hkr-background-location" }));
jest.mock("expo-notifications", () => jest.requireActual("./notificationsMock").makeNotificationsMock());
jest.mock("expo-intent-launcher", () => ({ startActivityAsync: jest.fn(async () => undefined), ActivityAction: {} }));

const mockOs = { fg: "undetermined", bg: "undetermined", fgCanAskAgain: true, bgCanAskAgain: true };
jest.mock("expo-location", () => ({
  PermissionStatus: { GRANTED: "granted", DENIED: "denied", UNDETERMINED: "undetermined" },
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: mockOs.fg, canAskAgain: mockOs.fgCanAskAgain })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({ status: mockOs.bg, canAskAgain: mockOs.bgCanAskAgain })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted", canAskAgain: true })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({ status: "granted", canAskAgain: true })),
}));

const requestFg = Location.requestForegroundPermissionsAsync as jest.Mock;
const requestBg = Location.requestBackgroundPermissionsAsync as jest.Mock;
const getNotifications = Notifications.getPermissionsAsync as jest.Mock;
const requestNotifications = Notifications.requestPermissionsAsync as jest.Mock;
let openSettings: jest.SpyInstance;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  resetDisclosureStateForTests();
  Object.assign(mockOs, { fg: "undetermined", bg: "undetermined", fgCanAskAgain: true, bgCanAskAgain: true });
  getNotifications.mockResolvedValue({ status: "granted" });
  openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
});

afterEach(() => {
  openSettings.mockRestore();
});

/** Nothing on this screen may raise a location prompt, whatever was pressed. */
function expectNoLocationPrompt(): void {
  expect(requestFg).not.toHaveBeenCalled();
  expect(requestBg).not.toHaveBeenCalled();
}

describe("Location — always -> Fix", () => {
  test("opens the disclosure and asks for NOTHING itself — a fresh install has not been told what the location is for", async () => {
    const { tree } = await renderScreen(React.createElement(PermissionsScreen));
    expect(allText(tree)).toContain("Not asked yet");

    await press(tree, "Fix");

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith("/disclosure");
    expectNoLocationPrompt();
    expect(openSettings).not.toHaveBeenCalled();
  });

  test("a rider who accepted the disclosure before is still shown it: a permission is missing, and it comes before the OS asks again", async () => {
    await recordDisclosureAccepted();
    Object.assign(mockOs, { fg: "granted", bg: "denied", bgCanAskAgain: true });
    const { tree } = await renderScreen(React.createElement(PermissionsScreen));

    await press(tree, "Fix");

    expect(mockPush).toHaveBeenCalledWith("/disclosure");
    expectNoLocationPrompt();
  });

  test("foreground denied once but the OS will ask again: the disclosure, not Settings", async () => {
    Object.assign(mockOs, { fg: "denied", fgCanAskAgain: true });
    const { tree } = await renderScreen(React.createElement(PermissionsScreen));

    await press(tree, "Fix");

    expect(mockPush).toHaveBeenCalledWith("/disclosure");
    expect(openSettings).not.toHaveBeenCalled();
  });

  test("foreground denied for good: the phone's Settings — a disclosure would lead to a prompt that cannot appear", async () => {
    Object.assign(mockOs, { fg: "denied", fgCanAskAgain: false });
    const { tree } = await renderScreen(React.createElement(PermissionsScreen));

    await press(tree, "Fix");

    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
    expectNoLocationPrompt();
  });

  test("background denied for good (foreground held): Settings, where 'Allow all the time' lives", async () => {
    Object.assign(mockOs, { fg: "granted", bg: "denied", bgCanAskAgain: false });
    const { tree } = await renderScreen(React.createElement(PermissionsScreen));

    await press(tree, "Fix");

    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });

  test("everything granted: the row is neither 'Not asked yet' nor 'Off' and there is nothing to Fix for location (only the battery row keeps a button)", async () => {
    Object.assign(mockOs, { fg: "granted", bg: "granted" });
    const { tree } = await renderScreen(React.createElement(PermissionsScreen));

    expect(allText(tree)).not.toContain("Not asked yet");
    expect(allText(tree)).not.toContain("Off");
    expect(findControl(tree, "Fix")).toBeUndefined();
    expect(findControl(tree, "Turn off battery optimisation")).toBeDefined();
  });
});

describe("the notifications row is unchanged", () => {
  test("Fix asks for the notification permission (an OS dialog is the whole ask), and a refusal opens Settings", async () => {
    getNotifications.mockResolvedValue({ status: "denied" });
    requestNotifications.mockResolvedValue({ status: "denied" });
    Object.assign(mockOs, { fg: "granted", bg: "granted" });
    const { tree } = await renderScreen(React.createElement(PermissionsScreen));

    await press(tree, "Fix");

    expect(requestNotifications).toHaveBeenCalledTimes(1);
    expect(openSettings).toHaveBeenCalledTimes(1);
    expectNoLocationPrompt();
  });
});
