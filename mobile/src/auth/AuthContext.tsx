/**
 * Who is signed in — the consumer half of `client/lib/auth/AuthContext.tsx`.
 *
 * The web file is 904 lines and most of them are the HomeKrafter's dual
 * mode: `seller`, `sellerResolving`, `sellerLoadFailed`,
 * `retrySellerRecord`, `sellerDataReady`, `sellerMode`. **None of that is
 * here, deliberately, and A6 brings it** — porting it now would mean
 * carrying six pieces of state no screen in A2–A5 reads. What must come
 * with it is the rule it exists for: `GET /seller/me` answering
 * `undefined` and *failing to answer* are different facts, and collapsing
 * them once rendered "Sign in as a HomeKrafter" at a HomeKrafter who had
 * just signed in successfully. `lib/api/seller-me-contract` already
 * enforces the API half.
 *
 * Three rules this file does carry:
 *
 * **A sign-in is not complete until the keychain has it.** `setSession`
 * updates memory synchronously so the next request is authed, but the
 * `SecureStore` write is async — navigating before it settles means a
 * cold start an hour later finds nothing and asks a home cook to sign in
 * again. `signIn` awaits `sessionSettled()`.
 *
 * **Signing out always signs out locally.** `POST /auth/logout` revokes
 * the refresh token server-side and it can fail — no signal, a 500, a
 * token the server already revoked. Blocking the local clear on that
 * would leave somebody looking at a Sign out button that does nothing.
 * So the local clear is unconditional and the server failure is
 * *reported*, which is the narrowed-catch shape the M36 rule asks for
 * rather than a bare swallow.
 *
 * **`mustChangePassword` is read from the session, not waited for.** The
 * server enforces it on every route (403 `PASSWORD_CHANGE_REQUIRED`) and
 * `platform/http.ts` routes that code to the set-password screen from
 * wherever it lands. Reading the flag here as well is what stops the app
 * making a doomed request first and showing its refusal on the way.
 */
import { createContext, useCallback, useContext, useMemo, useState } from "react";

import type { AuthTokens } from "@shared/api/auth";
import { logoutSession } from "@shared/api/auth";
import type { User, UserRole } from "@shared/types";

import {
  clearSession,
  getRefreshToken,
  getSessionUser,
  sessionSettled,
  setSession,
  toAppUser,
  type SessionUser,
} from "@/platform/session";
import { reportError } from "@/platform/reporter";

/** What every sign-in route answers with. */
export interface SignInResult extends AuthTokens {
  user: SessionUser;
}

export interface AuthValue {
  user: User | undefined;
  role: UserRole | undefined;
  isSignedIn: boolean;
  /**
   * The account was issued a password by an admin and owes us one of its
   * own (M32). Every route but the change screen is refused while true.
   */
  mustChangePassword: boolean;
  signIn: (result: SignInResult) => Promise<void>;
  signOut: () => Promise<void>;
  /** After a password change, which mints a fresh pair and revokes the old sessions. */
  replaceSession: (result: SignInResult) => Promise<void>;
  /**
   * Re-read the stored session user into React state.
   *
   * `@shared/api/site#updateUser` writes the server's answer back through
   * `updateSessionUser`, which the alias points at `platform/session` —
   * so the keychain is right and this provider's `useState` is not, and
   * every screen reading `user` keeps rendering the pre-edit name until
   * a relaunch. The profile screen calls this after a successful save.
   */
  refreshUser: () => void;
}

const AuthCtx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Seeded from the keychain, which `app/_layout.tsx` has already
  // hydrated before this mounts — that ordering is what lets every
  // session getter stay synchronous.
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(() => getSessionUser());

  const signIn = useCallback(async (result: SignInResult) => {
    setSession({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: result.user,
    });
    // Await the keychain, not just the memory write.
    await sessionSettled();
    setSessionUser(result.user);
  }, []);

  const signOut = useCallback(async () => {
    const refreshToken = getRefreshToken();
    clearSession();
    setSessionUser(null);
    await sessionSettled();

    if (!refreshToken) return;
    try {
      await logoutSession(refreshToken);
    } catch (err) {
      // Local sign-out already happened and must not be undone. The
      // server-side revocation failing is worth knowing about — a refresh
      // token that outlives the sign-out is a real (if small) exposure —
      // so it is reported rather than dropped.
      reportError(err, { where: "auth.logout" });
    }
  }, []);

  const refreshUser = useCallback(() => {
    setSessionUser(getSessionUser());
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      user: sessionUser ? toAppUser(sessionUser) : undefined,
      role: sessionUser?.role,
      isSignedIn: Boolean(sessionUser),
      mustChangePassword: sessionUser?.mustChangePassword === true,
      signIn,
      signOut,
      replaceSession: signIn,
      refreshUser,
    }),
    [sessionUser, signIn, signOut, refreshUser],
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthCtx);
  if (!value) throw new Error("useAuth outside AuthProvider");
  return value;
}
