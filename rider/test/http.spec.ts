/**
 * `src/api/http.ts` — single-flight refresh, and network failure is not
 * a sign-out (CLAUDE.md, 2026-09-06: only a 401 with a FAILED refresh may
 * clear the session). `@/platform/session` and `@/platform/navigation`
 * are mocked so this exercises `http.ts`'s own logic in isolation, the
 * same shape `mobile/test/*.spec.ts` mocks its platform dependencies.
 */

const mockGetAccessToken = jest.fn<string | null, []>();
const mockGetRefreshToken = jest.fn<string | null, []>();
const mockUpdateTokens = jest.fn();
const mockClearSession = jest.fn();

jest.mock("@/platform/session", () => ({
  getAccessToken: () => mockGetAccessToken(),
  getRefreshToken: () => mockGetRefreshToken(),
  updateTokens: (...args: unknown[]) => mockUpdateTokens(...args),
  clearSession: () => mockClearSession(),
}));

const mockRedirect = jest.fn();
const mockCurrentPath = jest.fn<string | null, []>(() => "/somewhere");

jest.mock("@/platform/navigation", () => ({
  redirect: (path: string) => mockRedirect(path),
  currentPath: () => mockCurrentPath(),
}));

jest.mock("@/platform/reachability", () => ({
  classify: jest.fn(async () => "offline"),
}));

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (key: string) => headers[key] ?? null },
    text: async () => JSON.stringify(body),
    // `doRefresh` in http.ts calls `res.json()` specifically (everywhere
    // else in the file reads `.text()` then `JSON.parse()`) — a mock
    // missing this method makes `doRefresh` throw, get swallowed by its
    // own `catch { return false }`, and silently look like "refresh
    // failed" instead of "the test fixture was incomplete". Found by a
    // failing concurrent-refresh test whose retry never logged a call.
    json: async () => body,
  } as Response;
}

beforeEach(() => {
  jest.resetModules();
  mockGetAccessToken.mockReset().mockReturnValue("access-1");
  mockGetRefreshToken.mockReset().mockReturnValue("refresh-1");
  mockUpdateTokens.mockReset();
  mockClearSession.mockReset();
  mockRedirect.mockReset();
  mockCurrentPath.mockReset().mockReturnValue("/somewhere");
  global.fetch = jest.fn();
});

test("a 401 triggers exactly one /auth/refresh for two concurrent requests", async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- reset the module's singleton refreshPromise per test (jest.resetModules() in beforeEach)
  const { http } = require("@/api/http");
  const fetchMock = global.fetch as jest.Mock;

  let refreshCalls = 0;
  fetchMock.mockImplementation(async (url: string) => {
    if (url.includes("/auth/refresh")) {
      refreshCalls += 1;
      return jsonResponse(200, { accessToken: "access-2", refreshToken: "refresh-2" });
    }
    // First call on each endpoint answers 401; the retry (after refresh) succeeds.
    const calls = fetchMock.mock.calls.filter((c: unknown[]) => c[0] === url).length;
    return calls <= 1 ? jsonResponse(401, { error: { message: "expired" } }) : jsonResponse(200, { ok: true });
  });

  const [a, b] = await Promise.all([http.get("/rider/me"), http.get("/rider/zones")]);

  expect(a).toEqual({ ok: true });
  expect(b).toEqual({ ok: true });
  expect(refreshCalls).toBe(1);
  expect(mockUpdateTokens).toHaveBeenCalledWith("access-2", "refresh-2");
  expect(mockClearSession).not.toHaveBeenCalled();
});

test("a failed refresh clears the session and redirects to /login", async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- reset the module's singleton refreshPromise per test (jest.resetModules() in beforeEach)
  const { http } = require("@/api/http");
  const fetchMock = global.fetch as jest.Mock;

  fetchMock.mockImplementation(async (url: string) => {
    if (url.includes("/auth/refresh")) return jsonResponse(401, { error: { message: "revoked" } });
    return jsonResponse(401, { error: { message: "expired" } });
  });

  await expect(http.get("/rider/me")).rejects.toThrow();

  expect(mockClearSession).toHaveBeenCalledTimes(1);
  expect(mockRedirect).toHaveBeenCalledWith("/login");
});

test("a rejected fetch (no response at all) is never a sign-out — status 0, session untouched", async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- see above
  const { http, ApiError } = require("@/api/http");
  const fetchMock = global.fetch as jest.Mock;
  fetchMock.mockImplementation(async () => {
    throw new TypeError("Network request failed");
  });

  await expect(http.get("/rider/me")).rejects.toMatchObject({ status: 0 });
  expect(mockClearSession).not.toHaveBeenCalled();
  expect(mockRedirect).not.toHaveBeenCalled();
  // Sanity: it really is the exported error class, not a generic Error.
  await expect(http.get("/rider/me")).rejects.toBeInstanceOf(ApiError);
});

test("a 500 is never a sign-out", async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- reset the module's singleton refreshPromise per test (jest.resetModules() in beforeEach)
  const { http } = require("@/api/http");
  const fetchMock = global.fetch as jest.Mock;
  fetchMock.mockImplementation(async () => jsonResponse(500, { error: { message: "boom" } }));

  await expect(http.get("/rider/me")).rejects.toMatchObject({ status: 500 });
  expect(mockClearSession).not.toHaveBeenCalled();
});

test("a 429 with Retry-After reports the wait, and is not retried automatically", async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- reset the module's singleton refreshPromise per test (jest.resetModules() in beforeEach)
  const { http } = require("@/api/http");
  const fetchMock = global.fetch as jest.Mock;
  fetchMock.mockImplementation(async () => jsonResponse(429, {}, { "Retry-After": "30" }));

  await expect(http.get("/rider/me")).rejects.toMatchObject({
    status: 429,
    message: expect.stringContaining("30 seconds"),
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("a refresh that cannot reach the server keeps the session", async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module singleton per test
  const { http } = require("@/api/http");
  global.fetch = jest.fn(async (url: string) => {
    if (url.includes("/auth/refresh")) throw new TypeError("Network request failed");
    return jsonResponse(401, { error: { message: "expired" } });
  }) as unknown as typeof fetch;

  await expect(http.get("/rider/me")).rejects.toMatchObject({ code: "SESSION_UNVERIFIED" });
  expect(mockClearSession).not.toHaveBeenCalled();
});

test("a 5xx from refresh keeps the session", async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module singleton per test
  const { http } = require("@/api/http");
  global.fetch = jest.fn(async (url: string) => {
    if (url.includes("/auth/refresh")) return jsonResponse(503, {});
    return jsonResponse(401, { error: { message: "expired" } });
  }) as unknown as typeof fetch;

  await expect(http.get("/rider/me")).rejects.toMatchObject({ code: "SESSION_UNVERIFIED" });
  expect(mockClearSession).not.toHaveBeenCalled();
});
