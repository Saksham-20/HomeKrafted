import type { AdminSos } from "@/lib/types/rider-admin";
import {
  DEFAULT_SOS_FILTER,
  RESOLVE_NOTE_MAX,
  SOS_FILTERS,
  SOS_POLL_MS,
  acknowledgedOutcome,
  announcementFor,
  checkResolveNote,
  coordinatesText,
  emptySosCopy,
  hasFix,
  jobStatusLabel,
  mapsUrl,
  newOpenAlerts,
  resolveSentence,
  resolvedOutcome,
  segmentCount,
  shouldPollSos,
  sosPageToShow,
  telHref,
  timeAgo,
  tracksArrivals,
} from "./sos";

function alert(id: string, status: AdminSos["status"], name = "Ravi Kumar"): AdminSos {
  return {
    id,
    status,
    createdAt: "2026-09-25T12:00:00.000Z",
    lat: 30.7333,
    lng: 76.7794,
    note: null,
    acknowledgedAt: null,
    acknowledgedBy: null,
    resolvedAt: null,
    resolvedBy: null,
    rider: { id: "r1", name, phone: "+919876543210", vehicleType: "motorcycle", zoneName: "Sector 17" },
    job: null,
  };
}

describe("the SOS screen opens on Open", () => {
  it("defaults to open and offers it first", () => {
    expect(DEFAULT_SOS_FILTER).toBe("open");
    expect(SOS_FILTERS.map((filter) => filter.value)).toEqual(["open", "acknowledged", "resolved", "all"]);
  });
});

describe("polling", () => {
  it("polls every 30 seconds", () => {
    expect(SOS_POLL_MS).toBe(30_000);
  });

  it("polls only the Open view, and only while the tab is showing", () => {
    expect(shouldPollSos("open", "visible")).toBe(true);
    expect(shouldPollSos("open", "hidden")).toBe(false);
    expect(shouldPollSos("acknowledged", "visible")).toBe(false);
    expect(shouldPollSos("resolved", "visible")).toBe(false);
    expect(shouldPollSos("all", "visible")).toBe(false);
  });
});

describe("sosPageToShow — a page that has emptied away is never shown as an empty queue", () => {
  // The server sends 25 to a page. Fifty alerts is exactly two full pages.
  it("keeps the page that was asked for while it still exists", () => {
    expect(sosPageToShow(1, 50, 25)).toBe(1);
    expect(sosPageToShow(2, 50, 25)).toBe(2);
  });

  it("falls back to the last page when the one asked for has emptied — the last alert on page 3 was just acknowledged", () => {
    // 51 alerts = 3 pages (2 full + 1). Acknowledge the lone one on page 3 → 50 left → 2 pages.
    expect(sosPageToShow(3, 51, 25)).toBe(3);
    expect(sosPageToShow(3, 50, 25)).toBe(2);
  });

  it("counts a 26th alert as a second page, not a first with a spill", () => {
    expect(sosPageToShow(2, 26, 25)).toBe(2);
    expect(sosPageToShow(2, 25, 25)).toBe(1);
  });

  it("lands on page 1 when there is nothing at all, and when the server's total is not a number", () => {
    expect(sosPageToShow(4, 0, 25)).toBe(1);
    expect(sosPageToShow(5, Number.NaN, 25)).toBe(1);
    expect(sosPageToShow(5, 100, 0)).toBe(1);
  });

  it("never returns a page below 1, whatever it was asked for", () => {
    expect(sosPageToShow(0, 50, 25)).toBe(1);
    expect(sosPageToShow(-3, 50, 25)).toBe(1);
    expect(sosPageToShow(1.5, 50, 25)).toBe(1);
  });
});

describe("tracksArrivals — only page 1 of Open is compared with the read before it", () => {
  it("announces arrivals on the first page of Open", () => {
    expect(tracksArrivals("open", 1)).toBe(true);
  });

  it("does not on a later page, where an alert that slid down from page 1 would read as new", () => {
    expect(tracksArrivals("open", 2)).toBe(false);
    expect(tracksArrivals("open", 3)).toBe(false);
  });

  it("does not in any other view", () => {
    expect(tracksArrivals("acknowledged", 1)).toBe(false);
    expect(tracksArrivals("resolved", 1)).toBe(false);
    expect(tracksArrivals("all", 1)).toBe(false);
  });
});

describe("segmentCount reads the server's summary and derives nothing", () => {
  const summary = { open: 2, acknowledged: 1, resolved: 7 };

  it("prints each status's own count", () => {
    expect(segmentCount(summary, "open")).toBe(2);
    expect(segmentCount(summary, "acknowledged")).toBe(1);
    expect(segmentCount(summary, "resolved")).toBe(7);
  });

  it("prints none for All, and none before the first response", () => {
    expect(segmentCount(summary, "all")).toBeUndefined();
    expect(segmentCount(undefined, "open")).toBeUndefined();
  });
});

describe("hasFix — a position worth a map link", () => {
  it("accepts a real coordinate pair", () => {
    expect(hasFix(30.7333, 76.7794)).toBe(true);
    expect(hasFix(-33.8688, 151.2093)).toBe(true);
  });

  it("accepts the equator or the meridian on their own", () => {
    expect(hasFix(0, 76.7794)).toBe(true);
    expect(hasFix(30.7333, 0)).toBe(true);
  });

  it("refuses null, NaN and out-of-range values", () => {
    expect(hasFix(null, 76)).toBe(false);
    expect(hasFix(30, null)).toBe(false);
    expect(hasFix(Number.NaN, 76)).toBe(false);
    expect(hasFix(91, 0)).toBe(false);
    expect(hasFix(0, 181)).toBe(false);
  });

  it("refuses 0,0 — the server stores null for 'no fix', never that", () => {
    expect(hasFix(0, 0)).toBe(false);
  });
});

describe("mapsUrl and coordinatesText", () => {
  it("builds an external link with no embedded map", () => {
    expect(mapsUrl(30.7333, 76.7794)).toBe("https://www.google.com/maps?q=30.7333,76.7794");
  });

  it("prints five decimals, negatives included", () => {
    expect(coordinatesText(30.7333, 76.7794)).toBe("30.73330, 76.77940");
    expect(coordinatesText(-33.8688, 151.2093)).toBe("-33.86880, 151.20930");
  });

  it("answers null without a fix, so the screen prints 'Location not available' and no link", () => {
    expect(mapsUrl(null, null)).toBeNull();
    expect(coordinatesText(null, null)).toBeNull();
    expect(mapsUrl(0, 0)).toBeNull();
    expect(coordinatesText(0, 0)).toBeNull();
  });
});

describe("telHref", () => {
  it("strips spacing and punctuation but keeps a leading plus", () => {
    expect(telHref("+91 98765-43210")).toBe("tel:+919876543210");
    expect(telHref("+1 (415) 555-0100")).toBe("tel:+14155550100");
    expect(telHref("98765 43210")).toBe("tel:9876543210");
  });

  it("gives a plus no meaning anywhere but the front", () => {
    expect(telHref("91+9876543210")).toBe("tel:919876543210");
  });

  it("refuses what is not dialable", () => {
    expect(telHref("12")).toBeNull();
    expect(telHref("")).toBeNull();
    expect(telHref(null)).toBeNull();
    expect(telHref("call me")).toBeNull();
  });
});

describe("timeAgo", () => {
  const now = Date.parse("2026-09-25T12:00:00.000Z");

  it("is 'just now' inside the first minute", () => {
    expect(timeAgo("2026-09-25T12:00:00.000Z", now)).toBe("just now");
    expect(timeAgo("2026-09-25T11:59:01.000Z", now)).toBe("just now");
  });

  it("counts whole minutes from sixty seconds", () => {
    expect(timeAgo("2026-09-25T11:59:00.000Z", now)).toBe("1 min ago");
    // 12 min 30 s floors to 12.
    expect(timeAgo("2026-09-25T11:47:30.000Z", now)).toBe("12 min ago");
    expect(timeAgo("2026-09-25T11:00:01.000Z", now)).toBe("59 min ago");
  });

  it("switches to hours at sixty minutes", () => {
    expect(timeAgo("2026-09-25T11:00:00.000Z", now)).toBe("1 h ago");
    expect(timeAgo("2026-09-25T06:00:01.000Z", now)).toBe("5 h ago");
  });

  it("switches to days at twenty-four hours, singular then plural", () => {
    expect(timeAgo("2026-09-24T12:00:00.000Z", now)).toBe("1 day ago");
    // 2 days 23 h 59 m 59 s floors to 2.
    expect(timeAgo("2026-09-22T12:00:01.000Z", now)).toBe("2 days ago");
    expect(timeAgo("2026-09-22T12:00:00.000Z", now)).toBe("3 days ago");
  });

  it("reads a clock that runs behind the server as 'just now', not the future", () => {
    expect(timeAgo("2026-09-25T12:05:00.000Z", now)).toBe("just now");
  });

  it("answers nothing for a timestamp that is not one", () => {
    expect(timeAgo("not a date", now)).toBe("");
  });
});

describe("announcing alerts that just arrived", () => {
  const items = [alert("a", "open"), alert("b", "acknowledged"), alert("c", "open")];

  it("finds open alerts that were not in the last list", () => {
    expect(newOpenAlerts(new Set(["a"]), items).map((item) => item.id)).toEqual(["c"]);
    expect(newOpenAlerts(new Set(), items).map((item) => item.id)).toEqual(["a", "c"]);
  });

  it("never announces an acknowledged or resolved alert as new", () => {
    expect(newOpenAlerts(new Set(), [alert("b", "acknowledged"), alert("d", "resolved")])).toEqual([]);
  });

  it("says nothing when nothing arrived", () => {
    expect(announcementFor([])).toBe("");
  });

  it("names the rider for one alert, and counts for several", () => {
    expect(announcementFor([alert("a", "open", "Ravi Kumar")])).toBe("New SOS alert from Ravi Kumar.");
    expect(announcementFor([alert("a", "open"), alert("c", "open")])).toBe("2 new SOS alerts.");
  });
});

describe("resolving", () => {
  it("needs a note, up to the server's 1000 characters", () => {
    expect(checkResolveNote("")).toMatch(/note is required/);
    expect(checkResolveNote("a".repeat(RESOLVE_NOTE_MAX))).toBeNull();
    expect(checkResolveNote("a".repeat(RESOLVE_NOTE_MAX + 1))).toContain("1001");
  });

  it("says before the button that it closes the alert and cannot be reopened", () => {
    const sentence = resolveSentence("Ravi Kumar");
    expect(sentence).toContain("Ravi Kumar");
    expect(sentence).toContain("closes it");
    expect(sentence).toContain("can't be reopened");
  });

  it("announces where an acknowledged alert went, so it does not seem to vanish", () => {
    expect(acknowledgedOutcome("Ravi Kumar")).toContain("moved to Acknowledged");
    expect(resolvedOutcome("Ravi Kumar")).toBe("Ravi Kumar's alert is resolved.");
  });
});

describe("jobStatusLabel", () => {
  it("spaces out a delivery status", () => {
    expect(jobStatusLabel("picked_up")).toBe("picked up");
    expect(jobStatusLabel("at_drop")).toBe("at drop");
    expect(jobStatusLabel("accepted")).toBe("accepted");
  });
});

describe("emptySosCopy", () => {
  it("reads plainly for Open", () => {
    expect(emptySosCopy("open").title).toBe("No open alerts");
  });

  it("has a title and a body for every filter", () => {
    for (const { value } of SOS_FILTERS) {
      const copy = emptySosCopy(value);
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.body.length).toBeGreaterThan(0);
    }
  });
});
