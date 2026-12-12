/**
 * Session storage for the native app — the shim Metro puts in place of
 * `client/lib/auth/session.ts` (see `metro.config.js`).
 *
 * The web module keeps the token pair in `localStorage` and mirrors the
 * access token into a non-httpOnly `hk_access` cookie so a Server
 * Component can read it during SSR. Neither exists here, and neither
 * should: there is no SSR, and a token in a readable cookie is a web
 * compromise the app does not have to inherit.
 *
 * **Three divergences, and each is forced.**
 *
 * 1. **Keychain / Keystore, not AsyncStorage** (F5). `expo-secure-store`
 *    is hardware-backed on both platforms. AsyncStorage on Android is a
 *    plaintext file readable by anything with a root shell or an ADB
 *    backup, and this token can change a HomeKrafter's payout details.
 *
 * 2. **The store is async and the contract is sync.** `getAccessToken()`
 *    is called synchronously by `http.ts` and by the ported contexts, and
 *    `SecureStore` only has `getItemAsync`. So memory is authoritative
 *    in-process and the store is its backing: `hydrateSession()` runs
 *    once at boot before the first request, and every getter after that
 *    reads memory — exactly the shape the web module already has, where
 *    `memory` shadows `localStorage`.
 *
 * 3. **Three keys, not one blob.** `SecureStore` warns above 2048 bytes
 *    on Android, and an access token plus a refresh token plus the user
 *    snapshot gets close enough to that to be a bad bet on a value that
 *    must never silently fail to persist.
 *
 * **A failed write is surfaced, never swallowed.** Losing a persist means
 * signing in again on the next launch, which is a real cost to a home
 * cook on a temporary password — so the rejection goes to
 * `onPersistError`, and `sessionSettled()` lets a caller (a sign-in
 * screen, a test) await the write it just caused. The M36 rule applies to
 * a storage write as much as to an API one.
 */

import * as SecureStore from "expo-secure-store";

import type { AdminScope, User } from "@shared/types";

// #region platform-divergence: shared-types
// `SessionUser` and `StoredSession` are declared here rather than
// re-exported from the web module, because Metro has aliased that module
// away — importing from it would resolve straight back to this file.
// `mobile/test/session-parity.spec.ts` asserts the two declarations stay
// identical, so a field added on the web fails this package's build.

export interface SessionUser {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  role: "consumer" | "seller" | "admin";
  referralCode: string;
  createdAt: string;
  suspended?: boolean;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  avatarSrc?: string;
  mustChangePassword?: boolean;
  adminScopes?: AdminScope[];
}

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
}
// #endregion

const ACCESS_KEY = "hk_access_v1";
const REFRESH_KEY = "hk_refresh_v1";
const USER_KEY = "hk_user_v1";

let memory: StoredSession | null = null;
let hydrated = false;
/** Serialises writes so two rapid sign-ins cannot interleave their keys. */
let writeChain: Promise<void> = Promise.resolve();

/** Where a failed keychain write goes. The root layout points this at the reporter. */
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
 * A partial read is treated as no session at all. Half a token pair
 * cannot be refreshed, and pretending otherwise produces a 401 loop on
 * every launch instead of one sign-in.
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
    // A keychain that cannot be read is indistinguishable from an empty
    // one for our purposes: sign in again. Report it, don't throw — this
    // runs before any screen exists to catch it.
    hydrated = true;
    onPersistError(err);
    return null;
  }
}

/** True once `hydrateSession()` has run. A getter before that is a bug, not an empty session. */
export function isSessionHydrated(): boolean {
  return hydrated;
}

/**
 * The web module's name for "read the persisted session". Kept so the
 * ported contexts need no edit; here it is the already-hydrated memory,
 * because the async read happened at boot.
 */
export function loadStoredSession(): StoredSession | null {
  return memory;
}

export function getSession(): StoredSession | null {
  return memory;
}

/**
 * The web module re-reads `localStorage` here, because another tab may
 * have rotated the refresh token since this tab last looked. There is no
 * other tab: one app process owns the keychain and memory is what it
 * wrote, so "what storage holds" is `memory`. Present so the shared
 * refresh in `http.ts` — identical in both packages — reads the same on
 * both, not because anything can change underneath it.
 */
export function syncFromStorage(): StoredSession | null {
  return memory;
}

/**
 * The web module holds a Web Lock so two tabs do not rotate the same
 * token at once. One process, and `refreshOnce()` already de-duplicates
 * inside it, so this is the work itself.
 */
export function withRefreshLock<T>(work: () => Promise<T>): Promise<T> {
  return work();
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

// #region platform-divergence: base64
/**
 * Base64url decode, written out rather than calling `atob`.
 *
 * Hermes has shipped `atob` for a while, but this runs on the token every
 * app launch and a missing global here is an import-time crash with no
 * screen mounted to catch it — the same class of failure as E8's
 * module-scope `Intl`. Thirty lines beats a runtime dependency on an
 * engine detail.
 */
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function decodeBase64Url(input: string): string | null {
  const normalised = input.replace(/-/g, "+").replace(/_/g, "/");
  let bits = 0;
  let acc = 0;
  let out = "";
  for (const char of normalised) {
    if (char === "=") break;
    const value = B64.indexOf(char);
    if (value === -1) return null;
    acc = (acc << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((acc >> bits) & 0xff);
    }
  }
  return out;
}
// #endregion

function decodeJwtExpMs(token: string): number | null {
  try {
    const [, payload] = token.split(".");
    if (!payload) return null;
    const json = decodeBase64Url(payload);
    if (!json) return null;
    const decoded = JSON.parse(json) as { exp?: number };
    return typeof decoded.exp === "number" ? decoded.exp * 1000 : null;
  } catch {
    return null;
  }
}

/** True when the stored access token is missing, unparseable, or within `graceMs` of expiring (default 30s). */
export function isAccessTokenStale(token: string, graceMs = 30_000): boolean {
  const expMs = decodeJwtExpMs(token);
  if (expMs === null) return true;
  return Date.now() >= expMs - graceMs;
}

/** Maps the server's `PublicUser`-shaped `SessionUser` onto the app-wide `User` type. Identical to the web module — kept in step by the parity spec. */
export function toAppUser(sessionUser: SessionUser): User {
  return {
    id: sessionUser.id,
    name: sessionUser.name,
    email: sessionUser.email,
    phone: sessionUser.phone,
    avatarSrc: sessionUser.avatarSrc,
    authProviders: [],
    createdAt: sessionUser.createdAt,
    walletId: `wallet-${sessionUser.id}`,
    loyaltyAccountId: `loyalty-${sessionUser.id}`,
    referralCode: sessionUser.referralCode,
    role: sessionUser.role,
    suspended: sessionUser.suspended,
    mustChangePassword: sessionUser.mustChangePassword,
    adminScopes: sessionUser.adminScopes,
  };
}

/** Test-only reset. Never called from app code. */
export function __resetSessionForTests(): void {
  memory = null;
  hydrated = false;
  writeChain = Promise.resolve();
}
