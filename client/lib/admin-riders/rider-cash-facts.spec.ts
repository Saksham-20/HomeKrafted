import {
  afterVerifyLine,
  cashBalanceClause,
  cashBalanceLine,
  depositBalanceLine,
  cashPositionFacts,
  closureBlockers,
  creditExplanation,
  isCashPositionKnown,
  pendingDepositsLine,
  pendingPayoutsLine,
} from "./rider-cash-facts";

/*
  The sign convention is the ledger's (cash-ledger.ts): a positive balance is
  cash the rider owes Homekrafted, a negative one means they are in credit.
  Every expectation below is worked out by hand from that rule.
*/

describe("how a balance reads", () => {
  it("says a positive balance is what the rider owes", () => {
    expect(cashBalanceLine(1200)).toBe("Owes ₹1,200.00");
    expect(cashBalanceLine(0.5)).toBe("Owes ₹0.50");
  });

  it("says zero is nothing owed, not ₹0.00 owed", () => {
    expect(cashBalanceLine(0)).toBe("Owes nothing");
  });

  it("says a negative balance is credit, and never prints a minus sign", () => {
    expect(cashBalanceLine(-50)).toBe("In credit ₹50.00");
    expect(cashBalanceLine(-50)).not.toContain("-");
    expect(cashBalanceLine(-50)).not.toContain("−");
  });

  it("does not let float noise turn nothing into a debt", () => {
    // 0.1 + 0.2 is 0.30000000000000004; 0.3 - (0.1 + 0.2) is about -5.5e-17, which is not credit.
    expect(cashBalanceLine(0.3 - (0.1 + 0.2))).toBe("Owes nothing");
  });

  it("explains credit only for a negative balance", () => {
    expect(creditExplanation(-1)).toContain("nothing pays it back");
    expect(creditExplanation(0)).toBe("");
    expect(creditExplanation(10)).toBe("");
  });
});

describe("a balance in the middle of a sentence", () => {
  it("reads the same words in lower case", () => {
    expect(cashBalanceClause(1200)).toBe("owes ₹1,200.00");
    expect(cashBalanceClause(0)).toBe("owes nothing");
    expect(cashBalanceClause(-50)).toBe("in credit ₹50.00");
  });
});

describe("the line under a deposit", () => {
  it("says the balance now and what verifying would do, while it is pending", () => {
    expect(depositBalanceLine(1200, 500, true)).toBe(
      "Cash balance now: owes ₹1,200.00. Verifying leaves them owing ₹700.00.",
    );
  });

  it("says only the balance once the deposit is decided — there is nothing left to verify", () => {
    expect(depositBalanceLine(700, 500, false)).toBe("Cash balance now: owes ₹700.00.");
  });

  it("flags a deposit that is more than the rider owes", () => {
    expect(depositBalanceLine(0, 300, true)).toBe(
      "Cash balance now: owes nothing. Verifying puts them ₹300.00 in credit — more than they owe.",
    );
  });
});

describe("what verifying a pending deposit would do", () => {
  it("leaves the rider owing the difference", () => {
    // 1200 owed − 500 deposited = 700 still owed
    expect(afterVerifyLine(1200, 500)).toBe("Verifying leaves them owing ₹700.00.");
  });

  it("says when it clears the balance exactly", () => {
    expect(afterVerifyLine(500, 500)).toBe("Verifying clears what they owe.");
  });

  it("warns when the deposit is more than they owe — the mark of a mistyped amount", () => {
    // 200 owed − 500 deposited = −300, i.e. 300 in credit
    expect(afterVerifyLine(200, 500)).toBe("Verifying puts them ₹300.00 in credit — more than they owe.");
  });

  it("works in paise, not floats", () => {
    // 10.10 − 0.30 = 9.80, which as floats is 9.799999999999999
    expect(afterVerifyLine(10.1, 0.3)).toBe("Verifying leaves them owing ₹9.80.");
  });
});

describe("what stands between a rider and a clean close", () => {
  it("lists nothing for a rider with nothing outstanding", () => {
    expect(closureBlockers({ cashBalance: 0, pendingDepositsAmount: 0, pendingPayoutsCount: 0 })).toEqual([]);
  });

  it("names cash owed", () => {
    expect(closureBlockers({ cashBalance: 750, pendingDepositsAmount: 0, pendingPayoutsCount: 0 })).toEqual([
      "They owe ₹750.00 in cash.",
    ]);
  });

  it("says how much of what they owe is a deposit nobody has verified, and what would remain", () => {
    // owes 750, 500 of it already sent → 250 would remain
    expect(closureBlockers({ cashBalance: 750, pendingDepositsAmount: 500, pendingPayoutsCount: 0 })).toEqual([
      "They owe ₹750.00 in cash. ₹500.00 of that is a deposit waiting to be verified; once it is, they owe ₹250.00.",
    ]);
  });

  it("never says they would owe less than nothing when the deposit is bigger than the debt", () => {
    const [sentence] = closureBlockers({ cashBalance: 200, pendingDepositsAmount: 500, pendingPayoutsCount: 0 });
    expect(sentence).toContain("they owe ₹0.00");
  });

  it("names credit as something an operator may have to settle by hand", () => {
    const [sentence] = closureBlockers({ cashBalance: -80, pendingDepositsAmount: 0, pendingPayoutsCount: 0 });
    expect(sentence).toContain("in credit by ₹80.00");
    expect(sentence).toContain("nothing pays it back");
  });

  it("names a deposit waiting when there is no debt to set it against", () => {
    expect(closureBlockers({ cashBalance: 0, pendingDepositsAmount: 300, pendingPayoutsCount: 0 })).toEqual([
      "A deposit of ₹300.00 is waiting to be verified.",
    ]);
  });

  it("names unpaid payouts, singular and plural, as money owed to the rider", () => {
    expect(closureBlockers({ cashBalance: 0, pendingDepositsAmount: 0, pendingPayoutsCount: 1 })).toEqual([
      "1 payout has been generated and not yet paid — money owed to them.",
    ]);
    expect(closureBlockers({ cashBalance: 0, pendingDepositsAmount: 0, pendingPayoutsCount: 3 })[0]).toContain(
      "3 payouts have been generated",
    );
  });

  it("lists every blocker, in the order cash, deposit, payout", () => {
    const lines = closureBlockers({ cashBalance: 100, pendingDepositsAmount: 40, pendingPayoutsCount: 2 });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("They owe ₹100.00");
    expect(lines[1]).toContain("2 payouts");
  });

  it("says nothing about a part the server did not send", () => {
    expect(closureBlockers({})).toEqual([]);
    expect(closureBlockers({ pendingPayoutsCount: 1 })).toHaveLength(1);
  });
});

describe("whether the position is known", () => {
  it("is known only when every part is present, so 'nothing outstanding' is never said about a silence", () => {
    expect(isCashPositionKnown({})).toBe(false);
    expect(isCashPositionKnown({ cashBalance: 0 })).toBe(false);
    expect(isCashPositionKnown({ cashBalance: 0, pendingDepositsAmount: 0 })).toBe(false);
    expect(isCashPositionKnown({ cashBalance: 0, pendingDepositsAmount: 0, pendingPayoutsCount: 0 })).toBe(true);
  });
});

describe("the facts the cash panel prints", () => {
  it("prints exactly the parts that were sent", () => {
    expect(cashPositionFacts({})).toEqual([]);
    expect(cashPositionFacts({ cashBalance: 0 }).map((f) => f.label)).toEqual(["Cash balance"]);
  });

  it("prints all three, in words", () => {
    expect(cashPositionFacts({ cashBalance: 750, pendingDepositsAmount: 500, pendingPayoutsCount: 2 })).toEqual([
      { label: "Cash balance", value: "Owes ₹750.00" },
      {
        label: "Deposits awaiting verification",
        value: "₹500.00 — already paid in; verifying takes it off what they owe",
      },
      { label: "Payouts not yet paid", value: "2 waiting to be paid" },
    ]);
  });

  it("says none, in words, for zero deposits and zero payouts", () => {
    expect(pendingDepositsLine(0)).toBe("None waiting to be verified");
    expect(pendingPayoutsLine(0)).toBe("None waiting to be paid");
    expect(pendingPayoutsLine(1)).toBe("1 waiting to be paid");
  });
});
