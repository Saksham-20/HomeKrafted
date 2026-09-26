/**
 * The disclosure screen (`app/(app)/disclosure.tsx`) — the ONE place a location prompt is raised.
 *
 * What it must do (Google Play: the prominent disclosure comes before the location runtime prompt;
 * docs/RIDER-PLAY-LISTING.md §4.3):
 *  - say what is collected, when, what for, who sees it, and that it stops when the rider goes
 *    offline — in words that match what the product does (`test/disclosureCopy.spec.ts` pins the
 *    facts; this spec pins that they are on the screen);
 *  - request NOTHING on its own, and nothing on "Not now";
 *  - on Continue: record the acceptance FIRST, then ask for foreground, then for background, then
 *    go back — and go back even when a prompt fails, so a rider is never stranded on it.
 *
 * `expo-location` is a fake that logs every call; "the acceptance was recorded before the first
 * prompt" is read off jest's own global call order (`mock.invocationCallOrder`).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import React, { act } from "react";

import { DISCLOSURE_STORAGE_KEY, hasAcceptedDisclosure, resetDisclosureStateForTests } from "@/location/disclosure";
import { reportError } from "@/platform/reporter";
import DisclosureScreen from "../app/(app)/disclosure";
import { allText, findControl, isDisabled, press, renderScreen, requireControl } from "./render";

const mockBack = jest.fn();
jest.mock("expo-router", () => ({ router: { back: (...args: unknown[]) => mockBack(...args) } }));
jest.mock("@/location/task", () => ({ BACKGROUND_LOCATION_TASK: "hkr-background-location" }));
jest.mock("@/platform/reporter", () => ({ reportError: jest.fn() }));

const mockOs = { fg: "undetermined", bg: "undetermined", answerFg: "granted", answerBg: "granted" };
jest.mock("expo-location", () => ({
  PermissionStatus: { GRANTED: "granted", DENIED: "denied", UNDETERMINED: "undetermined" },
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: mockOs.fg, canAskAgain: true })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({ status: mockOs.bg, canAskAgain: true })),
  requestForegroundPermissionsAsync: jest.fn(async () => {
    mockOs.fg = mockOs.answerFg;
    return { status: mockOs.fg, canAskAgain: true };
  }),
  requestBackgroundPermissionsAsync: jest.fn(async () => {
    mockOs.bg = mockOs.answerBg;
    return { status: mockOs.bg, canAskAgain: true };
  }),
}));

const requestFg = Location.requestForegroundPermissionsAsync as jest.Mock;
const requestBg = Location.requestBackgroundPermissionsAsync as jest.Mock;
const setItem = AsyncStorage.setItem as jest.Mock;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  resetDisclosureStateForTests();
  Object.assign(mockOs, { fg: "undetermined", bg: "undetermined", answerFg: "granted", answerBg: "granted" });
});

/** The write of the acceptance record, among any other AsyncStorage writes. */
function acceptanceWriteOrder(): number {
  const index = setItem.mock.calls.findIndex(([key]) => key === DISCLOSURE_STORAGE_KEY);
  if (index === -1) throw new Error("the acceptance was never written");
  return setItem.mock.invocationCallOrder[index];
}

describe("what the screen says", () => {
  test("a title, four labelled sections and the line about going offline — exactly the English wording the listing shows", async () => {
    const { tree } = await renderScreen(React.createElement(DisclosureScreen));
    const text = allText(tree);

    expect(text).toContain("Using your location");
    expect(text).toContain("What we collect");
    expect(text).toContain("Your precise location, in the background — when the app is closed or your screen is off.");
    expect(text).toContain("When");
    expect(text).toContain("Only while you're online, or on a delivery. Never while you're offline.");
    expect(text).toContain("What it's used for");
    expect(text).toContain(
      "To offer you deliveries near where you are; to send your latest position if you press SOS; and so our team can see the route of one delivery if something goes wrong.",
    );
    expect(text).toContain("Who sees it");
    expect(text).toContain(
      "Homekrafted staff who dispatch orders and handle safety alerts. It is not shown to buyers or kitchens. The location trail we save is deleted after 30 days.",
    );
    expect(text).toContain("It stops the moment you go offline.");
  });

  test("makes no claim the product does not keep: no ETA, no 'buyers can see', no arrival check", async () => {
    const { tree } = await renderScreen(React.createElement(DisclosureScreen));
    const text = allText(tree);

    expect(text).not.toMatch(/\bETA\b/);
    expect(text).not.toMatch(/buyers can see/i);
    expect(text).not.toMatch(/arrival/i);
  });

  test("offers exactly two ways out: Continue and Not now", async () => {
    const { tree } = await renderScreen(React.createElement(DisclosureScreen));

    expect(findControl(tree, "Continue")).toBeDefined();
    expect(findControl(tree, "Not now")).toBeDefined();
  });
});

describe("opening the screen", () => {
  test("asks for nothing and records nothing — showing the disclosure is not accepting it", async () => {
    await renderScreen(React.createElement(DisclosureScreen));

    expect(requestFg).not.toHaveBeenCalled();
    expect(requestBg).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    await expect(hasAcceptedDisclosure()).resolves.toBe(false);
  });
});

describe("Not now", () => {
  test("goes back and requests NOTHING, and records nothing — the next Go online shows this screen again", async () => {
    const { tree } = await renderScreen(React.createElement(DisclosureScreen));

    await press(tree, "Not now");

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(requestFg).not.toHaveBeenCalled();
    expect(requestBg).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    await expect(hasAcceptedDisclosure()).resolves.toBe(false);
  });
});

describe("Continue", () => {
  test("records the acceptance, then asks foreground, then background, then goes back — in that order", async () => {
    const { tree } = await renderScreen(React.createElement(DisclosureScreen));

    await press(tree, "Continue");

    expect(requestFg).toHaveBeenCalledTimes(1);
    expect(requestBg).toHaveBeenCalledTimes(1);
    // Nothing is asked before the acceptance is on record, and foreground precedes background.
    expect(acceptanceWriteOrder()).toBeLessThan(requestFg.mock.invocationCallOrder[0]);
    expect(requestFg.mock.invocationCallOrder[0]).toBeLessThan(requestBg.mock.invocationCallOrder[0]);
    expect(mockBack.mock.invocationCallOrder[0]).toBeGreaterThan(requestBg.mock.invocationCallOrder[0]);
    expect(mockBack).toHaveBeenCalledTimes(1);
    await expect(hasAcceptedDisclosure()).resolves.toBe(true);
    expect(JSON.parse((await AsyncStorage.getItem(DISCLOSURE_STORAGE_KEY)) as string)).toEqual({
      accepted: true,
      at: expect.any(String),
    });
  });

  test("foreground refused: background is not asked for, and the rider still goes back", async () => {
    mockOs.answerFg = "denied";
    const { tree } = await renderScreen(React.createElement(DisclosureScreen));

    await press(tree, "Continue");

    expect(requestFg).toHaveBeenCalledTimes(1);
    expect(requestBg).not.toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  test("foreground already granted (a rider who only lacks 'Allow all the time'): only that choice is put to them", async () => {
    mockOs.fg = "granted";
    const { tree } = await renderScreen(React.createElement(DisclosureScreen));

    await press(tree, "Continue");

    expect(requestFg).not.toHaveBeenCalled();
    expect(requestBg).toHaveBeenCalledTimes(1);
  });

  test("a prompt that throws does not strand the rider on this screen: it is reported and the screen goes back", async () => {
    requestFg.mockRejectedValueOnce(new Error("native module unavailable"));
    const { tree } = await renderScreen(React.createElement(DisclosureScreen));

    await press(tree, "Continue");

    expect(reportError).toHaveBeenCalledTimes(1);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  test("while the prompts are open Continue is busy and Not now is disabled — a second press cannot start a second round", async () => {
    let release!: () => void;
    requestFg.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ status: "granted", canAskAgain: true });
        }),
    );
    const { tree } = await renderScreen(React.createElement(DisclosureScreen));

    // Start Continue without waiting for it: the fake OS is holding the foreground prompt open.
    let pending!: Promise<void>;
    await act(async () => {
      pending = Promise.resolve(requireControl(tree, "Continue").props.onPress());
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(isDisabled(requireControl(tree, "Not now"))).toBe(true);
    expect(mockBack).not.toHaveBeenCalled();

    await act(async () => {
      release();
      await pending;
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(requestFg).toHaveBeenCalledTimes(1);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
