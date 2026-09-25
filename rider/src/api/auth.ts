/**
 * The shared `/auth/*` routes — phone OTP (D3: riders sign in by phone
 * OTP only, no password). Shapes are read from `server/src/auth/
 * auth.controller.ts` and `dto/*.ts` directly (read-only; these routes
 * already exist and are shared with the web and `mobile/`).
 */
import { http } from "./http";
import {
  clearSession,
  getRefreshToken,
  sessionSettled,
  setSession,
  type SessionUser,
} from "@/platform/session";

/**
 * `AuthService.PublicUser`, trimmed to what this app reads. Extra server fields are ignored, not rejected — a wider server payload must never break this app.
 *
 * `email` and `phone` are `string | null` on the wire, not "absent": the
 * server sends the column, and a rider who signed up by phone has `email:
 * null` (found by `npm run contract`; the type used to say `email?: string`).
 * `toSessionUser` turns the null into "no value" so nothing downstream ever
 * has to tell the two apart.
 */
export interface PublicUser {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  role: string;
  createdAt: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResult extends TokenPair {
  user: PublicUser;
}

function toSessionUser(user: PublicUser): SessionUser {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone ?? undefined,
    email: user.email ?? undefined,
    // Widened deliberately: the server's `UserRole` may grow, and an
    // unrecognised value should still round-trip rather than throw.
    role: user.role as SessionUser["role"],
    createdAt: user.createdAt,
  };
}

/** `POST /auth/otp/request { identifier }`. Always 200, hit or miss — see the controller's comment on why. */
export function requestOtp(identifier: string): Promise<{ message: string }> {
  return http.post<{ message: string }>("/auth/otp/request", { identifier }, { auth: false });
}

/**
 * `POST /auth/otp/verify { identifier, code, name? }`. `name` is only
 * read for a first-time signup.
 *
 * Deliberately does NOT persist the result — same split as `mobile/app/
 * login.tsx`: this is a plain HTTP call, and `AuthContext.signIn` is the
 * one place that owns writing to the keychain and to React state
 * together, so there is exactly one path a session can be created
 * through. The login screen calls `useAuth().signIn(result)` with what
 * this returns.
 */
export function verifyOtp(identifier: string, code: string, name?: string): Promise<AuthResult> {
  return http.post<AuthResult>("/auth/otp/verify", { identifier, code, name }, { auth: false });
}

/** Store the tokens + user and wait for the keychain write, so navigating away can't outrun the persist. Called only from `AuthContext.signIn`. */
export async function persist(result: AuthResult): Promise<void> {
  setSession({
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    user: toSessionUser(result.user),
  });
  await sessionSettled();
}

export async function logoutSession(): Promise<void> {
  const refreshToken = getRefreshToken();
  clearSession();
  await sessionSettled();
  if (!refreshToken) return;
  try {
    await http.post<void>("/auth/logout", { refreshToken }, { auth: false });
  } catch {
    // Local sign-out already happened and must not be undone by a server
    // failure. A refresh token that outlives the sign-out is a real, if
    // small, exposure — but blocking the local clear on this request
    // would leave a "Sign out" button that does nothing on a bad
    // connection, which is worse.
  }
}
