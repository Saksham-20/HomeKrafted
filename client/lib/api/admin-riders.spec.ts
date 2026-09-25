/**
 * `lib/api/admin-riders.ts` — the rider review calls.
 *
 * **What is pinned.** (1) The path and body of every write, because a
 * decision that reaches the wrong route is a rider approved by the wrong
 * button. (2) That a refusal comes back as a rejection (M36): the server's
 * sentence is the only thing telling an admin what to do next. (3) That the
 * cash adjustment carries the caller's `Idempotency-Key` and never mints
 * its own. (4) Mock mode: reads answer empty, writes throw 501 — no
 * invented riders. (5) The two byte fetches send the auth header, never
 * cache, retry a 401 once after a refresh, and refuse a body that is not
 * the file asked for.
 */

let mockMode = false;

jest.mock("./http", () => {
  const actual = jest.requireActual("./http");
  return {
    ...actual,
    isMockMode: () => mockMode,
    refreshSessionNow: jest.fn(),
    http: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn() },
  };
});

jest.mock("@/lib/auth/session", () => ({
  getAccessToken: jest.fn(),
  isAccessTokenStale: jest.fn(),
}));

jest.mock("./unreachable", () => ({ classifyAndReport: jest.fn() }));

import { getAccessToken, isAccessTokenStale } from "@/lib/auth/session";
import { API_BASE_URL, ApiError, http, refreshSessionNow } from "./http";
import { classifyAndReport } from "./unreachable";
import {
  adjustRiderCash,
  approveRider,
  approveRiderDocument,
  deactivateRider,
  downloadGigRegistryCsv,
  fetchRiderDocumentImage,
  getAdminRider,
  getRiderContactSettings,
  listAdminRiders,
  markRiderGovRegistered,
  reinstateRider,
  rejectRider,
  rejectRiderDocument,
  setRiderCashLimit,
  suspendRider,
  updateRiderContactSettings,
} from "./admin-riders";

const get = http.get as jest.Mock;
const post = http.post as jest.Mock;
const patch = http.patch as jest.Mock;
const put = http.put as jest.Mock;
const refresh = refreshSessionNow as jest.Mock;
const token = getAccessToken as jest.Mock;
const stale = isAccessTokenStale as jest.Mock;
const classify = classifyAndReport as jest.Mock;

const realFetch = global.fetch;
const fetchMock = jest.fn();

beforeEach(() => {
  mockMode = false;
  for (const fn of [get, post, patch, put, refresh, token, stale, classify, fetchMock]) fn.mockReset();
  token.mockReturnValue("tok-1");
  stale.mockReturnValue(false);
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterAll(() => {
  global.fetch = realFetch;
});

function imageResponse(): Response {
  return new Response(new Blob(["bytes"], { type: "image/webp" }), {
    status: 200,
    headers: { "Content-Type": "image/webp" },
  });
}

function errorResponse(status: number, code: string, message: string): Response {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("listAdminRiders", () => {
  it("sends the status and page", async () => {
    get.mockResolvedValueOnce({ items: [], total: 0, page: 2, pageSize: 20 });
    await listAdminRiders({ status: "approved", page: 2 });
    expect(get).toHaveBeenCalledWith("/admin/riders", {
      query: { status: "approved", deletionRequested: undefined, page: 2, pageSize: undefined },
      signal: undefined,
    });
  });

  it("sends the search as q beside whatever status the caller names", async () => {
    get.mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 20 });
    await listAdminRiders({ status: "approved", q: "ravi", page: 1 });
    expect(get).toHaveBeenCalledWith("/admin/riders", {
      query: { status: "approved", deletionRequested: undefined, q: "ravi", page: 1, pageSize: undefined },
      signal: undefined,
    });
  });

  it("sends status=all when asked to look at every status — the server accepts it, and a search is what sends it", async () => {
    get.mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 20 });
    await listAdminRiders({ status: "all", q: "98765", page: 1 });
    expect(get).toHaveBeenCalledWith("/admin/riders", {
      query: { status: "all", deletionRequested: undefined, q: "98765", page: 1, pageSize: undefined },
      signal: undefined,
    });
  });

  it("sends no q at all when there is no search", async () => {
    get.mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 20 });
    await listAdminRiders({ status: "approved" });
    expect(get.mock.calls[0][1].query.q).toBeUndefined();
  });

  it("hands back the server's summary untouched, for the filter's counts", async () => {
    const summary = { applied: 1, under_review: 2, approved: 3, rejected: 4, suspended: 5, deactivated: 6, deletionRequested: 7 };
    get.mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 20, summary });
    await expect(listAdminRiders({ status: "approved" })).resolves.toMatchObject({ summary });
  });

  it("sends deletionRequested=true and no status for the deletion view", async () => {
    get.mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 20 });
    await listAdminRiders({ deletionRequested: true, page: 1 });
    const query = get.mock.calls[0][1].query;
    expect(query.deletionRequested).toBe(true);
    expect(query.status).toBeUndefined();
  });

  it("never sends deletionRequested=false — absent means 'do not filter'", async () => {
    get.mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 20 });
    await listAdminRiders({ status: "under_review", deletionRequested: false });
    expect(get.mock.calls[0][1].query.deletionRequested).toBeUndefined();
  });

  it("lets a read fail loudly — a broken list must not render as an empty queue", async () => {
    get.mockRejectedValueOnce(new ApiError(500, "INTERNAL", "Something went wrong"));
    await expect(listAdminRiders({ status: "under_review" })).rejects.toThrow(ApiError);
  });
});

describe("getAdminRider", () => {
  it("does NOT ask for the bank number unless told to — a reveal is an audit row", async () => {
    get.mockResolvedValueOnce({ id: "r1" });
    await getAdminRider("r1");
    expect(get.mock.calls[0][0]).toBe("/admin/riders/r1");
    expect(get.mock.calls[0][1].query).toEqual({});
  });

  it("asks for ?reveal=bank when the admin pressed the button", async () => {
    get.mockResolvedValueOnce({ id: "r1" });
    await getAdminRider("r1", { revealBank: true });
    expect(get.mock.calls[0][1].query).toEqual({ reveal: "bank" });
  });

  it("encodes an id it does not trust into one path segment", async () => {
    get.mockResolvedValueOnce({});
    await getAdminRider("a/b");
    expect(get.mock.calls[0][0]).toBe("/admin/riders/a%2Fb");
  });
});

describe("decisions hit the route named for them", () => {
  it("approve, reinstate and the gov-registered stamp send an empty body", async () => {
    post.mockResolvedValue({});
    await approveRider("r1");
    await reinstateRider("r1");
    await markRiderGovRegistered("r1");
    expect(post.mock.calls).toEqual([
      ["/admin/riders/r1/approve", {}],
      ["/admin/riders/r1/reinstate", {}],
      ["/admin/riders/r1/gov-registered", {}],
    ]);
  });

  it("reject, suspend and deactivate carry the reason", async () => {
    post.mockResolvedValue({});
    await rejectRider("r1", "PAN photo is unreadable");
    await suspendRider("r1", "Cash overdue");
    await deactivateRider("r1", "Asked to leave");
    expect(post.mock.calls).toEqual([
      ["/admin/riders/r1/reject", { reason: "PAN photo is unreadable" }],
      ["/admin/riders/r1/suspend", { reason: "Cash overdue" }],
      ["/admin/riders/r1/deactivate", { reason: "Asked to leave" }],
    ]);
  });

  it("a document approval sends only the status; a rejection sends the reason as its note", async () => {
    patch.mockResolvedValue({});
    await approveRiderDocument("r1", "pan");
    await rejectRiderDocument("r1", "aadhaar_front", "Too blurry to read");
    expect(patch.mock.calls).toEqual([
      ["/admin/riders/r1/documents/pan", { status: "approved" }],
      ["/admin/riders/r1/documents/aadhaar_front", { status: "rejected", note: "Too blurry to read" }],
    ]);
  });

  it("the cash limit goes to its own route", async () => {
    patch.mockResolvedValue({});
    await setRiderCashLimit("r1", 2500);
    expect(patch).toHaveBeenCalledWith("/admin/riders/r1/cash-limit", { amount: 2500 });
  });

  it("hands a 409 up with its sentence — the M36 rule", async () => {
    const refusal = new ApiError(409, "CONFLICT", "A delivery is still in flight for this rider.");
    post.mockRejectedValueOnce(refusal);
    await expect(deactivateRider("r1", "x")).rejects.toBe(refusal);
    post.mockRejectedValueOnce(refusal);
    await expect(approveRider("r1")).rejects.toBe(refusal);
    patch.mockRejectedValueOnce(refusal);
    await expect(rejectRiderDocument("r1", "pan", "x")).rejects.toBe(refusal);
  });
});

describe("adjustRiderCash", () => {
  it("sends the signed amount and note, and the caller's key as the Idempotency-Key", async () => {
    put.mockResolvedValueOnce({ id: "e1", amount: -250, createdAt: "2026-09-25T10:00:00.000Z" });
    await adjustRiderCash("r1", { amount: -250, note: "deposit counted twice" }, "key-abc");
    expect(put).toHaveBeenCalledWith(
      "/admin/riders/r1/cash-adjustment",
      { amount: -250, note: "deposit counted twice" },
      { idempotencyKey: "key-abc" },
    );
  });

  it("hands a refusal up", async () => {
    const refusal = new ApiError(403, "FORBIDDEN", "That needs the finance section.");
    put.mockRejectedValueOnce(refusal);
    await expect(adjustRiderCash("r1", { amount: 1, note: "n" }, "k")).rejects.toBe(refusal);
  });
});

describe("mock mode has no riders and invents none", () => {
  beforeEach(() => {
    mockMode = true;
  });

  it("reads answer empty", async () => {
    await expect(listAdminRiders({ page: 3 })).resolves.toEqual({ items: [], total: 0, page: 3, pageSize: 20 });
    await expect(getAdminRider("r1")).resolves.toBeUndefined();
    expect(get).not.toHaveBeenCalled();
  });

  it("every write throws 501 MOCK_UNSUPPORTED and sends nothing", async () => {
    const writes: Array<() => Promise<unknown>> = [
      () => approveRider("r1"),
      () => rejectRider("r1", "x"),
      () => suspendRider("r1", "x"),
      () => reinstateRider("r1"),
      () => deactivateRider("r1", "x"),
      () => markRiderGovRegistered("r1"),
      () => approveRiderDocument("r1", "pan"),
      () => rejectRiderDocument("r1", "pan", "x"),
      () => setRiderCashLimit("r1", 1),
      () => adjustRiderCash("r1", { amount: 1, note: "n" }, "k"),
      () => fetchRiderDocumentImage("r1", "pan"),
      () => downloadGigRegistryCsv("2026-09-01", "2026-09-25"),
    ];
    for (const write of writes) {
      await expect(write()).rejects.toMatchObject({ status: 501, code: "MOCK_UNSUPPORTED" });
    }
    for (const fn of [post, patch, put, fetchMock]) expect(fn).not.toHaveBeenCalled();
  });
});

describe("fetchRiderDocumentImage", () => {
  it("fetches the bytes with the bearer token, never cached, and hands back the blob", async () => {
    fetchMock.mockResolvedValueOnce(imageResponse());
    const blob = await fetchRiderDocumentImage("r1", "aadhaar_front");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/admin/riders/r1/documents/aadhaar_front/file`);
    expect(init.headers).toEqual({ Accept: "image/*", Authorization: "Bearer tok-1" });
    expect(init.cache).toBe("no-store");
    expect(blob.type).toBe("image/webp");
    expect(await blob.text()).toBe("bytes");
    // Never through the JSON client: it would try to parse an image.
    expect(get).not.toHaveBeenCalled();
  });

  it("refreshes a token that is about to expire before sending anything", async () => {
    stale.mockReturnValue(true);
    refresh.mockResolvedValueOnce("ok");
    token.mockReturnValueOnce("tok-old").mockReturnValueOnce("tok-fresh");
    fetchMock.mockResolvedValueOnce(imageResponse());
    await fetchRiderDocumentImage("r1", "pan");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer tok-fresh");
  });

  it("retries once with a refreshed token on a 401, and only once", async () => {
    refresh.mockResolvedValueOnce("ok");
    token.mockReturnValueOnce("tok-1").mockReturnValueOnce("tok-2");
    fetchMock
      .mockResolvedValueOnce(errorResponse(401, "UNAUTHORIZED", "Invalid or expired access token"))
      .mockResolvedValueOnce(imageResponse());
    await expect(fetchRiderDocumentImage("r1", "pan")).resolves.toBeInstanceOf(Blob);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe("Bearer tok-2");
  });

  it("does not loop when the second attempt is a 401 as well", async () => {
    refresh.mockResolvedValueOnce("ok");
    token.mockReturnValueOnce("tok-1").mockReturnValueOnce("tok-2");
    fetchMock
      .mockResolvedValueOnce(errorResponse(401, "UNAUTHORIZED", "expired"))
      .mockResolvedValueOnce(errorResponse(401, "UNAUTHORIZED", "expired"));
    await expect(fetchRiderDocumentImage("r1", "pan")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps the session and says so when the refresh could not complete", async () => {
    refresh.mockResolvedValueOnce("unavailable");
    fetchMock.mockResolvedValueOnce(errorResponse(401, "UNAUTHORIZED", "expired"));
    await expect(fetchRiderDocumentImage("r1", "pan")).rejects.toMatchObject({
      status: 0,
      code: "SESSION_UNVERIFIED",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("surfaces the server's own sentence for a refusal", async () => {
    fetchMock.mockResolvedValueOnce(errorResponse(404, "NOT_FOUND", "That document has not been uploaded."));
    await expect(fetchRiderDocumentImage("r1", "pan")).rejects.toMatchObject({
      status: 404,
      message: "That document has not been uploaded.",
    });
  });

  it("refuses a 200 that is not an image, instead of drawing a broken picture", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("<html>login</html>", { status: 200, headers: { "Content-Type": "text/html" } }),
    );
    await expect(fetchRiderDocumentImage("r1", "pan")).rejects.toMatchObject({
      status: 502,
      code: "UNEXPECTED_RESPONSE",
    });
  });

  it("names the right party when the request never lands", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    classify.mockResolvedValueOnce("server-unreachable");
    await expect(fetchRiderDocumentImage("r1", "pan")).rejects.toMatchObject({
      code: "SERVER_UNREACHABLE",
      message: expect.stringContaining("us, not you"),
    });

    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    classify.mockResolvedValueOnce("offline");
    await expect(fetchRiderDocumentImage("r1", "pan")).rejects.toMatchObject({ code: "NETWORK_ERROR" });
  });
});

describe("downloadGigRegistryCsv", () => {
  it("asks for the range as query parameters and hands back the CSV blob", async () => {
    const csv = "event_type,event_date\nonboard,2026-09-03\n";
    fetchMock.mockResolvedValueOnce(
      new Response(csv, { status: 200, headers: { "Content-Type": "text/csv; charset=utf-8" } }),
    );
    const blob = await downloadGigRegistryCsv("2026-09-01", "2026-09-25");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/admin/riders/export/gig-registry?from=2026-09-01&to=2026-09-25`);
    expect(init.headers.Accept).toBe("text/csv");
    expect(init.headers.Authorization).toBe("Bearer tok-1");
    expect(await blob.text()).toBe(csv);
  });

  it("hands up a refusal — a sub-admin without the section reads the reason", async () => {
    fetchMock.mockResolvedValueOnce(errorResponse(403, "FORBIDDEN", "You need the riders section."));
    await expect(downloadGigRegistryCsv("2026-09-01", "2026-09-25")).rejects.toMatchObject({
      status: 403,
      message: "You need the riders section.",
    });
  });
});

describe("the rider settings on /admin/settings (S-6)", () => {
  const WIRE = {
    commissionPct: 10,
    "rider.supportPhone": "+911800123456",
    "rider.emergencyPhone": "",
    "rider.companyUpiId": "homekrafted@okbank",
  };

  it("reads the three flat rider.* keys out of the ordinary settings read", async () => {
    get.mockResolvedValueOnce(WIRE);
    await expect(getRiderContactSettings()).resolves.toEqual({
      supportPhone: "+911800123456",
      emergencyPhone: "",
      companyUpiId: "homekrafted@okbank",
    });
    expect(get).toHaveBeenCalledWith("/admin/settings", { signal: undefined });
  });

  it("answers undefined for a server that sends none of the keys — nothing to edit — and never blank fields", async () => {
    get.mockResolvedValueOnce({ commissionPct: 10 });
    await expect(getRiderContactSettings()).resolves.toBeUndefined();
  });

  it("throws a failed read instead of answering undefined, so a dropped connection is not read as no settings", async () => {
    get.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR", "offline"));
    await expect(getRiderContactSettings()).rejects.toMatchObject({ code: "NETWORK_ERROR" });
  });

  it("sends only the changed keys, under their wire names — a blank is sent to remove one", async () => {
    patch.mockResolvedValueOnce({ ...WIRE, "rider.companyUpiId": "" });
    const stored = await updateRiderContactSettings({ companyUpiId: "" });
    expect(patch).toHaveBeenCalledWith("/admin/settings", { "rider.companyUpiId": "" });
    expect(stored).toEqual({ supportPhone: "+911800123456", emergencyPhone: "", companyUpiId: "" });
  });

  it("hands up the server's refusal as written — the sentence says what a good number looks like", async () => {
    patch.mockRejectedValueOnce(
      new ApiError(
        400,
        "BAD_REQUEST",
        "The rider support phone must be an international number such as +911800123456 (leave it blank to remove it).",
      ),
    );
    await expect(updateRiderContactSettings({ supportPhone: "12345" })).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("international number such as +911800123456"),
    });
  });

  it("refuses to pretend it saved when the answer does not carry the settings", async () => {
    patch.mockResolvedValueOnce({ commissionPct: 10 });
    await expect(updateRiderContactSettings({ supportPhone: "+911800123456" })).rejects.toMatchObject({
      code: "UNEXPECTED_RESPONSE",
    });
  });

  it("mock mode: a read answers undefined and a write throws 501 — a change that changed nothing is not a success", async () => {
    mockMode = true;
    await expect(getRiderContactSettings()).resolves.toBeUndefined();
    await expect(updateRiderContactSettings({ supportPhone: "+911800123456" })).rejects.toMatchObject({
      status: 501,
      code: "MOCK_UNSUPPORTED",
    });
    expect(get).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });
});
