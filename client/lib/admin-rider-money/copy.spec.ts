import type { AdminRiderPayout, SkippedPayoutRider } from "@/lib/types/rider-money";
import {
  DEFAULT_DEPOSIT_FILTER,
  DEFAULT_PAYOUT_FILTER,
  DEPOSIT_FILTERS,
  PAYOUT_FILTERS,
  SKIP_REASON_LABEL,
  canRecordPayout,
  depositTimeline,
  depositsEmpty,
  failureSentence,
  generateConfirmSentence,
  generateOutcome,
  isForbiddenError,
  isStaleRowError,
  isUsableReason,
  lastPageOf,
  payPayoutSentence,
  payoutBreakdown,
  payoutsEmpty,
  rejectDepositSentence,
  rejectPayoutSentence,
  riderRefName,
  shortRiderId,
  skipReasonSentence,
  skippedHeading,
  summaryCounts,
  verifyDepositSentence,
  withCounts,
} from "./copy";

/*
  Expectations are worked out by hand from the rule each function states.
  July dates are used in anything that prints a month name (see dates.spec).
*/

function payout(over: Partial<AdminRiderPayout>): AdminRiderPayout {
  return {
    id: "p",
    riderId: "r",
    periodStart: "2026-07-13",
    periodEnd: "2026-07-19",
    earnings: 0,
    cashDeducted: 0,
    adjustments: 0,
    net: 0,
    status: "pending",
    createdAt: "2026-07-20T00:00:00.000Z",
    ...over,
  };
}

describe("the opening filter", () => {
  it("is the one with work in it, and is the first chip", () => {
    expect(DEFAULT_DEPOSIT_FILTER).toBe("pending");
    expect(DEFAULT_PAYOUT_FILTER).toBe("pending");
    expect(DEPOSIT_FILTERS[0].value).toBe(DEFAULT_DEPOSIT_FILTER);
    expect(PAYOUT_FILTERS[0].value).toBe(DEFAULT_PAYOUT_FILTER);
  });

  it("offers every status the server has, then All — `status=all` is a real filter since S-3", () => {
    expect(DEPOSIT_FILTERS.map((f) => f.value)).toEqual(["pending", "verified", "rejected", "all"]);
    expect(PAYOUT_FILTERS.map((f) => f.value)).toEqual(["pending", "paid", "rejected", "all"]);
    expect(DEPOSIT_FILTERS[3].label).toBe("All");
    expect(PAYOUT_FILTERS[3].label).toBe("All");
  });

  it("still opens on pending, and not on All", () => {
    expect(DEFAULT_DEPOSIT_FILTER).not.toBe("all");
    expect(DEFAULT_PAYOUT_FILTER).not.toBe("all");
  });
});

describe("summaryCounts — the chips print the server's summary, with All added up from it", () => {
  it("adds the All chip as the sum of the server's three counts", () => {
    // 3 + 10 + 2 = 15 — exactly what `status=all` pages through.
    expect(summaryCounts({ pending: 3, verified: 10, rejected: 2 })).toEqual({
      pending: 3,
      verified: 10,
      rejected: 2,
      all: 15,
    });
  });

  it("is null without a summary, so the chips print no numbers rather than zeros", () => {
    expect(summaryCounts(undefined)).toBeNull();
  });

  it("feeds withCounts, so every chip — All included — carries a count", () => {
    const options = withCounts(PAYOUT_FILTERS, summaryCounts({ pending: 1, paid: 40, rejected: 0 }), "paid", undefined);
    expect(options.map((o) => [o.value, o.count])).toEqual([
      ["pending", 1],
      ["paid", 40],
      ["rejected", 0],
      ["all", 41],
    ]);
  });
});

describe("filter counts", () => {
  it("prints the server's count for every status and the on-screen total for the active one", () => {
    const options = withCounts(DEPOSIT_FILTERS, { pending: 3, verified: 10, rejected: 2 }, "verified", 11);
    expect(options.map((o) => [o.value, o.count])).toEqual([
      ["pending", 3],
      ["verified", 11], // the page in hand is fresher than the count read a moment earlier
      ["rejected", 2],
      ["all", undefined], // no count for All unless the caller supplies one (summaryCounts does)
    ]);
  });

  it("shows only the active total when the counts could not be read, never a guess for the rest", () => {
    const options = withCounts(PAYOUT_FILTERS, null, "pending", 5);
    expect(options[0]).toEqual({ value: "pending", label: "Pending", count: 5 });
    expect(options[1]).toEqual({ value: "paid", label: "Paid" });
    expect("count" in options[2]).toBe(false);
  });

  it("prints a real zero", () => {
    const options = withCounts(DEPOSIT_FILTERS, { pending: 0, verified: 4, rejected: 0 }, "verified", undefined);
    expect(options[0].count).toBe(0);
  });
});

describe("lastPageOf", () => {
  it("rounds up and never goes below one page", () => {
    expect(lastPageOf(0, 25)).toBe(1);
    expect(lastPageOf(25, 25)).toBe(1);
    expect(lastPageOf(26, 25)).toBe(2);
    expect(lastPageOf(100, 25)).toBe(4);
    expect(lastPageOf(10, 0)).toBe(1);
  });
});

describe("riderRefName — who a row leads with", () => {
  it("prefers the name, then the phone", () => {
    expect(riderRefName({ id: "r1", fullName: "  Ravi Kumar ", phone: "+919876543210" })).toBe("Ravi Kumar");
    expect(riderRefName({ id: "r1", fullName: "   ", phone: "+919876543210" })).toBe("+919876543210");
    expect(riderRefName({ id: "r1", fullName: null, phone: "+919876543210" })).toBe("+919876543210");
  });

  it("is undefined when the server sent no rider, or one with neither — the row then leads with the id", () => {
    expect(riderRefName(undefined)).toBeUndefined();
    expect(riderRefName(null)).toBeUndefined();
    expect(riderRefName({ id: "r1", fullName: "", phone: "" })).toBeUndefined();
  });
});

describe("shortRiderId", () => {
  it("keeps the end of the id, where cuids differ, not the timestamp at the front", () => {
    expect(shortRiderId("cmfx0000000001a2b3c4d5e6")).toBe("b3c4d5e6");
  });

  it("leaves a short id whole", () => {
    expect(shortRiderId("abc")).toBe("abc");
  });
});

describe("a failed write", () => {
  it("shows the server's own refusal verbatim", () => {
    const refusal = { status: 409, message: 'This deposit is already "verified".' };
    expect(failureSentence(refusal, true)).toBe('This deposit is already "verified".');
  });

  it("says it cannot tell whether the write landed when nothing answered, and that a keyed retry is safe", () => {
    const text = failureSentence({ status: 0, message: "We could not reach the server." }, true);
    expect(text).toContain("We could not reach the server.");
    expect(text).toContain("can’t tell whether this was recorded");
    expect(text).toContain("Trying again is safe");
  });

  it("tells an unkeyed write to be checked first, not retried", () => {
    const text = failureSentence({ status: 502, message: "Something went wrong (reference ab12cd34)" }, false);
    expect(text).toContain("reference ab12cd34");
    expect(text).toContain("Reload the list to check");
    expect(text).not.toContain("Trying again is safe");
  });

  it("copes with something that is not an API error", () => {
    expect(failureSentence(new Error("boom"), true)).toBe("boom");
    expect(failureSentence("weird", true)).toBe("That did not go through.");
  });
});

describe("error classes", () => {
  it("treats 403 as the account lacking the section", () => {
    expect(isForbiddenError({ status: 403 })).toBe(true);
    expect(isForbiddenError({ status: 500 })).toBe(false);
    expect(isForbiddenError(new Error("x"))).toBe(false);
  });

  it("treats 404 and 409 as the row having moved on under the operator", () => {
    expect(isStaleRowError({ status: 404 })).toBe(true);
    expect(isStaleRowError({ status: 409 })).toBe(true);
    expect(isStaleRowError({ status: 400 })).toBe(false);
    expect(isStaleRowError({ status: 0 })).toBe(false);
  });
});

describe("verify and reject sentences for a deposit", () => {
  it("name the exact amount in rupees and paise, say what happens to the balance, and that it cannot be undone here", () => {
    const text = verifyDepositSentence(1234.5);
    expect(text).toContain("₹1,234.50");
    expect(text).toContain("comes off what they owe");
    expect(text).toContain("12-digit UTR");
    expect(text).toContain("can’t be undone from this screen");
  });

  it("says a rejection leaves the balance alone", () => {
    const text = rejectDepositSentence(500);
    expect(text).toContain("₹500.00");
    expect(text).toContain("stays owed");
    expect(text).toContain("word for word");
  });
});

describe("recording a payout as paid", () => {
  it("needs a transfer reference when there is money to transfer", () => {
    expect(canRecordPayout(1034.5, "")).toBe(false);
    expect(canRecordPayout(1034.5, "   ")).toBe(false);
    expect(canRecordPayout(1034.5, " UTR123456 ")).toBe(true);
  });

  it("refuses a reference longer than the server accepts", () => {
    expect(canRecordPayout(1034.5, "x".repeat(200))).toBe(true);
    expect(canRecordPayout(1034.5, "x".repeat(201))).toBe(false);
  });

  it("needs no reference when the whole payout went against cash owed, because there is no transfer", () => {
    expect(canRecordPayout(0, "")).toBe(true);
  });

  it("says it records a transfer made outside the app and sends nothing", () => {
    const text = payPayoutSentence(1034.5);
    expect(text).toContain("₹1,034.50");
    expect(text).toContain("It does not send any money");
    expect(text).toContain("can’t be undone from this screen");
  });

  it("says plainly that nothing is left to transfer on a zero-net payout", () => {
    const text = payPayoutSentence(0);
    expect(text).toContain("Nothing is left to transfer");
    expect(text).not.toContain("₹0.00 was sent");
  });
});

describe("rejecting a payout", () => {
  it("says the cash deduction goes back, and that the period is not freed", () => {
    const text = rejectPayoutSentence(200);
    expect(text).toContain("₹200.00");
    expect(text).toContain("goes back on the rider’s cash balance");
    // A rejected payout still blocks the exact same period (the unique key),
    // but not an overlapping different one (S-4) — so "the period" would over-claim.
    expect(text).toContain("does not free that exact period");
  });

  it("says the balance is unchanged when nothing was deducted", () => {
    expect(rejectPayoutSentence(0)).toContain("cash balance is unchanged");
  });
});

describe("a payout row's breakdown", () => {
  it("shows earned, cash deducted and what is left to transfer, to the paisa", () => {
    expect(payoutBreakdown({ earnings: 1234.5, cashDeducted: 200, adjustments: 0, net: 1034.5 })).toEqual([
      { label: "Earned", value: "₹1,234.50" },
      { label: "Cash deducted", value: "₹200.00" },
      { label: "To transfer", value: "₹1,034.50" },
    ]);
  });

  it("adds adjustments only when there are some", () => {
    const rows = payoutBreakdown({ earnings: 100, cashDeducted: 0, adjustments: -50, net: 50 });
    expect(rows.map((r) => r.label)).toEqual(["Earned", "Cash deducted", "Adjustments", "To transfer"]);
    expect(rows[2].value).toBe("− ₹50.00");
  });
});

describe("the sentence before Generate", () => {
  const from = "2026-07-13";
  const to = "2026-07-19";
  const clear = { check: { overlapping: [], identical: false }, checkedEverything: true };

  it("states the rule and names both days, and quotes no figure it cannot know", () => {
    const text = generateConfirmSentence(from, to, clear);
    expect(text).toContain("13 Jul 2026 and 19 Jul 2026");
    expect(text).toContain("every rider who delivered something");
    expect(text).toContain("Nothing is sent to anyone");
    // There is no dry run: no rupee amount and no rider count belongs here.
    expect(text).not.toMatch(/₹/);
    expect(text).not.toMatch(/\b\d+ riders?\b/);
  });

  it("does not say 'approved': the server also pays a rider who has since been suspended or deactivated, for the days they worked", () => {
    // `RIDDEN_STATUSES` in server/src/admin/riders/payouts.service.ts: approved, suspended, deactivated.
    const text = generateConfirmSentence(from, to, clear);
    expect(text).not.toMatch(/approved/i);
    expect(text).toContain("includes a rider who has since been suspended or deactivated");
    expect(text).toContain("a payout is for the days a rider worked, not for their status today");
  });

  it("counts whole days in India time, not UTC — the server reads the dates as IST days", () => {
    const text = generateConfirmSentence(from, to, clear);
    expect(text).toContain("whole days in India time (midnight to midnight IST)");
    expect(text).not.toMatch(/UTC/);
  });

  it("says who is skipped and that the server names them, without inventing a count", () => {
    const text = generateConfirmSentence(from, to, clear);
    expect(text).toContain("already has a payout for exactly this period");
    expect(text).toContain("pending or paid one that overlaps it");
    expect(text).toContain("the server names each skipped rider and the reason afterwards");
    expect(text).toContain("not listed"); // a rider who earned nothing has nothing to explain
  });

  it("says when payouts already exist for exactly this period", () => {
    const text = generateConfirmSentence(from, to, { check: { overlapping: [], identical: true }, checkedEverything: true });
    expect(text).toContain("already exist for this exact period");
  });

  it("says when the look did not cover every payout, and that the server does", () => {
    const text = generateConfirmSentence(from, to, { check: { overlapping: [], identical: false }, checkedEverything: false });
    expect(text).toContain("100 most recent");
    expect(text).toContain("the server checks every rider");
  });

  it("says so, and does not claim a clean look, when earlier payouts could not be read at all", () => {
    const text = generateConfirmSentence(from, to, { check: null, checkedEverything: false });
    expect(text).toContain("couldn’t be read");
    expect(text).toContain("wasn’t checked for an overlap here");
    expect(text).toContain("The server checks every rider again");
    // A failed look is not "no payouts exist".
    expect(text).not.toContain("already exist for this exact period");
  });
});

describe("what a generate run reports", () => {
  it("sums only what the endpoint returned, as whole paise", () => {
    // earned 1234.50 + 100.25 = 1,334.75 · deducted 200.00 + 0 = 200.00 · net 1034.50 + 100.25 = 1,134.75
    const created = [
      payout({ earnings: 1234.5, cashDeducted: 200, net: 1034.5 }),
      payout({ earnings: 100.25, cashDeducted: 0, net: 100.25 }),
    ];
    expect(generateOutcome({ items: created, skipped: [] }, "2026-07-13", "2026-07-19")).toBe(
      "Created 2 pending payouts for 13 Jul 2026 – 19 Jul 2026: ₹1,334.75 earned, ₹200.00 deducted for cash owed, ₹1,134.75 to transfer.",
    );
  });

  it("uses the singular for one payout", () => {
    const text = generateOutcome({ items: [payout({ earnings: 47, net: 47 })], skipped: [] }, "2026-07-13", "2026-07-19");
    expect(text).toContain("Created 1 pending payout for");
  });

  it("says nobody earned anything, and nobody was skipped, when both lists are empty", () => {
    const text = generateOutcome({ items: [], skipped: [] }, "2026-07-13", "2026-07-19");
    expect(text).toContain("No payouts were created for 13 Jul 2026 – 19 Jul 2026");
    expect(text).toContain("no rider delivered anything billable in it");
    expect(text).not.toMatch(/approved/i);
    expect(text).toContain("nobody was skipped");
  });

  it("counts the skipped riders beside the created ones and points at the list", () => {
    const skipped: SkippedPayoutRider[] = [
      { riderId: "r1", riderName: "Ravi", reason: "already_generated" },
      { riderId: "r2", riderName: "Asha", reason: "overlaps_existing" },
    ];
    const text = generateOutcome({ items: [payout({ earnings: 47, net: 47 })], skipped }, "2026-07-13", "2026-07-19");
    expect(text).toContain("Created 1 pending payout");
    expect(text).toContain("2 riders were skipped — the reason for each is listed below.");
  });

  it("says nothing new was created when every rider was skipped, with the singular for one", () => {
    const one: SkippedPayoutRider[] = [{ riderId: "r1", riderName: "Ravi", reason: "already_generated" }];
    const text = generateOutcome({ items: [], skipped: one }, "2026-07-13", "2026-07-19");
    expect(text).toBe(
      "No new payouts were created for 13 Jul 2026 – 19 Jul 2026. 1 rider was skipped — the reason for each is listed below.",
    );
  });
});

describe("why a rider was skipped", () => {
  it("says each server reason in plain words", () => {
    expect(skipReasonSentence("already_generated")).toBe("already has a payout for exactly this period");
    expect(skipReasonSentence("overlaps_existing")).toBe("already has a pending or paid payout that overlaps these dates");
    expect(Object.keys(SKIP_REASON_LABEL).sort()).toEqual(["already_generated", "overlaps_existing"]);
  });

  it("never prints a raw enum value for a reason it has not heard of", () => {
    expect(skipReasonSentence("kyc_expired")).toBe("was skipped (kyc expired)");
    expect(skipReasonSentence("")).toBe("was skipped");
  });

  it("heads the list with a count, singular for one", () => {
    const rider = (id: string): SkippedPayoutRider => ({ riderId: id, riderName: id, reason: "already_generated" });
    expect(skippedHeading([rider("a")])).toBe("1 rider was skipped");
    expect(skippedHeading([rider("a"), rider("b"), rider("c")])).toBe("3 riders were skipped");
  });
});

describe("rejection reasons", () => {
  it("must have a few real characters and fit the server's 500", () => {
    expect(isUsableReason("ab")).toBe(false);
    expect(isUsableReason("   x ")).toBe(false);
    expect(isUsableReason("Wrong UTR")).toBe(true);
    expect(isUsableReason("x".repeat(500))).toBe(true);
    expect(isUsableReason("x".repeat(501))).toBe(false);
  });
});

describe("empty states", () => {
  it("tell an empty pending queue apart from an empty history", () => {
    expect(depositsEmpty("pending").title).toBe("Nothing waiting.");
    expect(depositsEmpty("verified").title).not.toBe(depositsEmpty("pending").title);
    expect(payoutsEmpty("pending").title).toBe("Nothing waiting.");
    expect(payoutsEmpty("paid").title).not.toBe(payoutsEmpty("rejected").title);
  });

  it("has one for All that does not claim work is waiting", () => {
    expect(depositsEmpty("all").title).toBe("No deposits yet.");
    expect(payoutsEmpty("all").title).toBe("No payouts yet.");
  });
});

describe("a deposit's timeline", () => {
  const identity = (iso: string) => iso;

  it("shows only the submission while it waits", () => {
    expect(depositTimeline({ status: "pending", createdAt: "A", decidedAt: undefined }, identity)).toBe("Submitted A");
  });

  it("adds how and when it was decided", () => {
    expect(depositTimeline({ status: "verified", createdAt: "A", decidedAt: "B" }, identity)).toBe(
      "Submitted A · Verified B",
    );
    expect(depositTimeline({ status: "rejected", createdAt: "A", decidedAt: "B" }, identity)).toBe(
      "Submitted A · Rejected B",
    );
  });
});
