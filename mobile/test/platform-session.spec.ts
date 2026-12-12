import * as SecureStore from "expo-secure-store";

import {
  __resetSessionForTests,
  clearSession,
  getAccessToken,
  getRefreshToken,
  getSessionUser,
  hydrateSession,
  isAccessTokenStale,
  sessionSettled,
  setPersistErrorHandler,
  setSession,
  syncFromStorage,
  updateTokens,
  withRefreshLock,
  type StoredSession,
} from "@/platform/session";

const user = {
  id: "u1",
  name: "Ananya",
  role: "consumer" as const,
  referralCode: "ANANYA250",
  createdAt: "2026-01-01T00:00:00.000Z",
};

const session: StoredSession = { accessToken: "a1", refreshToken: "r1", user };

function jwtExpiringIn(seconds: number): string {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds }))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `header.${payload}.signature`;
}

beforeEach(() => {
  (SecureStore as unknown as { __store: Map<string, string> }).__store.clear();
  __resetSessionForTests();
  setPersistErrorHandler(() => {});
});

test("a session survives a cold start", async () => {
  setSession(session);
  await sessionSettled();

  __resetSessionForTests();
  expect(getAccessToken()).toBeNull();

  await hydrateSession();
  expect(getAccessToken()).toBe("a1");
  expect(getRefreshToken()).toBe("r1");
  expect(getSessionUser()?.name).toBe("Ananya");
});

test("tokens go to the keychain under three keys, never one blob", async () => {
  setSession(session);
  await sessionSettled();
  const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;
  expect([...store.keys()].sort()).toEqual(["hk_access_v1", "hk_refresh_v1", "hk_user_v1"]);
  // SecureStore warns above 2048 bytes on Android — the reason for the split.
  for (const value of store.values()) expect(value.length).toBeLessThan(2048);
});

test("half a token pair reads as no session at all", async () => {
  const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;
  store.set("hk_access_v1", "a1");
  store.set("hk_user_v1", JSON.stringify(user));
  expect(await hydrateSession()).toBeNull();
  expect(getAccessToken()).toBeNull();
});

test("a rotation keeps the user snapshot", async () => {
  setSession(session);
  updateTokens("a2", "r2");
  await sessionSettled();
  expect(getAccessToken()).toBe("a2");
  expect(getSessionUser()?.id).toBe("u1");
});

test("clearing empties the keychain", async () => {
  setSession(session);
  clearSession();
  await sessionSettled();
  expect((SecureStore as unknown as { __store: Map<string, string> }).__store.size).toBe(0);
  expect(getAccessToken()).toBeNull();
});

test("a failed keychain write is surfaced, not swallowed", async () => {
  const seen: unknown[] = [];
  setPersistErrorHandler((err) => seen.push(err));
  jest
    .spyOn(SecureStore, "setItemAsync")
    .mockRejectedValueOnce(new Error("keychain locked"));
  setSession(session);
  await sessionSettled();
  expect(seen).toHaveLength(1);
  jest.restoreAllMocks();
});

test("expiry is read without atob", () => {
  // The shim decodes base64url by hand; a missing engine global here
  // would be an import-time crash with no screen to catch it.
  expect(isAccessTokenStale(jwtExpiringIn(600))).toBe(false);
  expect(isAccessTokenStale(jwtExpiringIn(10))).toBe(true);
  expect(isAccessTokenStale("not-a-jwt")).toBe(true);
});

test("the shared refresh's two cross-tab hooks are passthroughs: one process, memory is the store", async () => {
  // `http.ts`'s refresh is identical in both packages and calls these two.
  // On the web they re-read localStorage and hold a Web Lock; here nothing
  // else can rotate the token, so they must answer memory and run the work.
  setSession(session);
  expect(syncFromStorage()).toEqual(session);

  clearSession();
  expect(syncFromStorage()).toBeNull();

  await expect(withRefreshLock(async () => "ran")).resolves.toBe("ran");
});
