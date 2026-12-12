"use client";

/**
 * Auth store (M8.4a real consumer auth, extended M8.5 for real seller
 * auth + the seller dual-mode switch; admin stays mock, M8.4b scope).
 *
 * **Consumer + seller** sign-in (phone OTP, email, social, "demo user"/
 * "demo seller") both go through real `POST /auth/*` calls
 * (`lib/api/auth.ts`) against `server/` — see that module + `docs/API.md`'s
 * "Auth model". `role` is no longer hardcoded per sign-in method; it's
 * read straight off the server's returned `user.role` (`"consumer"` or
 * `"seller"` — the JWT itself already carries `role`+`sellerId`, see
 * `server/src/auth/auth.service.ts#signTokenPair`). The resulting
 * `{accessToken, refreshToken, user}` is owned by `lib/auth/session.ts`
 * (in-memory + `localStorage` + a non-httpOnly `hk_access` cookie mirror
 * for Server Component reads — see that file's header for the full
 * rationale). `ready`/`isSignedIn`/`user`/`role`/`seller` keep the exact
 * same shape every call site already consumes; only what happens *inside*
 * sign-in/out changed.
 *
 * **Seller identity vs. seller data**: a signed-in seller's *account*
 * (`User.role === "seller"`, name/email/phone) is now real — but the
 * seller's *business* data (listings, orders, payouts — everything
 * `SellerShell`'s dashboard renders) is still `lib/data`/`lib/api/seller.ts`
 * mock (M8.4b, out of this milestone's scope). The bridge: the three
 * seeded demo sellers' server `User.id`s (`user-seller-demo` etc.,
 * `server/prisma/seed.ts`) were deliberately made to match the mock
 * `Seller.userId`s already seeded in `lib/data/sellers.ts` — so
 * `getSellerByUserId(sessionUser.id)` resolves the right mock `Seller`
 * record for whichever real seller account just signed in, no separate
 * "seller type" selection needed at sign-in time.
 *
 * **Seller dual-mode (M8.5)**: a signed-in seller's session grants both
 * `/seller/*` and full consumer shopping — see `middleware.ts`, which
 * gates purely on `role`, never on the mode below. `sellerMode`
 * (`"shopping" | "selling"`) is a client-side view preference only, not
 * a security boundary: it decides what the persistent header/shell toggle
 * offers next and which chrome a seller lands in by default, persisted in
 * the same `hk_auth_v1` localStorage blob as `role`/`sellerType` so it
 * survives a reload. `switchToShopping()`/`switchToSelling()` just flip
 * this flag — the calling UI (`HeaderClient`'s seller pill, `SellerShell`'s
 * topbar link) does the actual `router.push`.
 *
 * **Preserving the pre-M8.4 "fresh browser = signed in as the demo
 * consumer" default** (every M0–M7 screen was built assuming this): on
 * first mount, if there's no persisted explicit sign-out and no restorable
 * session, this transparently logs in as the seeded demo account
 * (`ananya.iyer@example.com` / `Passw0rd!123`, `server/prisma/seed.ts`) —
 * same UX as before, now backed by a real session instead of an assumed
 * one. Explicitly calling `signOut()` persists that choice (mirrors the
 * pre-M8.4 `StoredAuth.signedIn: false` shape exactly), so a reload after
 * signing out stays signed out instead of silently logging back in.
 *
 * **Admin sign-in** — `/admin/login` runs a real `POST /auth/login` with
 * the credentials the visitor typed and then checks the role the server
 * returns, through the same `completeRealSignIn` tail every other sign-in
 * method uses. Before M17 that form discarded its inputs and signed in as
 * a hardcoded seeded admin, which on a publicly routable page was full
 * administrative access to anyone who found the URL. Admin stays
 * internal-only — not part of the public role chooser. Session restore on reload (`hydrate`
 * below) no longer special-cases `role === "admin"` — a persisted admin
 * session restores through the exact same `syncFromStorage`/`getMe()`
 * path a consumer/seller session already does.
 *
 * **`NEXT_PUBLIC_USE_MOCK=true`** short-circuits every method below back
 * to the pre-M8.4a pure-local-state behavior (no network calls at all) —
 * see each method's `if (mock)` branch.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getMySeller } from "@/lib/api/seller-me";
// From the modules, not the `@/lib/data` barrel: this is a root-layout
// client file, and the barrel re-exports every fixture — the whole seed
// catalogue on every page's bundle.
import { adminUser } from "@/lib/data/admin";
import { getSellerByUserId, sellerUser, sellers, snackSellerUser } from "@/lib/data/sellers";
import { currentUser } from "@/lib/data/user";
import {
  getMe,
  loginWithEmail,
  logoutSession,
  registerWithEmail,
  continueWithPassword as apiContinueWithPassword,
  changePassword as apiChangePassword,
  requestOtpCode,
  socialLogin,
  verifyOtpCode,
  type AuthResultDto,
} from "@/lib/api/auth";
import { ApiError, isMockMode, refreshSessionNow } from "@/lib/api/http";
// The rule about when a credential may be deleted lives in one pure
// module, so the native app's auth fork cannot answer it differently.
import { crossTabAction } from "@/lib/auth/cross-tab";
import { isSessionAnswer } from "@/lib/auth/session-answer";
import {
  clearSession,
  getRefreshToken,
  getSession,
  isAccessTokenStale,
  onSessionChangedElsewhere,
  setSession,
  syncFromStorage,
  toAppUser,
  updateSessionUser,
  type SessionUser,
} from "@/lib/auth/session";
import type { Seller, User, UserRole } from "@/lib/types";

/**
 * Which seeded demo HomeKrafter to sign in as.
 *
 * Was `SellerType`, back when the three accounts were three different
 * roles. They're all the same role now — this key just picks which seeded
 * kitchen you land in, so the demo can show accounts with different
 * specialties and different items. The `"laundry"` arm left in M37 with
 * the withdrawn module's demo storefront; a stale stored value falls
 * back to the maker.
 */
export type DemoHomeKrafter = "maker" | "snack";

const STORAGE_KEY = "hk_auth_v1";
const ROLE_COOKIE = "hk_role";
const ROLE_COOKIE_MAX_AGE_S = 60 * 60 * 24 * 30; // 30 days

/**
 * **No demo credentials live in this file, and none may be added back.**
 *
 * Until M17 it held the seeded consumer, seller and admin emails plus the
 * shared seed password, so the "continue as demo ___" buttons could sign
 * in without typing anything. This is a `"use client"` module, so all of
 * it was compiled into the public JavaScript bundle — on the live site,
 * `admin@homekrafted.example` and its password were readable with
 * view-source, and the seeded admin exists in production. That is full
 * administrative access to anyone who looked.
 *
 * The seeded accounts still exist and are still how the site is tested;
 * their credentials live in `docs/TESTING.md`, and a tester types them
 * into the ordinary sign-in form like anybody else.
 */

const SOCIAL_ACCOUNT_ID_KEY = "hk_social_account_ids_v1";

/** Client-side view preference for a signed-in seller — see the file header's "Seller dual-mode" section. Meaningless (`undefined`) for any other role. */
export type SellerMode = "shopping" | "selling";



export interface AuthContextValue {
  user: User | undefined;
  /** Undefined when signed out. `"consumer"` for the shopper flow, `"seller"` for a real (or demo) seller account. */
  role: UserRole | undefined;
  /** Populated only when `role === "seller"` — the signed-in seller's owner-scoping record (`Seller.vendorId` etc.). */
  seller: Seller | undefined;
  /**
   * `seller` is `undefined` for two completely different reasons, and
   * telling them apart is the whole point of this flag: **`GET /seller/me`
   * has not answered yet**, or it answered and there is no record.
   *
   * `SellerShell` treated both as "not a HomeKrafter" and rendered the
   * *sign-in wall* — to a HomeKrafter who had, that same instant, signed
   * in successfully. Locally that lie was on screen for ~50ms; in
   * production it is a full round trip plus server time, and it is the
   * first thing a home cook sees after typing their password. Never
   * resolve this by substituting a fixture (M17): the honest fix is to
   * say "still loading", which is what this is.
   */
  sellerResolving: boolean;
  /**
   * `GET /seller/me` was asked and could not answer — a 403, a 500, a
   * dropped connection. **Not** the same as answering "no kitchen", and
   * keeping the two apart is the whole of the M39 fix: a failure here
   * used to render "Sign in as a HomeKrafter" at a signed-in HomeKrafter.
   */
  sellerLoadFailed: boolean;
  /** Retry that fetch. What the shell's retry button calls. */
  retrySellerRecord: () => void;
  /**
   * True when a portal screen may fetch its own data.
   *
   * Real mode: as soon as we know a HomeKrafter is signed in — every
   * `/seller/*` read is scoped by the JWT the request already carries, so
   * the screens that waited on `seller` were waiting on a record their
   * request never used. Mock mode still requires it, because the mock
   * branches genuinely filter on `vendorId`/`seller.id`.
   *
   * Two screens deliberately do **not** use this and stay gated on
   * `seller?.vendorId` — `getSellerListings`/`getSellerOrders` key a
   * real-mode cache on the vendor id. See their note in `lib/api/seller.ts`.
   */
  sellerDataReady: boolean;
  /** Populated only when `role === "seller"` — the active dual-mode view, see the file header. `undefined` for consumer/admin. */
  sellerMode: SellerMode | undefined;
  isSignedIn: boolean;
  /** True once the session has been hydrated/bootstrapped on the client. */
  ready: boolean;
  /**
   * The session could not be **verified** — we asked and got no answer.
   * Distinct from `isSignedIn: false`, which means the server told us the
   * session is over (2026-09-06).
   *
   * Until this existed, `hydrate`'s bare `catch` treated the two as one:
   * a `status: 0` from an unreachable API ran `clearSession()`, so a
   * momentary network blip **destroyed a valid refresh token** and every
   * account screen said "You're signed out" to somebody who was not. It
   * did not self-heal when the network returned, because the tokens were
   * already gone. Measured in a browser, not hypothesised.
   *
   * The same lesson as M39's `/seller/me`, one layer down and destructive
   * rather than merely confusing: **a failed request is never an answer.**
   */
  sessionUnverified: boolean;
  /** Re-runs the hydrate that could not answer. */
  retrySession: () => void;
  /** True while a real network sign-in/sign-up call is in flight. */
  busy: boolean;
  /**
   * The single-field form's one call (M25) — `POST /auth/continue`.
   *
   * Signs in or signs up from an identifier and a password. Resolves
   * `{ role, created }` so the caller can both redirect and decide
   * whether to show the "confirm the code we just sent" step. Throws for
   * every failure; see `lib/api/auth.ts#continueWithPassword` for how the
   * three that matter are told apart.
   */
  continueWithPassword: (input: {
    identifier: string;
    password: string;
    name?: string;
    referredByCode?: string;
  }) => Promise<{ role: UserRole; created: boolean }>;
  /** Step 1 of the code route — `POST /auth/otp/request`. Takes a mobile number or an email. */
  requestOtp: (identifier: string) => Promise<void>;
  /** Step 2 of the code route — `POST /auth/otp/verify`; creates the account on first verify, and marks the identifier verified. Resolves the account's `role` so the caller can redirect (`/account` vs `/seller`). */
  verifyOtp: (identifier: string, code: string, name?: string) => Promise<UserRole>;
  /** Email sign-in — role-agnostic, tries `POST /auth/login` first, falls back to `POST /auth/register` when no account exists yet for that email (see `LoginClient`'s added password field). Works for both the shopper and seller tabs; the resulting `role` comes from the account, not from which tab was used — resolves it so the caller can redirect accordingly. */
  signInWithEmail: (email: string, password: string, name?: string) => Promise<UserRole>;
  /**
   * Sign in only — **never** creates an account. Used by the HomeKrafter
   * tab, where `signInWithEmail`'s sign-up fallback would turn a wrong
   * password into an attempt to register an email that already exists.
   */
  signInWithPassword: (email: string, password: string) => Promise<UserRole>;
  /** Explicit account creation (`/signup`'s shopper tab) — always `POST /auth/register`, no login-first fallback, so a duplicate email surfaces as a real error instead of silently signing the visitor into the existing account. */
  register: (name: string, email: string, password: string) => Promise<UserRole>;
  /**
   * Consumer social sign-in. Takes the **provider-signed id-token** the
   * caller obtained from Google/Apple — this context never mints identity
   * itself, which is what the pre-M27 stub did. Resolves the account's `role`.
   */
  signInSocial: (
    provider: "google" | "apple",
    credential: { idToken: string; nonce?: string; name?: string; password?: string },
  ) => Promise<UserRole>;



  /** Flips a signed-in seller's active view to consumer shopping — persisted, does not navigate (callers `router.push` themselves). No-op for non-sellers. */
  switchToShopping: () => void;
  /** Flips a signed-in seller's active view to their dashboard — persisted, does not navigate. No-op for non-sellers. */
  switchToSelling: () => void;
  /** Re-fetches `GET /users/me` and updates the stored snapshot — called after a Profile edit. No-op for admin (mock) sessions. */
  refreshUser: () => Promise<void>;
  /** Re-read the signed-in HomeKrafter's `Seller` record after something in the portal changed it — see the implementation for why one fetch per session stopped being enough. */
  refreshSeller: () => Promise<void>;
  /** Replace the signed-in account's password; resolves to its role so the caller can route on. */
  changePassword: (currentPassword: string, newPassword: string) => Promise<UserRole>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

interface StoredAuth {
  signedIn: boolean;
  role?: UserRole;
  /** Only meaningful when `role === "seller"` and there's no real session backing it (legacy/mock fallback — see `hydrate`). */
  sellerType?: DemoHomeKrafter;
  /** Only meaningful when `role === "seller"` — the persisted dual-mode view (M8.5), see file header. */
  sellerMode?: SellerMode;
}

function readStorage(): StoredAuth {
  if (typeof window === "undefined") return { signedIn: true, role: "consumer" };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return { signedIn: true, role: "consumer" }; // fresh browser: account pages assume signed in as consumer
    const parsed = JSON.parse(raw) as StoredAuth;
    return {
      signedIn: parsed.signedIn ?? true,
      role: parsed.role ?? "consumer",
      sellerType: parsed.sellerType,
      sellerMode: parsed.sellerMode,
    };
  } catch {
    return { signedIn: true, role: "consumer" };
  }
}

function writeStorage(stored: StoredAuth) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
}

/** Mirrors `role` into `hk_role` so `middleware.ts` (server-side, no `localStorage` access) can gate `/seller/*`/`/admin/*`. Not a security boundary — see file header + `middleware.ts`. */
function writeRoleCookie(role: UserRole | undefined) {
  if (typeof document === "undefined") return;
  if (!role) {
    document.cookie = `${ROLE_COOKIE}=; path=/; max-age=0`;
    return;
  }
  document.cookie = `${ROLE_COOKIE}=${role}; path=/; max-age=${ROLE_COOKIE_MAX_AGE_S}`;
}

/** The demo `User` record for each seller type — `resolveDemoSeller` looks the matching `Seller` up by whichever of these the signed-in `sellerType` points at. */
function demoSellerUserFor(type: DemoHomeKrafter): User {
  switch (type) {
    case "snack":
      return snackSellerUser;
    default:
      return sellerUser;
  }
}

/** Resolves the seeded demo `Seller` (`lib/data/sellers.ts`) matching `type` — defaults to `"maker"` (`sl1`) when unset, e.g. a stale pre-M10b `localStorage` value with no `sellerType`. */
function resolveDemoSeller(type: DemoHomeKrafter = "maker"): Seller | undefined {
  const demoUser = demoSellerUserFor(type);
  return sellers.find((s) => s.userId === demoUser.id);
}

function applyAuthResult(result: AuthResultDto) {
  setSession({ accessToken: result.accessToken, refreshToken: result.refreshToken, user: result.user });
}

/**
 * Clear the pre-M27 fake OAuth ids.
 *
 * These backed the stub social flow, where the browser invented its own
 * `providerAccountId` and the server trusted it. The server now derives
 * identity from a verified id-token and the field is gone from the DTO,
 * so the stored map is dead weight in every returning visitor's
 * `localStorage`. Delete it once rather than leaving a key nobody reads.
 */
function clearLegacySocialAccountIds(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SOCIAL_ACCOUNT_ID_KEY);
  } catch {
    // A blocked localStorage is not worth failing a sign-in over.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const mock = isMockMode();
  // Signed out until hydration proves otherwise — a visitor with no stored
  // session is a logged-out visitor. (Pre-launch this defaulted to a
  // signed-in demo consumer; see the hydrate() tail below.)
  const [signedIn, setSignedIn] = useState(false);
  const [role, setRole] = useState<UserRole | undefined>(undefined);
  const [sellerType, setDemoHomeKrafter] = useState<DemoHomeKrafter | undefined>(undefined);
  const [sellerMode, setSellerModeState] = useState<SellerMode | undefined>(undefined);
  /**
   * The signed-in HomeKrafter's real `Seller` row (`GET /seller/me`).
   *
   * Fetched rather than looked up in `lib/data/sellers.ts`: a real
   * kitchen is not in the mock list, and the old lookup fell through to a
   * demo record, so every genuine HomeKrafter saw another kitchen's name
   * and `vendorId` in their own portal.
   */
  const [realSeller, setRealSeller] = useState<
    { userId: string; seller?: Seller; failed?: boolean } | undefined
  >(undefined);
  /** Bumped by `retrySellerRecord` to re-run the `/seller/me` effect after a failure. */
  const [sellerReloadNonce, setSellerReloadNonce] = useState(0);
  /**
   * `${userId}:${nonce}` of the `/seller/me` fetch already in flight or
   * done — so the hydrate prefetch (M48) and the effect below cannot both
   * issue one, and a retry still can.
   */
  const sellerFetchKey = useRef<string | undefined>(undefined);
  const [sessionUser, setSessionUserState] = useState<SessionUser | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [sessionUnverified, setSessionUnverified] = useState(false);
  const [sessionRetryToken, setSessionRetryToken] = useState(0);
  const [busy, setBusy] = useState(false);
  const hydrated = useRef(false);

  // Hydrate on mount: mock mode restores exactly the pre-M8.4 local-state
  // behavior. Real mode — now covering consumer, seller (M8.5) *and* admin
  // (M8.4b) — tries to restore/refresh a persisted real session first, or
  // auto-signs-in as the demo consumer — see file header.
  useEffect(() => {
    async function hydrate() {
      const stored = readStorage();

      if (mock) {
        setSignedIn(stored.signedIn);
        setRole(stored.signedIn ? stored.role : undefined);
        setDemoHomeKrafter(stored.signedIn && stored.role === "seller" ? stored.sellerType : undefined);
        setSellerModeState(stored.signedIn && stored.role === "seller" ? (stored.sellerMode ?? "selling") : undefined);
        setReady(true);
        hydrated.current = true;
        return;
      }

      // Consumer, seller, or admin — all 3 are real sessions now. Only calls
      // `POST /auth/refresh` when the stored access token is actually
      // stale (expired/near-expiry) — see `isAccessTokenStale`'s doc
      // comment for why calling it unconditionally on every mount tripped
      // a real server-side bug (a same-second repeat refresh 500s on a
      // `RefreshToken.tokenHash` unique-constraint collision, since fixed
      // with a random `jti` per signed token — `auth.service.ts`). A
      // still-valid access token is trusted as-is; `getMe()` (a plain
      // `GET`, not subject to that bug) still runs either way to catch a
      // `suspended` flip.
      //
      // **Read from storage, and refresh through `http.ts`'s one function
      // (2026-09-19).** This used to post `persisted.refreshToken` itself:
      // straight from this tab's memory, with no lock, and clearing the
      // session on any 401. A browser restoring five admin tabs after a
      // restart has all five hydrate at once with the same spent-by-the-
      // first-one token, and four of them read the refusal as "the session
      // is over" and deleted the storage the fifth was about to use. The
      // shared refresh re-reads storage under a lock, adopts a sibling's
      // result, and only calls a 401 with nothing newer waiting `rejected`.
      const persisted = syncFromStorage();
      if (persisted) {
        try {
          if (isAccessTokenStale(persisted.accessToken)) {
            const outcome = await refreshSessionNow();
            // Fed to the `catch` below as the status it already reads: that
            // is the one place that decides which failures may delete a
            // credential, and a second copy of the rule is how it drifts.
            if (outcome === "rejected") {
              throw new ApiError(401, "SESSION_ENDED", "Your session has ended — please sign in again.");
            }
            if (outcome === "unavailable") {
              throw new ApiError(0, "SESSION_UNVERIFIED", "We could not check your sign-in just now.");
            }
          }
          // M48 — `GET /users/me` and `GET /seller/me` in parallel.
          //
          // They were sequential: hydrate awaited `getMe()`, set the
          // role, and only then did the effect below fire `getMySeller()`.
          // Nothing in the second call depends on the first — both need a
          // valid access token and nothing else — so a HomeKrafter paid a
          // full extra round trip of blank shell on every page load, which
          // is a large part of "the dashboard takes too long to open".
          //
          // The prefetch is keyed and handed to the effect below rather
          // than racing it, so the request still happens exactly once.
          const wantsSeller = persisted.user?.role === "seller";
          const [me, prefetchedSeller] = await Promise.all([
            getMe(),
            wantsSeller
              ? getMySeller().then(
                  (record) => ({ ok: true as const, record }),
                  () => ({ ok: false as const, record: undefined }),
                )
              : Promise.resolve(undefined),
          ]);

          // Only if the server agrees this is still a HomeKrafter — the
          // persisted snapshot is what decided to prefetch, and a role
          // that changed since would otherwise seed a stale kitchen.
          if (prefetchedSeller && me.role === "seller") {
            sellerFetchKey.current = `${me.id}:0`;
            setRealSeller(
              prefetchedSeller.ok
                ? { userId: me.id, seller: prefetchedSeller.record }
                : { userId: me.id, failed: true },
            );
          }

          updateSessionUser(me);
          setSignedIn(true);
          setRole(me.role);
          setSessionUserState(me);
          setDemoHomeKrafter(undefined);
          setSellerModeState(me.role === "seller" ? (stored.sellerMode ?? "selling") : undefined);
          setSessionUnverified(false);
          setReady(true);
          hydrated.current = true;
          return;
        } catch (cause) {
          // **Only an answer clears the session.**
          //
          // The server refusing the token (401/403) is an answer: the
          // refresh token is revoked, expired or reused, and clearing is
          // the M8.5 fix that stopped the "you're all set" loop with no
          // sign-in form in it.
          //
          // A `status: 0` (our own code for no response at all — offline,
          // or our box is down) and a 5xx are **not** answers. Treating
          // them as one ran `clearSession()` on a valid session, so one
          // page load on a dropped connection deleted the refresh token
          // and told a signed-in person "You're signed out" — and because
          // the tokens were already gone, the network coming back did not
          // heal it. Verified in a browser: `hk_session_v1` (874 bytes of
          // valid tokens) was absent after a single blocked load.
          //
          // On a phone this is not a rare branch, and for a HomeKrafter
          // the way back in needs SMS that is not wired.
          if (isSessionAnswer(cause)) {
            clearSession();
          } else {
            // Keep the tokens. Say we could not tell, and let the screen
            // offer a retry — never a sign-in form.
            setSignedIn(persisted.user ? true : false);
            setRole(persisted.user?.role);
            setSessionUserState(persisted.user);
            setSessionUnverified(true);
            setReady(true);
            hydrated.current = true;
            return;
          }
        }
      }

      // No real session restored — signed out, whatever the local flags
      // say, and for every role.
      //
      // There used to be a "flagged seller / flagged admin, trust the
      // local flags" branch here, written when `/seller/*` and `/admin/*`
      // predated real sessions. Since M8.4b/M8.5 every real sign-in
      // persists one, so the only thing those branches could still fire
      // on was a session that had just failed to restore — and they
      // turned that into a *claim* of being signed in. The audit walked
      // it: an admin whose refresh token had expired got the admin shell,
      // every request inside it 401'd, `http.ts` bounced them to
      // `/login`, and `/login` — reading the same flags — told them
      // "You're all set, you're signed in to your Homekrafted admin
      // account" and offered "Go to the admin panel", which bounced
      // straight back. No sign-in form anywhere in the loop. Only the
      // "Sign out" button escaped it.
      //
      // Same rule as `getMySeller()`: anything derived from a session
      // must fail empty, never fall back to a fixture.
      clearSession();
      setSignedIn(false);
      setRole(undefined);
      setDemoHomeKrafter(undefined);
      setSellerModeState(undefined);
      setSessionUserState(undefined);
      setReady(true);
      hydrated.current = true;
      // Written here rather than left to the persist effect below.
      //
      // That effect is keyed on `signedIn` changing, and `signedIn`
      // starts at `false` — so landing here sets it to `false` again,
      // React bails out of the no-op update, no re-render happens and the
      // effect never runs. The stale `hk_auth_v1` and `hk_role` therefore
      // survived every failed restore, which is what made the loop above
      // permanent instead of self-healing on the next load.
      writeStorage({ signedIn: false, role: undefined });
      writeRoleCookie(undefined);
    }

    void hydrate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionRetryToken]);

  /**
   * Ask again after a read that could not answer. The tokens were never
   * cleared, so this is a re-verification, not a sign-in.
   */
  const retrySession = useCallback(() => {
    setReady(false);
    setSessionUnverified(false);
    setSessionRetryToken((token) => token + 1);
  }, []);

  /**
   * The local half of signing out: forget who this tab thinks is signed
   * in. It touches neither storage nor the server — `signOut()` does both,
   * and when the sign-out happened in another tab that tab already has.
   */
  const forgetIdentity = useCallback(() => {
    setSignedIn(false);
    setRole(undefined);
    setDemoHomeKrafter(undefined);
    setSellerModeState(undefined);
    setSessionUserState(undefined);
    // M48 — so signing back in as the same HomeKrafter re-fetches rather
    // than trusting a key from the session that just ended.
    sellerFetchKey.current = undefined;
    setRealSeller(undefined);
  }, []);

  // **Another tab changing the session is news this tab has to act on
  // (2026-09-19).** `localStorage` is shared and the state above is not: an
  // admin who signed out in one tab, or whose session ended there, left
  // every other tab rendering the panel over a session that no longer
  // existed, until a request in it 401'd. `session.ts` already keeps the
  // token cache honest; this keeps the *interface* honest.
  //
  // Two cases only. The session ended: forget the identity, and the shells'
  // own gates say so. A different account signed in: this tab is showing
  // one person's data over another person's tokens, so re-restore rather
  // than guess. A token rotation for the same account is not a change of
  // anything this tab displays.
  const knownUserId = sessionUser?.id;
  useEffect(() => {
    if (mock) return;
    return onSessionChangedElsewhere((session) => {
      // Mid-restore the hydrate effect is reading storage itself.
      if (!hydrated.current) return;
      const action = crossTabAction(session, knownUserId);
      if (action === "sign-out") {
        setSessionUnverified(false);
        forgetIdentity();
      } else if (action === "re-restore") {
        retrySession();
      }
    });
  }, [mock, knownUserId, forgetIdentity, retrySession]);

  // Persist role/signedIn/sellerMode (mock bookkeeping + the `hk_role`
  // cookie middleware reads) on every change, once initial hydration has
  // happened.
  useEffect(() => {
    if (!hydrated.current) return;
    writeStorage({ signedIn, role, sellerType, sellerMode });
    writeRoleCookie(signedIn ? role : undefined);
  }, [signedIn, role, sellerType, sellerMode]);

  async function requestOtp(identifier: string) {
    if (mock) return;
    setBusy(true);
    try {
      await requestOtpCode(identifier);
    } finally {
      setBusy(false);
    }
  }

  /**
   * Shared tail of every real sign-in call (consumer or seller — role
   * comes from `result.user.role`, never from which tab/method was used).
   * A first-time seller sign-in defaults `sellerMode` to `"selling"`
   * (their dashboard); a repeat sign-in that already has a persisted mode
   * (`readStorage()` ran on mount, `sellerMode` state already reflects it)
   * keeps whatever the user last had active, since `setSellerModeState`
   * here only fires as `(prev) => prev ?? "selling"`.
   */
  function completeRealSignIn(result: AuthResultDto): UserRole {
    applyAuthResult(result);
    setSessionUserState(result.user);
    setSignedIn(true);
    setRole(result.user.role);
    setDemoHomeKrafter(undefined);
    if (result.user.role === "seller") {
      setSellerModeState((prev) => prev ?? "selling");
    } else {
      setSellerModeState(undefined);
    }
    // Write the `hk_role` cookie *synchronously*, before returning to the
    // caller (`LoginClient`'s `redirectForRole`, which immediately
    // `router.push`es). The persist effect below writes the same cookie,
    // but it only runs after this render commits — the push would already
    // be in flight, so `middleware.ts` would read a stale/absent `hk_role`
    // and bounce a freshly signed-in seller straight back to
    // `/login?role=seller`. Setting it here closes that race; the effect
    // then rewrites the identical value, which is a no-op.
    writeRoleCookie(result.user.role);
    return result.user.role;
  }

  async function verifyOtp(identifier: string, code: string, name?: string): Promise<UserRole> {
    if (mock) {
      setSignedIn(true);
      setRole("consumer");
      setDemoHomeKrafter(undefined);
      return "consumer";
    }
    setBusy(true);
    try {
      const result = await verifyOtpCode(identifier, code, name);
      return completeRealSignIn(result);
    } finally {
      setBusy(false);
    }
  }

  /**
   * The one call behind the single-field form.
   *
   * Everything interesting happens on the server — which of sign-in and
   * sign-up this turns out to be is its decision, not a branch the client
   * takes first, because taking it here would need a "does this account
   * exist" probe that nothing should expose.
   *
   * In mock mode this can't consult anything, so it reports `created:
   * false`: offline frontend work should land on the signed-in screen
   * rather than a verification step whose code will never arrive.
   */
  async function continueWithPassword(input: {
    identifier: string;
    password: string;
    name?: string;
    referredByCode?: string;
  }): Promise<{ role: UserRole; created: boolean }> {
    if (mock) {
      setSignedIn(true);
      setRole("consumer");
      setDemoHomeKrafter(undefined);
      return { role: "consumer", created: false };
    }
    setBusy(true);
    try {
      const result = await apiContinueWithPassword(input);
      return { role: completeRealSignIn(result), created: result.created };
    } finally {
      setBusy(false);
    }
  }

  /**
   * Sign in, or fail. No account is ever created here.
   *
   * The HomeKrafter tab needs this because an account provisioned by
   * approving an application has **no password at all** (`authProviders:
   * ['phone']`), so `POST /auth/login` returns 401 for every password
   * they could type — and `signInWithEmail` would answer that 401 by
   * trying to register their existing email, producing a 409 that
   * explains nothing. The caller turns the 401 into a sentence pointing
   * at the phone tab instead.
   */
  async function signInWithPassword(email: string, password: string): Promise<UserRole> {
    if (mock) {
      setSignedIn(true);
      setRole("consumer");
      setDemoHomeKrafter(undefined);
      return "consumer";
    }
    setBusy(true);
    try {
      return completeRealSignIn(await loginWithEmail(email, password));
    } finally {
      setBusy(false);
    }
  }

  async function signInWithEmail(email: string, password: string, name?: string): Promise<UserRole> {
    if (mock) {
      setSignedIn(true);
      setRole("consumer");
      setDemoHomeKrafter(undefined);
      return "consumer";
    }
    setBusy(true);
    try {
      let result: AuthResultDto;
      try {
        result = await loginWithEmail(email, password);
      } catch {
        // No account for this email yet — sign-up-or-sign-in fallback,
        // see `signInWithEmail`'s doc comment above. Only ever creates a
        // *consumer* account (`registerWithEmail` has no role param) —
        // an unrecognized email on the seller tab correctly fails rather
        // than silently minting a shopper account there; see
        // `LoginClient`'s seller-tab copy.
        result = await registerWithEmail(name?.trim() || email.split("@")[0], email, password);
      }
      return completeRealSignIn(result);
    } finally {
      setBusy(false);
    }
  }

  async function register(name: string, email: string, password: string): Promise<UserRole> {
    if (mock) {
      setSignedIn(true);
      setRole("consumer");
      setDemoHomeKrafter(undefined);
      return "consumer";
    }
    setBusy(true);
    try {
      const result = await registerWithEmail(name, email, password);
      return completeRealSignIn(result);
    } finally {
      setBusy(false);
    }
  }

  async function signInSocial(
    provider: "google" | "apple",
    credential: { idToken: string; nonce?: string; name?: string; password?: string },
  ): Promise<UserRole> {
    if (mock) {
      setSignedIn(true);
      setRole("consumer");
      setDemoHomeKrafter(undefined);
      return "consumer";
    }
    setBusy(true);
    try {
      const result = await socialLogin(provider, credential);
      clearLegacySocialAccountIds();
      return completeRealSignIn(result);
    } finally {
      setBusy(false);
    }
  }

  /** No-op unless a seller is signed in — see `AuthContextValue.switchToShopping`'s doc comment. */
  function switchToShopping() {
    if (role !== "seller") return;
    setSellerModeState("shopping");
  }

  /** No-op unless a seller is signed in — see `AuthContextValue.switchToSelling`'s doc comment. */
  function switchToSelling() {
    if (role !== "seller") return;
    setSellerModeState("selling");
  }

  /**
   * Replace the current password, and swap to the session that survives
   * it (M32).
   *
   * The server revokes every existing token as part of the change — the
   * whole point, since an admin-issued password may have been used to
   * open one — and hands back a fresh pair. `completeRealSignIn` is what
   * stores them, so this is a sign-in as far as the client is concerned,
   * which is also what clears `mustChangePassword` out of the stored
   * session and lets the gates open.
   */
  async function changePassword(currentPassword: string, newPassword: string): Promise<UserRole> {
    const result = await apiChangePassword(currentPassword, newPassword);
    return completeRealSignIn(result);
  }

  async function refreshUser() {
    if (mock || role === undefined) return;
    try {
      const me = await getMe();
      updateSessionUser(me);
      setSessionUserState(me);
    } catch {
      // best-effort — a transient failure here just leaves the last-known snapshot in place
    }
  }

  function signOut() {
    if (!mock && (role === "consumer" || role === "seller" || role === "admin")) {
      const refreshToken = getRefreshToken();
      if (refreshToken) {
        void logoutSession(refreshToken).catch(() => {
          // best-effort revoke — the access token's own short TTL is the real backstop
        });
      }
      clearSession();
    }
    forgetIdentity();
  }

  // Real sessions (consumer, seller, or admin) resolve their `User` snapshot
  // from the server response, not the mock `lib/data` records — `sessionUser`
  // (post sign-in, this render) falling back to `getSession()?.user`
  // (post-reload, before the hydrate effect's `setSessionUserState` has
  // run). `resolveDemoSeller`/`demoSellerUserFor`/`adminUser` are the
  // fallback only for a legacy local-only flip (mock mode, or the
  // defensive no-real-session-survived hydrate branch).
  const activeSessionUser = mock ? undefined : (sessionUser ?? getSession()?.user);
  const activeSessionUserId = activeSessionUser?.id;

  // Load the real seller record whenever a HomeKrafter session appears
  // (sign-in, or a reload that rehydrated one). Cleared for every other
  // role so a seller's kitchen can't linger after switching accounts.
  useEffect(() => {
    if (mock || !signedIn || role !== "seller" || !activeSessionUserId) return;
    // Already fetched for this user at this retry count — the hydrate
    // prefetch above got there first. Without this the parallel fetch
    // would be a second request rather than a saved one.
    const key = `${activeSessionUserId}:${sellerReloadNonce}`;
    if (sellerFetchKey.current === key) return;
    sellerFetchKey.current = key;

    let cancelled = false;
    void getMySeller().then(
      (record) => {
        if (!cancelled) setRealSeller({ userId: activeSessionUserId, seller: record });
      },
      // **A failure is not an answer.** `getMySeller` now throws for
      // everything but a 404, and the whole point is that `SellerShell`
      // must not read a 403 or a dropped connection as "you are not a
      // HomeKrafter" — that was the M39 loop. Recorded as `failed` so the
      // shell can offer a retry instead of a rejection.
      () => {
        if (!cancelled) setRealSeller({ userId: activeSessionUserId, failed: true });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [mock, signedIn, role, activeSessionUserId, sellerReloadNonce]);

  /** Re-runs the effect above. The shell's retry button after a failed `/seller/me`. */
  function retrySellerRecord() {
    setRealSeller(undefined);
    setSellerReloadNonce((n) => n + 1);
  }

  /**
   * Re-read `GET /seller/me` (M33).
   *
   * The effect above runs once per session, which was right while nothing
   * could change a `Seller` row from inside the portal. `PATCH
   * /seller/specialties` can, and `specialties` is read on screens other
   * than the one that edits it — `/seller/profile` decides whether to ask
   * for an FSSAI number by it, `/seller/orders` decides whether to show
   * the snack queue. Without this, adding "Homemade food" left those
   * screens describing the previous business until a full reload.
   *
   * Best-effort, like `refreshUser`: a failed refresh leaves the
   * last-known record in place rather than blanking a portal.
   */
  async function refreshSeller() {
    if (mock || !signedIn || role !== "seller" || !activeSessionUserId) return;
    try {
      const record = await getMySeller();
      setRealSeller({ userId: activeSessionUserId, seller: record });
    } catch {
      // best-effort — see above
    }
  }

  // Keyed by the user it was fetched for, and read only when that still
  // matches — so a record can never survive into the next account's
  // session, which clearing it in the effect would have risked doing a
  // render late.
  //
  // **`failed` is deliberately NOT `resolved`.** A 403 or a dropped
  // connection leaves the question unanswered; treating it as an answer
  // is what made a working HomeKrafter see "Sign in as a HomeKrafter".
  const sellerRecordAnswered =
    !!realSeller && realSeller.userId === activeSessionUserId && !realSeller.failed;
  const sellerRecordFailed =
    !!realSeller && realSeller.userId === activeSessionUserId && realSeller.failed === true;
  const sellerRecordResolved = sellerRecordAnswered;
  const ownSeller = sellerRecordResolved ? realSeller.seller : undefined;

  // A HomeKrafter session exists; whether their `Seller` row has arrived
  // is a separate question, below. `sellerRecordResolved` stays true when
  // the fetch came back *empty* — that is an answer (a corrupt session),
  // not a pending state, and the shell must show the gate for it.
  //
  // `activeSessionUserId` is unconditionally `undefined` in mock mode
  // (line ~815 above) — there is no real token to carry an id, and
  // `seller` itself resolves without one via `resolveDemoSeller` below.
  // Requiring it unconditionally here made `sellerSessionActive`, and
  // therefore `sellerDataReady`, permanently `false` under
  // `NEXT_PUBLIC_USE_MOCK=true` — which is the mode this dev server runs
  // in — so `/seller` and every screen gated on `sellerDataReady`
  // (`MealPlansClient`, `SellerDashboardClient`, ...) never left their
  // loading skeleton. Real mode still requires the id, because that is
  // what scopes the `GET /seller/me` fetch below.
  const sellerSessionActive = signedIn && role === "seller" && (mock || !!activeSessionUserId);
  // Still in flight: not answered *and* not failed. Leaving a failure in
  // this state would swap the old rejection screen for an equally wrong
  // permanent skeleton — the shell needs to be able to offer a retry.
  const sellerResolving =
    !mock && sellerSessionActive && !sellerRecordAnswered && !sellerRecordFailed;
  /** `GET /seller/me` was asked and could not answer. Distinct from "answered no". */
  const sellerLoadFailed = !mock && sellerSessionActive && sellerRecordFailed;

  const seller: Seller | undefined =
    signedIn && role === "seller"
      ? // The real record first. `getSellerByUserId` (mock) is kept only
        // for mock mode and the legacy local-only flip — never as a
        // fallback for a real session, because falling back there is what
        // showed one HomeKrafter another's kitchen.
        ownSeller ??
        (mock && activeSessionUser ? getSellerByUserId(activeSessionUser.id) : undefined) ??
        (mock ? resolveDemoSeller(sellerType) : undefined)
      : undefined;

  // Mock mode keeps the old requirement — its branches read `vendorId` /
  // `seller.id` and cannot answer without them. Real mode does not: the
  // request carries the JWT that scopes it.
  const sellerDataReady = ready && sellerSessionActive && (mock ? !!seller : true);

  const user: User | undefined = !signedIn
    ? undefined
    : activeSessionUser
      ? toAppUser(activeSessionUser)
      : role === "admin"
        ? adminUser
        : role === "seller"
          ? demoSellerUserFor(sellerType ?? "maker")
          : mock
            ? currentUser
            : undefined;

  const value: AuthContextValue = {
    user,
    role: signedIn ? role : undefined,
    seller,
    sellerResolving,
    sellerLoadFailed,
    retrySellerRecord,
    sellerDataReady,
    sellerMode: signedIn && role === "seller" ? sellerMode : undefined,
    isSignedIn: signedIn,
    ready,
    sessionUnverified,
    retrySession,
    busy,
    continueWithPassword,
    requestOtp,
    verifyOtp,
    signInWithEmail,
    signInWithPassword,
    register,
    signInSocial,
    switchToShopping,
    switchToSelling,
    refreshUser,
    refreshSeller,
    changePassword,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
