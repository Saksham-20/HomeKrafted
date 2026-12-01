import { expressOpen, orderDeliveryWhen, deliverySlotLabel } from "./delivery-slots";

describe("delivery slots (client mirror)", () => {
  it("closes express at 5 PM IST", () => {
    expect(expressOpen(new Date("2026-12-05T04:30:00.000Z"))).toBe(true); // 10:00 IST
    expect(expressOpen(new Date("2026-12-05T11:30:00.000Z"))).toBe(false); // 17:00 IST
  });

  it("labels a scheduled shipment by its IST day and slot", () => {
    expect(
      orderDeliveryWhen({ shipments: [{ deliveryDate: "2026-12-05T00:00:00.000Z", deliverySlot: "evening" }] }),
    ).toBe("Sat, 5 Dec · 3 PM – 6 PM");
  });

  it("labels express, and says nothing for an order with no slot", () => {
    expect(
      orderDeliveryWhen({ shipments: [{ deliveryDate: "2026-12-05T00:00:00.000Z", deliverySlot: "express" }] }),
    ).toBe("Express · today by 9 PM (Sat, 5 Dec)");
    expect(orderDeliveryWhen({ shipments: [{ deliveryDate: "2026-12-05T00:00:00.000Z" }] })).toBeUndefined();
    expect(deliverySlotLabel("nope")).toBeUndefined();
  });
});
