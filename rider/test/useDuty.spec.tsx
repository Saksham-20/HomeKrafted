/**
 * `useDuty().goOnline()` — what it hands the Home screen when the server
 * refuses. The rule (docs/RIDER-APP.md R4): a refusal is the server's own
 * sentence, VERBATIM, and it carries the HTTP status, so Home can tell "what
 * I showed is stale" (a 409 — a deletion request filed from another phone, an
 * account no longer approved) from "the network dropped" (0) without matching
 * on a sentence that differs every time.
 *
 * Location is started BEFORE the server call (so Android cannot refuse the
 * foreground service after the server already says online) and stopped again
 * when the server refuses.
 *
 * The argument is the server's answer, not a seed: when it (`isOnDuty(me)`:
 * online, approved, no deletion request) CHANGES the hook follows it, and a
 * change to offline stops the location service (the server forcing a rider
 * offline does not stop the phone). A hook that FIRST SEES an off-duty answer
 * stops a service the OS kept alive, if one is running — there is no change
 * for it to notice, and nothing else would ever stop it.
 */
import React, { act } from "react";

import { setDuty } from "@/api/duty";
import { ApiError } from "@/api/http";
import { isBackgroundLocationActive, startBackgroundLocation, stopBackgroundLocation } from "@/location/service";
import { useDuty, type UseDutyResult } from "@/duty/useDuty";
import { renderScreen } from "./render";

jest.mock("@/api/duty", () => ({ setDuty: jest.fn() }));
jest.mock("@/location/queueStore", () => ({ flushQueue: jest.fn(async () => undefined) }));
jest.mock("@/location/service", () => ({
  getForegroundPermission: jest.fn(async () => "granted"),
  requestForegroundPermission: jest.fn(async () => "granted"),
  getBackgroundPermission: jest.fn(async () => "granted"),
  isLocationPromptBlocked: jest.fn(async () => false),
  getCurrentFix: jest.fn(async () => ({ lat: 30.7419, lng: 76.7906 })),
  isBackgroundLocationActive: jest.fn(async () => false),
  startBackgroundLocation: jest.fn(async () => undefined),
  stopBackgroundLocation: jest.fn(async () => undefined),
}));

const setDutyMock = setDuty as jest.Mock;
const startMock = startBackgroundLocation as jest.Mock;
const stopMock = stopBackgroundLocation as jest.Mock;
const activeMock = isBackgroundLocationActive as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  activeMock.mockImplementation(async () => false); // nothing is tracking unless a spec says so
});

async function mountDuty(
  initialServerOnline = false,
): Promise<{ current: () => UseDutyResult; setServerOnline: (online: boolean) => Promise<void> }> {
  let latest!: UseDutyResult;
  let setServer!: (online: boolean) => void;
  function Probe() {
    const [server, set] = React.useState(initialServerOnline);
    setServer = set;
    latest = useDuty(server);
    return null;
  }
  await renderScreen(React.createElement(Probe));
  return {
    current: () => latest,
    setServerOnline: async (online) => {
      await act(async () => {
        setServer(online);
      });
    },
  };
}

describe("goOnline", () => {
  test("a 409 is the server's sentence verbatim, with its status — and the location service it had started is stopped again", async () => {
    const sentence =
      "You have asked us to close your account, so you cannot go online. Cancel that request first if you want to keep riding.";
    setDutyMock.mockRejectedValue(new ApiError(409, "CONFLICT", sentence));
    const duty = await mountDuty();

    let outcome: Awaited<ReturnType<UseDutyResult["goOnline"]>> | undefined;
    await act(async () => {
      outcome = await duty.current().goOnline();
    });

    expect(outcome).toEqual({ ok: false, reason: "server", message: sentence, status: 409 });
    expect(setDutyMock).toHaveBeenCalledWith({ online: true, lat: 30.7419, lng: 76.7906 });
    expect(startMock).toHaveBeenCalledTimes(1);
    expect(stopMock).toHaveBeenCalledTimes(1);
    expect(duty.current().isOnline).toBe(false);
  });

  test("no answer at all is status 0 with the client's own sentence — never mistaken for a refusal", async () => {
    setDutyMock.mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "You appear to be offline. Check your connection and try again."));
    const duty = await mountDuty();

    let outcome: Awaited<ReturnType<UseDutyResult["goOnline"]>> | undefined;
    await act(async () => {
      outcome = await duty.current().goOnline();
    });

    expect(outcome).toEqual({
      ok: false,
      reason: "server",
      message: "You appear to be offline. Check your connection and try again.",
      status: 0,
    });
  });

  test("something that is not an ApiError is the generic sentence and carries no status", async () => {
    setDutyMock.mockRejectedValue(new Error("boom"));
    const duty = await mountDuty();

    let outcome: Awaited<ReturnType<UseDutyResult["goOnline"]>> | undefined;
    await act(async () => {
      outcome = await duty.current().goOnline();
    });

    expect(outcome).toEqual({ ok: false, reason: "server", message: "Something went wrong. Please try again." });
    expect(outcome).not.toHaveProperty("status");
  });

  test("an accepted go-online marks the rider online and keeps the location service running", async () => {
    setDutyMock.mockResolvedValue({ isOnline: true });
    const duty = await mountDuty();

    let outcome: Awaited<ReturnType<UseDutyResult["goOnline"]>> | undefined;
    await act(async () => {
      outcome = await duty.current().goOnline();
    });

    expect(outcome).toEqual({ ok: true });
    expect(duty.current().isOnline).toBe(true);
    expect(stopMock).not.toHaveBeenCalled();
  });
});

describe("following the server's answer", () => {
  test("online -> offline (an admin suspended the rider, or a deletion request was filed from another phone): the hook says offline and the location service is stopped, once", async () => {
    const duty = await mountDuty(true);
    expect(duty.current().isOnline).toBe(true);
    expect(stopMock).not.toHaveBeenCalled();

    await duty.setServerOnline(false);

    expect(duty.current().isOnline).toBe(false);
    expect(stopMock).toHaveBeenCalledTimes(1);
  });

  test("a stop that fails is not an error: the state still follows the server", async () => {
    stopMock.mockRejectedValueOnce(new Error("service already gone"));
    const duty = await mountDuty(true);

    await duty.setServerOnline(false);

    expect(duty.current().isOnline).toBe(false);
  });

  test("offline -> online (the rider went on duty elsewhere): the hook says online, and nothing is stopped", async () => {
    const duty = await mountDuty(false);

    await duty.setServerOnline(true);

    expect(duty.current().isOnline).toBe(true);
    expect(stopMock).not.toHaveBeenCalled();
  });

  test("an unchanged answer moves nothing: a rider who went online here stays online until the server's answer CHANGES", async () => {
    setDutyMock.mockResolvedValue({ isOnline: true });
    const duty = await mountDuty(false);
    await act(async () => {
      await duty.current().goOnline();
    });
    expect(duty.current().isOnline).toBe(true);

    await duty.setServerOnline(false); // the same value the props already held

    expect(duty.current().isOnline).toBe(true);
    expect(stopMock).not.toHaveBeenCalled();
  });

  test("a rider offline from the start, with nothing tracking, is never 'stopped' on mount", async () => {
    await mountDuty(false);

    expect(stopMock).not.toHaveBeenCalled();
  });
});

describe("first sight of an answer", () => {
  // The foreground service outlives the app (`killServiceOnDestroy: false`), so
  // a rider can open the app on "not on duty" with a tracking service still
  // running from a shift the server has since ended (a suspension, a deletion
  // request filed from another phone). The server discards those positions;
  // the phone must stop producing them and stop saying "You're online".
  test("off duty with a service still running: it is stopped, once — and nothing is started", async () => {
    activeMock.mockImplementation(async () => true);

    await mountDuty(false);

    expect(stopMock).toHaveBeenCalledTimes(1);
    expect(startMock).not.toHaveBeenCalled();
  });

  test("off duty and nothing running: there is nothing to stop, so nothing is asked to stop", async () => {
    await mountDuty(false);

    expect(activeMock).toHaveBeenCalled();
    expect(stopMock).not.toHaveBeenCalled();
  });

  test("on duty with a service running: it is left alone", async () => {
    activeMock.mockImplementation(async () => true);

    await mountDuty(true);

    expect(stopMock).not.toHaveBeenCalled();
    expect(startMock).not.toHaveBeenCalled();
  });

  test("a stop that fails is not an error", async () => {
    activeMock.mockImplementation(async () => true);
    stopMock.mockRejectedValueOnce(new Error("service already gone"));

    const duty = await mountDuty(false);

    expect(duty.current().isOnline).toBe(false);
  });

  test("the check is late when the rider has already pressed Go online: it never kills the service they just started", async () => {
    setDutyMock.mockResolvedValue({ isOnline: true });
    let answer!: (running: boolean) => void;
    activeMock.mockImplementationOnce(() => new Promise<boolean>((resolve) => (answer = resolve)));
    const duty = await mountDuty(false); // the first-sight check is now waiting on the OS

    await act(async () => {
      await duty.current().goOnline(); // starts tracking, tells the server
    });
    expect(startMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer(true); // the OS finally answers: "something is running" — that something is theirs
    });

    expect(stopMock).not.toHaveBeenCalled();
    expect(duty.current().isOnline).toBe(true);
  });
});
