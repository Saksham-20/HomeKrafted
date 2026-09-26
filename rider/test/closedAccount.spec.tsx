/**
 * A closed rider account (docs/RIDER-APP.md R4: admin deactivation, which
 * stamps `exitedAt`): the app shows a plain "closed" screen pointing at
 * support and never renders the go-online control.
 *
 * Also the sibling rule for a pending deletion request — the server forced
 * the rider offline, so Home says so and does not offer to go back on duty
 * until the request is cancelled.
 */
import React from "react";
import { Linking } from "react-native";

import { getRiderLegal } from "@/api/legal";
import { getMe, getZones } from "@/api/rider";
import { isAccountClosed } from "@/account/closed";
import { useDuty } from "@/duty/useDuty";
import Gate from "../app/index";
import StatusScreen from "../app/(onboarding)/status";
import HomeScreen from "../app/(app)/(tabs)/index";
import { makeLegal, makeRiderMe } from "./fixtures";
import { allText, findControl, isDisabled, press, renderScreen, requireControl } from "./render";

const mockRedirects: string[] = [];
const mockPush = jest.fn();
const mockSignOut = jest.fn();
jest.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => {
    mockRedirects.push(href);
    return null;
  },
  router: { push: (...args: unknown[]) => mockPush(...args), replace: jest.fn() },
  useFocusEffect: () => undefined,
}));
jest.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ isSignedIn: true, signOut: mockSignOut }) }));
jest.mock("@/i18n", () => ({ ...jest.requireActual("@/i18n"), hasConfirmedLanguage: async () => true }));
jest.mock("@/api/rider", () => ({ getMe: jest.fn(), getZones: jest.fn(async () => []) }));
jest.mock("@/api/legal", () => ({ getRiderLegal: jest.fn() }));
jest.mock("@/api/jobs", () => ({ getActiveJob: jest.fn(async () => null) }));
jest.mock("@/api/offers", () => ({ acceptOffer: jest.fn(), declineOffer: jest.fn() }));
// The offer modal pulls in expo-audio (a native module); no offer is ever shown here.
jest.mock("@/components/OfferModal", () => ({ OfferModal: () => null }));
jest.mock("@/offers/useOfferPolling", () => ({ useCurrentOffer: () => ({ data: null, refetch: jest.fn() }) }));
jest.mock("@/location/queueStore", () => ({ flushQueue: jest.fn(async () => undefined) }));
// Home now imports the once-only notification ask (pulls in expo-notifications). Nothing here goes online.
jest.mock("@/push/askOnce", () => ({ askForNotificationsOnce: jest.fn(async () => ({ asked: false, reason: "already_asked" })) }));
jest.mock("@/duty/useDuty", () => ({
  useDuty: jest.fn((initial: boolean) => ({ isOnline: initial, busy: false, goOnline: jest.fn(), goOffline: jest.fn() })),
}));

const getMeMock = getMe as jest.Mock;
const legalMock = getRiderLegal as jest.Mock;
const dutyMock = useDuty as jest.Mock;
let openURL: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  mockRedirects.length = 0;
  legalMock.mockResolvedValue(makeLegal());
  (getZones as jest.Mock).mockResolvedValue([]);
  openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
});

afterEach(() => {
  openURL.mockRestore();
});

describe("isAccountClosed", () => {
  test("deactivated is closed, and so is anything with an exit date — suspended and approved are not", () => {
    expect(isAccountClosed({ status: "deactivated", exitedAt: null })).toBe(true);
    expect(isAccountClosed({ status: "approved", exitedAt: "2026-09-20T00:00:00.000Z" })).toBe(true);
    expect(isAccountClosed({ status: "deactivated" })).toBe(true);
    expect(isAccountClosed({ status: "suspended", exitedAt: null })).toBe(false);
    expect(isAccountClosed({ status: "approved", exitedAt: null })).toBe(false);
    expect(isAccountClosed({ status: "approved" })).toBe(false);
  });
});

describe("the closed-account screen", () => {
  test("a deactivated rider is told the account is closed — not 'paused' — with the admin's reason verbatim, and no go-online control", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "deactivated", statusNote: "Repeated unpaid cash. Contact support to discuss." }));
    const { tree } = await renderScreen(React.createElement(StatusScreen));

    expect(allText(tree)).toContain("Your rider account is closed");
    expect(allText(tree)).toContain("You're no longer on duty and won't get orders");
    expect(allText(tree)).toContain("Repeated unpaid cash. Contact support to discuss.");
    expect(allText(tree)).not.toContain("Your account is paused");
    expect(findControl(tree, "Go online")).toBeUndefined();
    expect(mockRedirects).toEqual([]);
  });

  test("an exit date closes the account even when the status still says approved", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "approved", exitedAt: "2026-09-20T00:00:00.000Z" }));
    const { tree } = await renderScreen(React.createElement(StatusScreen));

    expect(allText(tree)).toContain("Your rider account is closed");
    expect(mockRedirects).toEqual([]);
  });

  test("support is a ticket always: Write to support opens the form filed under 'My account or documents'", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "deactivated" }));
    const { tree } = await renderScreen(React.createElement(StatusScreen));

    await press(tree, "Write to support");
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/account/tickets/new", params: { category: "account_documents" } });
  });

  test("Call support appears only when the platform published a number, and dials exactly that number", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "deactivated" }));
    legalMock.mockResolvedValue(makeLegal({ supportPhone: null }));
    const without = await renderScreen(React.createElement(StatusScreen));
    expect(findControl(without.tree, "Call support")).toBeUndefined();

    legalMock.mockResolvedValue(makeLegal({ supportPhone: "+91 98765 43210" }));
    const withPhone = await renderScreen(React.createElement(StatusScreen));
    await press(withPhone.tree, "Call support");
    expect(openURL).toHaveBeenCalledWith("tel:+919876543210");
  });

  test("a failed legal read does not block the screen — it just has no call button", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "deactivated" }));
    legalMock.mockRejectedValue(new Error("offline"));
    const { tree } = await renderScreen(React.createElement(StatusScreen));

    expect(allText(tree)).toContain("Your rider account is closed");
    expect(findControl(tree, "Call support")).toBeUndefined();
    expect(findControl(tree, "Write to support")).toBeDefined();
  });

  test("their own data stays reachable (the right to a copy does not end with the engagement), and so does signing out", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "deactivated" }));
    const { tree } = await renderScreen(React.createElement(StatusScreen));

    await press(tree, "Your data");
    expect(mockPush).toHaveBeenCalledWith("/account/data");
    await press(tree, "Sign out");
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  test("a suspended rider keeps the old 'paused' screen — that is a pause with a way back, not a closure", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "suspended" }));
    const { tree } = await renderScreen(React.createElement(StatusScreen));

    expect(allText(tree)).toContain("Your account is paused");
    expect(allText(tree)).not.toContain("closed");
  });
});

describe("the gate", () => {
  test("a deactivated rider, or one with an exit date, is sent to the status screen — never into the app", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "deactivated" }));
    await renderScreen(React.createElement(Gate));
    expect(mockRedirects).toEqual(["/(onboarding)/status"]);

    mockRedirects.length = 0;
    getMeMock.mockResolvedValue(makeRiderMe({ status: "approved", exitedAt: "2026-09-20T00:00:00.000Z" }));
    await renderScreen(React.createElement(Gate));
    expect(mockRedirects).toEqual(["/(onboarding)/status"]);
  });

  test("an approved rider with no exit date goes into the app", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "approved" }));
    await renderScreen(React.createElement(Gate));
    expect(mockRedirects).toEqual(["/(app)"]);
  });
});

describe("Home", () => {
  test("an approved, open account renders the go-online control", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    expect(findControl(tree, "Go online")).toBeDefined();
    expect(isDisabled(requireControl(tree, "Go online"))).toBe(false);
    expect(mockRedirects).toEqual([]);
  });

  test("a closed account never renders the go-online control — Home hands it back to the status screen, and the duty hook never runs", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "deactivated", exitedAt: "2026-09-20T00:00:00.000Z" }));
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    expect(mockRedirects).toEqual(["/(onboarding)/status"]);
    expect(findControl(tree, "Go online")).toBeUndefined();
    expect(dutyMock).not.toHaveBeenCalled();
  });

  test("with a deletion request open the rider is told they are offline and Go online is disabled until it is cancelled", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ deletionRequestedAt: "2026-09-24T10:00:00.000Z" }));
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    expect(allText(tree)).toContain("You've asked us to delete your account");
    expect(isDisabled(requireControl(tree, "Go online"))).toBe(true);
  });
});
