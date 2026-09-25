import {
  cancelSentence,
  cashChoiceOptions,
  cashQuestion,
  closeZoneSentence,
  existingDeliveryNote,
  formatRupees,
  payLine,
  overrideOutcome,
  overrideSentence,
  reassignSentence,
  reopenZoneSentence,
} from "./delivery-copy";
import { ZONE_RULES } from "./zone-copy";

describe("the sentences in front of a delivery's buttons say only what the server does", () => {
  it("says a named rider is given the delivery directly and is not asked first", () => {
    const sentence = reassignSentence({ riderName: "Dev" });
    expect(sentence).toContain("gives the delivery to Dev directly");
    expect(sentence).toContain("not asked first");
  });

  it("says who loses it when somebody already holds it, and only then", () => {
    expect(reassignSentence({ riderName: "Dev", currentRiderName: "Riya" })).toContain("Riya no longer has it.");
    expect(reassignSentence({ riderName: "Dev" })).not.toContain("no longer has it");
  });

  it("says putting it back in the queue only re-offers it while automatic dispatch is on", () => {
    const sentence = reassignSentence({ currentRiderName: "Riya" });
    expect(sentence).toContain("takes it off Riya");
    expect(sentence).toContain("only while automatic dispatch is on");
    expect(sentence).toContain("until you assign it");
  });

  it("says cancelling leaves the order alone and is final for the parcel", () => {
    const sentence = cancelSentence();
    expect(sentence).toContain("does not touch the order");
    expect(sentence).toContain("final for this parcel");
  });

  it("says creating a delivery again is refused — the server answers 409 for a parcel whose delivery ended — and never that it brings the cancelled one back", () => {
    const sentence = cancelSentence();
    expect(sentence).toContain("a parcel keeps a single delivery");
    expect(sentence).toContain("creating one again for the same order and kitchen is refused");
    expect(sentence).toContain("no other rider can be sent for it from here");
    expect(sentence).not.toContain("brings this cancelled one back");
    expect(sentence).not.toMatch(/bring(s)? .* back/);
  });

  it("says the create result shows a parcel's delivery only while it is in progress, and that an ended one is refused", () => {
    const note = existingDeliveryNote();
    expect(note).toContain("still in progress shows that one");
    expect(note).toContain("has ended is refused");
    expect(note).toContain("a single delivery for good");
    expect(note).not.toContain("whatever state");
  });

  it("says marking delivered skips the code and photo, closes the order when it is the last parcel, and cannot be undone", () => {
    const sentence = overrideSentence({});
    expect(sentence).toContain("without the buyer’s delivery code and without a drop photo");
    expect(sentence).toContain("If every other parcel on the order is delivered too");
    expect(sentence).toContain("the buyer is told");
    expect(sentence).toContain("return window starts");
    expect(sentence).toContain("There is no undo here.");
  });

  it("says nothing about cash for a delivery with none to collect, whoever holds it", () => {
    for (const input of [{}, { codAmount: 0 }, { rider: { name: "Riya" } }, { codAmount: 0, rider: { name: "Riya" } }]) {
      expect(overrideSentence(input)).not.toContain("cash");
    }
  });

  it("for a cash delivery a rider holds, says what each answer does to their cash balance — and no longer says nothing is recorded", () => {
    const sentence = overrideSentence({ codAmount: 800, rider: { name: "Riya Sharma" } });
    expect(sentence).toContain("It has ₹800 to collect in cash, so say below whether Riya Sharma collected it.");
    // 'Yes' writes the collection on their ledger, in the same step; 'no' leaves the balance alone.
    expect(sentence).toContain("If yes, ₹800 is added to Riya Sharma’s cash balance — the cash they owe Homekrafted — in this same step.");
    expect(sentence).toContain("If no, their balance does not change.");
    // The amount is never typed; a different sum is an adjustment, which is where the operator goes next.
    expect(sentence).toContain("The amount is always the ₹800 this delivery was to collect");
    expect(sentence).toContain("record what they took as a cash adjustment on the rider");
    // The warning that stood here before round 4 is untrue now.
    expect(sentence).not.toContain("Nothing is added to the rider’s cash balance");
    expect(sentence).not.toContain("if they did collect it, record it as a cash adjustment");
    // The strongest clause is still last.
    expect(sentence.endsWith("There is no undo here.")).toBe(true);
  });

  it("prints a cash amount that is not whole to the paisa, and falls back to 'the rider' when the record has no name", () => {
    const sentence = overrideSentence({ codAmount: 1234.5, rider: { name: "  " } });
    expect(sentence).toContain("It has ₹1,234.50 to collect in cash, so say below whether the rider collected it.");
    expect(sentence).toContain("₹1,234.50 is added to the rider’s cash balance");
  });

  it("for a cash delivery nobody holds, says nothing is recorded on any rider — it asks no question and promises no balance", () => {
    const sentence = overrideSentence({ codAmount: 800 });
    expect(sentence).toContain("It has ₹800 to collect in cash, but no rider holds it, so nothing is recorded on any rider’s cash balance.");
    expect(sentence).not.toContain("say below");
    expect(sentence).not.toContain("is added to");
  });
});

describe("the cash question in front of the two answers", () => {
  it("is asked about the amount to collect", () => {
    expect(cashQuestion(800)).toBe("Did the rider collect the ₹800 cash on delivery?");
    expect(cashQuestion(45.5)).toBe("Did the rider collect the ₹45.50 cash on delivery?");
  });

  it("offers exactly two answers, each saying what it does to the rider's cash balance", () => {
    expect(cashChoiceOptions({ codAmount: 800, rider: { name: "Riya" } })).toEqual([
      { value: "collected", label: "The rider collected ₹800 in cash", hint: "Adds ₹800 to Riya’s cash balance." },
      { value: "not_collected", label: "No cash was collected", hint: "Riya’s cash balance does not change." },
    ]);
  });

  it("reads 'the rider’s' when there is no name", () => {
    const [collected, none] = cashChoiceOptions({ codAmount: 100, rider: { name: "" } });
    expect(collected.hint).toBe("Adds ₹100 to the rider’s cash balance.");
    expect(none.hint).toBe("The rider’s cash balance does not change.");
  });
});

describe("what the page says once a delivery is marked delivered", () => {
  const cash = { codAmount: 800, rider: { name: "Riya" } };

  it("says the amount is on the rider's balance when the operator said it was collected", () => {
    expect(overrideOutcome(cash, "collected")).toBe("The delivery is marked delivered, and ₹800 is added to Riya’s cash balance.");
  });

  it("says nothing was recorded when the operator said no cash was collected", () => {
    expect(overrideOutcome(cash, "not_collected")).toBe(
      "The delivery is marked delivered. No cash was recorded, so Riya’s cash balance is unchanged.",
    );
  });

  it("never claims a cash entry for a delivery that had no cash question, even with a leftover choice", () => {
    expect(overrideOutcome({}, null)).toBe("The delivery is marked delivered.");
    expect(overrideOutcome({ rider: { name: "Riya" } }, "collected")).toBe("The delivery is marked delivered.");
    expect(overrideOutcome({ codAmount: 800 }, "collected")).toBe("The delivery is marked delivered.");
  });
});

describe("the sentences about a zone", () => {
  it("says closing keeps a rider's home zone and does not touch what they can do", () => {
    const sentence = closeZoneSentence("Mohali");
    expect(sentence).toContain("Closing Mohali");
    expect(sentence).toContain("keep it and can still work");
    expect(sentence).toContain("no longer to riders who are only standing inside its circle");
  });

  it("says reopening lets riders choose it again", () => {
    expect(reopenZoneSentence("Mohali")).toBe(
      "Mohali is open again: new riders can choose it and new deliveries inside its circle are tagged with it.",
    );
  });

  it("explains the circle as straight-line and a zoneless delivery as ruling nobody out", () => {
    expect(ZONE_RULES.join(" ")).toContain("straight-line distance, not a road distance");
    expect(ZONE_RULES.join(" ")).toContain("no rider is ruled out by zone");
  });
});

describe("a rider's money", () => {
  it("shows whole rupees without decimals and paise-precise ones with two", () => {
    expect(formatRupees(45)).toBe("₹45");
    expect(formatRupees(32.5)).toBe("₹32.50");
    expect(formatRupees(1234)).toBe("₹1,234");
    expect(formatRupees(0.4)).toBe("₹0.40");
  });
});

describe("a rider's pay for one job", () => {
  it("shows the total and what it is made of", () => {
    expect(payLine({ basePay: 20, distancePay: 15.5, waitPay: 0, incentivePay: 0, totalPay: 35.5 })).toBe(
      "₹35.50 (base ₹20, distance ₹15.50)",
    );
  });

  it("names a wait or an incentive only when there is one", () => {
    expect(payLine({ basePay: 20, distancePay: 15, waitPay: 5, totalPay: 40 })).toBe("₹40 (base ₹20, distance ₹15, wait ₹5)");
    expect(payLine({ basePay: 20, distancePay: 15, incentivePay: 10, totalPay: 45 })).toBe(
      "₹45 (base ₹20, distance ₹15, incentive ₹10)",
    );
  });

  it("shows just the total when nothing else is recorded", () => {
    expect(payLine({ totalPay: 35 })).toBe("₹35");
  });

  it("says nothing before a total exists", () => {
    expect(payLine({ basePay: 20 })).toBeNull();
    expect(payLine({})).toBeNull();
  });
});
