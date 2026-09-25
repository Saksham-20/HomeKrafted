/**
 * `getQuickFix` — the position an SOS takes with it. The rule it protects:
 * an alert never waits on a cold GPS. The server falls back to the rider's
 * newest ping (and refreshes a duplicate press's coordinates), so a late
 * fix buys almost nothing and a held alert costs everything.
 *
 * Times are written out by hand; the live read is a promise this spec
 * controls, so "GPS never answers" is a state and not a wait.
 */
import * as Location from "expo-location";

import { getQuickFix } from "@/location/service";

jest.mock("@/location/task", () => ({ BACKGROUND_LOCATION_TASK: "hk-background-location" }));
jest.mock("expo-location", () => ({
  Accuracy: { High: 4, Balanced: 3 },
  getLastKnownPositionAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

const lastKnown = Location.getLastKnownPositionAsync as jest.Mock;
const live = Location.getCurrentPositionAsync as jest.Mock;

function watch<T>(promise: Promise<T>): { done: boolean; value?: T } {
  const state: { done: boolean; value?: T } = { done: false };
  void promise.then((value) => {
    state.done = true;
    state.value = value;
  });
  return state;
}

beforeEach(() => {
  jest.clearAllMocks();
  lastKnown.mockResolvedValue(null);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("getQuickFix", () => {
  test("a position from the last two minutes is used at once, and no live read is started", async () => {
    lastKnown.mockResolvedValue({ coords: { latitude: 30.7419, longitude: 76.7906 } });

    await expect(getQuickFix(2000)).resolves.toEqual({ lat: 30.7419, lng: 76.7906 });
    expect(lastKnown).toHaveBeenCalledWith({ maxAge: 120_000 });
    expect(live).not.toHaveBeenCalled();
  });

  test("with no recent position and a GPS that never answers, it gives up after exactly the budget and answers null — not after 8 seconds", async () => {
    jest.useFakeTimers();
    live.mockImplementation(() => new Promise(() => undefined));
    const state = watch(getQuickFix(2000));

    await jest.advanceTimersByTimeAsync(1_999);
    expect(state.done).toBe(false);

    await jest.advanceTimersByTimeAsync(1);
    expect(state.done).toBe(true);
    expect(state.value).toBeNull();
  });

  test("a live read that lands inside the budget is used, and the budget's timer is cleared rather than left running", async () => {
    jest.useFakeTimers();
    live.mockResolvedValue({ coords: { latitude: 30.75, longitude: 76.8 } });

    await expect(getQuickFix(2000)).resolves.toEqual({ lat: 30.75, lng: 76.8 });
    expect(jest.getTimerCount()).toBe(0);
  });

  test("a live read that fails (permission, services off) answers null straight away — the SOS then goes with no coordinates, never 0,0", async () => {
    live.mockRejectedValue(new Error("Location services are disabled"));

    await expect(getQuickFix(2000)).resolves.toBeNull();
  });
});
