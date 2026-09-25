/**
 * The location-ping queue's pure half. `src/location/task.ts` (the
 * background task, native and untestable under jest) and
 * `src/location/queueStore.ts` (the AsyncStorage-backed wrapper) are both
 * thin shells around these three functions — batching, staleness and the
 * overflow rule all live here so they're directly unit-testable without a
 * device (docs/RIDER-APP.md R5b's own DoD line: "ping queue
 * batching/flush + drop rules").
 *
 * `POST /rider/location` (docs/RIDER-APP.md §4/R2) already drops a ping
 * older than 10 minutes or with accuracy worse than 100 m on arrival —
 * `pruneStale` mirrors that client-side so a rider who was offline for an
 * hour doesn't spend a mobile-data batch shipping pings the server would
 * throw away anyway. `MAX_QUEUE` is this file's own addition: nothing in
 * the R2 contract caps how long a queue may grow while genuinely offline
 * (a tunnel, a dead zone), and an unbounded `AsyncStorage` array is a slow
 * leak. Dropping the OLDEST first — not refusing new pings — keeps the
 * queue biased toward what dispatch and a buyer's ETA actually care
 * about: where the rider is *now*.
 */

export interface LocationPing {
  lat: number;
  lng: number;
  accuracyM?: number;
  speedMps?: number;
  /** ISO 8601. */
  recordedAt: string;
  /** Set while the rider is on a job (`src/location/currentJob.ts`), absent between jobs — matches `LocationPingDto.jobId`'s own comment. */
  jobId?: string;
}

/** The server's own batch ceiling (docs/RIDER-APP.md §4: "POST /rider/location batch of pings (≤ 50)"). */
export const BATCH_SIZE = 50;

/** Mirrors the server's own drop rule (R2: "drop points older than 10 min"). */
export const MAX_AGE_MS = 10 * 60 * 1000;

/**
 * How many queued pings this app is willing to hold before it starts
 * discarding the oldest. Ten batches' worth — comfortably more than a
 * rider would produce in the 10-minute window the server itself still
 * honours, so this ceiling is only ever reached by a genuinely broken
 * upload path, not a normal dead zone.
 */
export const MAX_QUEUE = BATCH_SIZE * 10;

/**
 * Add one ping, dropping the oldest queued entries first if the queue is
 * over `MAX_QUEUE` afterwards. Pure — the caller supplies `recordedAt` on
 * the ping itself, never a clock read in here.
 */
export function enqueuePing(queue: LocationPing[], ping: LocationPing): LocationPing[] {
  const next = [...queue, ping];
  if (next.length <= MAX_QUEUE) return next;
  return next.slice(next.length - MAX_QUEUE);
}

export function enqueuePings(queue: LocationPing[], pings: LocationPing[]): LocationPing[] {
  return pings.reduce((acc, ping) => enqueuePing(acc, ping), queue);
}

/**
 * Drop anything the server would refuse anyway (`now - recordedAt >
 * MAX_AGE_MS`) — a bad `recordedAt` (unparsable) is treated as stale
 * rather than kept forever, since a ping the server can't understand is
 * no more useful than one it's aged out.
 */
export function pruneStale(queue: LocationPing[], now: number): LocationPing[] {
  return queue.filter((ping) => {
    const at = Date.parse(ping.recordedAt);
    if (Number.isNaN(at)) return false;
    return now - at <= MAX_AGE_MS;
  });
}

/** The next batch to send, and what's left behind if the send fails. */
export function takeBatch(queue: LocationPing[]): { batch: LocationPing[]; rest: LocationPing[] } {
  return { batch: queue.slice(0, BATCH_SIZE), rest: queue.slice(BATCH_SIZE) };
}
