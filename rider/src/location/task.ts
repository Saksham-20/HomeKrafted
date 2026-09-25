/**
 * The background location task — `TaskManager.defineTask` at MODULE
 * SCOPE (docs/RIDER-APP.md R5b's own wording), so it registers the moment
 * this file is evaluated, not when some screen happens to mount. Android
 * can relaunch the JS engine headlessly just to deliver a location update
 * to a task nobody "opened" this session (the phone was killed, the app
 * wasn't running, a fix still arrives) — if `defineTask` hasn't run by
 * then, the update is silently dropped. Imported for its side effect as
 * the very first line of `app/_layout.tsx`, ahead of every other import.
 *
 * `BACKGROUND_LOCATION_TASK`'s name is also read by `./service.ts`
 * (start/stop) — importing this module from there is what guarantees the
 * task is always registered before anything tries to start it, even if
 * some future refactor moves the root-layout import.
 */
import * as TaskManager from "expo-task-manager";
import type { LocationObjectCoords } from "expo-location";

import { reportError } from "@/platform/reporter";
import { getCurrentJobId } from "./currentJob";
import { enqueueAndFlush } from "./queueStore";
import type { LocationPing } from "./pingQueue";

export const BACKGROUND_LOCATION_TASK = "hkr-background-location";

interface BackgroundLocationEventData {
  locations: { coords: LocationObjectCoords; timestamp: number }[];
}

TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    reportError(error, { where: "location.task" });
    return;
  }

  const locations = (data as BackgroundLocationEventData | undefined)?.locations ?? [];
  if (locations.length === 0) return;

  const jobId = (await getCurrentJobId()) ?? undefined;
  const pings: LocationPing[] = locations.map((loc) => ({
    lat: loc.coords.latitude,
    lng: loc.coords.longitude,
    accuracyM: loc.coords.accuracy ?? undefined,
    speedMps: loc.coords.speed ?? undefined,
    recordedAt: new Date(loc.timestamp).toISOString(),
    jobId,
  }));

  try {
    await enqueueAndFlush(pings);
  } catch (err) {
    // `enqueueAndFlush` already catches and reports its own send failures —
    // this is a last-resort net for anything unexpected (a corrupt
    // AsyncStorage read, for instance) so the task callback never rejects,
    // which on Android can make the OS stop delivering further updates to it.
    reportError(err, { where: "location.task.enqueue" });
  }
});
