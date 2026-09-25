import {
  DELIVERY_STATUS_LABELS,
  canReturnToQueue,
  deliveryActionsFor,
  deliveryStatusLabel,
  deliveryStatusTone,
  isCodeLocked,
  needsHandReason,
} from "./delivery-status";

describe("a delivery status is named in words an operator can act on", () => {
  it("has a label for every status the server can send", () => {
    expect(DELIVERY_STATUS_LABELS).toEqual({
      unassigned: "Waiting for a rider",
      offered: "Offered to a rider",
      accepted: "Accepted",
      at_pickup: "At the kitchen",
      picked_up: "On the way",
      at_drop: "At the door",
      delivered: "Delivered",
      failed: "Delivery failed",
      returned: "Returned to the kitchen",
      cancelled: "Cancelled",
    });
  });

  it("renders a status added later as readable words, never a raw enum value", () => {
    expect(deliveryStatusLabel("lost_in_transit")).toBe("Lost in transit");
    expect(deliveryStatusLabel("on-hold")).toBe("On hold");
    expect(deliveryStatusLabel("")).toBe("");
  });

  it("tones the two states that need a person differently from the ones that are fine", () => {
    expect(deliveryStatusTone("unassigned")).toBe("gold");
    expect(deliveryStatusTone("failed")).toBe("danger");
    expect(deliveryStatusTone("delivered")).toBe("success");
    expect(deliveryStatusTone("cancelled")).toBe("neutral");
    expect(deliveryStatusTone("something_new")).toBe("neutral");
  });
});

describe("why a row needs a hand", () => {
  // Whether it does is the server's `needsHand`; this only says why, in words
  // that stand without colour.
  it("says a job nobody holds is waiting for a rider", () => {
    expect(needsHandReason({ status: "unassigned" })).toBe("nobody holds it yet");
  });

  it("says a failed job could not be handed over at the door", () => {
    expect(needsHandReason({ status: "failed" })).toBe("the rider couldn’t hand it over at the door");
  });

  it("says a job at the door that needs a hand is locked on the delivery code", () => {
    // The server's `needsHand` is true for `at_drop` only when the code is locked.
    expect(needsHandReason({ status: "at_drop" })).toBe("the delivery code is locked after too many wrong tries");
  });

  it("still says something for any other status the server flags, never an empty reason", () => {
    for (const status of ["offered", "accepted", "at_pickup", "picked_up", "delivered", "returned", "cancelled"] as const) {
      expect(needsHandReason({ status })).toBe("a person has to look at it");
    }
  });

  it("names a different reason for each of the three statuses that do need one", () => {
    const reasons = (["unassigned", "failed", "at_drop"] as const).map((status) => needsHandReason({ status }));
    expect(new Set(reasons).size).toBe(3);
  });
});

describe("a delivery the delivery code has locked", () => {
  it("is one still at the door that carries the lockout's reason", () => {
    expect(isCodeLocked({ status: "at_drop", failureReason: "Too many incorrect delivery codes…" })).toBe(true);
  });

  it("is not one at the door with no reason (the rider is simply there)", () => {
    expect(isCodeLocked({ status: "at_drop", failureReason: undefined })).toBe(false);
  });

  it("is not a failed delivery — that has its own status", () => {
    expect(isCodeLocked({ status: "failed", failureReason: "Nobody home" })).toBe(false);
  });
});

describe("which actions a status offers (a mirror of the server's refusals)", () => {
  const cases: Array<[string, boolean, boolean, boolean]> = [
    // status,        reassign, cancel, override
    ["unassigned", true, true, true],
    ["offered", true, true, true],
    ["accepted", true, true, true],
    ["at_pickup", true, true, true],
    ["picked_up", false, true, true],
    ["at_drop", false, true, true],
    ["failed", false, true, true],
    ["returned", false, true, false],
    ["delivered", false, false, false],
    ["cancelled", false, false, false],
  ];

  it.each(cases)("%s → reassign %s, cancel %s, override %s", (status, reassign, cancel, override) => {
    expect(deliveryActionsFor(status)).toEqual({ reassign, cancel, override });
  });

  it("offers nothing on a delivery that is already delivered or cancelled", () => {
    expect(deliveryActionsFor("delivered")).toEqual({ reassign: false, cancel: false, override: false });
    expect(deliveryActionsFor("cancelled")).toEqual({ reassign: false, cancel: false, override: false });
  });
});

describe("putting a delivery back in the queue", () => {
  it("only means something while an offer is out or a rider holds it and has not picked it up", () => {
    for (const status of ["offered", "accepted", "at_pickup"]) expect(canReturnToQueue(status)).toBe(true);
  });

  it("is not offered for one already waiting, one on the road, or one that is over", () => {
    for (const status of ["unassigned", "picked_up", "at_drop", "failed", "returned", "delivered", "cancelled"]) {
      expect(canReturnToQueue(status)).toBe(false);
    }
  });

  it("is always a subset of what can be reassigned", () => {
    for (const status of Object.keys(DELIVERY_STATUS_LABELS)) {
      if (canReturnToQueue(status)) expect(deliveryActionsFor(status).reassign).toBe(true);
    }
  });
});
