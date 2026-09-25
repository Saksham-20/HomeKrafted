/**
 * Account and Help after R4: every legal link and every phone number comes
 * from `GET /rider/legal` — the app carries no placeholder of either — a
 * null support number hides "Call support" and leaves tickets, and the
 * "coming soon" panels for data and deletion are gone.
 */
import React from "react";
import { Linking } from "react-native";

import { getRiderLegal } from "@/api/legal";
import { getMe, getZones } from "@/api/rider";
import AccountScreen from "../app/(app)/(tabs)/account";
import HelpScreen from "../app/(app)/account/help";
import { makeLegal, makeRiderMe } from "./fixtures";
import { allText, findControl, flush, press, renderScreen } from "./render";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...args: unknown[]) => mockPush(...args), replace: jest.fn() } }));
jest.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ user: { phone: "9876543210" }, signOut: jest.fn() }) }));
jest.mock("@/audio/ring", () => ({ useOfferRing: () => undefined }));
jest.mock("@/api/rider", () => ({ getMe: jest.fn(), getZones: jest.fn() }));
jest.mock("@/api/legal", () => ({ getRiderLegal: jest.fn() }));

const legalMock = getRiderLegal as jest.Mock;
let openURL: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  (getMe as jest.Mock).mockResolvedValue(makeRiderMe({ fullName: "Ravi Kumar", vehicleType: "motorcycle" }));
  (getZones as jest.Mock).mockResolvedValue([]);
  legalMock.mockResolvedValue(makeLegal());
  openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
});

afterEach(() => {
  openURL.mockRestore();
});

describe("Account", () => {
  test("the Rider Agreement and Privacy Policy rows open the URLs the server gave", async () => {
    legalMock.mockResolvedValue(
      makeLegal({ agreementUrl: "https://example.test/rider/terms", privacyUrl: "https://example.test/rider/privacy" }),
    );
    const { tree } = await renderScreen(React.createElement(AccountScreen));

    await press(tree, "Rider Agreement");
    expect(openURL).toHaveBeenLastCalledWith("https://example.test/rider/terms");
    await press(tree, "Privacy Policy");
    expect(openURL).toHaveBeenLastCalledWith("https://example.test/rider/privacy");
  });

  test("when a document cannot be opened the address is printed for the rider to copy", async () => {
    openURL.mockRejectedValue(new Error("no browser"));
    const { tree } = await renderScreen(React.createElement(AccountScreen));

    await press(tree, "Rider Agreement");
    await flush();
    expect(allText(tree)).toContain("copy the address below");
    expect(allText(tree)).toContain("https://homekrafted.in/rider/terms");
  });

  test("a failed legal read is a Try again notice in the Legal section — never rows that open a guessed address", async () => {
    legalMock.mockRejectedValueOnce(new Error("offline"));
    const { tree } = await renderScreen(React.createElement(AccountScreen));

    expect(allText(tree)).toContain("We couldn't load the legal documents.");
    expect(findControl(tree, "Rider Agreement")).toBeUndefined();
    expect(findControl(tree, "Privacy Policy")).toBeUndefined();

    await press(tree, "Try again");
    expect(findControl(tree, "Rider Agreement")).toBeDefined();
  });

  test("Call support is hidden while the platform has published no number — and the ticket button remains", async () => {
    legalMock.mockResolvedValue(makeLegal({ supportPhone: null }));
    const { tree } = await renderScreen(React.createElement(AccountScreen));

    expect(findControl(tree, "Call support")).toBeUndefined();
    expect(findControl(tree, "Raise a ticket")).toBeDefined();
  });

  test("with a published number, Call support dials exactly it", async () => {
    legalMock.mockResolvedValue(makeLegal({ supportPhone: "+91 172 400 1234" }));
    const { tree } = await renderScreen(React.createElement(AccountScreen));

    await press(tree, "Call support");
    expect(openURL).toHaveBeenCalledWith("tel:+911724001234");
  });

  test("a vehicle, bank or zone change opens a ticket already filed under 'My account or documents'", async () => {
    const { tree } = await renderScreen(React.createElement(AccountScreen));

    await press(tree, "Raise a ticket");
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/account/tickets/new", params: { category: "account_documents" } });
  });

  test("Your data is one real entry now — the 'coming soon' panels are gone — and it shows when a deletion request is open", async () => {
    const first = await renderScreen(React.createElement(AccountScreen));
    expect(allText(first.tree)).not.toContain("Not available in the app yet");
    expect(findControl(first.tree, "Download my data")).toBeUndefined();
    await press(first.tree, "Your data");
    expect(mockPush).toHaveBeenCalledWith("/account/data");
    expect(allText(first.tree)).not.toContain("Deletion requested");

    (getMe as jest.Mock).mockResolvedValue(makeRiderMe({ deletionRequestedAt: "2026-09-24T10:00:00.000Z" }));
    const second = await renderScreen(React.createElement(AccountScreen));
    expect(allText(second.tree)).toContain("Deletion requested");
  });

  test("Help has a way to reach the ticket list", async () => {
    const { tree } = await renderScreen(React.createElement(AccountScreen));
    await press(tree, "My support tickets");
    expect(mockPush).toHaveBeenCalledWith("/account/tickets");
  });
});

describe("Help", () => {
  test("the primary action is raising a ticket; the list of tickets is one tap away", async () => {
    const { tree } = await renderScreen(React.createElement(HelpScreen));

    await press(tree, "Raise a ticket");
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: "/account/tickets/new", params: {} });
    await press(tree, "My support tickets");
    expect(mockPush).toHaveBeenLastCalledWith("/account/tickets");
  });

  test("Call support shows only with a server-published number, and there is no hardcoded fallback number anywhere on the screen", async () => {
    legalMock.mockResolvedValue(makeLegal({ supportPhone: null }));
    const without = await renderScreen(React.createElement(HelpScreen));
    expect(findControl(without.tree, "Call support")).toBeUndefined();
    expect(allText(without.tree)).not.toContain("4718 2020");

    legalMock.mockResolvedValue(makeLegal({ supportPhone: "+91 98765 43210" }));
    const withPhone = await renderScreen(React.createElement(HelpScreen));
    await press(withPhone.tree, "Call support");
    expect(openURL).toHaveBeenCalledWith("tel:+919876543210");
  });
});
