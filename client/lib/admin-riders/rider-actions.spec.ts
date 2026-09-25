import type { RiderStatus } from "@/lib/types/rider-admin";
import {
  CASH_LIMIT_MAX,
  REASON_MAX,
  adjustmentDoneSentence,
  adjustmentSentence,
  checkCashNote,
  checkReason,
  decisionConfirmLabel,
  decisionDoneSentence,
  decisionNeedsReason,
  decisionSentence,
  decisionsFor,
  deletionNoticeBody,
  deletionNoticeTitle,
  documentRejectSentence,
  formatRupees,
  govRegisteredSentence,
  noDecisionCopy,
  parseCashLimit,
  parseRupees,
  reasonLabel,
  settlementLabel,
  signedAdjustment,
  wasEverApproved,
  type RiderDecision,
} from "./rider-actions";

const ALL_DECISIONS: RiderDecision[] = ["approve", "reject", "suspend", "reinstate", "deactivate"];

describe("which decisions a status leaves open", () => {
  it("offers approve and reject only on an application under review", () => {
    expect(decisionsFor("under_review")).toEqual(["approve", "reject"]);
  });

  it("offers suspend and deactivate on an approved rider", () => {
    expect(decisionsFor("approved")).toEqual(["suspend", "deactivate"]);
  });

  it("offers reinstate and deactivate on a suspended one", () => {
    expect(decisionsFor("suspended")).toEqual(["reinstate", "deactivate"]);
  });

  it("offers nothing on an unsubmitted, rejected or deactivated rider", () => {
    const closed: RiderStatus[] = ["applied", "rejected", "deactivated"];
    for (const status of closed) expect(decisionsFor(status)).toEqual([]);
  });
});

// The server's `canDeactivate`: an approved or suspended rider always, and
// anybody else only when they have asked to close their account. There is one
// rule and `decisionsFor` is where the screen reads it.
describe("Deactivate for a rider who asked to leave", () => {
  it("is offered to an applicant, a rider under review and a rejected one once they have asked", () => {
    expect(decisionsFor("applied", true)).toEqual(["deactivate"]);
    expect(decisionsFor("rejected", true)).toEqual(["deactivate"]);
    // Approve and reject stay open: an application under review is still a decision.
    expect(decisionsFor("under_review", true)).toEqual(["approve", "reject", "deactivate"]);
  });

  it("is not offered to those same riders when they have not asked", () => {
    expect(decisionsFor("applied", false)).toEqual([]);
    expect(decisionsFor("rejected", false)).toEqual([]);
    expect(decisionsFor("under_review", false)).toEqual(["approve", "reject"]);
    expect(decisionsFor("applied")).toEqual([]);
  });

  it("changes nothing for a rider who was engaged — Deactivate was always theirs", () => {
    expect(decisionsFor("approved", true)).toEqual(decisionsFor("approved", false));
    expect(decisionsFor("suspended", true)).toEqual(decisionsFor("suspended", false));
  });

  it("is never offered on an account that is already deactivated", () => {
    expect(decisionsFor("deactivated", true)).toEqual([]);
    expect(decisionsFor("deactivated", false)).toEqual([]);
  });

  it("answers the same question as the server, for every status and both answers", () => {
    // Hand-written from `AdminRidersService#canDeactivate`: ENGAGED (approved,
    // suspended) always; applied, under_review and rejected only on a request.
    const server = (status: RiderStatus, asked: boolean): boolean =>
      status === "approved" ||
      status === "suspended" ||
      (asked && (status === "applied" || status === "under_review" || status === "rejected"));
    for (const status of ["applied", "under_review", "approved", "rejected", "suspended", "deactivated"] as RiderStatus[]) {
      for (const asked of [true, false]) {
        expect({ status, asked, offered: decisionsFor(status, asked).includes("deactivate") }).toEqual({
          status,
          asked,
          offered: server(status, asked),
        });
      }
    }
  });
});

describe("wasEverApproved — what decides whether Left the platform gets a date", () => {
  it("is true for an approved or suspended rider, whatever their date says", () => {
    expect(wasEverApproved({ status: "approved" })).toBe(true);
    expect(wasEverApproved({ status: "suspended" })).toBe(true);
  });

  it("is true for anybody carrying an approval date, false for anybody without", () => {
    expect(wasEverApproved({ status: "deactivated", approvedAt: "2026-09-01T10:00:00.000Z" })).toBe(true);
    expect(wasEverApproved({ status: "deactivated" })).toBe(false);
    expect(wasEverApproved({ status: "rejected", approvedAt: null })).toBe(false);
    expect(wasEverApproved({ status: "under_review", approvedAt: "" })).toBe(false);
  });
});

describe("noDecisionCopy", () => {
  it("explains why there are no buttons, for exactly the statuses that have none", () => {
    for (const status of ["applied", "rejected", "deactivated"] as RiderStatus[]) {
      expect(decisionsFor(status)).toEqual([]);
      expect(noDecisionCopy(status).length).toBeGreaterThan(0);
    }
    for (const status of ["under_review", "approved", "suspended"] as RiderStatus[]) {
      expect(decisionsFor(status).length).toBeGreaterThan(0);
      expect(noDecisionCopy(status)).toBe("");
    }
  });

  it("says nothing once a deletion request has put a button there, and still explains a deactivated rider", () => {
    expect(noDecisionCopy("applied", true)).toBe("");
    expect(noDecisionCopy("rejected", true)).toBe("");
    expect(noDecisionCopy("deactivated", true).length).toBeGreaterThan(0);
  });
});

describe("reasons", () => {
  it("are required for reject, suspend and deactivate only", () => {
    expect(ALL_DECISIONS.filter(decisionNeedsReason)).toEqual(["reject", "suspend", "deactivate"]);
  });

  it("tell the admin who reads them: the rider, or only the record", () => {
    expect(reasonLabel("reject")).toContain("sent to the rider");
    expect(reasonLabel("suspend")).toContain("sent to the rider");
    // The server's deactivate handler both keeps the reason (statusNote) and
    // notifies the rider with it as the body — so the label says both, and an
    // internal note is not written into a rider's inbox by mistake.
    expect(reasonLabel("deactivate")).toContain("record");
    expect(reasonLabel("deactivate")).toContain("sent to the rider");
  });

  it("refuse blank and whitespace, with a sentence", () => {
    expect(checkReason("")).toMatch(/required/);
    expect(checkReason("   \n ")).toMatch(/required/);
  });

  it("accept exactly the cap and refuse one over, naming the length", () => {
    expect(checkReason("a".repeat(REASON_MAX))).toBeNull();
    expect(checkReason("a".repeat(REASON_MAX + 1))).toContain("501");
  });

  it("count the trimmed text, as the server would not see the padding", () => {
    expect(checkReason(`  ${"a".repeat(REASON_MAX)}  `)).toBeNull();
  });
});

describe("the sentence before each confirm button", () => {
  it("names the rider in every one", () => {
    for (const decision of ALL_DECISIONS) {
      expect(decisionSentence(decision, "Ravi Kumar")).toContain("Ravi Kumar");
      expect(decisionConfirmLabel(decision, "Ravi Kumar")).toContain("Ravi Kumar");
      expect(decisionDoneSentence(decision, "Ravi Kumar")).toContain("Ravi Kumar");
    }
  });

  it("says deactivating deletes and anonymises nothing", () => {
    const sentence = decisionSentence("deactivate", "Ravi Kumar");
    expect(sentence).toContain("does not delete or anonymise");
    expect(sentence).toContain("in flight");
  });

  it("says deactivating settles nothing, and points at the Cash section, for a rider who rode", () => {
    const sentence = decisionSentence("deactivate", "Ravi Kumar");
    expect(sentence).toContain("settles nothing");
    expect(sentence).toContain("Cash section");
  });

  it("tells the admin the reason reaches the rider word for word", () => {
    expect(decisionSentence("deactivate", "Ravi Kumar")).toContain("word for word");
    expect(decisionSentence("deactivate", "Ravi Kumar", { neverApproved: true })).toContain("word for word");
  });

  it("says, for somebody who never rode, that Left the platform stays empty and nothing is deleted", () => {
    const sentence = decisionSentence("deactivate", "Ravi Kumar", { neverApproved: true });
    expect(sentence).toContain("deletion request");
    expect(sentence).toContain("never approved");
    expect(sentence).toContain("“Left the platform” date stays empty");
    expect(sentence).toContain("does not delete or anonymise");
    expect(sentence).toContain("in flight");
    // The engagement wording would be untrue of somebody who was never engaged.
    expect(sentence).not.toContain("ends their time as a rider");
  });

  it("closes the request in the outcome line for a rider who never rode, and just deactivates otherwise", () => {
    expect(decisionDoneSentence("deactivate", "Ravi Kumar", { neverApproved: true })).toBe(
      "Ravi Kumar's deletion request is closed: they are deactivated and signed out. Nothing was deleted.",
    );
    expect(decisionDoneSentence("deactivate", "Ravi Kumar")).toBe("Ravi Kumar is deactivated and signed out.");
  });

  it("changes no other decision's words with the context", () => {
    for (const decision of ["approve", "reject", "suspend", "reinstate"] as RiderDecision[]) {
      expect(decisionSentence(decision, "Ravi Kumar", { neverApproved: true })).toBe(decisionSentence(decision, "Ravi Kumar"));
      expect(decisionDoneSentence(decision, "Ravi Kumar", { neverApproved: true })).toBe(
        decisionDoneSentence(decision, "Ravi Kumar"),
      );
    }
  });

  it("says suspending is reversible, and that the reason goes to the rider verbatim", () => {
    const sentence = decisionSentence("suspend", "Ravi Kumar");
    expect(sentence).toContain("reinstate");
    expect(sentence).toContain("word for word");
  });

  it("warns that approval needs every required document approved", () => {
    expect(decisionSentence("approve", "Ravi Kumar")).toContain("Every required document");
  });
});

describe("documents", () => {
  it("rejecting one says the reason reaches the rider as written", () => {
    const sentence = documentRejectSentence("PAN card", "Ravi Kumar");
    expect(sentence).toContain("“PAN card”");
    expect(sentence).toContain("Ravi Kumar");
    expect(sentence).toContain("word for word");
  });
});

describe("compliance copy", () => {
  it("the gig-worker stamp says it cannot be undone from this screen", () => {
    expect(govRegisteredSentence("Ravi Kumar")).toContain("can't be undone");
  });

  it("the deletion title carries the date it is handed", () => {
    expect(deletionNoticeTitle("25 Sep 2026")).toBe("Deletion requested on 25 Sep 2026");
  });

  // Every status, by construction: a seventh `RiderStatus` fails to compile
  // here instead of quietly going untested.
  const EVERY_STATUS: Record<RiderStatus, true> = {
    applied: true,
    under_review: true,
    approved: true,
    suspended: true,
    rejected: true,
    deactivated: true,
  };
  const STATUSES = Object.keys(EVERY_STATUS) as RiderStatus[];

  it("the deletion body never promises a delete, whatever the status", () => {
    for (const status of STATUSES) {
      const text = deletionNoticeBody(status).join(" ");
      expect(text).toContain("anonymise");
      expect(text).toContain("lawyer");
      // Says what it does not do, never that it will.
      expect(text).not.toMatch(/will be deleted|is deleted/);
    }
  });

  it("points an active rider at the Decision section, and a deactivated one does not", () => {
    expect(deletionNoticeBody("approved").join(" ")).toContain("Decision");
    expect(deletionNoticeBody("suspended").join(" ")).toContain("Decision");
    expect(deletionNoticeBody("deactivated").join(" ")).not.toContain("Decision");
  });

  // A rider may file a deletion request in ANY status, and the server accepts
  // Deactivate for every one of them but an account already deactivated. The
  // notice points at the control exactly when the Decision panel draws it —
  // both ask `decisionsFor(status, true)`, so they cannot disagree.
  it("tells a rider to be deactivated only in a status that has that control on the Decision panel", () => {
    for (const status of STATUSES) {
      const text = deletionNoticeBody(status).join(" ");
      const hasControl = decisionsFor(status, true).includes("deactivate");
      expect({ status, pointsAtDecision: /under Decision/.test(text) }).toEqual({
        status,
        pointsAtDecision: hasControl,
      });
    }
  });

  it("gives a rider who never rode a way to close the request — not 'no control closes it'", () => {
    for (const status of ["applied", "under_review", "rejected"] as RiderStatus[]) {
      const text = deletionNoticeBody(status).join(" ");
      expect(text).toContain("Deactivating them (under Decision) closes the request");
      expect(text).not.toContain("no control on this screen closes the request");
      expect(text).toContain("never approved");
      expect(text).toContain("“Left the platform” date stays empty");
      expect(text).toContain("anonymise");
      expect(text).toContain("lawyer");
    }
  });

  it("names the Cash section for a rider who rode, because Deactivate settles nothing", () => {
    for (const status of ["approved", "suspended"] as RiderStatus[]) {
      const text = deletionNoticeBody(status).join(" ");
      expect(text).toContain("settles nothing");
      expect(text).toContain("Cash section");
    }
    // Nothing to settle for somebody who never rode.
    expect(deletionNoticeBody("applied").join(" ")).not.toContain("Cash section");
  });

  it("follows the approval date when the caller has one, not only the status", () => {
    // A rejected application that carries an approval date was engaged once.
    const engaged = deletionNoticeBody("rejected", false).join(" ");
    expect(engaged).toContain("ends their time as a rider");
    expect(engaged).not.toContain("never approved");
  });
});

describe("parseRupees", () => {
  it("accepts whole rupees and one or two decimals", () => {
    expect(parseRupees("250")).toEqual({ ok: true, value: 250 });
    expect(parseRupees("250.5")).toEqual({ ok: true, value: 250.5 });
    expect(parseRupees(" 250.50 ")).toEqual({ ok: true, value: 250.5 });
  });

  it("accepts the biggest figure the ledger column holds (ten digits, two decimals)", () => {
    expect(parseRupees("9999999999.99")).toEqual({ ok: true, value: 9999999999.99 });
  });

  it("refuses eleven whole digits, which the column cannot hold", () => {
    expect(parseRupees("10000000000").ok).toBe(false);
  });

  it("refuses zero, in any spelling", () => {
    for (const text of ["0", "0.0", "0.00"]) {
      const result = parseRupees(text);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("more than zero");
    }
  });

  it("refuses a sign, a separator, a third decimal, a bare point and words", () => {
    for (const text of ["-5", "+5", "1,000", "1.234", "250.", ".5", "abc", "₹250"]) {
      expect(parseRupees(text).ok).toBe(false);
    }
  });

  it("asks for an amount when there is none", () => {
    const result = parseRupees("   ");
    expect(result).toEqual({ ok: false, error: "Enter an amount." });
  });
});

describe("signedAdjustment — the sign convention, in words", () => {
  it("adds to what the rider owes as a positive number", () => {
    expect(signedAdjustment("add", "250")).toEqual({ ok: true, value: 250 });
  });

  it("reduces what they owe as a negative number", () => {
    expect(signedAdjustment("reduce", "250.50")).toEqual({ ok: true, value: -250.5 });
  });

  it("never turns a bad amount into a number, in either direction", () => {
    expect(signedAdjustment("reduce", "0").ok).toBe(false);
    expect(signedAdjustment("add", "12abc").ok).toBe(false);
  });
});

describe("adjustment sentences", () => {
  it("says an added amount in rupees with paise, and quotes the trimmed note", () => {
    expect(adjustmentSentence(250, "Ravi Kumar", "  cash from 24 Sep was not logged ")).toBe(
      "This adds ₹250.00 to what Ravi Kumar owes. It is written to their cash ledger and can't be edited afterwards — only offset by another adjustment. They are sent your note, word for word: “cash from 24 Sep was not logged”",
    );
  });

  it("says a reduction as taking it off, with the figure unsigned", () => {
    const sentence = adjustmentSentence(-1250.5, "Ravi Kumar", "deposit counted twice");
    expect(sentence).toContain("takes ₹1,250.50 off what Ravi Kumar owes");
    expect(sentence).not.toContain("-");
  });

  it("announces the outcome in the same words", () => {
    expect(adjustmentDoneSentence(250, "Ravi Kumar")).toBe("Added ₹250.00 to what Ravi Kumar owes.");
    expect(adjustmentDoneSentence(-250, "Ravi Kumar")).toBe("Took ₹250.00 off what Ravi Kumar owes.");
  });
});

describe("checkCashNote", () => {
  it("refuses blank, and says it is required and sent as written", () => {
    expect(checkCashNote("  ")).toMatch(/required.*as written/);
  });

  it("accepts up to 500 characters and refuses 501", () => {
    expect(checkCashNote("a".repeat(500))).toBeNull();
    expect(checkCashNote("a".repeat(501))).toContain("501");
  });
});

describe("formatRupees keeps paise (formatCurrency would round them away)", () => {
  it("prints two decimals and Indian grouping", () => {
    expect(formatRupees(1250)).toBe("₹1,250.00");
    expect(formatRupees(125000)).toBe("₹1,25,000.00");
    expect(formatRupees(0.5)).toBe("₹0.50");
    expect(formatRupees(249.4)).toBe("₹249.40");
  });
});

describe("parseCashLimit", () => {
  it("accepts zero up to the server's ceiling", () => {
    expect(parseCashLimit("0")).toEqual({ ok: true, value: 0 });
    expect(parseCashLimit("1500")).toEqual({ ok: true, value: 1500 });
    expect(parseCashLimit(String(CASH_LIMIT_MAX))).toEqual({ ok: true, value: 20000 });
  });

  it("refuses one paisa over the ceiling and names it", () => {
    const over = parseCashLimit("20000.01");
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.error).toContain("₹20,000.00");
    expect(parseCashLimit("20001").ok).toBe(false);
  });

  it("refuses a sign, a separator and an empty box", () => {
    expect(parseCashLimit("-1").ok).toBe(false);
    expect(parseCashLimit("1,500").ok).toBe(false);
    expect(parseCashLimit("")).toEqual({ ok: false, error: "Enter a limit." });
  });
});

describe("settlementLabel", () => {
  it("names both modes", () => {
    expect(settlementLabel("deduct_from_payout")).toBe("Deducted from their payout");
    expect(settlementLabel("deposit")).toBe("Rider deposits cash by UPI");
  });
});
