/**
 * Who is signed in. Adapted from `mobile/src/auth/AuthContext.tsx`, minus
 * the HomeKrafter dual-mode and `mustChangePassword` state that file
 * carries — neither applies here: a rider is never issued an admin
 * password (D3, phone OTP only), and there is no seller-mode toggle.
 *
 * **A sign-in is not complete until the keychain has it.** `signIn`
 * awaits `sessionSettled()` before the caller navigates — otherwise a
 * cold start an hour later finds nothing and asks a rider to sign in
 * again.
 *
 * **Signing out always signs out locally.** `POST /auth/logout` can fail
 * (no signal, a 500, a token already revoked) and the local clear must
 * not wait on it — see `api/auth.ts#logoutSession`. The one thing that runs
 * *before* it is handing the push token back (R6a), because that request
 * needs the session `logoutSession` is about to end; it is bounded, so a bad
 * connection still signs out promptly.
 */
import { createContext, useCallback, useContext, useMemo, useState } from "react";

import type { AuthResult } from "@/api/auth";
import { logoutSession, persist } from "@/api/auth";
import { getSessionUser, type SessionUser } from "@/platform/session";
import { unregisterThisDevice } from "@/push/signOut";

export interface AuthValue {
  user: SessionUser | undefined;
  isSignedIn: boolean;
  /** `true` once the account has enrolled as a rider — the login screen enrols automatically on first sign-in. */
  isRider: boolean;
  signIn: (result: AuthResult) => Promise<void>;
  signOut: () => Promise<void>;
  /** Re-read the stored session user into React state, after `enrolRider()` swaps the role or a name is corrected. */
  refreshUser: () => void;
}

const AuthCtx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Seeded from the keychain, which `app/_layout.tsx` has already
  // hydrated before this mounts — every session getter stays synchronous.
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(() => getSessionUser());

  const signIn = useCallback(async (result: AuthResult) => {
    await persist(result);
    setSessionUser(getSessionUser());
  }, []);

  const signOut = useCallback(async () => {
    // FIRST, while the bearer token still exists: hand this phone's push token back so the next
    // person to use it is not sent this rider's offers. Best effort and bounded (a few seconds),
    // never throws — see `push/signOut.ts`. Reordering these two makes it an anonymous request.
    await unregisterThisDevice();
    await logoutSession();
    setSessionUser(null);
  }, []);

  const refreshUser = useCallback(() => {
    setSessionUser(getSessionUser());
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      user: sessionUser ?? undefined,
      isSignedIn: Boolean(sessionUser),
      isRider: sessionUser?.role === "rider",
      signIn,
      signOut,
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
