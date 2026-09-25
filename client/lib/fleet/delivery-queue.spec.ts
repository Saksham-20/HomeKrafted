import type { AdminDeliveriesPage, AdminDeliverySummary, DeliverySummaryCounts } from "@/lib/types/rider-fleet";
import {
  DEFAULT_DELIVERY_FILTER,
  DELIVERY_FILTERS,
  QUEUE_PAGE_SIZE,
  deliveryFilterOptions,
  deliveryQuery,
  filterCount,
  loadDeliveryQueue,
} from "./delivery-queue";

function row(id: string): AdminDeliverySummary {
  return { id, jobNumber: `HKD-${id}`, status: "unassigned", vendorName: "Sweet Tooth", dropCity: "Chandigarh", createdAt: "2026-09-25T10:00:00Z" };
}

const SUMMARY: DeliverySummaryCounts = { needsHand: 4, active: 11, delivered: 230, cancelled: 9 };

describe("the delivery queue's filters", () => {
  it("open on the one with work in it", () => {
    expect(DEFAULT_DELIVERY_FILTER).toBe("needs_hand");
    expect(DELIVERY_FILTERS[0].label).toBe("Needs a hand");
  });

  it("offer the four server groups and then All, once each", () => {
    expect(DELIVERY_FILTERS.map((def) => def.value)).toEqual(["needs_hand", "active", "delivered", "cancelled", "all"]);
  });

  it("name a group for each filter but All, which is the absence of one", () => {
    expect(DELIVERY_FILTERS.filter((def) => def.group !== undefined).map((def) => def.group)).toEqual([
      "needs_hand",
      "active",
      "delivered",
      "cancelled",
    ]);
    expect(DELIVERY_FILTERS.find((def) => def.value === "all")?.group).toBeUndefined();
  });
});

describe("what the queue asks the server for", () => {
  it("is one group and a page — never a status, which the group would override anyway", () => {
    expect(deliveryQuery("needs_hand", 2)).toEqual({ group: "needs_hand", page: 2, pageSize: QUEUE_PAGE_SIZE });
    for (const filter of ["needs_hand", "active", "delivered", "cancelled", "all"] as const) {
      expect("status" in deliveryQuery(filter, 1)).toBe(false);
    }
  });

  it("is no group at all for All", () => {
    expect(deliveryQuery("all", 1)).toEqual({ group: undefined, page: 1, pageSize: 25 });
  });

  it("falls back to page 1 for a page that is not a whole number from 1", () => {
    for (const page of [0, -3, 1.5, Number.NaN]) expect(deliveryQuery("active", page).page).toBe(1);
  });
});

describe("loading a page of the queue", () => {
  const answer = (over: Partial<AdminDeliveriesPage> = {}): AdminDeliveriesPage => ({
    items: [row("d1")],
    page: 1,
    pageSize: 25,
    total: 1,
    summary: SUMMARY,
    ...over,
  });

  it("is exactly one request for every filter — including the ones that used to be five", async () => {
    for (const def of DELIVERY_FILTERS) {
      const list = jest.fn().mockResolvedValue(answer());
      await loadDeliveryQueue(def.value, 1, list);
      expect(list).toHaveBeenCalledTimes(1);
    }
  });

  it("asks the server to page the group and hands back its rows in its order", async () => {
    const list = jest.fn().mockResolvedValue(answer({ items: [row("b"), row("a")], total: 60 }));
    const result = await loadDeliveryQueue("delivered", 3, list);

    expect(list).toHaveBeenCalledWith({ group: "delivered", page: 3, pageSize: 25 });
    // Order is the server's: nothing re-sorts a page.
    expect(result.items.map((item) => item.id)).toEqual(["b", "a"]);
    expect(result.total).toBe(60);
    expect(result.lastPage).toBe(3); // ceil(60 / 25)
  });

  it("has one page, not zero, when there is nothing", async () => {
    const list = jest.fn().mockResolvedValue(answer({ items: [], total: 0 }));
    expect((await loadDeliveryQueue("needs_hand", 1, list)).lastPage).toBe(1);
  });

  it("rounds a partial last page up", async () => {
    const list = jest.fn().mockResolvedValue(answer({ total: 26 }));
    expect((await loadDeliveryQueue("active", 1, list)).lastPage).toBe(2);
  });

  it("carries the server's summary through untouched", async () => {
    const list = jest.fn().mockResolvedValue(answer());
    expect((await loadDeliveryQueue("active", 1, list)).summary).toEqual(SUMMARY);
  });

  it("has no summary when the server sent none, rather than inventing zeros", async () => {
    const list = jest.fn().mockResolvedValue(answer({ summary: undefined }));
    expect((await loadDeliveryQueue("active", 1, list)).summary).toBeUndefined();
  });

  it("lets a failing read fail the page rather than showing half a queue", async () => {
    const list = jest.fn().mockRejectedValue(new Error("boom"));
    await expect(loadDeliveryQueue("needs_hand", 1, list)).rejects.toThrow("boom");
  });
});

describe("the counts on the filter are the server's", () => {
  it("read each group from its own key", () => {
    expect(filterCount(SUMMARY, "needs_hand")).toBe(4);
    expect(filterCount(SUMMARY, "active")).toBe(11);
    expect(filterCount(SUMMARY, "delivered")).toBe(230);
    expect(filterCount(SUMMARY, "cancelled")).toBe(9);
  });

  it("give All none of its own — the groups are the server's and need not add up to it", () => {
    expect(filterCount(SUMMARY, "all")).toBeUndefined();
  });

  it("print a real zero", () => {
    expect(filterCount({ ...SUMMARY, needsHand: 0 }, "needs_hand")).toBe(0);
  });

  it("print nothing when there is no summary", () => {
    expect(filterCount(undefined, "active")).toBeUndefined();
    for (const option of deliveryFilterOptions(undefined, "needs_hand", undefined)) expect("count" in option).toBe(false);
  });

  it("put a count on every group's chip, and none on All while it is not open", () => {
    const options = deliveryFilterOptions(SUMMARY, "needs_hand", undefined);
    expect(options.map((o) => [o.value, o.count])).toEqual([
      ["needs_hand", 4],
      ["active", 11],
      ["delivered", 230],
      ["cancelled", 9],
      ["all", undefined],
    ]);
  });

  it("let the open filter print the total of the page on screen, All included", () => {
    expect(deliveryFilterOptions(SUMMARY, "active", 12).find((o) => o.value === "active")?.count).toBe(12);
    expect(deliveryFilterOptions(SUMMARY, "all", 300).find((o) => o.value === "all")?.count).toBe(300);
  });
});
