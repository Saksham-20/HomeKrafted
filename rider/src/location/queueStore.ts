/**
 * The AsyncStorage-backed half of the location-ping queue. Pure batching
 * and staleness rules live in `./pingQueue.ts` (directly unit-tested);
 * this file is the thin, untestable-under-jest shell that persists the
 * queue across app restarts (a rider's phone can be killed by the OS
 * between two background-task firings — AsyncStorage, not memory, is the
 * source of truth) and does the actual `POST /rider/location` calls.
 *
 * `src/location/task.ts`'s background callback and any foreground code
 * (going offline, opening the app) can both call these at effectively the
 * same moment — `serialize()` chains every read-modify-write through one
 * promise, same shape as `platform/session.ts`'s `writeChain`, so two
 * concurrent flushes can't each read the same queue and then each save
 * back only what they saw (losing whichever wrote second).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

import { postLocationPings } from "@/api/location";
import { reportError } from "@/platform/reporter";
import { enqueuePings, pruneStale, takeBatch, type LocationPing } from "./pingQueue";

const STORAGE_KEY = "hkr_location_queue_v1";
/** One flush drains at most this many batches per call — bounds a permanently-failing endpoint to a fixed amount of work rather than spinning. `MAX_QUEUE / BATCH_SIZE` from pingQueue.ts, i.e. the whole queue in one go when the server is healthy. */
const MAX_BATCHES_PER_FLUSH = 10;

let chain: Promise<void> = Promise.resolve();

function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const result = chain.then(fn, fn);
  chain = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function loadQueue(): Promise<LocationPing[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocationPing[]) : [];
  } catch (err) {
    reportError(err, { where: "location.queueStore.load" });
    return [];
  }
}

async function saveQueue(queue: LocationPing[]): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch (err) {
    reportError(err, { where: "location.queueStore.save" });
  }
}

/** Add fresh pings (from the background task or a manual fix) to the on-disk queue, then try to send as much of it as will go. Never throws — a send failure just leaves the rest on disk for the next attempt. */
export function enqueueAndFlush(pings: LocationPing[]): Promise<void> {
  return serialize(async () => {
    let queue = await loadQueue();
    queue = enqueuePings(queue, pings);
    await saveQueue(queue);
    await drain(queue);
  });
}

/** Opportunistic flush with nothing new to add — called when the app comes to the foreground, so a backlog built up overnight doesn't wait for the next background-task tick. */
export function flushQueue(): Promise<void> {
  return serialize(async () => drain(await loadQueue()));
}

async function drain(initial: LocationPing[]): Promise<void> {
  let queue = pruneStale(initial, Date.now());
  for (let i = 0; i < MAX_BATCHES_PER_FLUSH && queue.length > 0; i++) {
    const { batch, rest } = takeBatch(queue);
    try {
      await postLocationPings(batch);
      queue = rest;
    } catch (err) {
      reportError(err, { where: "location.queueStore.flush" });
      await saveQueue(queue); // keep the failed batch and everything behind it queued
      return;
    }
  }
  await saveQueue(queue);
}

/** Duty going offline for good (sign-out) — not called on a normal "went offline for the day", since a ping still queued when duty resumes is a real, useful fix. */
export function clearQueue(): Promise<void> {
  return serialize(async () => {
    try {
      await AsyncStorage.removeItem(STORAGE_KEY);
    } catch {
      // Best-effort; a leftover queued ping is harmless — it just flushes next time.
    }
  });
}
