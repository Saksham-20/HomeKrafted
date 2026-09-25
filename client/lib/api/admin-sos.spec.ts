/**
 * `lib/api/admin-sos.ts` — the SOS queue calls. Pinned: the path each
 * action takes, that the resolve note rides in the body, that a refusal
 * ("somebody already resolved this") is rethrown with its sentence, and
 * that mock mode answers an empty queue with zero counts and refuses both
 * writes rather than pretending an alert was handled.
 */

let mockMode = false;

jest.mock("./http", () => {
  const actual = jest.requireActual("./http");
  return {
    ...actual,
    isMockMode: () => mockMode,
    http: { get: jest.fn(), post: jest.fn() },
  };
});

import { ApiError, http } from "./http";
import { acknowledgeAdminSos, listAdminSos, resolveAdminSos } from "./admin-sos";

const get = http.get as jest.Mock;
const post = http.post as jest.Mock;

beforeEach(() => {
  mockMode = false;
  get.mockReset();
  post.mockReset();
});

describe("listAdminSos", () => {
  it("sends the status filter and page", async () => {
    get.mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 25, summary: { open: 0, acknowledged: 0, resolved: 0 } });
    await listAdminSos({ status: "acknowledged", page: 2, pageSize: 25 });
    expect(get).toHaveBeenCalledWith("/admin/sos", {
      query: { status: "acknowledged", page: 2, pageSize: 25 },
      signal: undefined,
    });
  });

  it("passes an abort signal through, so a filter change cancels the last poll", async () => {
    const controller = new AbortController();
    get.mockResolvedValueOnce({});
    await listAdminSos({ status: "open", signal: controller.signal });
    expect(get.mock.calls[0][1].signal).toBe(controller.signal);
  });

  it("lets a failed read reject — a queue that cannot load must not read 'No open alerts'", async () => {
    get.mockRejectedValueOnce(new ApiError(503, "UNAVAILABLE", "Try again"));
    await expect(listAdminSos({ status: "open" })).rejects.toThrow(ApiError);
  });
});

describe("the two writes", () => {
  it("acknowledge posts to its own route with an empty body", async () => {
    post.mockResolvedValueOnce({ id: "s1", status: "acknowledged" });
    await acknowledgeAdminSos("s1");
    expect(post).toHaveBeenCalledWith("/admin/sos/s1/acknowledge", {});
  });

  it("resolve posts the note", async () => {
    post.mockResolvedValueOnce({ id: "s1", status: "resolved" });
    await resolveAdminSos("s1", "Rider is safe; bike towed.");
    expect(post).toHaveBeenCalledWith("/admin/sos/s1/resolve", { note: "Rider is safe; bike towed." });
  });

  it("rethrows a 409 with the server's sentence (M36)", async () => {
    const refusal = new ApiError(409, "CONFLICT", "This alert was already resolved.");
    post.mockRejectedValueOnce(refusal);
    await expect(resolveAdminSos("s1", "x")).rejects.toBe(refusal);
    post.mockRejectedValueOnce(refusal);
    await expect(acknowledgeAdminSos("s1")).rejects.toBe(refusal);
  });
});

describe("mock mode", () => {
  beforeEach(() => {
    mockMode = true;
  });

  it("answers an empty queue with zero counts and calls nothing", async () => {
    await expect(listAdminSos({ status: "open" })).resolves.toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 25,
      summary: { open: 0, acknowledged: 0, resolved: 0 },
    });
    expect(get).not.toHaveBeenCalled();
  });

  it("refuses both writes with 501 rather than pretend an alert was handled", async () => {
    await expect(acknowledgeAdminSos("s1")).rejects.toMatchObject({ status: 501, code: "MOCK_UNSUPPORTED" });
    await expect(resolveAdminSos("s1", "n")).rejects.toMatchObject({ status: 501, code: "MOCK_UNSUPPORTED" });
    expect(post).not.toHaveBeenCalled();
  });
});
