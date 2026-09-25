/**
 * `useStopStrayTracking` — a rider who is suspended, closed or under review
 * lands on the status screen on a cold start and never mounts Home, so the
 * foreground location service the OS kept alive (`killServiceOnDestroy:
 * false`) would track them, and show "You're online", for ever. The hook
 * stops it once, if and only if something is running, and a failed check or
 * stop never surfaces.
 */
import React from "react";

import { isBackgroundLocationActive, stopBackgroundLocation } from "@/location/service";
import { useStopStrayTracking } from "@/duty/useStopStrayTracking";
import { renderScreen } from "./render";

jest.mock("@/location/service", () => ({
  isBackgroundLocationActive: jest.fn(async () => false),
  stopBackgroundLocation: jest.fn(async () => undefined),
}));

const activeMock = isBackgroundLocationActive as jest.Mock;
const stopMock = stopBackgroundLocation as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  activeMock.mockImplementation(async () => false);
});

async function mount(shouldStop: boolean) {
  let setStop!: (v: boolean) => void;
  function Probe() {
    const [stop, set] = React.useState(shouldStop);
    setStop = set;
    useStopStrayTracking(stop);
    return null;
  }
  const view = await renderScreen(<Probe />);
  return { view, setStop: (v: boolean) => setStop(v) };
}

describe("useStopStrayTracking", () => {
  it("stops a service that is running when the rider is not on duty", async () => {
    activeMock.mockImplementation(async () => true);
    await mount(true);
    expect(stopMock).toHaveBeenCalledTimes(1);
  });

  it("stops nothing when no service is running", async () => {
    await mount(true);
    expect(activeMock).toHaveBeenCalled();
    expect(stopMock).not.toHaveBeenCalled();
  });

  it("does nothing at all for a rider who should keep tracking (approved: the tab shell owns it)", async () => {
    activeMock.mockImplementation(async () => true);
    await mount(false);
    expect(activeMock).not.toHaveBeenCalled();
    expect(stopMock).not.toHaveBeenCalled();
  });

  it("never throws when the check or the stop fails — stopping is idempotent and a rider has nothing to act on", async () => {
    activeMock.mockImplementation(async () => {
      throw new Error("native module unavailable");
    });
    await expect(mount(true)).resolves.toBeDefined();
    expect(stopMock).not.toHaveBeenCalled();

    activeMock.mockImplementation(async () => true);
    stopMock.mockImplementation(async () => {
      throw new Error("service already gone");
    });
    await expect(mount(true)).resolves.toBeDefined();
  });
});
