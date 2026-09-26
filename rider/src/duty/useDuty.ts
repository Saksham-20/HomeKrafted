/**
 * The duty toggle's whole flow (docs/RIDER-APP.md §2.2/R5b): "Go-online
 * must require: approved status, foreground + background location
 * granted (disclosure first), and a fix. Going offline refused while
 * holding a job (server enforces; show its sentence)."
 *
 * Foreground/background location is checked here; approved status isn't
 * — a rider only ever reaches `(app)` once `RiderMe.status === "approved"`
 * (`app/index.tsx`'s gate), so re-checking it on every duty press would be
 * dead code guarding against a state the router already prevents.
 *
 * **This hook never asks for a location permission — it only reads them.** If either is
 * missing, `goOnline()` returns a `needs_disclosure` outcome and the disclosure screen is what
 * asks (`app/(app)/disclosure.tsx`: Continue requests foreground, then background). That is
 * Google Play's rule — the prominent disclosure comes BEFORE the location runtime prompt, the
 * foreground one included (docs/RIDER-PLAY-LISTING.md §4.3) — and it is why this file does not
 * import a `request…Permission` function at all. The rider taps Go online again afterwards; a
 * second tap is a small cost for not chaining a retry across a navigation boundary. When the OS
 * will not show a prompt any more (denied twice, "don't ask again") a disclosure would lead
 * nowhere, so the answer is `permission_denied` with the "turn it on in Settings" sentence.
 *
 * The hook has no navigation dependency, so it stays testable and reusable;
 * `app/(app)/(tabs)/index.tsx` is the one place that turns `needs_disclosure` into
 * `router.push("/disclosure")`.
 *
 * **The argument is the server's answer, not a seed.** `useDuty(serverOnline)`
 * is handed `isOnDuty(me)` (`./onDuty.ts`) — `RiderMe.isOnline` AND still
 * approved AND no deletion request, the server's own rule for keeping a
 * position — and follows it: Home re-reads the rider quietly
 * (`useKeepRiderMeFresh`), and the server forces a rider offline without this
 * phone's help — an admin suspends them, or a deletion request is filed from
 * another phone. A hook that only read the value once kept saying "You're
 * online" (with the SOS button, offer polling and a running location service)
 * until something remounted the screen. So when the value CHANGES the local
 * state takes it, and a change to offline also stops the location service,
 * because the server going offline does not stop the phone tracking. Home asks
 * for a fresh read after every duty change of its own, so "the value that last
 * arrived" always includes what the rider just did.
 *
 * **Tracking follows the same answer in both directions.** The phone stops
 * when the answer is "not on duty" — on the change, and also at first sight
 * (below) — and it only restarts a service the OS killed while the answer is
 * "on duty". A read that FAILS is not an answer: `useRiderMe` keeps the last
 * one, so nothing here moves and nothing is stopped.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { setDuty } from "@/api/duty";
import { ApiError } from "@/api/http";
import {
  getBackgroundPermission,
  getCurrentFix,
  getForegroundPermission,
  isBackgroundLocationActive,
  isLocationPromptBlocked,
  startBackgroundLocation,
  stopBackgroundLocation,
} from "@/location/service";
import { flushQueue } from "@/location/queueStore";
import { useT } from "@/i18n";

export type GoOnlineOutcome =
  | { ok: true }
  | { ok: false; reason: "needs_disclosure" }
  | { ok: false; reason: "permission_denied"; message: string }
  | { ok: false; reason: "no_fix"; message: string }
  /** `message` is the server's own sentence, verbatim. `status` lets the caller tell "the state I showed is stale" (a 409) from a broken connection (0) without matching on the sentence. */
  | { ok: false; reason: "server"; message: string; status?: number };

export type GoOfflineOutcome = { ok: true } | { ok: false; message: string };

export interface UseDutyResult {
  isOnline: boolean;
  busy: boolean;
  goOnline: () => Promise<GoOnlineOutcome>;
  goOffline: () => Promise<GoOfflineOutcome>;
}

export function useDuty(serverOnline: boolean): UseDutyResult {
  const { t } = useT();
  const [isOnline, setIsOnline] = useState(serverOnline);
  const [seenServerOnline, setSeenServerOnline] = useState(serverOnline);
  const [busy, setBusy] = useState(false);

  // Follow the server. Adjusted while rendering rather than in an effect, so
  // the screen never commits a frame that still says "online" after the
  // server has said otherwise (React's "storing information from previous
  // renders"). Only a CHANGE moves it: a `goOnline` that has not been
  // re-read yet is the local state being ahead of a stale `RiderMe`, which is
  // why Home asks for a fresh read after each of its own duty changes.
  if (seenServerOnline !== serverOnline) {
    setSeenServerOnline(serverOnline);
    setIsOnline(serverOnline);
  }

  // The server went from online to offline without this phone doing it (an
  // admin suspended the rider, a deletion request was filed elsewhere). The
  // foreground service and its "You're online" notification are not stopped
  // by that; without this the rider is offline to dispatch and still tracked.
  // Stopping is idempotent, so a `goOffline` of our own that got there first
  // costs nothing.
  const previousServerOnline = useRef(serverOnline);
  useEffect(() => {
    const was = previousServerOnline.current;
    previousServerOnline.current = serverOnline;
    if (was && !serverOnline) void stopBackgroundLocation().catch(() => undefined);
  }, [serverOnline]);

  // First sight of a rider who is NOT on duty. There is no online-to-offline
  // change for the effect above to see when the screen opens on an answer
  // that is already "offline" — a deletion request filed from another phone,
  // an admin's suspension, an account paused while the app was closed — yet
  // the foreground service the OS kept alive (`killServiceOnDestroy: false`)
  // is still tracking and still showing "You're online". Stop it, once, if
  // and only if something is running. A duty press of this session's own
  // (`dutyTouched`) means somebody is mid-shift and this check is late: it
  // must never kill the service they just started.
  const offDutyOnFirstSight = useRef(!serverOnline);
  const dutyTouched = useRef(false);
  useEffect(() => {
    if (!offDutyOnFirstSight.current) return;
    void (async () => {
      try {
        if (!(await isBackgroundLocationActive())) return;
        if (dutyTouched.current) return;
        await stopBackgroundLocation();
      } catch {
        // Nothing to show a rider: stopping is idempotent, and a failed check is not a reason to alarm anyone.
      }
    })();
  }, []);

  // The server says online but the OS may have killed the app (and its
  // task) since. Restart tracking silently when the permission still
  // stands; otherwise the rider sees "online" and dispatch sees nothing.
  useEffect(() => {
    if (!serverOnline) return;
    void (async () => {
      try {
        if (await isBackgroundLocationActive()) return;
        if ((await getBackgroundPermission()) !== "granted") return;
        await startBackgroundLocation({ title: t("duty.notificationTitle"), body: t("duty.notificationBody") });
      } catch {
        // Nothing to show here: the permission screen names the gap.
      }
    })();
  }, [serverOnline, t]);

  const goOnline = useCallback(async (): Promise<GoOnlineOutcome> => {
    dutyTouched.current = true;
    setBusy(true);
    try {
      // Reads only. Neither location prompt may appear before the disclosure has been shown
      // and accepted (Play policy; docs/RIDER-APP.md §1) — the foreground prompt included, which
      // this used to raise first. The disclosure's Continue asks for both, in that order; the
      // caller shows the screen and the rider taps Go online again once they have come back.
      const [foreground, background] = await Promise.all([getForegroundPermission(), getBackgroundPermission()]);
      if (foreground !== "granted" || background !== "granted") {
        // A prompt the OS will not show again is one the disclosure cannot lead to: say where to
        // turn it on, as this did for a foreground denial before.
        if (await isLocationPromptBlocked()) {
          return { ok: false, reason: "permission_denied", message: t("duty.foregroundDenied") };
        }
        return { ok: false, reason: "needs_disclosure" };
      }

      const fix = await getCurrentFix();
      if (!fix) {
        return { ok: false, reason: "no_fix", message: t("duty.noFix") };
      }

      // Location first, then the server. The other order let Android refuse
      // the foreground service after the server had already marked the
      // rider online — online with no pings, invisible to dispatch, and the
      // app saying offline.
      await startBackgroundLocation({ title: t("duty.notificationTitle"), body: t("duty.notificationBody") });
      try {
        await setDuty({ online: true, lat: fix.lat, lng: fix.lng });
      } catch (err) {
        await stopBackgroundLocation().catch(() => undefined);
        throw err;
      }
      void flushQueue(); // send anything queued from a previous shift before this one's pings start arriving
      setIsOnline(true);
      return { ok: true };
    } catch (err) {
      return err instanceof ApiError
        ? { ok: false, reason: "server", message: err.message, status: err.status }
        : { ok: false, reason: "server", message: t("duty.genericError") };
    } finally {
      setBusy(false);
    }
  }, [t]);

  const goOffline = useCallback(async (): Promise<GoOfflineOutcome> => {
    dutyTouched.current = true;
    setBusy(true);
    try {
      const fix = await getCurrentFix();
      // The server is the authority on "refused while holding a job"
      // (R2) — this hook doesn't pre-check for one; `ApiError.message`
      // is shown verbatim on refusal, the CLAUDE.md rule for a business
      // refusal.
      await setDuty({ online: false, lat: fix?.lat, lng: fix?.lng });
      await stopBackgroundLocation();
      setIsOnline(false);
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err instanceof ApiError ? err.message : t("duty.genericError") };
    } finally {
      setBusy(false);
    }
  }, [t]);

  return { isOnline, busy, goOnline, goOffline };
}
