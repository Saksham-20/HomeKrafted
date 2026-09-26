/**
 * Home, R4 follow-ups (docs/RIDER-APP.md R4): the rules that stop the app
 * believing a stale `RiderMe`, and the SOS a rider has between jobs.
 *
 *  - SOS is on Home while the rider is ONLINE (`POST /rider/sos` takes no
 *    job), with the same rules as on the job screen.
 *  - A pending deletion request disables Go online up front and links to
 *    Your data; a server 409 on going online or accepting an offer is shown
 *    VERBATIM and re-reads the rider.
 *  - `GET /rider/me` is re-read quietly on foreground and once a minute, so
 *    a rider deactivated while the app is open reaches the closed-account
 *    screen without waiting for a token to expire — with no spinner, no
 *    rebuild of the screen, and no error screen when the read fails.
 *  - The duty state FOLLOWS that read: a rider the server forced offline
 *    (suspended, or a deletion request filed from another phone) sees
 *    "You're offline", loses SOS, and the location service is stopped.
 *    Those specs run the REAL `useDuty` — a mock that returns `isOnline:
 *    initial` follows its props by construction and cannot fail this way.
 *  - "On duty" is the server's rule, not `isOnline` alone: approved AND
 *    online AND no deletion request (`src/duty/onDuty.ts`). A read that says
 *    suspended, or carries a deletion request, stops the location service
 *    even while it still says `isOnline: true`; a screen that OPENS on such
 *    an answer stops a service the OS kept alive; a read that FAILS stops
 *    nothing; and an approved, online rider is left tracking.
 *
 * Expected sentences and times are written out by hand.
 */
import React, { act } from "react";
import { ActivityIndicator, AppState, Linking, Pressable, Text, View } from "react-native";

import { ApiError } from "@/api/http";
import { getActiveJob } from "@/api/jobs";
import { acceptOffer } from "@/api/offers";
import { getMe, getZones } from "@/api/rider";
import { sendSos } from "@/api/sos";
import {
  getBackgroundPermission,
  getForegroundPermission,
  getQuickFix,
  isBackgroundLocationActive,
  isLocationPromptBlocked,
  requestForegroundPermission,
  startBackgroundLocation,
  stopBackgroundLocation,
} from "@/location/service";
import { askForNotificationsOnce } from "@/push/askOnce";
import { RIDER_ME_REFRESH_MS } from "@/onboarding/useKeepRiderMeFresh";
import { useDuty } from "@/duty/useDuty";
import { setDuty } from "@/api/duty";
import HomeScreen from "../app/(app)/(tabs)/index";
import { makeRiderMe } from "./fixtures";
import { allText, findControl, flush, isDisabled, press, renderScreen, requireControl } from "./render";

const mockRedirects: string[] = [];
const mockPush = jest.fn();
let mockOffer: unknown = null;

jest.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => {
    mockRedirects.push(href);
    return null;
  },
  router: { push: (...args: unknown[]) => mockPush(...args), replace: jest.fn() },
  useFocusEffect: () => undefined,
}));
jest.mock("@/api/rider", () => ({ getMe: jest.fn(), getZones: jest.fn(async () => []) }));
jest.mock("@/api/duty", () => ({ setDuty: jest.fn() }));
jest.mock("@/api/jobs", () => ({ getActiveJob: jest.fn(async () => null) }));
jest.mock("@/api/offers", () => ({ acceptOffer: jest.fn(), declineOffer: jest.fn() }));
jest.mock("@/api/sos", () => ({ sendSos: jest.fn() }));
// The permission and start functions are only reached by the REAL `useDuty`
// (the specs that run it); the mocked hook everywhere else never calls them.
jest.mock("@/location/service", () => ({
  getQuickFix: jest.fn(),
  getForegroundPermission: jest.fn(async () => "granted"),
  requestForegroundPermission: jest.fn(async () => "granted"),
  getBackgroundPermission: jest.fn(async () => "granted"),
  isLocationPromptBlocked: jest.fn(async () => false),
  getCurrentFix: jest.fn(async () => ({ lat: 30.7419, lng: 76.7906 })),
  isBackgroundLocationActive: jest.fn(async () => true),
  startBackgroundLocation: jest.fn(async () => undefined),
  stopBackgroundLocation: jest.fn(async () => undefined),
}));
jest.mock("@/location/queueStore", () => ({ flushQueue: jest.fn(async () => undefined) }));
// The once-only notification ask (pulls in expo-notifications). Home calls it after a successful
// Go online; the "notification ask" describe at the end of this file drives it.
jest.mock("@/push/askOnce", () => ({ askForNotificationsOnce: jest.fn(async () => ({ asked: false, reason: "already_asked" })) }));
jest.mock("@/duty/useDuty", () => ({ useDuty: jest.fn() }));
jest.mock("@/offers/useOfferPolling", () => ({
  useCurrentOffer: () => ({ data: mockOffer, refetch: jest.fn() }),
}));
// The real modal pulls in expo-audio (a native module). What these specs need
// from it is the accept press and the error line the screen hands it. The
// factory only forwards to a function declaration (hoisted, and only called
// at render), so no `require` and no temporal-dead-zone read of a `const`.
type OfferModalProps = { onAccept: () => void; error: string | null };
function mockOfferModal({ onAccept, error }: OfferModalProps) {
  return (
    <View>
      <Pressable accessibilityRole="button" onPress={onAccept}>
        <Text>Accept offer</Text>
      </Pressable>
      {error ? <Text>{error}</Text> : null}
    </View>
  );
}
jest.mock("@/components/OfferModal", () => ({ OfferModal: (props: OfferModalProps) => mockOfferModal(props) }));

const getMeMock = getMe as jest.Mock;
const getActiveJobMock = getActiveJob as jest.Mock;
const acceptOfferMock = acceptOffer as jest.Mock;
const sendSosMock = sendSos as jest.Mock;
const quickFixMock = getQuickFix as jest.Mock;
const stopLocationMock = stopBackgroundLocation as jest.Mock;
const startLocationMock = startBackgroundLocation as jest.Mock;
const locationActiveMock = isBackgroundLocationActive as jest.Mock;
const dutyMock = useDuty as jest.Mock;
const setDutyMock = setDuty as jest.Mock;
// `jest.mock("@/duty/useDuty")` above replaces the module for the screen; the
// real hook is still reachable for the specs that need a hook with state.
const realUseDuty = (jest.requireActual("@/duty/useDuty") as { useDuty: typeof useDuty }).useDuty;
const goOnlineMock = jest.fn();
const goOfflineMock = jest.fn();
let openURL: jest.SpyInstance;

const SENT = {
  id: "sos1",
  status: "open",
  createdAt: "2026-09-25T09:00:00.000Z",
  emergencyContactPhone: "112",
  supportPhone: null,
  duplicate: false,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRedirects.length = 0;
  mockOffer = null;
  (getZones as jest.Mock).mockResolvedValue([]);
  getActiveJobMock.mockResolvedValue(null);
  quickFixMock.mockResolvedValue({ lat: 30.7419, lng: 76.7906 });
  locationActiveMock.mockImplementation(async () => true);
  dutyMock.mockImplementation((initial: boolean) => ({
    isOnline: initial,
    busy: false,
    goOnline: goOnlineMock,
    goOffline: goOfflineMock,
  }));
  openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
});

afterEach(() => {
  openURL.mockRestore();
});

describe("SOS between jobs", () => {
  test("an online rider has the SOS control on Home; an offline one does not", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ isOnline: true }));
    const online = await renderScreen(React.createElement(HomeScreen));
    expect(findControl(online.tree, "SOS")).toBeDefined();

    getMeMock.mockResolvedValue(makeRiderMe({ isOnline: false }));
    const offline = await renderScreen(React.createElement(HomeScreen));
    expect(findControl(offline.tree, "SOS")).toBeUndefined();
  });

  test("pressed while waiting for an order it asks first, then sends with a quick fix (2 s budget) and NO job id — and says what happened", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ isOnline: true }));
    sendSosMock.mockResolvedValue(SENT);
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "SOS");
    expect(allText(tree)).toContain("Send an SOS?");
    expect(sendSosMock).not.toHaveBeenCalled();

    await press(tree, "Send SOS");

    expect(quickFixMock).toHaveBeenCalledWith(2000);
    expect(sendSosMock).toHaveBeenCalledTimes(1);
    const body = sendSosMock.mock.calls[0][0] as { lat?: number; lng?: number; jobId?: string };
    expect(body.lat).toBe(30.7419);
    expect(body.lng).toBe(76.7906);
    expect(body.jobId).toBeUndefined();
    expect(allText(tree)).toContain("Alert sent to Homekrafted");
  });

  test("while a delivery is in progress the alert carries that job's id, so support can see what the rider was doing", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ isOnline: true }));
    getActiveJobMock.mockResolvedValue({ id: "job9", jobNumber: "HK-9", status: "accepted" });
    sendSosMock.mockResolvedValue(SENT);
    const { tree } = await renderScreen(React.createElement(HomeScreen));
    await flush();
    expect(allText(tree)).toContain("You have a delivery in progress");

    await press(tree, "SOS");
    await press(tree, "Send SOS");

    expect((sendSosMock.mock.calls[0][0] as { jobId?: string }).jobId).toBe("job9");
  });

  test("a failed send from Home is not quiet: nobody was alerted, Call 112 is offered and the dialler opens once by itself", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ isOnline: true }));
    sendSosMock.mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "You appear to be offline."));
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "SOS");
    await press(tree, "Send SOS");

    expect(allText(tree)).toContain("Your alert was NOT sent");
    expect(findControl(tree, "Call 112")).toBeDefined();
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenLastCalledWith("tel:112");
  });
});

describe("a pending deletion request", () => {
  const REQUESTED = "2026-09-24T10:00:00.000Z";

  test("disables Go online up front, says why, and links to Your data — where the request is cancelled", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ deletionRequestedAt: REQUESTED }));
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    expect(allText(tree)).toContain("You've asked us to delete your account");
    expect(isDisabled(requireControl(tree, "Go online"))).toBe(true);
    expect(findControl(tree, "SOS")).toBeUndefined();

    await press(tree, "Open Your data to cancel the request");
    expect(mockPush).toHaveBeenCalledWith("/account/data");
  });

  test("with no request the link is not there, and Go online works", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    expect(findControl(tree, "Open Your data to cancel the request")).toBeUndefined();
    expect(isDisabled(requireControl(tree, "Go online"))).toBe(false);
  });

  const GO_ONLINE_409 =
    "You have asked us to close your account, so you cannot go online. Cancel that request first if you want to keep riding.";

  test("a 409 on Go online (the request was filed from another phone) shows the server's sentence VERBATIM and re-reads the rider", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    goOnlineMock.mockResolvedValue({ ok: false, reason: "server", status: 409, message: GO_ONLINE_409 });
    const { tree } = await renderScreen(React.createElement(HomeScreen));
    expect(getMeMock).toHaveBeenCalledTimes(1);

    await press(tree, "Go online");

    expect(allText(tree)).toContain(GO_ONLINE_409);
    expect(getMeMock).toHaveBeenCalledTimes(2);
  });

  test("...and once the re-read shows the request, Home also moves to the up-front state — control disabled, link offered — while the sentence the rider was just given stays on screen", async () => {
    getMeMock.mockResolvedValueOnce(makeRiderMe()).mockResolvedValue(makeRiderMe({ deletionRequestedAt: REQUESTED }));
    goOnlineMock.mockResolvedValue({ ok: false, reason: "server", status: 409, message: GO_ONLINE_409 });
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go online");
    await flush();

    expect(isDisabled(requireControl(tree, "Go online"))).toBe(true);
    expect(findControl(tree, "Open Your data to cancel the request")).toBeDefined();
    expect(allText(tree)).toContain("You've asked us to delete your account");
    expect(allText(tree)).toContain(GO_ONLINE_409);
  });

  test("a refusal that is not a 409 (no signal) does not re-read the rider — that says nothing about the account", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    goOnlineMock.mockResolvedValue({
      ok: false,
      reason: "server",
      status: 0,
      message: "You appear to be offline. Check your connection and try again.",
    });
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go online");

    expect(allText(tree)).toContain("You appear to be offline.");
    expect(getMeMock).toHaveBeenCalledTimes(1);
  });

  test("a 409 on accepting an offer shows the server's sentence VERBATIM on the offer and re-reads the rider", async () => {
    const sentence =
      "You have asked us to close your account, so you cannot accept deliveries. Cancel that request first if you want to keep riding.";
    getMeMock.mockResolvedValue(makeRiderMe({ isOnline: true }));
    mockOffer = { id: "o1", jobId: "j1", status: "offered", expiresAt: "2026-09-25T09:00:45.000Z", pickupArea: "Sector 17", dropArea: "Sector 35" };
    acceptOfferMock.mockRejectedValue(new ApiError(409, "CONFLICT", sentence));
    const { tree } = await renderScreen(React.createElement(HomeScreen));
    expect(getMeMock).toHaveBeenCalledTimes(1);

    await press(tree, "Accept offer");

    expect(acceptOfferMock).toHaveBeenCalledWith("o1");
    expect(allText(tree)).toContain(sentence);
    expect(getMeMock).toHaveBeenCalledTimes(2);
  });
});

describe("a duty change of the rider's own", () => {
  test("a successful Go online reads the rider again — RiderMe must say what the rider just did, or the next 'offline' the server forces is offline-after-offline and looks like nothing changed", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    goOnlineMock.mockResolvedValue({ ok: true });
    const { tree } = await renderScreen(React.createElement(HomeScreen));
    expect(getMeMock).toHaveBeenCalledTimes(1);

    await press(tree, "Go online");

    expect(goOnlineMock).toHaveBeenCalledTimes(1);
    expect(getMeMock).toHaveBeenCalledTimes(2);
  });

  test("a successful Go offline reads the rider again, for the same reason", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ isOnline: true }));
    goOfflineMock.mockResolvedValue({ ok: true });
    const { tree } = await renderScreen(React.createElement(HomeScreen));
    expect(getMeMock).toHaveBeenCalledTimes(1);

    await press(tree, "Go offline");

    expect(goOfflineMock).toHaveBeenCalledTimes(1);
    expect(getMeMock).toHaveBeenCalledTimes(2);
  });

  test("a refused Go offline (the server's sentence, verbatim) does not read the rider again — nothing changed", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ isOnline: true }));
    goOfflineMock.mockResolvedValue({ ok: false, message: "Finish your current delivery before going offline." });
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go offline");

    expect(allText(tree)).toContain("Finish your current delivery before going offline.");
    expect(getMeMock).toHaveBeenCalledTimes(1);
  });
});

describe("a closed account", () => {
  test("Home hands back to the status screen AND stops the location service — a deactivation on the server does not stop the phone tracking", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "deactivated", exitedAt: "2026-09-20T00:00:00.000Z", isOnline: true }));
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    expect(mockRedirects).toEqual(["/(onboarding)/status"]);
    expect(stopLocationMock).toHaveBeenCalledTimes(1);
    expect(findControl(tree, "Go online")).toBeUndefined();
    expect(findControl(tree, "SOS")).toBeUndefined();
  });

  test("an account that is not closed leaves the location service alone", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ isOnline: true }));
    await renderScreen(React.createElement(HomeScreen));

    expect(stopLocationMock).not.toHaveBeenCalled();
    expect(mockRedirects).toEqual([]);
  });
});

describe("keeping the rider fresh while Home is on screen", () => {
  // Only the interval timers are fake: React Query's and the app's own
  // setInterval. The harness's `flush` waits on a real setTimeout.
  beforeEach(() => {
    jest.useFakeTimers({
      doNotFake: [
        "Date",
        "hrtime",
        "nextTick",
        "performance",
        "queueMicrotask",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "requestIdleCallback",
        "cancelIdleCallback",
        "setImmediate",
        "clearImmediate",
        "setTimeout",
        "clearTimeout",
      ],
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  async function advance(ms: number): Promise<void> {
    await act(async () => {
      jest.advanceTimersByTime(ms);
    });
    await flush();
  }

  /**
   * Captures the `change` listener the app registers, so a spec can move the
   * app between foreground and background. Swapped by assignment and put back
   * by assignment: React Native's jest setup already makes `addEventListener`
   * a mock function, and `jest.spyOn(...).mockRestore()` on one of those
   * strips its implementation for every test after.
   */
  function captureAppState() {
    let listener: ((state: string) => void) | undefined;
    const remove = jest.fn();
    const original = AppState.addEventListener;
    AppState.addEventListener = ((_type: string, cb: (state: string) => void) => {
      listener = cb;
      return { remove };
    }) as unknown as typeof AppState.addEventListener;
    return {
      emit: async (state: string) => {
        await act(async () => {
          listener?.(state);
        });
        await flush();
      },
      remove,
      restore: () => {
        AppState.addEventListener = original;
      },
    };
  }

  test("the interval is one minute", () => {
    expect(RIDER_ME_REFRESH_MS).toBe(60_000);
  });

  test("GET /rider/me is asked again every 60 seconds — not at 59.999 s, once at 60 s, once more at 120 s", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    await renderScreen(React.createElement(HomeScreen));
    expect(getMeMock).toHaveBeenCalledTimes(1);

    await advance(59_999);
    expect(getMeMock).toHaveBeenCalledTimes(1);

    await advance(1);
    expect(getMeMock).toHaveBeenCalledTimes(2);

    await advance(59_999);
    expect(getMeMock).toHaveBeenCalledTimes(2);
    await advance(1);
    expect(getMeMock).toHaveBeenCalledTimes(3);
  });

  test("a rider deactivated while the app is open reaches the closed-account screen on the next minute — and the location service is stopped", async () => {
    getMeMock.mockResolvedValueOnce(makeRiderMe({ isOnline: true }));
    getMeMock.mockResolvedValue(makeRiderMe({ status: "deactivated", exitedAt: "2026-09-25T09:30:00.000Z", isOnline: true }));
    const { tree } = await renderScreen(React.createElement(HomeScreen));
    expect(findControl(tree, "Go online") ?? findControl(tree, "Go offline")).toBeDefined();
    expect(mockRedirects).toEqual([]);

    await advance(60_000);

    expect(mockRedirects).toEqual(["/(onboarding)/status"]);
    expect(stopLocationMock).toHaveBeenCalledTimes(1);
    expect(findControl(tree, "Go offline")).toBeUndefined();
  });

  test("the app coming back to the foreground asks straight away — from the background and from the iOS 'inactive' state — but a repeated 'active' does not", async () => {
    const appState = captureAppState();
    try {
      getMeMock.mockResolvedValue(makeRiderMe());
      await renderScreen(React.createElement(HomeScreen));
      expect(getMeMock).toHaveBeenCalledTimes(1);

      await appState.emit("background");
      expect(getMeMock).toHaveBeenCalledTimes(1);

      await appState.emit("active");
      expect(getMeMock).toHaveBeenCalledTimes(2);

      await appState.emit("active");
      expect(getMeMock).toHaveBeenCalledTimes(2);

      await appState.emit("inactive");
      await appState.emit("active");
      expect(getMeMock).toHaveBeenCalledTimes(3);
    } finally {
      appState.restore();
    }
  });

  test("a deactivation is seen on foreground too, without waiting for the minute", async () => {
    const appState = captureAppState();
    try {
      getMeMock.mockResolvedValueOnce(makeRiderMe());
      getMeMock.mockResolvedValue(makeRiderMe({ status: "deactivated", exitedAt: "2026-09-25T09:30:00.000Z" }));
      await renderScreen(React.createElement(HomeScreen));
      expect(mockRedirects).toEqual([]);

      await appState.emit("background");
      await appState.emit("active");

      expect(mockRedirects).toEqual(["/(onboarding)/status"]);
    } finally {
      appState.restore();
    }
  });

  test("the re-read is QUIET: no spinner while it is in flight, and the screen is not rebuilt (a refused press's sentence survives it)", async () => {
    getMeMock.mockResolvedValueOnce(makeRiderMe());
    goOnlineMock.mockResolvedValue({ ok: false, reason: "server", status: 500, message: "Something on our end isn't responding." });
    const { tree } = await renderScreen(React.createElement(HomeScreen));
    await press(tree, "Go online");
    expect(allText(tree)).toContain("Something on our end isn't responding.");

    // The next read hangs: nothing to show but the old screen.
    let settle!: (me: ReturnType<typeof makeRiderMe>) => void;
    getMeMock.mockReturnValueOnce(new Promise((resolve) => (settle = resolve)));
    await advance(60_000);
    expect(getMeMock).toHaveBeenCalledTimes(2);
    expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(0);
    expect(findControl(tree, "Go online")).toBeDefined();
    expect(allText(tree)).toContain("Something on our end isn't responding.");

    await act(async () => {
      settle(makeRiderMe({ cash: { balance: 120, limit: 1500, settlementMode: "deduct_from_payout" } }));
    });
    await flush();
    expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(0);
    expect(allText(tree)).toContain("Something on our end isn't responding.");
    expect(allText(tree)).toContain("₹120");
  });

  test("a re-read that FAILS is not an answer: Home stays as it was, with no error screen and no redirect", async () => {
    getMeMock.mockResolvedValueOnce(makeRiderMe());
    getMeMock.mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "You appear to be offline. Check your connection and try again."));
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await advance(60_000);
    expect(getMeMock).toHaveBeenCalledTimes(2);

    expect(findControl(tree, "Go online")).toBeDefined();
    expect(findControl(tree, "Try again")).toBeUndefined();
    expect(allText(tree)).not.toContain("You appear to be offline");
    expect(mockRedirects).toEqual([]);
    expect(stopLocationMock).not.toHaveBeenCalled();

    // And it keeps asking: the connection coming back is noticed.
    getMeMock.mockResolvedValue(makeRiderMe({ status: "deactivated" }));
    await advance(60_000);
    expect(mockRedirects).toEqual(["/(onboarding)/status"]);
  });

  describe("what Home shows follows the fresh read (the real useDuty)", () => {
    const FORCED = "2026-09-25T09:30:00.000Z";

    beforeEach(() => {
      dutyMock.mockImplementation(realUseDuty);
    });

    test("the server forces an online rider offline (a deletion request filed from another phone): at the next read Home says 'You're offline', drops SOS, shows the deletion notice with Go online disabled, and stops the location service", async () => {
      getMeMock.mockResolvedValueOnce(makeRiderMe({ isOnline: true }));
      getMeMock.mockResolvedValue(makeRiderMe({ isOnline: false, deletionRequestedAt: FORCED }));
      const { tree } = await renderScreen(React.createElement(HomeScreen));
      expect(allText(tree)).toContain("You're online");
      expect(findControl(tree, "SOS")).toBeDefined();
      expect(stopLocationMock).not.toHaveBeenCalled();

      await advance(60_000);

      expect(allText(tree)).toContain("You're offline");
      expect(allText(tree)).not.toContain("You're online");
      expect(findControl(tree, "SOS")).toBeUndefined();
      expect(allText(tree)).toContain("You've asked us to delete your account");
      expect(isDisabled(requireControl(tree, "Go online"))).toBe(true);
      expect(stopLocationMock).toHaveBeenCalledTimes(1);
    });

    test("...and the same on foreground, without waiting for the minute", async () => {
      const appState = captureAppState();
      try {
        getMeMock.mockResolvedValueOnce(makeRiderMe({ isOnline: true }));
        getMeMock.mockResolvedValue(makeRiderMe({ isOnline: false }));
        const { tree } = await renderScreen(React.createElement(HomeScreen));
        expect(allText(tree)).toContain("You're online");

        await appState.emit("background");
        await appState.emit("active");

        expect(allText(tree)).toContain("You're offline");
        expect(findControl(tree, "SOS")).toBeUndefined();
        expect(stopLocationMock).toHaveBeenCalledTimes(1);
      } finally {
        appState.restore();
      }
    });

    test("a rider who went online IN THIS SESSION and is then forced offline is followed too: pressing Go online read the rider again, so the later offline is a change and not offline-after-offline", async () => {
      setDutyMock.mockResolvedValue({ isOnline: true });
      // Opened offline with nothing running: the screen's first-sight check
      // (a rider who opens the app off duty gets a leftover service stopped)
      // finds nothing to stop, so the one stop below is the forced offline's.
      locationActiveMock.mockResolvedValueOnce(false);
      getMeMock.mockResolvedValueOnce(makeRiderMe()); // opened offline
      getMeMock.mockResolvedValueOnce(makeRiderMe({ isOnline: true })); // the read after Go online
      getMeMock.mockResolvedValue(makeRiderMe({ isOnline: false, deletionRequestedAt: FORCED })); // forced offline afterwards
      const { tree } = await renderScreen(React.createElement(HomeScreen));
      expect(allText(tree)).toContain("You're offline");

      await press(tree, "Go online");
      expect(setDutyMock).toHaveBeenCalledWith({ online: true, lat: 30.7419, lng: 76.7906 });
      expect(getMeMock).toHaveBeenCalledTimes(2);
      expect(allText(tree)).toContain("You're online");
      expect(findControl(tree, "SOS")).toBeDefined();

      await advance(60_000);

      expect(getMeMock).toHaveBeenCalledTimes(3);
      expect(allText(tree)).toContain("You're offline");
      expect(findControl(tree, "SOS")).toBeUndefined();
      expect(stopLocationMock).toHaveBeenCalledTimes(1);
    });

    test("a read that still says online changes nothing: SOS stays, the location service is left running", async () => {
      getMeMock.mockResolvedValue(makeRiderMe({ isOnline: true }));
      const { tree } = await renderScreen(React.createElement(HomeScreen));

      await advance(60_000);
      await advance(60_000);

      expect(getMeMock).toHaveBeenCalledTimes(3);
      expect(allText(tree)).toContain("You're online");
      expect(findControl(tree, "SOS")).toBeDefined();
      expect(stopLocationMock).not.toHaveBeenCalled();
    });

    // The server's own rule for keeping a position (RiderDutyService#recordLocation):
    // approved AND online AND no deletion request. Each row is one read that
    // breaks it, arriving a minute after a read that met it. The first two
    // rows are the ones the old `useDuty(me.isOnline)` could not see: the read
    // still says `isOnline: true`, so there was no online-to-offline change.
    test.each([
      ["suspended, though the read still says online", { status: "suspended", isOnline: true }],
      ["under review again, though the read still says online", { status: "under_review", isOnline: true }],
      ["a deletion request filed, though the read still says online", { isOnline: true, deletionRequestedAt: FORCED }],
      ["suspended and forced offline", { status: "suspended", isOnline: false }],
      ["a deletion request filed and forced offline", { isOnline: false, deletionRequestedAt: FORCED }],
      ["forced offline with nothing else changed", { isOnline: false }],
    ] as const)("%s: at the next read Home says offline, drops SOS, and the location service is stopped once", async (_name, changed) => {
      getMeMock.mockResolvedValueOnce(makeRiderMe({ isOnline: true }));
      getMeMock.mockResolvedValue(makeRiderMe(changed));
      const { tree } = await renderScreen(React.createElement(HomeScreen));
      expect(allText(tree)).toContain("You're online");
      expect(findControl(tree, "SOS")).toBeDefined();
      expect(stopLocationMock).not.toHaveBeenCalled();

      await advance(60_000);

      expect(getMeMock).toHaveBeenCalledTimes(2);
      expect(allText(tree)).toContain("You're offline");
      expect(allText(tree)).not.toContain("You're online");
      expect(findControl(tree, "SOS")).toBeUndefined();
      expect(stopLocationMock).toHaveBeenCalledTimes(1);
      // A pause is not a closure: Home does not hand a suspended rider off.
      expect(mockRedirects).toEqual([]);
      // ...and the phone does not turn the service back on for an answer that says off duty.
      expect(startLocationMock).not.toHaveBeenCalled();
    });

    test("a deletion request on a read that still says online also brings up the deletion notice, with Go online disabled", async () => {
      getMeMock.mockResolvedValueOnce(makeRiderMe({ isOnline: true }));
      getMeMock.mockResolvedValue(makeRiderMe({ isOnline: true, deletionRequestedAt: FORCED }));
      const { tree } = await renderScreen(React.createElement(HomeScreen));

      await advance(60_000);

      expect(allText(tree)).toContain("You've asked us to delete your account");
      expect(isDisabled(requireControl(tree, "Go online"))).toBe(true);
    });

    test("still approved and online, on every read: the service is left running — not stopped, and not started a second time — whether the deletion field says null or is not sent at all", async () => {
      const online = makeRiderMe({ isOnline: true });
      const omitted = makeRiderMe({ isOnline: true });
      delete (omitted as { deletionRequestedAt?: unknown }).deletionRequestedAt; // the mapper may omit a null
      getMeMock.mockResolvedValueOnce(online).mockResolvedValueOnce(omitted).mockResolvedValue(online);
      const { tree } = await renderScreen(React.createElement(HomeScreen));

      await advance(60_000);
      await advance(60_000);

      expect(getMeMock).toHaveBeenCalledTimes(3);
      expect(allText(tree)).toContain("You're online");
      expect(findControl(tree, "SOS")).toBeDefined();
      expect(stopLocationMock).not.toHaveBeenCalled();
      expect(startLocationMock).not.toHaveBeenCalled();
    });

    test("a read that FAILS is not an answer: an online rider stays online and tracked through it, and the next good read is still heard", async () => {
      getMeMock.mockResolvedValueOnce(makeRiderMe({ isOnline: true }));
      getMeMock.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR", "You appear to be offline. Check your connection and try again."));
      getMeMock.mockRejectedValueOnce(new ApiError(503, "UNAVAILABLE", "Something on our end isn't responding."));
      getMeMock.mockResolvedValue(makeRiderMe({ status: "suspended", isOnline: true }));
      const { tree } = await renderScreen(React.createElement(HomeScreen));

      await advance(60_000); // no signal
      await advance(60_000); // our own 503
      expect(getMeMock).toHaveBeenCalledTimes(3);
      expect(allText(tree)).toContain("You're online");
      expect(findControl(tree, "SOS")).toBeDefined();
      expect(findControl(tree, "Try again")).toBeUndefined();
      expect(stopLocationMock).not.toHaveBeenCalled();

      await advance(60_000); // the connection is back, and it says suspended
      expect(allText(tree)).toContain("You're offline");
      expect(stopLocationMock).toHaveBeenCalledTimes(1);
    });

    describe("a screen that opens on an off-duty answer", () => {
      // A rider who went online, and whose foreground service the OS kept alive
      // (`killServiceOnDestroy: false`) after the app closed. While the app was
      // closed the server took them off duty. Nothing changes from online to
      // offline while Home is watching, so nothing else would ever stop it.
      test("stops a service that is still running — once", async () => {
        getMeMock.mockResolvedValue(makeRiderMe({ isOnline: false, deletionRequestedAt: FORCED }));
        locationActiveMock.mockResolvedValue(true);

        await renderScreen(React.createElement(HomeScreen));

        expect(stopLocationMock).toHaveBeenCalledTimes(1);
      });

      test("does nothing when no service is running (an ordinary offline rider opening the app)", async () => {
        getMeMock.mockResolvedValue(makeRiderMe({ isOnline: false }));
        locationActiveMock.mockResolvedValue(false);

        await renderScreen(React.createElement(HomeScreen));

        expect(locationActiveMock).toHaveBeenCalled();
        expect(stopLocationMock).not.toHaveBeenCalled();
      });

      test("leaves a running service alone when the answer is on duty (an online rider reopening the app mid-shift)", async () => {
        getMeMock.mockResolvedValue(makeRiderMe({ isOnline: true }));
        locationActiveMock.mockResolvedValue(true);

        await renderScreen(React.createElement(HomeScreen));

        expect(stopLocationMock).not.toHaveBeenCalled();
        expect(startLocationMock).not.toHaveBeenCalled();
      });
    });
  });

  test("leaving Home stops the asking: the interval and the foreground listener are both released", async () => {
    const appState = captureAppState();
    try {
      getMeMock.mockResolvedValue(makeRiderMe());
      const { tree } = await renderScreen(React.createElement(HomeScreen));
      await act(async () => {
        tree.unmount();
      });

      await advance(120_000);
      expect(getMeMock).toHaveBeenCalledTimes(1);
      expect(appState.remove).toHaveBeenCalledTimes(1);
    } finally {
      appState.restore();
    }
  });
});

describe("the notification ask after going online", () => {
  // `askForNotificationsOnce` is mocked at the top of this file; its own rules (once ever, only while
  // undetermined, never throws) are pinned in `test/notificationAsk.spec.ts`. What is pinned HERE is
  // when Home calls it, and that going online does not depend on it.
  const askMock = askForNotificationsOnce as jest.Mock;

  test("a successful Go online asks, once — after the rider has been re-read, so going online is already done", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    goOnlineMock.mockResolvedValue({ ok: true });
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go online");

    expect(askMock).toHaveBeenCalledTimes(1);
    expect(getMeMock).toHaveBeenCalledTimes(2);
  });

  test.each([
    ["the server refuses (a 409)", { ok: false, reason: "server", status: 409, message: "You have asked us to close your account." }],
    ["there is no signal", { ok: false, reason: "server", status: 0, message: "You appear to be offline." }],
    ["a location permission is denied for good", { ok: false, reason: "permission_denied", message: "Turn it on in Settings." }],
    ["there is no GPS fix", { ok: false, reason: "no_fix", message: "We couldn't get a GPS fix just now." }],
  ] as const)("nothing is asked when %s — the rider did not go online", async (_name, outcome) => {
    getMeMock.mockResolvedValue(makeRiderMe());
    goOnlineMock.mockResolvedValue(outcome);
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go online");

    expect(askMock).not.toHaveBeenCalled();
  });

  test("needs_disclosure opens the disclosure and asks nothing — the notification question waits for a shift that has actually started", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    goOnlineMock.mockResolvedValue({ ok: false, reason: "needs_disclosure" });
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go online");

    expect(mockPush).toHaveBeenCalledWith("/disclosure");
    expect(askMock).not.toHaveBeenCalled();
  });

  test("going offline never asks", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ isOnline: true }));
    goOfflineMock.mockResolvedValue({ ok: true });
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go offline");

    expect(askMock).not.toHaveBeenCalled();
  });

  test("an ask that REJECTS changes nothing: the rider was re-read, and no error is shown", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    goOnlineMock.mockResolvedValue({ ok: true });
    askMock.mockRejectedValueOnce(new Error("native module unavailable"));
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go online");

    expect(askMock).toHaveBeenCalledTimes(1);
    expect(getMeMock).toHaveBeenCalledTimes(2);
    expect(allText(tree)).not.toContain("native module unavailable");
    expect(allText(tree)).not.toContain("Something went wrong");
  });

  test("an ask that THROWS before it returns a promise changes nothing either — the press does not fail", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    goOnlineMock.mockResolvedValue({ ok: true });
    askMock.mockImplementationOnce(() => {
      throw new Error("refactored into a sync function");
    });
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await expect(press(tree, "Go online")).resolves.toBeUndefined();

    expect(getMeMock).toHaveBeenCalledTimes(2);
    expect(allText(tree)).not.toContain("refactored into a sync function");
  });

  test("a DENIED answer is not Home's business: it neither blocks going online nor is shown", async () => {
    getMeMock.mockResolvedValue(makeRiderMe());
    goOnlineMock.mockResolvedValue({ ok: true });
    askMock.mockResolvedValueOnce({ asked: true, result: "denied" });
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go online");

    expect(getMeMock).toHaveBeenCalledTimes(2);
    expect(findControl(tree, "Try again")).toBeUndefined();
  });
});

describe("Go online with a location permission missing (the real useDuty)", () => {
  beforeEach(() => {
    dutyMock.mockImplementation(realUseDuty);
  });

  test("a fresh install is sent to the disclosure, and neither Home nor the hook asks for a location permission first", async () => {
    (getForegroundPermission as jest.Mock).mockResolvedValueOnce("undetermined");
    (getBackgroundPermission as jest.Mock).mockResolvedValueOnce("undetermined");
    getMeMock.mockResolvedValue(makeRiderMe());
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go online");

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith("/disclosure");
    expect(requestForegroundPermission).not.toHaveBeenCalled();
    expect(setDutyMock).not.toHaveBeenCalled();
    expect(startLocationMock).not.toHaveBeenCalled();
    expect(askForNotificationsOnce).not.toHaveBeenCalled();
    expect(findControl(tree, "Go online")).toBeDefined();
  });

  test("background missing with foreground held: the disclosure again, and still nothing is asked from here", async () => {
    (getBackgroundPermission as jest.Mock).mockResolvedValueOnce("denied");
    getMeMock.mockResolvedValue(makeRiderMe());
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go online");

    expect(mockPush).toHaveBeenCalledWith("/disclosure");
    expect(requestForegroundPermission).not.toHaveBeenCalled();
  });

  test("a permission the OS will not ask for again shows the 'turn it on in Settings' sentence on Home — not the disclosure", async () => {
    (getForegroundPermission as jest.Mock).mockResolvedValueOnce("denied");
    (isLocationPromptBlocked as jest.Mock).mockResolvedValueOnce(true);
    getMeMock.mockResolvedValue(makeRiderMe());
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go online");

    expect(allText(tree)).toContain("Turn it on in Settings");
    expect(mockPush).not.toHaveBeenCalled();
    expect(askForNotificationsOnce).not.toHaveBeenCalled();
  });

  test("with every permission held it goes online, and only then is the notification question asked", async () => {
    setDutyMock.mockResolvedValue({ isOnline: true });
    locationActiveMock.mockResolvedValue(false);
    getMeMock.mockResolvedValue(makeRiderMe());
    const { tree } = await renderScreen(React.createElement(HomeScreen));

    await press(tree, "Go online");

    expect(mockPush).not.toHaveBeenCalled();
    expect(setDutyMock).toHaveBeenCalledWith({ online: true, lat: 30.7419, lng: 76.7906 });
    expect(askForNotificationsOnce).toHaveBeenCalledTimes(1);
    expect((setDutyMock as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
      (askForNotificationsOnce as jest.Mock).mock.invocationCallOrder[0],
    );
  });
});
