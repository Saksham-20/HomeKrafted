/**
 * Session storage for the rider app. Adapted from
 * `mobile/src/platform/session.ts` — same three forced divergences from a
 * hypothetical web version (there is no web version here, but the
 * reasoning is the same one the whole codebase uses):
 *
 * 1. **Keychain / Keystore, not AsyncStorage.** `expo-secure-store` is
 *    hardware-backed on both platforms; AsyncStorage on Android is a
 *    plaintext file readable by anything with a root shell or an ADB
 *    backup, and this token can reach a rider's bank/UPI details and cash
 *    ledger.
 * 2. **The store is async and the contract is sync.** `getAccessToken()`
 *    is called synchronously by `api/http.ts`; memory is authoritative
 *    in-process and the store is its backing — `hydrateSession()` runs
 *    once at boot, before the first request.
 * 3. **Three keys, not one blob** — `SecureStore` warns above 2048 bytes
 *    on Android.
 *
 * **A failed write is surfaced, never swallowed** (the M36 rule applies to
 * a storage write as much as to an API one) — `onPersistError`, and
 * `sessionSettled()` lets a caller await the write it just caused.
 */

import * as SecureStore from "expo-secure-store";

/**
 * The rider app's role set is a subset of the platform's `UserRole` —
 * `consumer` is what `POST /auth/otp/verify` hands back for a brand-new
 * phone number (the generic OTP flow every app shares), and this app
 * converts that to `rider` via `POST /rider-enrolment` before the first
 * onboarding screen. `seller`/`admin` show up only in the 409 refusal
 * copy ("this number already has a HomeKrafter/admin account") — the app
 * never signs somebody in AS one of those roles.
 */
export type RiderRole = "consumer" | "rider" | "seller" | "admin";

export interface SessionUser {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  role: RiderRole;
  createdAt: string;
}

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
}

const ACCESS_KEY = "hkr_access_v1";
const REFRESH_KEY = "hkr_refresh_v1";
const USER_KEY = "hkr_user_v1";

let memory: StoredSession | null = null;
let hydrated = false;
/** Serialises writes so two rapid sign-ins cannot interleave their keys. */
let writeChain: Promise<void> = Promise.resolve();

export let onPersistError: (err: unknown) => void = (err) => {
  console.warn("[session] could not persist to the keychain", err);
};

export function setPersistErrorHandler(fn: (err: unknown) => void): void {
  onPersistError = fn;
}

/** Resolves once every write issued so far has settled. */
export function sessionSettled(): Promise<void> {
  return writeChain;
}

function enqueue(work: () => Promise<void>): void {
  writeChain = writeChain.then(work).catch((err) => {
    onPersistError(err);
  });
}

/**
 * Read the keychain into memory. Called once from the root layout before
 * the first request; every getter below is synchronous afterwards.
 *
 * A partial read is treated as no session at all — half a token pair
 * cannot be refreshed.
 */
export async function hydrateSession(): Promise<StoredSession | null> {
  try {
    const [accessToken, refreshToken, rawUser] = await Promise.all([
      SecureStore.getItemAsync(ACCESS_KEY),
      SecureStore.getItemAsync(REFRESH_KEY),
      SecureStore.getItemAsync(USER_KEY),
    ]);
    hydrated = true;
    if (!accessToken || !refreshToken || !rawUser) return null;
    const user = JSON.parse(rawUser) as SessionUser;
    if (!user?.id) return null;
    memory = { accessToken, refreshToken, user };
    return memory;
  } catch (err) {
    hydrated = true;
    onPersistError(err);
    return null;
  }
}

/** True once `hydrateSession()` has run. A getter before that is a bug, not an empty session. */
export function isSessionHydrated(): boolean {
  return hydrated;
}

export function getSession(): StoredSession | null {
  return memory;
}

export function getAccessToken(): string | null {
  return memory?.accessToken ?? null;
}

export function getRefreshToken(): string | null {
  return memory?.refreshToken ?? null;
}

export function getSessionUser(): SessionUser | null {
  return memory?.user ?? null;
}

export function setSession(session: StoredSession): void {
  memory = session;
  enqueue(async () => {
    await SecureStore.setItemAsync(ACCESS_KEY, session.accessToken);
    await SecureStore.setItemAsync(REFRESH_KEY, session.refreshToken);
    await SecureStore.setItemAsync(USER_KEY, JSON.stringify(session.user));
  });
}

/** Token-only replace after a `/auth/refresh` rotation — keeps the existing `user` snapshot. */
export function updateTokens(accessToken: string, refreshToken: string): void {
  const current = memory;
  if (!current) return;
  memory = { ...current, accessToken, refreshToken };
  enqueue(async () => {
    await SecureStore.setItemAsync(ACCESS_KEY, accessToken);
    await SecureStore.setItemAsync(REFRESH_KEY, refreshToken);
  });
}

export function updateSessionUser(user: SessionUser): void {
  const current = memory;
  if (!current) return;
  memory = { ...current, user };
  enqueue(async () => {
    await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
  });
}

export function clearSession(): void {
  memory = null;
  enqueue(async () => {
    await SecureStore.deleteItemAsync(ACCESS_KEY);
    await SecureStore.deleteItemAsync(REFRESH_KEY);
    await SecureStore.deleteItemAsync(USER_KEY);
  });
}

/** Test-only reset. Never called from app code. */
export function __resetSessionForTests(): void {
  memory = null;
  hydrated = false;
  writeChain = Promise.resolve();
}
