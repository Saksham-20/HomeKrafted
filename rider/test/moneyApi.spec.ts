/**
 * The "empty 200 body -> null" coercion for the R5c query fns — same
 * pattern `offers.ts#getCurrentOffer`/`jobs.ts#getActiveJob` already rely
 * on: Nest sends nothing for a handler returning `null`, `http.get` reads
 * that as `undefined`, and React Query treats `undefined` query data as an
 * error — so a genuinely empty answer ("nothing to report") has to be
 * turned into `null` before it reaches a query hook, or a rider who
 * simply hasn't earned anything yet sees an error screen instead of an
 * empty state.
 */
import { http } from "@/api/http";
import { getEarnings } from "@/api/earnings";
import type { EarningsSummary } from "@/api/types";

// Hoisted by Jest above the imports above, same as every other mock in
// this test suite (`babel-jest` transforms `jest.mock` calls to the top
// of the module regardless of source order).
jest.mock("@/api/http", () => ({ http: { get: jest.fn(), post: jest.fn(), put: jest.fn() } }));

const getMock = http.get as jest.Mock;

beforeEach(() => {
  getMock.mockReset();
});

test("an empty 200 body (reads as undefined) becomes null, not a thrown/rejected query", async () => {
  getMock.mockResolvedValue(undefined);
  await expect(getEarnings("2026-09-14", "2026-09-20")).resolves.toBeNull();
});

test("a real summary passes through unchanged", async () => {
  const summary: EarningsSummary = {
    jobs: [],
    totals: { jobCount: 0, totalEarnings: 0 },
    payouts: [],
  };
  getMock.mockResolvedValue(summary);
  await expect(getEarnings("2026-09-14", "2026-09-20")).resolves.toEqual(summary);
});

test("getEarnings is called with the range as query params", async () => {
  getMock.mockResolvedValue(undefined);
  await getEarnings("2026-09-14", "2026-09-20");
  expect(getMock).toHaveBeenCalledWith("/rider/earnings", { query: { from: "2026-09-14", to: "2026-09-20" } });
});
