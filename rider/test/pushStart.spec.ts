/**
 * `startPush` (`src/push/startPush.ts`, R6a) — everything that runs while an approved rider is
 * on screen, driven with fakes so each thing it does is observable:
 *
 *  - registers now, on every return to the foreground, and on a token rotation (with the new
 *    token — the SDK's token listener forbids asking for one from inside it);
 *  - a notification that arrives while the app is open refreshes what it is about, and a
 *    payload it does not understand refreshes nothing and throws nothing;
 *  - a tap opens the route the table says (offer → Home, job assigned → that job, job
 *    cancelled → Home), refreshes too, and is acted on ONCE (the live listener and the
 *    cold-start read can hand over the same response);
 *  - a tap that started the app from closed is found and handled;
 *  - only a plain tap counts;
 *  - stopping removes every listener.
 *
 * The query keys are the ones the screens use: `["rider","offers","current"]` (the offer
 * modal's poll) and `["rider","jobs","active"]` (Home's card and the job screen).
 */
import { ACTIVE_JOB_QUERY_KEY } from "@/jobs/queryKey";
import { OFFER_QUERY_KEY } from "@/offers/useOfferPolling";
import { reportError } from "@/platform/reporter";
import { startPush, type PushDeps, type ResponseLike } from "@/push/startPush";

jest.mock("@/platform/reporter", () => ({ reportError: jest.fn() }));

const DEFAULT_ACTION = "expo.modules.notifications.actions.DEFAULT";

interface Harness {
  deps: PushDeps;
  invalidate: jest.Mock;
  navigate: jest.Mock;
  register: jest.Mock;
  clearLast: jest.Mock;
  removed: string[];
  emitForeground: () => void;
  emitToken: (data: unknown) => void;
  emitReceived: (data: unknown) => void;
  emitResponse: (response: ResponseLike) => void;
  setLastResponse: (response: ResponseLike | null) => void;
}

function harness(): Harness {
  const removed: string[] = [];
  const listeners: { received?: (n: never) => void; response?: (r: ResponseLike) => void; token?: (t: never) => void; foreground?: () => void } = {};
  let last: ResponseLike | null = null;
  const invalidate = jest.fn(async () => undefined);
  const navigate = jest.fn();
  const register = jest.fn(async () => ({ status: "registered" }));
  const clearLast = jest.fn(() => {
    last = null;
  });

  const deps: PushDeps = {
    queryClient: { invalidateQueries: invalidate } as unknown as PushDeps["queryClient"],
    navigate,
    defaultActionIdentifier: DEFAULT_ACTION,
    addReceivedListener: (fn) => {
      listeners.received = fn as never;
      return { remove: () => void removed.push("received") };
    },
    addResponseListener: (fn) => {
      listeners.response = fn;
      return { remove: () => void removed.push("response") };
    },
    addTokenListener: (fn) => {
      listeners.token = fn as never;
      return { remove: () => void removed.push("token") };
    },
    getLastResponse: () => last,
    clearLastResponse: clearLast,
    onForeground: (callback) => {
      listeners.foreground = callback;
      return () => void removed.push("foreground");
    },
    register,
  };

  return {
    deps,
    invalidate,
    navigate,
    register,
    clearLast,
    removed,
    emitForeground: () => listeners.foreground?.(),
    emitToken: (data) => listeners.token?.({ data } as never),
    emitReceived: (data) => listeners.received?.({ request: { identifier: "n", content: { data } } } as never),
    emitResponse: (response) => listeners.response?.(response),
    setLastResponse: (response) => {
      last = response;
    },
  };
}

const tap = (data: unknown, id = "n1", date = 1000, action = DEFAULT_ACTION): ResponseLike => ({
  actionIdentifier: action,
  notification: { date, request: { identifier: id, content: { data } } },
});

const OFFER = { type: "offer", offerId: "offer1", expiresAt: "2026-09-26T09:00:45.000Z" };
const ASSIGNED = { type: "job_assigned", jobId: "job1" };
const CANCELLED = { type: "job_cancelled", jobId: "job1" };

const keysInvalidated = (h: Harness) => h.invalidate.mock.calls.map((c) => (c[0] as { queryKey: unknown }).queryKey);

beforeEach(() => {
  jest.clearAllMocks();
});

describe("registration", () => {
  test("registers once on start, with no token (the SDK is asked)", () => {
    const h = harness();
    startPush(h.deps);
    expect(h.register).toHaveBeenCalledTimes(1);
    expect(h.register).toHaveBeenCalledWith({ token: undefined });
  });

  test("registers again each time the app comes back to the foreground", () => {
    const h = harness();
    startPush(h.deps);
    h.emitForeground();
    h.emitForeground();
    expect(h.register).toHaveBeenCalledTimes(3);
  });

  test("a rotated token registers with THAT token", () => {
    const h = harness();
    startPush(h.deps);
    h.emitToken("fcm-rotated-token-0000000000000001");
    expect(h.register).toHaveBeenCalledTimes(2);
    expect(h.register).toHaveBeenLastCalledWith({ token: "fcm-rotated-token-0000000000000001" });
  });

  test("a token event that is not a non-empty string registers nothing", () => {
    const h = harness();
    startPush(h.deps);
    h.emitToken({ endpoint: "x" });
    h.emitToken("");
    h.emitToken(undefined);
    expect(h.register).toHaveBeenCalledTimes(1);
  });

  test("a registration that rejects is reported, not thrown", async () => {
    const h = harness();
    const boom = new Error("unexpected");
    h.register.mockRejectedValueOnce(boom);
    expect(() => startPush(h.deps)).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();
    expect(reportError).toHaveBeenCalledWith(boom, { where: "push.register" });
  });
});

describe("a notification that arrives while the app is open", () => {
  test("an offer refetches offers/current — and only that", () => {
    const h = harness();
    startPush(h.deps);
    h.emitReceived(OFFER);
    expect(keysInvalidated(h)).toEqual([["rider", "offers", "current"]]);
    expect(h.navigate).not.toHaveBeenCalled();
  });

  test("a job assigned, and a job cancelled, each refetch the active job — and only that", () => {
    const h = harness();
    startPush(h.deps);
    h.emitReceived(ASSIGNED);
    h.emitReceived(CANCELLED);
    expect(keysInvalidated(h)).toEqual([
      ["rider", "jobs", "active"],
      ["rider", "jobs", "active"],
    ]);
    expect(h.navigate).not.toHaveBeenCalled();
  });

  test("the keys are the ones the screens use", () => {
    expect([...OFFER_QUERY_KEY]).toEqual(["rider", "offers", "current"]);
    expect([...ACTIVE_JOB_QUERY_KEY]).toEqual(["rider", "jobs", "active"]);
  });

  test.each([undefined, null, "x", 3, {}, { type: "nope" }, { type: "job_assigned" }, { type: "job_assigned", jobId: "../x" }])(
    "an unusable payload (%j) refetches nothing and throws nothing",
    (data) => {
      const h = harness();
      startPush(h.deps);
      expect(() => h.emitReceived(data)).not.toThrow();
      expect(h.invalidate).not.toHaveBeenCalled();
      expect(reportError).not.toHaveBeenCalled();
    },
  );

  test("a query client that throws is reported, not raised into the SDK", () => {
    const h = harness();
    const boom = new Error("client gone");
    h.invalidate.mockImplementation(() => {
      throw boom;
    });
    startPush(h.deps);
    expect(() => h.emitReceived(OFFER)).not.toThrow();
    expect(reportError).toHaveBeenCalledWith(boom, { where: "push.received" });
  });
});

describe("a tap", () => {
  test("on an offer opens Home and refreshes the offer", () => {
    const h = harness();
    startPush(h.deps);
    h.emitResponse(tap(OFFER));
    expect(h.navigate).toHaveBeenCalledTimes(1);
    expect(h.navigate).toHaveBeenCalledWith("/(app)/(tabs)");
    expect(keysInvalidated(h)).toEqual([["rider", "offers", "current"]]);
  });

  test("on a job assigned opens that job and refreshes the active job", () => {
    const h = harness();
    startPush(h.deps);
    h.emitResponse(tap(ASSIGNED));
    expect(h.navigate).toHaveBeenCalledWith("/job/job1");
    expect(keysInvalidated(h)).toEqual([["rider", "jobs", "active"]]);
  });

  test("on a job cancelled opens Home", () => {
    const h = harness();
    startPush(h.deps);
    h.emitResponse(tap(CANCELLED));
    expect(h.navigate).toHaveBeenCalledWith("/(app)/(tabs)");
  });

  test("a bad jobId never becomes a route: nothing is opened", () => {
    const h = harness();
    startPush(h.deps);
    h.emitResponse(tap({ type: "job_assigned", jobId: "../account/data" }));
    h.emitResponse(tap({ type: "job_assigned", jobId: "a?b=c" }, "n2", 2000));
    expect(h.navigate).not.toHaveBeenCalled();
  });

  test("an unknown type opens nothing", () => {
    const h = harness();
    startPush(h.deps);
    h.emitResponse(tap({ type: "payout_paid", jobId: "job1" }));
    expect(h.navigate).not.toHaveBeenCalled();
    expect(h.invalidate).not.toHaveBeenCalled();
  });

  test("only a plain tap counts: any other action identifier is ignored", () => {
    const h = harness();
    startPush(h.deps);
    h.emitResponse(tap(ASSIGNED, "n1", 1000, "some.other.action"));
    expect(h.navigate).not.toHaveBeenCalled();
  });

  test("the same response arriving twice is acted on once", () => {
    const h = harness();
    startPush(h.deps);
    h.emitResponse(tap(ASSIGNED, "n1", 1000));
    h.emitResponse(tap(ASSIGNED, "n1", 1000));
    expect(h.navigate).toHaveBeenCalledTimes(1);
  });

  test("a later notification, even for the same job, is a new tap", () => {
    const h = harness();
    startPush(h.deps);
    h.emitResponse(tap(ASSIGNED, "n1", 1000));
    h.emitResponse(tap(ASSIGNED, "n2", 5000));
    expect(h.navigate).toHaveBeenCalledTimes(2);
  });

  test("once handled it is cleared from the native side, so a remount does not replay it", () => {
    const h = harness();
    startPush(h.deps);
    h.emitResponse(tap(ASSIGNED));
    expect(h.clearLast).toHaveBeenCalledTimes(1);
  });

  test("a navigation that throws is reported, not raised into the SDK", () => {
    const h = harness();
    const boom = new Error("no navigator");
    h.navigate.mockImplementation(() => {
      throw boom;
    });
    startPush(h.deps);
    expect(() => h.emitResponse(tap(ASSIGNED))).not.toThrow();
    expect(reportError).toHaveBeenCalledWith(boom, { where: "push.tap" });
  });
});

describe("a tap that started the app from closed", () => {
  test("is found on start and opens its route", () => {
    const h = harness();
    h.setLastResponse(tap(ASSIGNED, "cold", 42));
    startPush(h.deps);
    expect(h.navigate).toHaveBeenCalledTimes(1);
    expect(h.navigate).toHaveBeenCalledWith("/job/job1");
    expect(h.clearLast).toHaveBeenCalledTimes(1);
  });

  test("and is not handled twice if the live listener hands over the same response", () => {
    const h = harness();
    const cold = tap(ASSIGNED, "cold", 42);
    h.setLastResponse(cold);
    startPush(h.deps);
    h.emitResponse(cold);
    expect(h.navigate).toHaveBeenCalledTimes(1);
  });

  test("no last response: nothing is opened", () => {
    const h = harness();
    startPush(h.deps);
    expect(h.navigate).not.toHaveBeenCalled();
  });
});

describe("stopping", () => {
  test("removes the foreground watcher and all three listeners", () => {
    const h = harness();
    const stop = startPush(h.deps);
    expect(h.removed).toEqual([]);
    stop();
    expect([...h.removed].sort()).toEqual(["foreground", "received", "response", "token"]);
  });
});
