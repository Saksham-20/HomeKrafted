/**
 * The one indirection between the HTTP layer and the router.
 *
 * `platform/http.ts` has to send somebody to `/set-password` (a 403
 * `PASSWORD_CHANGE_REQUIRED`) or to `/login` (a refresh that failed), and
 * it is imported by ~30 shared `lib/api` modules — including from jest,
 * where no router is mounted. Importing `expo-router` there would make
 * every one of those modules require a navigation container to be tested.
 *
 * So the root layout registers the real navigator once at boot and this
 * module holds it. Before registration the calls are recorded rather than
 * dropped: a redirect that fires during the first render of the app is a
 * real case (a stored session whose refresh token was revoked while the
 * app was closed), and losing it silently is how M39's closed loop —
 * a HomeKrafter looking at "sign in as a HomeKrafter" with no form —
 * happened on the web.
 */

export type Navigate = (path: string) => void;

let navigate: Navigate | null = null;
let readPath: (() => string | null) | null = null;
let pending: string | null = null;

/**
 * Called once from the root layout with `router.replace` and a reader for
 * the current route. The second half exists because `handleSessionExpired`
 * carries the destination forward — a refresh token revoked mid-checkout
 * must not drop somebody at their account overview after signing in.
 */
export function registerNavigator(fn: Navigate, currentPath?: () => string | null): void {
  navigate = fn;
  readPath = currentPath ?? null;
  if (pending) {
    const path = pending;
    pending = null;
    fn(path);
  }
}

export function resetNavigator(): void {
  navigate = null;
  readPath = null;
  pending = null;
}

/** The route the app is on, or `null` before the router has mounted. */
export function currentPath(): string | null {
  try {
    return readPath?.() ?? null;
  } catch {
    return null;
  }
}

/** The most recent redirect that could not be delivered — read by tests. */
export function pendingRedirect(): string | null {
  return pending;
}

export function redirect(path: string): void {
  if (navigate) {
    navigate(path);
    return;
  }
  pending = path;
}
