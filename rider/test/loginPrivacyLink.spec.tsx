/**
 * The sign-in screen carries a link to the rider Privacy Policy — where the phone number is first
 * typed (docs/RIDER-PLAY-LISTING.md §10.2 item 13; Google Play wants the policy reachable in the app
 * at that point).
 *
 * `GET /rider/legal`, where every other screen gets its document addresses, is `@Roles('rider')`
 * and so cannot be read before sign-in. The address is built from the API's origin instead
 * (`src/legal/publicLinks.ts`), with the path the server serves it on — read out of the server's own
 * file here, so the two cannot drift. A build whose API is not on a public https origin (the
 * emulator's `http://10.0.2.2:4000`) draws no link rather than one that cannot open.
 *
 * The link must not disturb the screen it sits on: the phone field, the Send-code button and its
 * rules are `phoneFields.spec.tsx`'s and are re-checked here for the two stages of the form.
 */
import fs from "fs";
import path from "path";
import React from "react";
import { Linking, StyleSheet } from "react-native";

import { LegalLink } from "@/components/LegalLink";
import { publicPrivacyUrl, RIDER_PRIVACY_PATH } from "@/legal/publicLinks";
import { colors } from "@/theme";
import Login from "../app/login";
import { allText, findControl, isDisabled, press, renderScreen, requireControl, typeInto } from "./render";

jest.mock("expo-router", () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ signIn: jest.fn(), signOut: jest.fn() }) }));
jest.mock("@/api/auth", () => ({ requestOtp: jest.fn(async () => ({ message: "sent" })), verifyOtp: jest.fn() }));
jest.mock("@/api/rider", () => ({ enrolRider: jest.fn() }));

const LABEL = "Read the Privacy Policy";
const PRODUCTION_URL = "https://homekrafted.in/rider/privacy";
let openURL: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
});

afterEach(() => {
  openURL.mockRestore();
});

describe("publicPrivacyUrl", () => {
  test.each([
    ["the production origin", "https://homekrafted.in", PRODUCTION_URL],
    ["a staging origin with a port", "https://staging.homekrafted.in:8443", "https://staging.homekrafted.in:8443/rider/privacy"],
  ])("%s -> its /rider/privacy", (_name, origin, expected) => {
    expect(publicPrivacyUrl(origin)).toBe(expected);
  });

  test.each([
    ["the Android emulator's localhost", "http://10.0.2.2:4000"],
    ["a LAN address over http", "http://192.168.1.20:4000"],
    ["nothing", ""],
    ["something that is not an origin", "homekrafted.in"],
    ["an origin with a path", "https://homekrafted.in/api/v1"],
  ])("%s -> no link at all, rather than one that cannot open", (_name, origin) => {
    expect(publicPrivacyUrl(origin)).toBeNull();
  });

  test("with no override it follows this build's API origin (the default is production's)", () => {
    expect(publicPrivacyUrl()).toBe(PRODUCTION_URL);
  });

  test("the path is the one the server puts in GET /rider/legal", () => {
    const server = fs.readFileSync(path.resolve(__dirname, "..", "..", "server", "src", "rider", "legal-versions.ts"), "utf8");
    const serverPath = /privacyUrl: `\$\{site\}(\/[^`]+)`/.exec(server)?.[1];

    expect(serverPath).toBeDefined();
    expect(RIDER_PRIVACY_PATH).toBe(serverPath);
  });
});

describe("the sign-in screen", () => {
  test("has the link where the phone number is typed", async () => {
    const { tree } = await renderScreen(React.createElement(Login));

    expect(findControl(tree, LABEL)).toBeDefined();
  });

  test("...and it is still there after a code has been sent — the number is on screen the whole time", async () => {
    const { tree } = await renderScreen(React.createElement(Login));
    await typeInto(tree, "Mobile number", "98450 12345");
    await press(tree, "Send me a code");

    expect(findControl(tree, "Verify and continue")).toBeDefined();
    expect(findControl(tree, LABEL)).toBeDefined();
  });

  test("pressing it opens the policy's address, and nothing else happens (no request, no sign-in step)", async () => {
    const { tree } = await renderScreen(React.createElement(Login));

    await press(tree, LABEL);

    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith(PRODUCTION_URL);
    expect(findControl(tree, "Send me a code")).toBeDefined();
  });

  test("a phone that cannot open it shows the address as text, to copy — the link must never be a button that silently does nothing", async () => {
    openURL.mockRejectedValue(new Error("no browser"));
    const { tree } = await renderScreen(React.createElement(Login));

    await press(tree, LABEL);

    expect(allText(tree)).toContain(PRODUCTION_URL);
  });

  test("it does not disturb the form: the field and the button are where they were, and the button still waits for a valid number", async () => {
    const { tree } = await renderScreen(React.createElement(Login));

    expect(isDisabled(requireControl(tree, "Send me a code"))).toBe(true);
    await typeInto(tree, "Mobile number", "98450 12345");
    expect(isDisabled(requireControl(tree, "Send me a code"))).toBe(false);
  });

  test("it is the quiet kind of button — no fill, no border — so the one primary action on the screen is still Send me a code", async () => {
    const { tree } = await renderScreen(React.createElement(Login));

    const link = StyleSheet.flatten(requireControl(tree, LABEL).props.style);
    const primary = StyleSheet.flatten(requireControl(tree, "Send me a code").props.style);

    expect(link.backgroundColor).toBe("transparent");
    expect(link.borderWidth).toBeUndefined();
    expect(primary.backgroundColor).toBe(colors.pine);
    // Same tap target as every other button (56): a rider's thumb, gloves and sun (docs/RIDER-APP.md §5).
    expect(link.minHeight).toBe(56);
  });
});

describe("LegalLink keeps its boxed look wherever `variant` is not asked for (the consent step's two links)", () => {
  test("the default is the secondary button: a surface fill and a border", async () => {
    const { tree } = await renderScreen(React.createElement(LegalLink, { label: "Read the Rider Agreement", url: "https://example.test/a" }));

    const style = StyleSheet.flatten(requireControl(tree, "Read the Rider Agreement").props.style);

    expect(style.backgroundColor).toBe(colors.surface);
    expect(style.borderWidth).toBe(1);
  });
});

describe("the label", () => {
  test("is the consent step's own string, translated in Hindi and Punjabi already", () => {
    const { translate } = jest.requireActual("@/i18n") as typeof import("@/i18n");

    expect(translate("consents.readPrivacy", "en")).toBe(LABEL);
    expect(translate("consents.readPrivacy", "hi")).toBe("गोपनीयता नीति पढ़ें");
    expect(translate("consents.readPrivacy", "pa")).toBe("ਪਰਦੇਦਾਰੀ ਨੀਤੀ ਪੜ੍ਹੋ");
  });
});
