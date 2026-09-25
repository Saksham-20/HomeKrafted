import {
  BATCH_SIZE,
  MAX_AGE_MS,
  MAX_QUEUE,
  enqueuePing,
  enqueuePings,
  pruneStale,
  takeBatch,
  type LocationPing,
} from "@/location/pingQueue";

function ping(recordedAt: string, overrides: Partial<LocationPing> = {}): LocationPing {
  return { lat: 30.74, lng: 76.79, recordedAt, ...overrides };
}

describe("enqueuePing / enqueuePings", () => {
  test("appends in order", () => {
    let queue: LocationPing[] = [];
    queue = enqueuePing(queue, ping("2026-09-14T10:00:00.000Z"));
    queue = enqueuePing(queue, ping("2026-09-14T10:00:10.000Z"));
    expect(queue.map((p) => p.recordedAt)).toEqual([
      "2026-09-14T10:00:00.000Z",
      "2026-09-14T10:00:10.000Z",
    ]);
  });

  test("enqueuePings folds a batch in the order given", () => {
    const queue = enqueuePings([], [ping("2026-09-14T10:00:00.000Z"), ping("2026-09-14T10:00:05.000Z")]);
    expect(queue).toHaveLength(2);
  });

  test("drops the OLDEST entries once the queue exceeds MAX_QUEUE — the newest fix survives", () => {
    let queue: LocationPing[] = [];
    for (let i = 0; i < MAX_QUEUE; i++) {
      queue = enqueuePing(queue, ping(`2026-09-14T10:${String(i).padStart(2, "0")}:00.000Z`, { lat: i }));
    }
    expect(queue).toHaveLength(MAX_QUEUE);

    // One more than the cap.
    queue = enqueuePing(queue, ping("2026-09-14T12:00:00.000Z", { lat: -1 }));

    expect(queue).toHaveLength(MAX_QUEUE);
    // The oldest (lat: 0) is gone; the newest (lat: -1) survived.
    expect(queue.some((p) => p.lat === 0)).toBe(false);
    expect(queue[queue.length - 1].lat).toBe(-1);
  });
});

describe("pruneStale", () => {
  const now = Date.parse("2026-09-14T12:00:00.000Z");

  test("keeps a ping inside the 10-minute window", () => {
    const queue = [ping(new Date(now - 5 * 60 * 1000).toISOString())];
    expect(pruneStale(queue, now)).toHaveLength(1);
  });

  test("drops a ping older than MAX_AGE_MS", () => {
    const queue = [ping(new Date(now - MAX_AGE_MS - 1).toISOString())];
    expect(pruneStale(queue, now)).toHaveLength(0);
  });

  test("a ping exactly at the boundary is kept (inclusive)", () => {
    const queue = [ping(new Date(now - MAX_AGE_MS).toISOString())];
    expect(pruneStale(queue, now)).toHaveLength(1);
  });

  test("an unparsable recordedAt is dropped rather than kept forever", () => {
    const queue = [ping("not-a-date")];
    expect(pruneStale(queue, now)).toHaveLength(0);
  });

  test("does not mutate the input array", () => {
    const queue = [ping(new Date(now - MAX_AGE_MS - 1).toISOString())];
    const original = [...queue];
    pruneStale(queue, now);
    expect(queue).toEqual(original);
  });
});

describe("takeBatch", () => {
  test("caps a batch at BATCH_SIZE and returns the remainder", () => {
    const queue = Array.from({ length: BATCH_SIZE + 12 }, (_, i) => ping(`2026-09-14T10:${String(i % 60).padStart(2, "0")}:00.000Z`));
    const { batch, rest } = takeBatch(queue);
    expect(batch).toHaveLength(BATCH_SIZE);
    expect(rest).toHaveLength(12);
  });

  test("a queue under the cap ships whole, with nothing left over", () => {
    const queue = [ping("2026-09-14T10:00:00.000Z"), ping("2026-09-14T10:00:05.000Z")];
    const { batch, rest } = takeBatch(queue);
    expect(batch).toEqual(queue);
    expect(rest).toEqual([]);
  });

  test("an empty queue takes an empty batch", () => {
    expect(takeBatch([])).toEqual({ batch: [], rest: [] });
  });
});
