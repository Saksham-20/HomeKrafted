import type { AdminDeliveryDetail } from "@/lib/types/rider-fleet";
import { buildTimeline, proofLabel, splitAtName } from "./delivery-timeline";

type Source = Parameters<typeof buildTimeline>[0];

function delivery(overrides: Partial<Source> = {}): Source {
  return {
    status: "unassigned",
    createdAt: "2026-09-25T10:00:00Z",
    updatedAt: "2026-09-25T10:00:00Z",
    offers: [],
    proofs: [],
    ...overrides,
  };
}

const offer = (over: Partial<AdminDeliveryDetail["offers"][number]>): AdminDeliveryDetail["offers"][number] => ({
  id: "o",
  riderId: "r",
  riderName: "Riya",
  status: "offered",
  offeredAt: "2026-09-25T10:01:00Z",
  expiresAt: "2026-09-25T10:01:45Z",
  ...over,
});

describe("a delivery's timeline", () => {
  it("tells one job in the order it happened, offers and photos included", () => {
    const events = buildTimeline(
      delivery({
        status: "picked_up",
        rider: { id: "r2", name: "Dev" },
        offers: [
          offer({ id: "o1", riderName: "Riya", status: "declined", respondedAt: "2026-09-25T10:02:00Z" }),
          offer({ id: "o2", riderId: "r2", riderName: "Dev", status: "accepted", offeredAt: "2026-09-25T10:03:00Z", respondedAt: "2026-09-25T10:04:00Z" }),
        ],
        acceptedAt: "2026-09-25T10:04:00Z",
        arrivedPickupAt: "2026-09-25T10:20:00Z",
        proofs: [{ id: "p1", stage: "pickup_rider", url: "/uploads/delivery/x.webp", takenAt: "2026-09-25T10:21:00Z" }],
        pickedUpAt: "2026-09-25T10:22:00Z",
      }),
    );

    expect(events.map((event) => event.label)).toEqual([
      "Delivery created",
      "Offered to Riya",
      "Riya declined the offer",
      "Offered to Dev",
      "Accepted by Dev",
      "Arrived at the kitchen",
      "Pickup photo taken",
      "Parcel picked up",
    ]);
  });

  it("dates an offer that ran out by when the dispatcher closed it, or by its deadline if that is missing", () => {
    const closed = buildTimeline(delivery({ offers: [offer({ status: "expired", respondedAt: "2026-09-25T10:02:00Z" })] }));
    expect(closed.find((event) => event.label === "The offer to Riya ran out")?.at).toBe("2026-09-25T10:02:00Z");

    const unclosed = buildTimeline(delivery({ offers: [offer({ status: "expired" })] }));
    expect(unclosed.find((event) => event.label === "The offer to Riya ran out")?.at).toBe("2026-09-25T10:01:45Z");
  });

  it("says a withdrawn offer was an operator's doing", () => {
    const events = buildTimeline(delivery({ offers: [offer({ status: "withdrawn", respondedAt: "2026-09-25T10:05:00Z" })] }));
    expect(events.find((event) => event.label === "The offer to Riya was withdrawn")?.note).toBe(
      "An operator reassigned or cancelled the delivery.",
    );
  });

  it("does not invent an event for an offer still waiting on an answer", () => {
    const labels = buildTimeline(delivery({ status: "offered", offers: [offer({ status: "offered" })] })).map((event) => event.label);
    expect(labels).toEqual(["Delivery created", "Offered to Riya"]);
  });

  it("closes a cancelled delivery with its reason, placed at the last update", () => {
    const events = buildTimeline(
      delivery({ status: "cancelled", cancelReason: "Kitchen closed", updatedAt: "2026-09-25T11:00:00Z" }),
    );
    expect(events[events.length - 1]).toEqual({ at: "2026-09-25T11:00:00Z", label: "Cancelled", note: "Kitchen closed" });
  });

  it("closes a failed delivery with the rider's reason", () => {
    const events = buildTimeline(delivery({ status: "failed", failureReason: "Nobody at the door", updatedAt: "2026-09-25T11:30:00Z" }));
    expect(events[events.length - 1]).toMatchObject({ label: "Delivery failed", note: "Nobody at the door" });
  });

  it("keeps events at the same instant in the order they were recorded", () => {
    const events = buildTimeline(delivery({ offers: [offer({ offeredAt: "2026-09-25T10:00:00Z" })] }));
    expect(events.map((event) => event.label)).toEqual(["Delivery created", "Offered to Riya"]);
  });

  it("lists a photo by that it exists and never carries its stored address", () => {
    const events = buildTimeline(
      delivery({ proofs: [{ id: "p1", stage: "drop", url: "/uploads/delivery/secret-doorstep.webp", takenAt: "2026-09-25T10:30:00Z" }] }),
    );
    expect(events.some((event) => event.label === "Drop photo taken")).toBe(true);
    expect(JSON.stringify(events)).not.toContain("/uploads/");
  });
});

describe("naming a photo", () => {
  it("has a line for each stage and a plain fallback", () => {
    expect(proofLabel("pickup_rider")).toBe("Pickup photo taken");
    expect(proofLabel("pickup_chef")).toBe("Kitchen handover photo taken");
    expect(proofLabel("drop")).toBe("Drop photo taken");
    expect(proofLabel("failed_attempt")).toBe("Photo of the door taken");
    expect(proofLabel("something_new")).toBe("Photo taken");
  });
});

describe("the riders a timeline names can be linked", () => {
  it("carries the rider's id and name on every offer event and on the acceptance", () => {
    const events = buildTimeline(
      delivery({
        status: "accepted",
        rider: { id: "r2", name: "Dev" },
        acceptedAt: "2026-09-25T10:04:00Z",
        offers: [
          offer({ id: "o1", riderId: "r1", riderName: "Riya", status: "declined", respondedAt: "2026-09-25T10:02:00Z" }),
          offer({ id: "o2", riderId: "r2", riderName: "Dev", status: "accepted", offeredAt: "2026-09-25T10:03:00Z" }),
        ],
      }),
    );
    const named = events.filter((event) => event.rider);
    expect(named.map((event) => [event.label, event.rider])).toEqual([
      ["Offered to Riya", { id: "r1", name: "Riya" }],
      ["Riya declined the offer", { id: "r1", name: "Riya" }],
      ["Offered to Dev", { id: "r2", name: "Dev" }],
      ["Accepted by Dev", { id: "r2", name: "Dev" }],
    ]);
  });

  it("carries a rider on the expired and withdrawn offers too", () => {
    const events = buildTimeline(
      delivery({
        offers: [
          offer({ id: "o1", riderId: "r1", riderName: "Riya", status: "expired" }),
          offer({ id: "o2", riderId: "r2", riderName: "Dev", status: "withdrawn" }),
        ],
      }),
    );
    expect(events.find((event) => event.label === "The offer to Riya ran out")?.rider).toEqual({ id: "r1", name: "Riya" });
    expect(events.find((event) => event.label === "The offer to Dev was withdrawn")?.rider).toEqual({ id: "r2", name: "Dev" });
  });

  it("puts no rider on an event that names none", () => {
    const events = buildTimeline(delivery({ status: "cancelled", cancelReason: "Kitchen closed" }));
    expect(events.every((event) => event.rider === undefined)).toBe(true);
  });

  it("splits a label around the name so the name alone can be a link", () => {
    expect(splitAtName("Offered to Riya", "Riya")).toEqual(["Offered to ", ""]);
    expect(splitAtName("Riya declined the offer", "Riya")).toEqual(["", " declined the offer"]);
    expect(splitAtName("The offer to Riya ran out", "Riya")).toEqual(["The offer to ", " ran out"]);
  });

  it("splits at the first occurrence only, and returns null rather than lose a word when the name is not there", () => {
    expect(splitAtName("Riya offered Riya", "Riya")).toEqual(["", " offered Riya"]);
    expect(splitAtName("Delivery created", "Riya")).toBeNull();
    expect(splitAtName("Delivery created", "")).toBeNull();
  });
});
