import type { AdminRiderPayout } from "@/lib/types/rider-money";

/*
  What this pins is the wire contract of the two rider finance queues, read
  off the server controllers and the round-2 contract (S-3, S-4): which
  writes declare an `Idempotency-Key` (verify, generate, pay) and which do not
  (both rejects), that a period is sent as the body the DTO expects, that
  `status=all` is sent as a plain filter and the chips' counts come from the
  list's own summary (no fan-out), that generate answers `{ items, skipped }`,
  and that mock mode never invents a rider — reads answer empty, writes refuse
  with a sentence.
*/

jest.mock("./http", () => {
  const actual = jest.requireActual("./http");
  return {
    ...actual,
    http: { get: jest.fn(), post: jest.fn() },
    isMockMode: jest.fn(() => false),
  };
});

import { ApiError, http, isMockMode } from "./http";
import {
  generateRiderPayouts,
  listRiderDeposits,
  listRiderPayoutPeriods,
  listRiderPayouts,
  payRiderPayout,
  rejectRiderDeposit,
  rejectRiderPayout,
  riderMoneyNeedsLiveApi,
  verifyRiderDeposit,
} from "./admin-rider-money";

const get = http.get as jest.Mock;
const post = http.post as jest.Mock;
const mock = isMockMode as jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
  mock.mockReturnValue(false);
});

describe("the writes that move money declare an idempotency key", () => {
  it("verifying a deposit sends the key it was given", async () => {
    post.mockResolvedValue({});
    await verifyRiderDeposit("dep-1", "key-A");
    expect(post).toHaveBeenCalledWith("/admin/rider-deposits/dep-1/verify", undefined, { idempotencyKey: "key-A" });
  });

  it("generating payouts sends the period and the key — the payload did not change with S-4", async () => {
    post.mockResolvedValue({ items: [], skipped: [] });
    const input = { periodStart: "2026-07-13T00:00:00.000Z", periodEnd: "2026-07-19T23:59:59.999Z" };
    await generateRiderPayouts(input, "key-B");
    expect(post).toHaveBeenCalledWith("/admin/rider-payouts/generate", input, { idempotencyKey: "key-B" });
  });

  it("recording a payout as paid sends the reference and the key", async () => {
    post.mockResolvedValue({});
    await payRiderPayout("po-1", "UTR-99", "key-C");
    expect(post).toHaveBeenCalledWith("/admin/rider-payouts/po-1/pay", { reference: "UTR-99" }, { idempotencyKey: "key-C" });
  });

  it("closing a zero-net payout sends no reference, but still the key", async () => {
    post.mockResolvedValue({});
    await payRiderPayout("po-1", undefined, "key-C");
    expect(post).toHaveBeenCalledWith("/admin/rider-payouts/po-1/pay", undefined, { idempotencyKey: "key-C" });
  });
});

describe("the two rejects are not keyed — the guarded update makes a repeat a 409", () => {
  it("rejecting a deposit sends only the reason", async () => {
    post.mockResolvedValue({});
    await rejectRiderDeposit("dep-1", "Wrong UTR");
    expect(post).toHaveBeenCalledWith("/admin/rider-deposits/dep-1/reject", { reason: "Wrong UTR" });
  });

  it("rejecting a payout sends only the reason", async () => {
    post.mockResolvedValue({});
    await rejectRiderPayout("po-1", "Bank mismatch");
    expect(post).toHaveBeenCalledWith("/admin/rider-payouts/po-1/reject", { reason: "Bank mismatch" });
  });
});

describe("an id is encoded into the path", () => {
  it("cannot smuggle a path segment", async () => {
    post.mockResolvedValue({});
    await verifyRiderDeposit("a/b", "k");
    expect(post.mock.calls[0][0]).toBe("/admin/rider-deposits/a%2Fb/verify");
  });
});

describe("lists", () => {
  it("send the status and page, and omit what was not asked for", async () => {
    get.mockResolvedValue({ items: [], page: 1, pageSize: 25, total: 0 });
    await listRiderDeposits({ status: "verified", page: 2 });
    expect(get).toHaveBeenCalledWith("/admin/rider-deposits", { query: { status: "verified", page: 2, pageSize: undefined } });
    await listRiderPayouts();
    expect(get).toHaveBeenLastCalledWith("/admin/rider-payouts", { query: { status: undefined, page: undefined, pageSize: undefined } });
  });

  it("send status=all as a plain filter value (S-3) — one request, no merging in the browser", async () => {
    get.mockResolvedValue({ items: [], page: 1, pageSize: 25, total: 0 });
    await listRiderDeposits({ status: "all" });
    expect(get).toHaveBeenLastCalledWith("/admin/rider-deposits", { query: { status: "all", page: undefined, pageSize: undefined } });
    await listRiderPayouts({ status: "all", page: 3 });
    expect(get).toHaveBeenLastCalledWith("/admin/rider-payouts", { query: { status: "all", page: 3, pageSize: undefined } });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("hand back the summary the server counted, untouched, for the chips", async () => {
    const summary = { pending: 3, verified: 10, rejected: 2 };
    get.mockResolvedValueOnce({ items: [], page: 1, pageSize: 25, total: 15, summary });
    await expect(listRiderDeposits({ status: "all" })).resolves.toMatchObject({ summary });
  });

  it("make exactly one request per list, never one per chip", async () => {
    get.mockResolvedValue({ items: [], page: 1, pageSize: 25, total: 0, summary: { pending: 0, paid: 0, rejected: 0 } });
    await listRiderPayouts({ status: "pending" });
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe("generating payouts answers { items, skipped } (S-4)", () => {
  const input = { periodStart: "2026-07-13T00:00:00.000Z", periodEnd: "2026-07-19T23:59:59.999Z" };
  const created = { id: "p1", riderId: "r1" } as AdminRiderPayout;

  it("hands back the created payouts and every skipped rider with the reason", async () => {
    const skipped = [
      { riderId: "r2", riderName: "Asha", reason: "already_generated" },
      { riderId: "r3", riderName: "Ravi", reason: "overlaps_existing" },
    ];
    post.mockResolvedValue({ items: [created], skipped });
    await expect(generateRiderPayouts(input, "k")).resolves.toEqual({ items: [created], skipped });
  });

  it("reads a bare array — the pre-S-4 answer — as the created payouts, never throwing after a run that wrote them", async () => {
    post.mockResolvedValue([created]);
    await expect(generateRiderPayouts(input, "k")).resolves.toEqual({ items: [created], skipped: [] });
  });

  it("lets the server's 400 for a period that has not finished reach the panel word for word", async () => {
    post.mockRejectedValue(new ApiError(400, "BAD_REQUEST", "That period has not finished — its last day is today or later."));
    await expect(generateRiderPayouts(input, "k")).rejects.toMatchObject({
      status: 400,
      message: "That period has not finished — its last day is today or later.",
    });
  });
});

describe("the early look at earlier payouts", () => {
  const item = (start: string, end: string, status: "pending" | "paid" | "rejected") => ({
    id: "x", riderId: "r", periodStart: start, periodEnd: end, earnings: 1, cashDeducted: 0, adjustments: 0, net: 1,
    status, createdAt: "2026-07-20T00:00:00.000Z",
  });

  it("is one status=all request for the newest 100 — not three", async () => {
    get.mockResolvedValue({ items: [], page: 1, pageSize: 100, total: 0 });
    await listRiderPayoutPeriods();
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("/admin/rider-payouts", { query: { status: "all", page: 1, pageSize: 100 } });
  });

  it("keeps the two dates and the status — the status is what says a rejected one does not overlap", async () => {
    get.mockResolvedValue({
      items: [item("2026-07-06", "2026-07-12", "paid"), item("2026-07-13", "2026-07-19", "rejected")],
      page: 1,
      pageSize: 100,
      total: 2,
    });
    const { periods, complete } = await listRiderPayoutPeriods();
    expect(periods).toEqual([
      { periodStart: "2026-07-06", periodEnd: "2026-07-12", status: "paid" },
      { periodStart: "2026-07-13", periodEnd: "2026-07-19", status: "rejected" },
    ]);
    expect(complete).toBe(true);
  });

  it("says it was partial when more payouts exist than one page holds", async () => {
    get.mockResolvedValue({ items: [item("2026-07-06", "2026-07-12", "paid")], page: 1, pageSize: 100, total: 250 });
    expect((await listRiderPayoutPeriods()).complete).toBe(false);
  });

  it("throws when the read fails — the panel says the look failed rather than claiming a clean one", async () => {
    get.mockRejectedValue(new ApiError(500, "ERROR", "Something went wrong"));
    await expect(listRiderPayoutPeriods()).rejects.toMatchObject({ status: 500 });
  });
});

describe("mock mode has no riders and invents none", () => {
  beforeEach(() => mock.mockReturnValue(true));

  it("says the screens need the live API", () => {
    expect(riderMoneyNeedsLiveApi()).toBe(true);
  });

  it("answers empty to every read without calling the server", async () => {
    expect((await listRiderDeposits()).items).toEqual([]);
    expect((await listRiderPayouts()).items).toEqual([]);
    expect((await listRiderDeposits()).summary).toEqual({ pending: 0, verified: 0, rejected: 0 });
    expect((await listRiderPayouts()).summary).toEqual({ pending: 0, paid: 0, rejected: 0 });
    expect(await listRiderPayoutPeriods()).toEqual({ periods: [], complete: true });
    expect(get).not.toHaveBeenCalled();
  });

  it("refuses every write with a 501 and a sentence, never a silent success", async () => {
    const writes: Array<() => Promise<unknown>> = [
      () => verifyRiderDeposit("d", "k"),
      () => rejectRiderDeposit("d", "why"),
      () => generateRiderPayouts({ periodStart: "a", periodEnd: "b" }, "k"),
      () => payRiderPayout("p", "ref", "k"),
      () => rejectRiderPayout("p", "why"),
    ];
    for (const write of writes) {
      await expect(write()).rejects.toMatchObject({ status: 501, code: "MOCK_UNSUPPORTED" });
    }
    expect(post).not.toHaveBeenCalled();
  });
});
