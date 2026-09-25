/**
 * "On duty" is the server's own rule for keeping a rider's position
 * (`RiderDutyService#recordLocation`): approved AND online AND no deletion
 * request. Every expected value below is written out by hand from that rule,
 * one condition broken at a time.
 */
import { isOnDuty } from "@/duty/onDuty";
import type { RiderStatus } from "@/api/types";

const REQUESTED = "2026-09-24T10:00:00.000Z";

describe("isOnDuty", () => {
  test("approved, online, no deletion request: on duty — and an absent deletion field is no request (the mapper may omit a null)", () => {
    expect(isOnDuty({ status: "approved", isOnline: true, deletionRequestedAt: null })).toBe(true);
    expect(isOnDuty({ status: "approved", isOnline: true, deletionRequestedAt: undefined })).toBe(true);
    expect(isOnDuty({ status: "approved", isOnline: true })).toBe(true);
  });

  test("approved but not online: not on duty", () => {
    expect(isOnDuty({ status: "approved", isOnline: false, deletionRequestedAt: null })).toBe(false);
  });

  test("approved and online but a deletion request is open: not on duty", () => {
    expect(isOnDuty({ status: "approved", isOnline: true, deletionRequestedAt: REQUESTED })).toBe(false);
  });

  test.each<RiderStatus>(["applied", "under_review", "rejected", "suspended", "deactivated"])(
    "%s is not approved, so not on duty — even when the read still says online with no deletion request",
    (status) => {
      expect(isOnDuty({ status, isOnline: true, deletionRequestedAt: null })).toBe(false);
    },
  );

  test("every condition broken at once is still not on duty", () => {
    expect(isOnDuty({ status: "suspended", isOnline: false, deletionRequestedAt: REQUESTED })).toBe(false);
  });
});
