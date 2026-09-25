import type { RiderQueueSummary, RiderStatus } from "@/lib/types/rider-admin";
import {
  DEFAULT_QUEUE_VIEW,
  QUEUE_VIEWS,
  RIDER_STATUS_LABEL,
  RIDER_STATUS_TONE,
  SEARCH_MAX,
  SEARCH_MIN,
  SEARCH_SETTLE_MS,
  emptyQueueCopy,
  hasStamp,
  lastPage,
  queueViewOptions,
  ridersQuery,
  riderDisplayName,
  searchResultLine,
  searchTerm,
  vehicleLabel,
  viewCount,
} from "./riders-queue";

const ALL_STATUSES: RiderStatus[] = [
  "applied",
  "under_review",
  "approved",
  "rejected",
  "suspended",
  "deactivated",
];

describe("the rider queue opens on the one with work in it", () => {
  it("defaults to applications waiting for review, and offers it first", () => {
    expect(DEFAULT_QUEUE_VIEW).toBe("under_review");
    expect(QUEUE_VIEWS[0]).toEqual({ value: "under_review", label: "Waiting" });
  });

  it("offers every status, plus the deletion view, exactly once each", () => {
    const values = QUEUE_VIEWS.map((view) => view.value);
    expect([...values].sort()).toEqual([...ALL_STATUSES, "deletion"].sort());
    expect(new Set(values).size).toBe(values.length);
  });

  it("labels and tones every status, so no pill renders a raw enum", () => {
    for (const status of ALL_STATUSES) {
      expect(RIDER_STATUS_LABEL[status].length).toBeGreaterThan(0);
      expect(RIDER_STATUS_LABEL[status]).not.toContain("_");
      expect(RIDER_STATUS_TONE[status]).toBeDefined();
    }
  });
});

describe("what the list asks the server for", () => {
  it("sends the chosen status and the page", () => {
    expect(ridersQuery("approved", 3)).toEqual({ status: "approved", page: 3 });
  });

  it("sends deletionRequested and NO status for the deletion view", () => {
    // A rider asking to be deleted is usually approved or suspended; a
    // status (or the server's under_review default) would hide them.
    const query = ridersQuery("deletion", 2);
    expect(query).toEqual({ deletionRequested: true, page: 2 });
    expect("status" in query).toBe(false);
  });

  it("falls back to page 1 for a page that is not a whole number from 1", () => {
    expect(ridersQuery("applied", 0).page).toBe(1);
    expect(ridersQuery("applied", -4).page).toBe(1);
    expect(ridersQuery("applied", 1.5).page).toBe(1);
    expect(ridersQuery("applied", Number.NaN).page).toBe(1);
  });
});

describe("search", () => {
  it("is held back until there are two characters — the server refuses one", () => {
    expect(SEARCH_MIN).toBe(2);
    expect(searchTerm("")).toBeUndefined();
    expect(searchTerm("r")).toBeUndefined();
    expect(searchTerm("  r  ")).toBeUndefined();
    expect(searchTerm("ra")).toBe("ra");
  });

  it("does not count the whitespace around the words", () => {
    expect(searchTerm("   ravi kumar  ")).toBe("ravi kumar");
    expect(searchTerm(" a ")).toBeUndefined();
  });

  it("is cut to the server's 80 characters rather than refused", () => {
    expect(SEARCH_MAX).toBe(80);
    expect(searchTerm("x".repeat(80))).toBe("x".repeat(80));
    expect(searchTerm("x".repeat(200))).toBe("x".repeat(80));
  });

  it("rides on the request, and only when it is a search", () => {
    expect("q" in ridersQuery("approved", 1, "r")).toBe(false);
    expect("q" in ridersQuery("approved", 1)).toBe(false);
    expect(ridersQuery("approved", 1, "ravi").q).toBe("ravi");
  });

  it("searches EVERY status whichever view is selected — a support call about an approved rider must not answer \"no such rider\" from Waiting", () => {
    // The server's own rule (list-riders.query.dto.ts): a search with no
    // explicit status looks at every status. The screen opens on Waiting, so
    // narrowing the search to the selected view is how typing an approved
    // rider's phone number came back empty.
    for (const view of ["under_review", "approved", "suspended", "applied", "rejected", "deactivated"] as const) {
      expect(ridersQuery(view, 2, "ravi")).toEqual({ status: "all", q: "ravi", page: 2 });
    }
  });

  it("does not send `all` when nothing is being searched — the view still narrows a plain browse", () => {
    expect(ridersQuery("approved", 1)).toEqual({ status: "approved", page: 1 });
    expect(ridersQuery("under_review", 1, "r")).toEqual({ status: "under_review", page: 1 });
  });

  it("still sends NO status for the deletion view, searching or not", () => {
    // The deletion view spans every status already, and the screen must not
    // put one back: no status = every status, narrowed by deletionRequested.
    const query = ridersQuery("deletion", 3, "ravi");
    expect(query).toEqual({ deletionRequested: true, q: "ravi", page: 3 });
    expect("status" in query).toBe(false);
  });

  it("settles typing for 300ms before a search is made", () => {
    expect(SEARCH_SETTLE_MS).toBe(300);
  });

  it("says an empty search covered every status, so nobody is sent hunting through views", () => {
    const copy = emptyQueueCopy("approved", "ravi");
    expect(copy.title).toBe("Nobody matches “ravi”.");
    expect(copy.body).toContain("every status");
    // The old sentence told an admin to try another view; the search now spans them.
    expect(copy.body).not.toContain("only inside the view");
    expect(copy.body).not.toContain("Try another view");
    // No search: the ordinary empty state, untouched.
    expect(emptyQueueCopy("approved").title).toBe("No approved riders.");
  });

  it("says an empty search in the deletion view covered the deletion requests, and how to look wider", () => {
    const copy = emptyQueueCopy("deletion", "ravi");
    expect(copy.title).toBe("Nobody with a deletion request matches “ravi”.");
    expect(copy.body).toContain("asked to close their account");
    expect(copy.body).toContain("another view");
  });

  it("names the scope of a search result, and gets one rider right", () => {
    expect(searchResultLine(1, "approved", "ravi")).toBe("1 rider matches “ravi” in any status");
    expect(searchResultLine(3, "under_review", "ravi")).toBe("3 riders match “ravi” in any status");
    expect(searchResultLine(2, "deletion", "ravi")).toBe("2 riders match “ravi” among those who asked to close their account");
    expect(searchResultLine(0, "approved", "ravi")).toBe("0 riders match “ravi” in any status");
  });

  it("without a search, is just the size of the view", () => {
    expect(searchResultLine(1, "approved")).toBe("1 rider");
    expect(searchResultLine(12, "approved")).toBe("12 riders");
  });
});

describe("the filter's counts come from the server's summary", () => {
  const summary: RiderQueueSummary = {
    applied: 4,
    under_review: 7,
    approved: 12,
    rejected: 1,
    suspended: 2,
    deactivated: 3,
    deletionRequested: 5,
  };

  it("reads each status from its own key, and Deletion requested from deletionRequested", () => {
    expect(viewCount(summary, "under_review")).toBe(7);
    expect(viewCount(summary, "approved")).toBe(12);
    expect(viewCount(summary, "deletion")).toBe(5);
    for (const view of QUEUE_VIEWS) expect(typeof viewCount(summary, view.value)).toBe("number");
  });

  it("prints a real zero", () => {
    expect(viewCount({ ...summary, suspended: 0 }, "suspended")).toBe(0);
  });

  it("prints no number at all when the server sent no summary — never zeros", () => {
    expect(viewCount(undefined, "approved")).toBeUndefined();
    for (const option of queueViewOptions(undefined)) expect("count" in option).toBe(false);
  });

  it("puts every count on its option and keeps the order and labels", () => {
    const options = queueViewOptions(summary);
    expect(options.map((o) => o.value)).toEqual(QUEUE_VIEWS.map((v) => v.value));
    expect(options.find((o) => o.value === "deletion")).toEqual({
      value: "deletion",
      label: "Deletion requested",
      count: 5,
    });
    expect(options[0]).toEqual({ value: "under_review", label: "Waiting", count: 7 });
  });
});

describe("lastPage", () => {
  it("never drops below one, so an empty list still has a page", () => {
    expect(lastPage(0, 20)).toBe(1);
  });

  it("rounds a partial page up", () => {
    // 20 fills one page; the 21st starts a second. 100 / 25 = 4 exactly.
    expect(lastPage(20, 20)).toBe(1);
    expect(lastPage(21, 20)).toBe(2);
    expect(lastPage(100, 25)).toBe(4);
  });

  it("answers 1 for a page size that cannot divide", () => {
    expect(lastPage(50, 0)).toBe(1);
    expect(lastPage(50, Number.NaN)).toBe(1);
  });
});

describe("hasStamp — undefined, null and empty all mean it never happened", () => {
  it("is false for the three absences", () => {
    expect(hasStamp(undefined)).toBe(false);
    expect(hasStamp(null)).toBe(false);
    expect(hasStamp("")).toBe(false);
  });

  it("is true for a timestamp", () => {
    expect(hasStamp("2026-09-25T10:00:00.000Z")).toBe(true);
  });
});

describe("riderDisplayName", () => {
  it("prefers the trimmed name, then phone, then email", () => {
    expect(riderDisplayName({ fullName: "  Ravi Kumar ", phone: "+919876543210" })).toBe("Ravi Kumar");
    expect(riderDisplayName({ fullName: "   ", phone: "+919876543210" })).toBe("+919876543210");
    expect(riderDisplayName({ email: "r@example.com" })).toBe("r@example.com");
  });

  it("says so when there is nothing to call them", () => {
    expect(riderDisplayName({})).toBe("Unnamed rider");
  });
});

describe("emptyQueueCopy", () => {
  it("has a title and a body for every view", () => {
    for (const { value } of QUEUE_VIEWS) {
      const copy = emptyQueueCopy(value);
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.body.length).toBeGreaterThan(0);
    }
  });

  it("tells the admin the deletion view spans every status", () => {
    expect(emptyQueueCopy("deletion").body).toContain("every status");
  });
});

describe("vehicleLabel", () => {
  it("says nothing for a vehicle nobody named", () => {
    expect(vehicleLabel(undefined)).toBeUndefined();
  });

  it("calls an ev_bike an electric cycle", () => {
    expect(vehicleLabel("ev_bike")).toBe("Electric cycle");
    expect(vehicleLabel("motorcycle")).toBe("Motorcycle");
  });
});
