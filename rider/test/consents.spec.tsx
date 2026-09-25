/**
 * The consent step (docs/RIDER-APP.md R4): the versions it records come
 * from `GET /rider/legal`, never from the app.
 *
 * Every expected value below is written out by hand from the fixture in
 * `test/fixtures.ts` (agreement `2026-09-25.1`, privacy `2026-09-25.2`).
 */
import React from "react";
import { Linking } from "react-native";

import { ApiError } from "@/api/http";
import { getRiderLegal } from "@/api/legal";
import { getMe, submitConsents } from "@/api/rider";
import type { RiderConsentState } from "@/api/types";
import {
  allConsentsChecked,
  buildConsentsRequest,
  initialConsentChecks,
  legalVersionKey,
  NO_CONSENT_CHECKS,
} from "@/onboarding/consents";
import ConsentsStep from "../app/(onboarding)/consents";
import { makeLegal, makeRiderMe } from "./fixtures";
import { allText, findCheckboxes, flush, isDisabled, press, renderScreen, requireControl } from "./render";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...args: unknown[]) => mockPush(...args), replace: jest.fn() } }));
jest.mock("@/api/legal", () => ({ getRiderLegal: jest.fn() }));
jest.mock("@/api/rider", () => ({ getMe: jest.fn(), submitConsents: jest.fn() }));

const getLegalMock = getRiderLegal as jest.Mock;
const getMeMock = getMe as jest.Mock;
const submitMock = submitConsents as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  getMeMock.mockResolvedValue(makeRiderMe({ status: "applied" }));
});

describe("consent step — pure rules", () => {
  const accepted = "2026-09-01T00:00:00.000Z";

  test("nothing is checked until the versions are known, even for a rider who accepted before", () => {
    const consents: RiderConsentState = {
      agreementVersion: "2026-09-25.1",
      agreementAcceptedAt: accepted,
      privacyVersion: "2026-09-25.2",
      privacyAcceptedAt: accepted,
      locationConsentAt: accepted,
      bgvConsentAt: accepted,
    };
    expect(initialConsentChecks(consents, null)).toEqual(NO_CONSENT_CHECKS);
  });

  test("a document is pre-checked only when the rider accepted exactly the version in force", () => {
    const consents: RiderConsentState = {
      agreementVersion: "draft-2026-09-14",
      agreementAcceptedAt: accepted,
      privacyVersion: "2026-09-25.2",
      privacyAcceptedAt: accepted,
    };
    expect(initialConsentChecks(consents, makeLegal())).toEqual({
      agreement: false,
      privacy: true,
      location: false,
      bgv: false,
    });
  });

  test("the request carries the server's versions and the rider's two ticks, nothing else", () => {
    expect(
      buildConsentsRequest(makeLegal(), { agreement: true, privacy: true, location: true, bgv: false }),
    ).toEqual({ agreementVersion: "2026-09-25.1", privacyVersion: "2026-09-25.2", location: true, bgv: false });
  });

  test("all four must be ticked, and a change of either version changes the key ticks are tied to", () => {
    expect(allConsentsChecked({ agreement: true, privacy: true, location: true, bgv: true })).toBe(true);
    expect(allConsentsChecked({ agreement: true, privacy: true, location: true, bgv: false })).toBe(false);
    expect(legalVersionKey(null)).toBe("");
    expect(legalVersionKey(makeLegal())).not.toBe(legalVersionKey(makeLegal({ privacyVersion: "2026-10-01.1" })));
  });
});

describe("consent step — the screen", () => {
  test("while the versions have not arrived, every checkbox is disabled and unchecked, and Continue is disabled", async () => {
    getLegalMock.mockReturnValue(new Promise(() => undefined));
    const { tree } = await renderScreen(React.createElement(ConsentsStep));

    const boxes = findCheckboxes(tree);
    expect(boxes).toHaveLength(4);
    for (const box of boxes) {
      expect(box.props.accessibilityState).toMatchObject({ checked: false, disabled: true });
    }
    expect(isDisabled(requireControl(tree, "Continue"))).toBe(true);
    expect(allText(tree)).toContain("Getting the latest documents");
  });

  test("a failed legal read is a Try again notice, keeps every checkbox disabled, and Try again asks again", async () => {
    getLegalMock.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR", "You appear to be offline."));
    getLegalMock.mockReturnValueOnce(new Promise(() => undefined));
    const { tree } = await renderScreen(React.createElement(ConsentsStep));

    expect(allText(tree)).toContain("couldn't load the latest Rider Agreement");
    for (const box of findCheckboxes(tree)) {
      expect(box.props.accessibilityState).toMatchObject({ checked: false, disabled: true });
    }
    expect(getLegalMock).toHaveBeenCalledTimes(1);

    await press(tree, "Try again");
    expect(getLegalMock).toHaveBeenCalledTimes(2);
  });

  test("once the versions arrive the boxes enable; a rider who accepted an OLDER agreement version starts unticked for it", async () => {
    getLegalMock.mockResolvedValue(makeLegal());
    getMeMock.mockResolvedValue(
      makeRiderMe({
        status: "applied",
        consents: {
          agreementVersion: "draft-2026-09-14",
          agreementAcceptedAt: "2026-09-14T00:00:00.000Z",
          privacyVersion: "2026-09-25.2",
          privacyAcceptedAt: "2026-09-25T00:00:00.000Z",
        },
      }),
    );
    const { tree } = await renderScreen(React.createElement(ConsentsStep));

    const [agreement, privacy, location, bgv] = findCheckboxes(tree);
    expect(agreement.props.accessibilityState).toMatchObject({ checked: false, disabled: false });
    expect(privacy.props.accessibilityState).toMatchObject({ checked: true, disabled: false });
    expect(location.props.accessibilityState).toMatchObject({ checked: false, disabled: false });
    expect(bgv.props.accessibilityState).toMatchObject({ checked: false, disabled: false });
    expect(allText(tree)).toContain("Version 2026-09-25.1");
    expect(allText(tree)).toContain("25 September 2026");
  });

  test("Continue posts the SERVER's versions with the four ticks, then moves on", async () => {
    getLegalMock.mockResolvedValue(makeLegal());
    submitMock.mockResolvedValue(makeRiderMe());
    const { tree } = await renderScreen(React.createElement(ConsentsStep));

    expect(isDisabled(requireControl(tree, "Continue"))).toBe(true);
    for (const label of ["Rider Agreement", "Privacy Policy", "Location while on duty", "Background verification"]) {
      await press(tree, label);
    }
    await press(tree, "Continue");

    expect(submitMock).toHaveBeenCalledTimes(1);
    expect(submitMock).toHaveBeenCalledWith({
      agreementVersion: "2026-09-25.1",
      privacyVersion: "2026-09-25.2",
      location: true,
      bgv: true,
    });
    expect(mockPush).toHaveBeenCalledWith("/(onboarding)/personal");
  });

  test("a 400 that says the agreement changed is shown verbatim and asks the server for the current documents again", async () => {
    getLegalMock.mockResolvedValue(makeLegal());
    const sentence = "The Rider Agreement has changed since this screen opened. Reopen it and read the latest version.";
    submitMock.mockRejectedValue(new ApiError(400, "BAD_REQUEST", sentence));
    const { tree } = await renderScreen(React.createElement(ConsentsStep));
    for (const label of ["Rider Agreement", "Privacy Policy", "Location while on duty", "Background verification"]) {
      await press(tree, label);
    }
    expect(getLegalMock).toHaveBeenCalledTimes(1);

    await press(tree, "Continue");

    expect(allText(tree)).toContain(sentence);
    expect(getLegalMock).toHaveBeenCalledTimes(2);
    expect(mockPush).not.toHaveBeenCalled();
  });

  test("the document links open the URLs the server gave, and print the address when the phone cannot open it", async () => {
    getLegalMock.mockResolvedValue(makeLegal());
    const open = jest.spyOn(Linking, "openURL").mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("no browser"));
    const { tree } = await renderScreen(React.createElement(ConsentsStep));

    await press(tree, "Read the Rider Agreement");
    expect(open).toHaveBeenLastCalledWith("https://homekrafted.in/rider/terms");
    expect(allText(tree)).not.toContain("copy the address");

    await press(tree, "Read the Privacy Policy");
    expect(open).toHaveBeenLastCalledWith("https://homekrafted.in/rider/privacy");
    await flush();
    expect(allText(tree)).toContain("copy the address below");
    expect(allText(tree)).toContain("https://homekrafted.in/rider/privacy");
    open.mockRestore();
  });
});
