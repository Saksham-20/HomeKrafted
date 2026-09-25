/**
 * Stops a foreground location service the OS kept alive for a rider who is
 * not — or no longer — on duty, on the screens that never mount Home.
 *
 * `useDuty` does this for the tab shell. A rider who is suspended, closed or
 * still under review is sent by the gate to `(onboarding)/status` on a cold
 * start and never reaches Home, so nothing else would ever stop the service
 * (`killServiceOnDestroy: false` keeps it across an app kill) — the phone
 * would keep tracking and keep showing "You're online" for somebody the
 * server will not keep a position for (`RiderDutyService#recordLocation`
 * drops every batch from a rider who is not approved and online).
 *
 * Stops once, only if something is running; a failed check or stop is not a
 * reason to alarm anybody (stopping is idempotent).
 */
import { useEffect } from "react";

import { isBackgroundLocationActive, stopBackgroundLocation } from "@/location/service";

export function useStopStrayTracking(shouldStop: boolean): void {
  useEffect(() => {
    if (!shouldStop) return;
    void (async () => {
      try {
        if (!(await isBackgroundLocationActive())) return;
        await stopBackgroundLocation();
      } catch {
        // Nothing to show a rider here.
      }
    })();
  }, [shouldStop]);
}
