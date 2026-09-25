import { primaryActionFor } from "@/jobs/steps";

const NO_PROOF = { hasPickupProof: false, hasDropProof: false };

describe("primaryActionFor — exactly one primary action per status", () => {
  test("accepted -> arrive_pickup", () => {
    expect(primaryActionFor("accepted", NO_PROOF)).toBe("arrive_pickup");
  });

  test("at_pickup with no photo yet -> pickup_photo", () => {
    expect(primaryActionFor("at_pickup", NO_PROOF)).toBe("pickup_photo");
  });

  test("at_pickup once the photo is taken -> confirm_picked_up", () => {
    expect(primaryActionFor("at_pickup", { ...NO_PROOF, hasPickupProof: true })).toBe("confirm_picked_up");
  });

  test("picked_up -> arrive_drop", () => {
    expect(primaryActionFor("picked_up", NO_PROOF)).toBe("arrive_drop");
  });

  test("at_drop with no photo yet -> drop_photo, even if pickup was photographed", () => {
    expect(primaryActionFor("at_drop", { hasPickupProof: true, hasDropProof: false })).toBe("drop_photo");
  });

  test("at_drop once the drop photo is taken -> deliver", () => {
    expect(primaryActionFor("at_drop", { hasPickupProof: true, hasDropProof: true })).toBe("deliver");
  });

  test.each(["unassigned", "offered", "delivered", "failed", "returned", "cancelled"] as const)(
    "%s -> none (nothing left for the rider to do)",
    (status) => {
      expect(primaryActionFor(status, { hasPickupProof: true, hasDropProof: true })).toBe("none");
    },
  );

  test("an unrecognised future status falls through to none rather than throwing", () => {
    expect(primaryActionFor("some_new_status_r2_never_told_us_about", NO_PROOF)).toBe("none");
  });
});
