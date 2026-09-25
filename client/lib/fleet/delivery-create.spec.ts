import type { AdminOrderLookupRow, KitchenCandidate } from "@/lib/types/rider-fleet";
import {
  createRequest,
  kitchenCandidates,
  kitchenLabel,
  matchOrderReference,
  mayNeedKitchenChoice,
  normaliseOrderNumber,
  orderNumberProblem,
} from "./delivery-create";

const order = (reference: string, over: Partial<AdminOrderLookupRow> = {}): AdminOrderLookupRow => ({
  id: `marketplace:ord_${reference}`,
  reference,
  customerName: "Ananya",
  status: "packed",
  sellerNames: ["Sweet Tooth"],
  ...over,
});

const kitchen = (id: string, name: string, location = ""): KitchenCandidate => ({ id, name, slug: id, location });

describe("the order number an operator types", () => {
  it("is tidied: no spaces, and an HK reference in capitals", () => {
    expect(normaliseOrderNumber("hk2042")).toBe("HK2042");
    expect(normaliseOrderNumber("  Hk 2042  ")).toBe("HK2042");
    expect(normaliseOrderNumber("HK2042")).toBe("HK2042");
  });

  it("leaves anything that is not an HK reference as typed, minus the padding — the server says whether it is an order", () => {
    expect(normaliseOrderNumber("  ord_9f2  ")).toBe("ord_9f2");
    // Not upper-cased: a value that is not an HK number is not ours to change.
    expect(normaliseOrderNumber("abc123")).toBe("abc123");
  });

  it("asks for a number when there is none, including for whitespace", () => {
    expect(orderNumberProblem("")).toBe("Type an order number, like HK2042.");
    expect(orderNumberProblem("   ")).toBe("Type an order number, like HK2042.");
    expect(orderNumberProblem("hk2042")).toBeNull();
  });
});

describe("the request body", () => {
  it("names the order by its number and sends no kitchen until one is chosen", () => {
    expect(createRequest("hk2042")).toEqual({ orderNumber: "HK2042" });
    expect("vendorId" in createRequest("hk2042")).toBe(false);
    expect("vendorId" in createRequest("hk2042", "")).toBe(false);
  });

  it("adds the kitchen once one is chosen", () => {
    expect(createRequest("HK2042", "v1")).toEqual({ orderNumber: "HK2042", vendorId: "v1" });
  });

  it("never sends the internal order id — the order is named by the number", () => {
    expect("orderId" in createRequest("HK2042", "v1")).toBe(false);
  });
});

describe("when the screen asks which kitchen", () => {
  it("only after a 400 to a request that named no kitchen", () => {
    expect(mayNeedKitchenChoice(400, false)).toBe(true);
  });

  it("not for a 400 that already named one — the sentence is then about something else", () => {
    expect(mayNeedKitchenChoice(400, true)).toBe(false);
  });

  it("not for a refusal of any other kind: a missing order (404), a non-live one (409) or a dropped connection (0)", () => {
    for (const status of [404, 409, 403, 500, 0, undefined]) expect(mayNeedKitchenChoice(status, false)).toBe(false);
  });
});

describe("finding the order behind an ambiguous number", () => {
  it("acts only on an exact reference, ignoring case and surrounding spaces", () => {
    const rows = [order("HK2042"), order("HK2043")];
    expect(matchOrderReference(rows, " hk2042 ")?.reference).toBe("HK2042");
  });

  it("does not act on a partial match, which the search also returns (customer and kitchen names match too)", () => {
    expect(matchOrderReference([order("HK2042")], "HK20")).toBeUndefined();
    expect(matchOrderReference([order("HK2042")], "")).toBeUndefined();
  });
});

describe("working out which kitchen an order means", () => {
  it("keeps only kitchens whose name is exactly one on the order, ignoring case", () => {
    const found = [kitchen("v1", "Sweet Tooth"), kitchen("v2", "Sweet Tooth Bakery"), kitchen("v3", "sweet tooth")];
    expect(kitchenCandidates(["Sweet Tooth"], found).map((candidate) => candidate.id)).toEqual(["v1", "v3"]);
  });

  it("follows the order's own name order and lists a kitchen once", () => {
    const found = [kitchen("a", "Amber"), kitchen("b", "Birch")];
    expect(kitchenCandidates(["Birch", "Amber", "Birch"], found).map((candidate) => candidate.id)).toEqual(["b", "a"]);
  });

  it("finds nothing for a kitchen the vendor search did not return", () => {
    expect(kitchenCandidates(["Ghost Kitchen"], [kitchen("v1", "Sweet Tooth")])).toEqual([]);
  });

  it("labels a unique name plainly and two of the same name by where they are", () => {
    const pair = [kitchen("v1", "Home Bakes", "Sector 35, Chandigarh"), kitchen("v2", "Home Bakes", "Phase 7, Mohali")];
    expect(kitchenLabel(pair[0], pair)).toBe("Home Bakes — Sector 35, Chandigarh");
    expect(kitchenLabel(pair[1], pair)).toBe("Home Bakes — Phase 7, Mohali");
    expect(kitchenLabel(pair[0], [pair[0]])).toBe("Home Bakes");
  });

  it("falls back to the bare name when two share it and one has no location to say", () => {
    const pair = [kitchen("v1", "Home Bakes"), kitchen("v2", "Home Bakes", "Phase 7, Mohali")];
    expect(kitchenLabel(pair[0], pair)).toBe("Home Bakes");
  });
});
