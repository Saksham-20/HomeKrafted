/**
 * The push routing table (`src/push/handlers.ts`, R6a) — what each notification type
 * refetches, how it looks while the app is open, where a tap goes — and what happens to
 * a payload that is not one of ours. Every expected value is written out by hand from
 * the contract (docs/RIDER-APP.md D7; the server's `rider-push.ts` builders), never read
 * back from the table being tested.
 *
 * The malformed cases matter as much as the good ones: a push payload is untrusted input
 * (an Android notification response is rebuilt from the launching intent's extras, and an
 * intent is something other software can build), and the two ways it goes wrong are a
 * throw (a crash on a notification) and an id that becomes a route.
 */
import {
  HIDDEN,
  HOME_HREF,
  NO_EFFECTS,
  PUSH_ROUTES,
  effectsFor,
  foregroundBehaviorFor,
  parsePushData,
  tapHrefFor,
} from "@/push/handlers";

// The three shapes the server sends (`buildOfferPush`, `buildAssignedPush`, `buildCancelledPush`). Every value is a string.
const OFFER = { type: "offer", offerId: "cm1offerid000000000000001", expiresAt: "2026-09-26T09:00:45.000Z" };
const ASSIGNED = { type: "job_assigned", jobId: "cm1jobid00000000000000001" };
const CANCELLED = { type: "job_cancelled", jobId: "cm1jobid00000000000000001" };

describe("parsePushData — the three types the server sends", () => {
  test("an offer, with its id", () => {
    expect(parsePushData(OFFER)).toEqual({ type: "offer", offerId: "cm1offerid000000000000001" });
  });

  test("a job assigned and a job cancelled, each with the job id", () => {
    expect(parsePushData(ASSIGNED)).toEqual({ type: "job_assigned", jobId: "cm1jobid00000000000000001" });
    expect(parsePushData(CANCELLED)).toEqual({ type: "job_cancelled", jobId: "cm1jobid00000000000000001" });
  });

  test("extra keys are ignored, so a wider server payload never breaks the app", () => {
    expect(parsePushData({ ...ASSIGNED, somethingNew: "x" })).toEqual({ type: "job_assigned", jobId: "cm1jobid00000000000000001" });
  });
});

describe("parsePushData — malformed or hostile payloads are nothing, never a throw", () => {
  test.each([
    ["undefined", undefined],
    ["null", null],
    ["a string", "job_assigned"],
    ["a number", 7],
    ["an array", [ASSIGNED]],
    ["an empty object", {}],
    ["no type", { jobId: "abc" }],
    ["a numeric type", { type: 1, jobId: "abc" }],
    ["an unknown type", { type: "payout_paid", jobId: "abc" }],
    ["a case-different type", { type: "OFFER", offerId: "abc" }],
  ])("%s", (_name, data) => {
    expect(() => parsePushData(data)).not.toThrow();
    expect(parsePushData(data)).toBeNull();
  });

  test("an offer with no offerId, and a job push with no jobId, are nothing", () => {
    expect(parsePushData({ type: "offer" })).toBeNull();
    expect(parsePushData({ type: "offer", jobId: "abc" })).toBeNull();
    expect(parsePushData({ type: "job_assigned" })).toBeNull();
    expect(parsePushData({ type: "job_cancelled", offerId: "abc" })).toBeNull();
  });

  test("an id that is not a string is nothing", () => {
    expect(parsePushData({ type: "job_assigned", jobId: 12345 })).toBeNull();
    expect(parsePushData({ type: "job_assigned", jobId: { a: "b" } })).toBeNull();
    expect(parsePushData({ type: "job_assigned", jobId: ["abc"] })).toBeNull();
    expect(parsePushData({ type: "offer", offerId: null })).toBeNull();
  });

  // The route is `/job/${jobId}`; none of these may reach it.
  test.each([
    ["a path traversal", "../account/data"],
    ["a slash", "a/b"],
    ["a query string", "abc?x=1"],
    ["a fragment", "abc#frag"],
    ["a scheme", "https://evil.example/x"],
    ["whitespace", "abc def"],
    ["an empty string", ""],
    ["a percent escape", "abc%2Fdef"],
    ["a 65-character id", "a".repeat(65)],
    ["a newline", "abc\n"],
  ])("a jobId that is %s never becomes a route", (_name, jobId) => {
    expect(parsePushData({ type: "job_assigned", jobId })).toBeNull();
    expect(tapHrefFor(parsePushData({ type: "job_assigned", jobId }))).toBeNull();
  });

  test("the longest accepted id is 64 characters of letters, digits, underscore and hyphen", () => {
    const id = `${"a".repeat(30)}_-${"Z9".repeat(16)}`;
    expect(id).toHaveLength(64);
    expect(parsePushData({ type: "job_cancelled", jobId: id })).toEqual({ type: "job_cancelled", jobId: id });
  });

  // `type` is matched, not looked up: these are property names every object has.
  test.each(["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"])("a type of %s is nothing", (type) => {
    expect(parsePushData({ type, jobId: "abc", offerId: "abc" })).toBeNull();
    expect(effectsFor(parsePushData({ type, jobId: "abc" }))).toEqual(NO_EFFECTS);
    expect(foregroundBehaviorFor(parsePushData({ type, jobId: "abc" }))).toEqual(HIDDEN);
  });
});

describe("the routing table — what each type does", () => {
  test("an offer refetches offers/current and nothing else", () => {
    expect(effectsFor(parsePushData(OFFER))).toEqual({ refetchOffer: true, refetchActiveJob: false });
  });

  test("a job assigned or cancelled refetches the active job and not the offer", () => {
    expect(effectsFor(parsePushData(ASSIGNED))).toEqual({ refetchOffer: false, refetchActiveJob: true });
    expect(effectsFor(parsePushData(CANCELLED))).toEqual({ refetchOffer: false, refetchActiveJob: true });
  });

  test("nothing understood refetches nothing", () => {
    expect(effectsFor(null)).toEqual({ refetchOffer: false, refetchActiveJob: false });
  });

  test("in the foreground an offer shows no banner, no list entry and plays no sound (the modal already rings — two rings is the bug)", () => {
    expect(foregroundBehaviorFor(parsePushData(OFFER))).toEqual({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
  });

  test("in the foreground a job push shows a banner (and on Android a banner needs the sound: a silent notification never pops up)", () => {
    const expected = { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false };
    expect(foregroundBehaviorFor(parsePushData(ASSIGNED))).toEqual(expected);
    expect(foregroundBehaviorFor(parsePushData(CANCELLED))).toEqual(expected);
  });

  test("in the foreground a payload nobody understands shows nothing", () => {
    expect(foregroundBehaviorFor(null)).toEqual({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
  });

  test("a tap on an offer opens Home; on a job assigned opens that job; on a job cancelled opens Home", () => {
    expect(tapHrefFor(parsePushData(OFFER))).toBe("/(app)/(tabs)");
    expect(tapHrefFor(parsePushData(ASSIGNED))).toBe("/job/cm1jobid00000000000000001");
    expect(tapHrefFor(parsePushData(CANCELLED))).toBe("/(app)/(tabs)");
  });

  test("a tap on a payload nobody understands goes nowhere", () => {
    expect(tapHrefFor(null)).toBeNull();
    expect(HOME_HREF).toBe("/(app)/(tabs)");
  });

  test("the table has exactly the three types, and its rows read as the contract says", () => {
    expect(Object.keys(PUSH_ROUTES).sort()).toEqual(["job_assigned", "job_cancelled", "offer"]);
    expect(PUSH_ROUTES.offer.tap).toBe("home");
    expect(PUSH_ROUTES.job_assigned.tap).toBe("job");
    expect(PUSH_ROUTES.job_cancelled.tap).toBe("home");
  });
});
