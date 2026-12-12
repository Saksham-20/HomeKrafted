/**
 * The shared helpers, exercised in the app's own environment.
 *
 * The point is not to re-test logic `client/` already covers — it is to
 * prove the *mapping* works and that nothing depends on an engine feature
 * this runtime lacks. Two of these assertions are E8: `format/currency`
 * and `format/date` both build an `Intl` formatter at module scope, so a
 * missing ICU here is an import-time crash rather than a wrong string.
 *
 * Caveat worth stating: jest runs on Node, which has full ICU. This
 * proves the source is right and reachable; the Hermes half is
 * owner-checkable on a device, and `platform/intl.ts` reports it at boot.
 */

import { formatCurrency } from "@shared/format";
import { dietOf } from "@shared/diet";
import { isPreOrder } from "@shared/pre-order";
import { checkIndianGrouping, EXPECTED_LAKH } from "@/platform/intl";

test("Indian digit grouping survives the port", () => {
  expect(formatCurrency(100000)).toBe(EXPECTED_LAKH);
  expect(formatCurrency(1250)).toBe("₹1,250");
  expect(checkIndianGrouping().ok).toBe(true);
});

test("absence is still not an answer", () => {
  // Two rules the app gets for free by importing rather than reimplementing:
  // a listing nobody asked about carries no diet mark and matches neither
  // browse filter, and a listing with no stated prep time gets no
  // pre-order badge.
  expect(dietOf({ dietary: [] })).toBeUndefined();
  expect(isPreOrder({ prepTimeMins: undefined })).toBe(false);
});
