import {
  OVERRIDE_RELOAD_STATUSES,
  canConfirmOverride,
  cashAnswerFor,
  cashCollectedFor,
  cashToCollect,
  needsCashAnswer,
  overrideNeedsReload,
  type OverrideSubject,
} from "./delivery-override";

/*
  Expectations are the server's own rule, restated (`overrideDeliver` in
  server/src/admin/riders/deliveries.service.ts): a cash answer is required when
  the delivery has BOTH a cash-on-delivery amount and a rider, and only then.
*/

const riderRiya = { name: "Riya" };

describe("how much cash a delivery was to collect", () => {
  it("is the amount when it is a positive number, and 0 for everything else", () => {
    expect(cashToCollect({ codAmount: 800 })).toBe(800);
    expect(cashToCollect({ codAmount: 0.5 })).toBe(0.5);
    expect(cashToCollect({})).toBe(0);
    expect(cashToCollect({ codAmount: 0 })).toBe(0);
    expect(cashToCollect({ codAmount: -20 })).toBe(0);
    expect(cashToCollect({ codAmount: Number.NaN })).toBe(0);
    expect(cashToCollect({ codAmount: Number.POSITIVE_INFINITY })).toBe(0);
  });

  it("never reads a string as cash — a wrong-typed field from a future server is not a debt to record", () => {
    expect(cashToCollect({ codAmount: "800" as unknown as number })).toBe(0);
  });
});

describe("whether marking a delivery delivered needs the cash answer", () => {
  const cases: Array<[string, OverrideSubject, boolean]> = [
    ["cash and a rider", { codAmount: 800, rider: riderRiya }, true],
    ["a paisa of cash and a rider", { codAmount: 0.5, rider: riderRiya }, true],
    ["cash and nobody holding it", { codAmount: 800 }, false],
    ["a rider and a prepaid delivery", { rider: riderRiya }, false],
    ["a rider and a zero amount", { codAmount: 0, rider: riderRiya }, false],
    ["neither", {}, false],
  ];
  it.each(cases)("%s", (_name, subject, expected) => {
    expect(needsCashAnswer(subject)).toBe(expected);
  });
});

describe("what a choice sends", () => {
  it("maps 'collected' to true and 'no cash' to false — false is an answer, not an absence", () => {
    expect(cashCollectedFor("collected")).toBe(true);
    expect(cashCollectedFor("not_collected")).toBe(false);
    expect(cashCollectedFor(null)).toBeUndefined();
  });

  it("sends the choice on a delivery that needs an answer", () => {
    const subject = { codAmount: 800, rider: riderRiya };
    expect(cashAnswerFor(subject, "collected")).toBe(true);
    expect(cashAnswerFor(subject, "not_collected")).toBe(false);
    expect(cashAnswerFor(subject, null)).toBeUndefined();
  });

  it("sends nothing for a delivery that needs no answer, whatever the screen still holds", () => {
    // A stale radio must never post a cash answer to a prepaid delivery, or `false` as though somebody had been asked.
    for (const subject of [{}, { rider: riderRiya }, { codAmount: 800 }]) {
      expect(cashAnswerFor(subject, "collected")).toBeUndefined();
      expect(cashAnswerFor(subject, "not_collected")).toBeUndefined();
    }
  });
});

describe("whether 'Yes, mark it delivered' may be pressed", () => {
  const cash: OverrideSubject = { codAmount: 800, rider: riderRiya };

  it("is closed until the operator has answered the cash question — nothing is preselected", () => {
    expect(canConfirmOverride({ subject: cash, choice: null, reason: "Buyer lost their phone." })).toBe(false);
    expect(canConfirmOverride({ subject: cash, choice: "collected", reason: "Buyer lost their phone." })).toBe(true);
    expect(canConfirmOverride({ subject: cash, choice: "not_collected", reason: "Buyer lost their phone." })).toBe(true);
  });

  it("still needs a reason once the question is answered", () => {
    expect(canConfirmOverride({ subject: cash, choice: "collected", reason: "" })).toBe(false);
    expect(canConfirmOverride({ subject: cash, choice: "not_collected", reason: "   " })).toBe(false);
  });

  it("asks only for a reason where there is no cash question", () => {
    for (const subject of [{}, { codAmount: 800 }, { rider: riderRiya }]) {
      expect(canConfirmOverride({ subject, choice: null, reason: "Confirmed by call." })).toBe(true);
      expect(canConfirmOverride({ subject, choice: null, reason: "" })).toBe(false);
    }
  });
});

describe("when the refusal means the page is out of date", () => {
  it("offers a re-read for a 409 (moved on) and a 400 (the cash answer no longer fits the delivery)", () => {
    expect(overrideNeedsReload(409)).toBe(true);
    expect(overrideNeedsReload(400)).toBe(true);
    expect([...OVERRIDE_RELOAD_STATUSES].sort()).toEqual([400, 409]);
  });

  it("does not for a refusal a re-read cannot fix", () => {
    for (const status of [0, 401, 403, 404, 429, 500, 502]) expect(overrideNeedsReload(status)).toBe(false);
  });
});
