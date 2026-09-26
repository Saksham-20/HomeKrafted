/**
 * Signing out hands this phone's push token back to the server FIRST (`src/push/signOut.ts`,
 * called by `AuthContext.signOut`, R6a).
 *
 * The order is the whole point: the unregister request needs the rider's bearer token, and
 * `logoutSession` clears the session. So the mocked `unregisterDevice` reads `getAccessToken()`
 * INSIDE the call — a signOut that clears first would see `null` there and this file fails. It
 * runs the real `AuthProvider`, the real `logoutSession`, the real session module and the real
 * record store; only the two HTTP calls are recorded.
 *
 * Also: any failure is ignored (sign-out must still finish), a hung request is abandoned after
 * `SIGN_OUT_UNREGISTER_MS` (3 000 ms — checked at 2 999 and at 3 000 with fake timers) and
 * aborted, the local record is cleared whatever the request does (so the next rider on this
 * phone registers straight away), and nothing is sent when there is nothing to send.
 */
import React, { act } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { unregisterDevice } from "@/api/device";
import { http } from "@/api/http";
import { AuthProvider, useAuth, type AuthValue } from "@/auth/AuthContext";
import { clearSession, getAccessToken, getSession, sessionSettled, setSession } from "@/platform/session";
import { REGISTRATION_KEY, readRegistration, writeRegistration } from "@/push/record";
import { SIGN_OUT_UNREGISTER_MS, unregisterThisDevice } from "@/push/signOut";
import { renderScreen } from "./render";

jest.mock("@/api/device", () => ({ unregisterDevice: jest.fn() }));
jest.mock("@/api/http", () => ({ http: { post: jest.fn() } }));

const unregister = unregisterDevice as jest.Mock;
const post = http.post as jest.Mock;

const TOKEN = "fcm-token-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA-a1b2c3";
const USER = { id: "u-rider-1", name: "Asha", role: "rider" as const, createdAt: "2026-09-01T00:00:00.000Z" };

/** Everything the sign-out did, in order, with what the session looked like at that moment. */
let calls: string[];

async function signedInWithARegisteredPhone(): Promise<void> {
  setSession({ accessToken: "access-1", refreshToken: "refresh-1", user: USER });
  await sessionSettled();
  await writeRegistration({ token: TOKEN, at: 1_790_000_000_000, userId: USER.id });
}

async function mountAuth(): Promise<{ current: () => AuthValue }> {
  let latest!: AuthValue;
  function Probe() {
    latest = useAuth();
    return null;
  }
  await renderScreen(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  return { current: () => latest };
}

beforeEach(async () => {
  jest.clearAllMocks();
  calls = [];
  await AsyncStorage.clear();
  unregister.mockImplementation(async () => {
    calls.push(`unregister (bearer ${getAccessToken() ?? "GONE"})`);
    return { removed: true };
  });
  post.mockImplementation(async (path: string, body: { refreshToken?: string }) => {
    calls.push(`${path} (refresh ${body.refreshToken})`);
  });
});

describe("AuthContext.signOut", () => {
  test("hands the token back BEFORE the session is cleared, then logs out — in that order", async () => {
    await signedInWithARegisteredPhone();
    const auth = await mountAuth();

    await act(async () => {
      await auth.current().signOut();
    });

    expect(calls).toEqual(["unregister (bearer access-1)", "/auth/logout (refresh refresh-1)"]);
    expect(unregister).toHaveBeenCalledWith(TOKEN, { signal: expect.any(AbortSignal) });
    expect(getSession()).toBeNull();
    expect(auth.current().isSignedIn).toBe(false);
  });

  test("the local record is gone afterwards, so the next rider on this phone registers at once", async () => {
    await signedInWithARegisteredPhone();
    const auth = await mountAuth();
    await act(async () => {
      await auth.current().signOut();
    });
    await expect(readRegistration()).resolves.toBeNull();
    await expect(AsyncStorage.getItem(REGISTRATION_KEY)).resolves.toBeNull();
  });

  test("a refused unregister does not stop the sign-out, and the record still goes", async () => {
    await signedInWithARegisteredPhone();
    unregister.mockRejectedValue(Object.assign(new Error("Request failed (500)"), { status: 500 }));
    const auth = await mountAuth();

    await act(async () => {
      await auth.current().signOut();
    });

    expect(getSession()).toBeNull();
    expect(post).toHaveBeenCalledWith("/auth/logout", { refreshToken: "refresh-1" }, { auth: false });
    await expect(readRegistration()).resolves.toBeNull();
  });

  test("a phone that never registered sends nothing, and still signs out", async () => {
    setSession({ accessToken: "access-1", refreshToken: "refresh-1", user: USER });
    await sessionSettled();
    const auth = await mountAuth();

    await act(async () => {
      await auth.current().signOut();
    });

    expect(unregister).not.toHaveBeenCalled();
    expect(calls).toEqual(["/auth/logout (refresh refresh-1)"]);
    expect(getSession()).toBeNull();
  });
});

describe("unregisterThisDevice", () => {
  afterEach(() => jest.useRealTimers());

  test("with no session left there is nothing to authenticate a request with, so none is made — but the record is still cleared", async () => {
    clearSession();
    await sessionSettled();
    await writeRegistration({ token: TOKEN, at: 1, userId: USER.id });
    expect(getAccessToken()).toBeNull();

    await unregisterThisDevice();

    expect(unregister).not.toHaveBeenCalled();
    await expect(readRegistration()).resolves.toBeNull();
  });

  test("a hung request is abandoned after 3 000 ms and aborted — not a millisecond earlier", async () => {
    jest.useFakeTimers();
    await signedInWithARegisteredPhone();
    let signal: AbortSignal | undefined;
    unregister.mockImplementation((_token: string, options?: { signal?: AbortSignal }) => {
      signal = options?.signal;
      return new Promise(() => undefined); // never answers
    });

    let settled = false;
    const done = unregisterThisDevice().then(() => {
      settled = true;
    });

    // Let the record be read and the request be issued (all microtasks; no timer has run).
    await jest.advanceTimersByTimeAsync(0);
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(SIGN_OUT_UNREGISTER_MS).toBe(3000);

    await jest.advanceTimersByTimeAsync(2999);
    expect(settled).toBe(false);
    expect(signal?.aborted).toBe(false);

    await jest.advanceTimersByTimeAsync(1);
    await done;
    expect(settled).toBe(true);
    expect(signal?.aborted).toBe(true);
  });

  test("an unregister that rejects after the sign-out gave up causes no unhandled rejection", async () => {
    jest.useFakeTimers();
    await signedInWithARegisteredPhone();
    let rejectLate!: (err: Error) => void;
    unregister.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectLate = reject;
        }),
    );

    const done = unregisterThisDevice();
    await jest.advanceTimersByTimeAsync(3000);
    await done;

    const unhandled: unknown[] = [];
    const listener = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", listener);
    rejectLate(new Error("aborted"));
    await jest.advanceTimersByTimeAsync(10);
    process.off("unhandledRejection", listener);
    expect(unhandled).toEqual([]);
  });
});
