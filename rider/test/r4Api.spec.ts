/**
 * The R4 API modules against a `fetch` mock: which method, which path,
 * which body — and the three-way answer every one of them owes its caller:
 *
 *   1. it worked                          → the parsed body
 *   2. the server refused, with a reason  → an `ApiError` carrying that
 *                                           sentence VERBATIM (a 409 naming
 *                                           the cash owed is the only
 *                                           explanation anybody gets)
 *   3. nothing answered at all            → an `ApiError` with status 0,
 *                                           never a sign-out, never a
 *                                           silent `undefined`
 *
 * The real `http` client is used (only its platform seams are stubbed), so
 * a regression in how these modules call it — a wrong verb, a body sent on
 * a GET — fails here.
 */
import { API_BASE_URL } from "@/platform/env";
import { ApiError } from "@/api/http";
import { getRiderLegal, parseRiderLegal } from "@/api/legal";
import { sendSos } from "@/api/sos";
import { EMERGENCY_NUMBER, triggerSos } from "@/sos/triggerSos";
import { addTicketMessage, createTicket, getTicket, listTickets } from "@/api/support";
import { cancelDeletion, cleanDeletionReason, getMyExport, requestDeletion } from "@/api/dataRights";
import { makeLegal, makeTicket } from "./fixtures";

jest.mock("@/platform/session", () => ({
  getAccessToken: () => "access-1",
  getRefreshToken: () => "refresh-1",
  updateTokens: jest.fn(),
  clearSession: jest.fn(),
}));
jest.mock("@/platform/navigation", () => ({ redirect: jest.fn(), currentPath: () => "/somewhere" }));
jest.mock("@/platform/reachability", () => ({ classify: jest.fn(async () => "offline") }));

function reply(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (key: string) => headers[key] ?? null },
    text: async () => JSON.stringify(body),
    json: async () => body,
  } as Response;
}

let fetchMock: jest.Mock;

beforeEach(() => {
  fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
});

function lastCall(): { url: string; method: string; body: unknown; headers: Record<string, string> } {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as [string, RequestInit];
  return {
    url,
    method: String(init.method),
    body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
    headers: init.headers as Record<string, string>,
  };
}

describe("GET /rider/legal", () => {
  test("is a bodiless GET to /rider/legal with the bearer token, and answers the parsed document set", async () => {
    fetchMock.mockResolvedValue(reply(200, makeLegal()));
    await expect(getRiderLegal()).resolves.toEqual(makeLegal());
    const call = lastCall();
    expect(call.url).toBe(`${API_BASE_URL}/rider/legal`);
    expect(call.method).toBe("GET");
    expect(call.body).toBeUndefined();
    expect(call.headers.Authorization).toBe("Bearer access-1");
  });

  test("a null supportPhone stays null (it hides the call button) and a missing emergencyPhone falls back to 112", () => {
    const parsed = parseRiderLegal({ ...makeLegal(), supportPhone: null, emergencyPhone: undefined });
    expect(parsed.supportPhone).toBeNull();
    expect(parsed.emergencyPhone).toBe("112");
  });

  test.each([
    ["no agreement version", { ...makeLegal(), agreementVersion: "" }],
    ["no privacy version", { ...makeLegal(), privacyVersion: undefined }],
    ["no agreement url", { ...makeLegal(), agreementUrl: "" }],
    ["a body that is not the document set at all", { html: "<p>502</p>" }],
  ])("%s is refused as unreadable, never turned into a consent for an undefined version", async (_name, body) => {
    fetchMock.mockResolvedValue(reply(200, body));
    await expect(getRiderLegal()).rejects.toMatchObject({ code: "BAD_RESPONSE" });
  });

  test("a refusal keeps the server's sentence; an unreachable server is status 0 — the two are different answers", async () => {
    fetchMock.mockResolvedValueOnce(reply(403, { error: { code: "FORBIDDEN", message: "Only riders can read this." } }));
    await expect(getRiderLegal()).rejects.toMatchObject({ status: 403, message: "Only riders can read this." });

    fetchMock.mockRejectedValueOnce(new TypeError("Network request failed"));
    const failure = await getRiderLegal().catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status: 0, code: "NETWORK_ERROR" });
  });
});

describe("POST /rider/sos", () => {
  test("sends exactly the fields it was given — no coordinates when there is no fix, never 0,0", async () => {
    fetchMock.mockResolvedValue(
      reply(201, {
        id: "sos1",
        status: "open",
        createdAt: "2026-09-25T09:00:00.000Z",
        emergencyContactPhone: "112",
        supportPhone: null,
        duplicate: false,
      }),
    );
    await sendSos({ jobId: "job1" });
    expect(lastCall().url).toBe(`${API_BASE_URL}/rider/sos`);
    expect(lastCall().method).toBe("POST");
    expect(lastCall().body).toEqual({ jobId: "job1" });

    await sendSos({ lat: 30.74, lng: 76.79, jobId: "job1" });
    expect(lastCall().body).toEqual({ lat: 30.74, lng: 76.79, jobId: "job1" });
  });

  test("a duplicate answer comes back as it was sent, so the screen can say 'already sent'", async () => {
    const body = {
      id: "sos1",
      status: "open",
      createdAt: "2026-09-25T09:00:00.000Z",
      emergencyContactPhone: "112",
      supportPhone: "+91 98765 43210",
      duplicate: true,
    };
    fetchMock.mockResolvedValue(reply(201, body));
    await expect(sendSos({})).resolves.toEqual(body);
  });

  test("a throttled or failed send rejects (never resolves empty) so the screen can say it was NOT sent", async () => {
    fetchMock.mockResolvedValueOnce(reply(429, {}, { "Retry-After": "30" }));
    await expect(sendSos({})).rejects.toMatchObject({ status: 429 });
    fetchMock.mockResolvedValueOnce(reply(500, { error: { message: "boom" } }));
    await expect(sendSos({})).rejects.toMatchObject({ status: 500 });
    fetchMock.mockRejectedValueOnce(new TypeError("Network request failed"));
    await expect(sendSos({})).rejects.toMatchObject({ status: 0 });
  });
});

describe("POST /rider/sos on a connection that stalls", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  /** Records whether a promise has settled, so a hang shows up as `done: false` instead of hanging the spec. */
  function watch<T>(promise: Promise<T>): { done: boolean; value?: T; error?: unknown } {
    const state: { done: boolean; value?: T; error?: unknown } = { done: false };
    promise.then(
      (value) => {
        state.done = true;
        state.value = value;
      },
      (error) => {
        state.done = true;
        state.error = error;
      },
    );
    return state;
  }

  // React Native's `fetch` has no timeout of its own: a stalled connection leaves the promise pending
  // for as long as the OS keeps the socket, and triggerSos only dials 112 when its send REJECTS.
  const neverAnswers = () => new Promise<Response>(() => undefined);

  test("a send nobody answers is a failure after 10 seconds — aborted, and an ApiError the screen can say", async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementation(neverAnswers);
    const state = watch(sendSos({ jobId: "job1" }));

    await jest.advanceTimersByTimeAsync(9_999);
    expect(state.done).toBe(false);

    await jest.advanceTimersByTimeAsync(1);
    expect(state.done).toBe(true);
    expect(state.error).toBeInstanceOf(ApiError);
    expect(state.error).toMatchObject({ status: 0, code: "TIMEOUT" });
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.signal?.aborted).toBe(true);
  });

  test("a send nobody answers still dials 112 — 10 seconds after the press, not never", async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementation(neverAnswers);
    const dial = jest.fn();
    const state = watch(triggerSos({ jobId: "job1" }, { send: sendSos, dial }));

    await jest.advanceTimersByTimeAsync(9_999);
    expect(dial).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);
    expect(dial).toHaveBeenCalledTimes(1);
    expect(dial).toHaveBeenCalledWith(EMERGENCY_NUMBER);
    expect(state.value).toMatchObject({ sent: false, dialed: true });
  });

  test("a send that is answered in time leaves no timer running behind it", async () => {
    jest.useFakeTimers();
    fetchMock.mockResolvedValue(
      reply(201, {
        id: "sos1",
        status: "open",
        createdAt: "2026-09-25T09:00:00.000Z",
        emergencyContactPhone: "112",
        supportPhone: null,
        duplicate: false,
      }),
    );
    await expect(sendSos({})).resolves.toMatchObject({ id: "sos1" });
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe("support tickets", () => {
  test("list and detail are bodiless GETs on the owner-scoped routes, and the id is URL-encoded", async () => {
    fetchMock.mockResolvedValue(reply(200, [makeTicket()]));
    await expect(listTickets()).resolves.toEqual([makeTicket()]);
    expect(lastCall()).toMatchObject({ url: `${API_BASE_URL}/support/tickets`, method: "GET" });

    fetchMock.mockResolvedValue(reply(200, makeTicket()));
    await getTicket("a b/c");
    expect(lastCall().url).toBe(`${API_BASE_URL}/support/tickets/a%20b%2Fc`);
    expect(lastCall().method).toBe("GET");
  });

  test("creating a ticket posts subject, chat channel, category and message — the body the server DTO validates", async () => {
    fetchMock.mockResolvedValue(reply(201, makeTicket()));
    await createTicket({
      subject: "Cash or a deposit: my deposit is missing",
      channel: "chat",
      category: "cash_deposit",
      message: "my deposit is missing",
    });
    expect(lastCall().url).toBe(`${API_BASE_URL}/support/tickets`);
    expect(lastCall().method).toBe("POST");
    expect(lastCall().body).toEqual({
      subject: "Cash or a deposit: my deposit is missing",
      channel: "chat",
      category: "cash_deposit",
      message: "my deposit is missing",
    });
  });

  test("a reply posts only {body} to the ticket's messages route", async () => {
    fetchMock.mockResolvedValue(reply(201, makeTicket()));
    await addTicketMessage("t1", "thank you");
    expect(lastCall().url).toBe(`${API_BASE_URL}/support/tickets/t1/messages`);
    expect(lastCall().method).toBe("POST");
    expect(lastCall().body).toEqual({ body: "thank you" });
  });

  test("a refused ticket rejects with the server's sentence — a ticket that 'sent' and did not is a reply never coming", async () => {
    fetchMock.mockResolvedValue(reply(400, { error: { code: "BAD_REQUEST", message: "category must be one of the listed values" } }));
    await expect(
      createTicket({ subject: "s", channel: "chat", category: "other", message: "m" }),
    ).rejects.toMatchObject({ status: 400, message: "category must be one of the listed values" });
  });
});

describe("your data", () => {
  test("the export is a bodiless GET on /rider/me/export and answers the JSON untouched", async () => {
    const data = { generatedAt: "2026-09-25T09:00:00.000Z", profile: { fullName: "Ravi" }, jobs: [] };
    fetchMock.mockResolvedValue(reply(200, data));
    await expect(getMyExport()).resolves.toEqual(data);
    expect(lastCall()).toMatchObject({ url: `${API_BASE_URL}/rider/me/export`, method: "GET", body: undefined });
  });

  test("a throttled export is a 429, not a retry", async () => {
    fetchMock.mockResolvedValue(reply(429, {}));
    await expect(getMyExport()).rejects.toMatchObject({ status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("a deletion request posts to /rider/me/deletion-request with a trimmed reason, or an empty body when there is none", async () => {
    fetchMock.mockResolvedValue(reply(200, { requestedAt: "2026-09-25T09:00:00.000Z", alreadyRequested: false }));
    await requestDeletion("  moving city  ");
    expect(lastCall().url).toBe(`${API_BASE_URL}/rider/me/deletion-request`);
    expect(lastCall().method).toBe("POST");
    expect(lastCall().body).toEqual({ reason: "moving city" });

    await requestDeletion("   ");
    expect(lastCall().body).toEqual({});
    await requestDeletion();
    expect(lastCall().body).toEqual({});
  });

  test("a reason is capped at the server's 500 characters, not refused for length", () => {
    expect(cleanDeletionReason("x".repeat(600))).toHaveLength(500);
  });

  test("the server's 409 — cash owed, a job in flight — reaches the caller as its own sentence, verbatim", async () => {
    const sentence = "You still owe ₹450 in cash. Deposit it (or have it deducted from a payout) before closing your account.";
    fetchMock.mockResolvedValue(reply(409, { error: { code: "CONFLICT", message: sentence } }));
    await expect(requestDeletion("leaving")).rejects.toMatchObject({ status: 409, message: sentence });
  });

  test("cancelling posts to /rider/me/deletion-request/cancel; a 409 (nothing to cancel) keeps its sentence", async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { cancelled: true }));
    await expect(cancelDeletion()).resolves.toEqual({ cancelled: true });
    expect(lastCall().url).toBe(`${API_BASE_URL}/rider/me/deletion-request/cancel`);
    expect(lastCall().method).toBe("POST");

    fetchMock.mockResolvedValueOnce(reply(409, { error: { message: "There is no open deletion request to cancel." } }));
    await expect(cancelDeletion()).rejects.toMatchObject({ status: 409, message: "There is no open deletion request to cancel." });
  });

  test("an unreachable server is status 0 on every one of them", async () => {
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));
    await expect(getMyExport()).rejects.toMatchObject({ status: 0 });
    await expect(requestDeletion("x")).rejects.toMatchObject({ status: 0 });
    await expect(cancelDeletion()).rejects.toMatchObject({ status: 0 });
  });
});
