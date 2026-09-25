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
 * `goOnline()` returns a `needs_disclosure` outcome rather than showing
 * the disclosure screen itself — this hook has no navigation dependency,
 * so it stays testable and reusable; `app/(app)/(tabs)/index.tsx` is the
 * one place that turns that outcome into `router.push("/disclosure")`.
 */
import { useCallback, useEffect, useState } from "react";

import { setDuty } from "@/api/duty";
import { ApiError } from "@/api/http";
import {
  getBackgroundPermission,
  getCurrentFix,
  getForegroundPermission,
  isBackgroundLocationActive,
  requestForegroundPermission,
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
  | { ok: false; reason: "server"; message: string };

export type GoOfflineOutcome = { ok: true } | { ok: false; message: string };

export interface UseDutyResult {
  isOnline: boolean;
  busy: boolean;
  goOnline: () => Promise<GoOnlineOutcome>;
  goOffline: () => Promise<GoOfflineOutcome>;
}

export function useDuty(initialOnline: boolean): UseDutyResult {
  const { t } = useT();
  const [isOnline, setIsOnline] = useState(initialOnline);
  const [busy, setBusy] = useState(false);

  // The server says online but the OS may have killed the app (and its
  // task) since. Restart tracking silently when the permission still
  // stands; otherwise the rider sees "online" and dispatch sees nothing.
  useEffect(() => {
    if (!initialOnline) return;
    void (async () => {
      try {
        if (await isBackgroundLocationActive()) return;
        if ((await getBackgroundPermission()) !== "granted") return;
        await startBackgroundLocation({ title: t("duty.notificationTitle"), body: t("duty.notificationBody") });
      } catch {
        // Nothing to show here: the permission screen names the gap.
      }
    })();
  }, [initialOnline, t]);

  const goOnline = useCallback(async (): Promise<GoOnlineOutcome> => {
    setBusy(true);
    try {
      let foreground = await getForegroundPermission();
      if (foreground !== "granted") foreground = await requestForegroundPermission();
      if (foreground !== "granted") {
        return { ok: false, reason: "permission_denied", message: t("duty.foregroundDenied") };
      }

      // Android only offers "Allow all the time" once foreground is
      // already granted — checked above — and the OS's own background
      // prompt must be preceded by our disclosure screen (Play policy;
      // docs/RIDER-APP.md §1). The caller shows that screen and calls
      // `goOnline()` again once the rider continues past it.
      const background = await getBackgroundPermission();
      if (background !== "granted") {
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
      return { ok: false, reason: "server", message: err instanceof ApiError ? err.message : t("duty.genericError") };
    } finally {
      setBusy(false);
    }
  }, [t]);

  const goOffline = useCallback(async (): Promise<GoOfflineOutcome> => {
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
