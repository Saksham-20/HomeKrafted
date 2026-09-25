/**
 * A rider who is suspended, closed or still under review reaches
 * `(onboarding)/status` on a cold start and never mounts Home, where
 * `useDuty` would stop the foreground location service the OS kept alive
 * (`killServiceOnDestroy: false`). The status screen stops it itself — once,
 * and only for a rider who is not approved.
 */
import React from "react";

import { getRiderLegal } from "@/api/legal";
import { getMe } from "@/api/rider";
import { isBackgroundLocationActive, stopBackgroundLocation } from "@/location/service";
import StatusScreen from "../app/(onboarding)/status";
import { makeLegal, makeRiderMe } from "./fixtures";
import { renderScreen } from "./render";

jest.mock("expo-router", () => ({
  Redirect: () => null,
  router: { push: jest.fn(), replace: jest.fn() },
  useFocusEffect: () => undefined,
}));
jest.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ isSignedIn: true, signOut: jest.fn() }) }));
jest.mock("@/i18n", () => ({ ...jest.requireActual("@/i18n"), hasConfirmedLanguage: async () => true }));
jest.mock("@/api/rider", () => ({ getMe: jest.fn(), getZones: jest.fn(async () => []) }));
jest.mock("@/api/legal", () => ({ getRiderLegal: jest.fn() }));
jest.mock("@/location/service", () => ({
  isBackgroundLocationActive: jest.fn(async () => true),
  stopBackgroundLocation: jest.fn(async () => undefined),
}));

const getMeMock = getMe as jest.Mock;
const activeMock = isBackgroundLocationActive as jest.Mock;
const stopMock = stopBackgroundLocation as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  (getRiderLegal as jest.Mock).mockResolvedValue(makeLegal());
  activeMock.mockImplementation(async () => true);
});

describe("the status screen and a foreground location service left running", () => {
  it.each(["suspended", "under_review", "deactivated"] as const)(
    "stops it for a %s rider on a cold start",
    async (status) => {
      getMeMock.mockResolvedValue(makeRiderMe({ status, isOnline: true }));
      await renderScreen(React.createElement(StatusScreen));
      expect(stopMock).toHaveBeenCalledTimes(1);
    },
  );

  it("leaves it alone for an approved rider, who is redirected into the tab shell where useDuty owns tracking", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "approved", isOnline: true }));
    await renderScreen(React.createElement(StatusScreen));
    expect(stopMock).not.toHaveBeenCalled();
  });
});
