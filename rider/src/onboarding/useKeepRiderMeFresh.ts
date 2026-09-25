/**
 * "Is what this screen believes about the rider still true?" — asked again
 * when the app comes back to the foreground and once a minute while the
 * screen that calls this is mounted.
 *
 * It exists for one failure: an admin deactivates a rider (or closes their
 * account) while the app is already open. Nothing in the app asked the
 * server again — `GET /rider/me` was read once at the gate — so the rider
 * kept an on-duty Home, a running location service and a go-online button
 * until their access token happened to expire. Every read of `RiderMe` that
 * decides whether the account is closed (`account/closed.ts`) is only as
 * fresh as the last read.
 *
 * `refresh` is `useRiderMe`'s QUIET read (no spinner, and a failure keeps
 * the last answer). Two triggers, both ordinary:
 *
 *  - **Foreground.** `AppState` going to `active` from anything else —
 *    `background`, or `inactive` (the iOS notification shade, the app
 *    switcher). A rider who put the phone in a pocket for an hour comes back
 *    to a screen that has already asked. The React Query way of doing this
 *    (`focusManager` + `refetchOnWindowFocus`) would refetch every query in
 *    the app on every foreground; this is one read, for the one screen that
 *    needs it, so it is wired directly.
 *  - **A minute.** Android suspends JS timers while the app is backgrounded
 *    (README, "offers need the app open"), so the interval only ticks on
 *    screen; the foreground trigger is what covers the rest.
 *
 * The callback rides in a ref so a new function identity on every render
 * never tears the interval down and restarts its minute.
 */
import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";

/** One minute. Hand-checked in `test/home.spec.tsx` ("keeping the rider fresh while Home is on screen"): not called at 59 999 ms, called at 60 000. */
export const RIDER_ME_REFRESH_MS = 60_000;

export function useKeepRiderMeFresh(refresh: () => void, intervalMs: number = RIDER_ME_REFRESH_MS): void {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  }, [refresh]);

  useEffect(() => {
    const timer = setInterval(() => latest.current(), intervalMs);

    let previous: AppStateStatus = AppState.currentState;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active" && previous !== "active") latest.current();
      previous = next;
    });

    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [intervalMs]);
}
