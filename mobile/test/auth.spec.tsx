/**
 * A2's three non-negotiables, and the two session rules under them.
 *
 * Each of these has a documented incident behind it, and none of them is
 * visible from reading the happy path — which is how all three shipped
 * broken on the web at once.
 */

import renderer, { type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";
import * as SecureStore from "expo-secure-store";

import { ApiError } from "@/platform/http";
import { classifyContinueError } from "@/auth/continue-error";
import { AuthProvider, useAuth, type AuthValue } from "@/auth/AuthContext";
import { __resetSessionForTests, getAccessToken, setPersistErrorHandler } from "@/platform/session";

jest.mock("@shared/api/auth", () => ({
  logoutSession: jest.fn(async () => undefined),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const authApi = require("@shared/api/auth") as { logoutSession: jest.Mock };

describe("POST /auth/continue is told apart by status, never by message", () => {
  test("409 is an approved HomeKrafter with no password, and routes to the code door", () => {
    // The single most load-bearing branch in sign-in. Made "consistent"
    // as a 401, every real kitchen gets "Incorrect email or password" for
    // a password that never existed.
    const outcome = classifyContinueError(new ApiError(409, "CONFLICT", "already exists"));
    expect(outcome.kind).toBe("no-password");
    expect(outcome.message).toMatch(/one-time code/i);
  });

  test("400 with the NAME_REQUIRED prefix is not a failure", () => {
    // Matched on the prefix because the envelope derives `code` from the
    // HTTP status alone, so every 400 arrives as BAD_REQUEST.
    const outcome = classifyContinueError(
      new ApiError(400, "BAD_REQUEST", "NAME_REQUIRED: we need a name"),
    );
    expect(outcome.kind).toBe("name-required");
  });

  test("a plain 400 is not mistaken for the name case", () => {
    expect(classifyContinueError(new ApiError(400, "BAD_REQUEST", "bad phone")).kind).toBe("other");
  });

  test("401 is a wrong password, and still offers the code", () => {
    const outcome = classifyContinueError(new ApiError(401, "UNAUTHORIZED", "nope"));
    expect(outcome.kind).toBe("wrong-password");
    expect(outcome.message).toMatch(/code/i);
  });

  test("anything else is surfaced verbatim", () => {
    // The server writes sentences meant to be read; paraphrasing one in a
    // client is how a refusal stops saying what to change.
    const outcome = classifyContinueError(new ApiError(422, "X", "That pincode isn't serviceable."));
    expect(outcome).toEqual({ kind: "other", message: "That pincode isn't serviceable." });
  });
});

function harness() {
  let value!: AuthValue;
  function Probe() {
    value = useAuth();
    return <RNText>{value.isSignedIn ? "in" : "out"}</RNText>;
  }
  let tree!: ReactTestRenderer;
  renderer.act(() => {
    tree = renderer.create(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
  });
  return { get: () => value, tree };
}

const session = {
  accessToken: "a1",
  refreshToken: "r1",
  user: {
    id: "u1",
    name: "Ananya",
    role: "consumer" as const,
    referralCode: "ANANYA250",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
};

describe("the session rules", () => {
  beforeEach(() => {
    (SecureStore as unknown as { __store: Map<string, string> }).__store.clear();
    __resetSessionForTests();
    setPersistErrorHandler(() => {});
    authApi.logoutSession.mockClear();
    authApi.logoutSession.mockResolvedValue(undefined);
  });

  test("a sign-in is not complete until the keychain has it", async () => {
    // Memory updates synchronously so the next request is authed, but the
    // SecureStore write is async — navigating before it settles means a
    // cold start an hour later asks a home cook to sign in again.
    const { get } = harness();
    await renderer.act(async () => {
      await get().signIn(session);
    });
    const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;
    expect(store.get("hk_access_v1")).toBe("a1");
    expect(get().isSignedIn).toBe(true);
  });

  test("signing out clears locally even when the server refuses", async () => {
    // Blocking the local clear on a failed revocation leaves somebody
    // looking at a Sign out button that does nothing.
    authApi.logoutSession.mockRejectedValueOnce(new Error("no signal"));
    const { get } = harness();
    await renderer.act(async () => {
      await get().signIn(session);
    });
    await renderer.act(async () => {
      await get().signOut();
    });
    expect(get().isSignedIn).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(authApi.logoutSession).toHaveBeenCalledWith("r1");
  });

  test("a temporary password is visible before any request is made", async () => {
    // The server enforces it on every route; reading the flag here is
    // what stops the app making a doomed request first and showing its
    // refusal on the way to the set-password screen.
    //
    // Awaited, because `signIn` publishes the React state only after the
    // keychain write settles — deliberately, so nothing navigates on a
    // session that was never stored. Every caller awaits it too.
    const { get } = harness();
    await renderer.act(async () => {
      await get().signIn({ ...session, user: { ...session.user, mustChangePassword: true } });
    });
    expect(get().mustChangePassword).toBe(true);
  });

  test("an ordinary account owes nothing", async () => {
    const { get } = harness();
    await renderer.act(async () => {
      await get().signIn(session);
    });
    expect(get().mustChangePassword).toBe(false);
  });
});
