/**
 * The one indirection between the HTTP layer and the router. Copied from
 * `mobile/src/platform/navigation.ts`.
 *
 * `api/http.ts` has to send somebody to `/login` when a refresh fails, and
 * it is imported by every `src/api/*` module — including from jest, where
 * no router is mounted. Importing `expo-router` there would make every
 * one of those modules require a navigation container to be tested.
 *
 * The root layout registers the real navigator once at boot; before that,
 * a redirect is recorded rather than dropped (a stored session whose
 * refresh token was revoked while the app was closed is a real case that
 * can fire during the very first render).
 */

export type Navigate = (path: string) => void;

let navigate: Navigate | null = null;
let readPath: (() => string | null) | null = null;
let pending: string | null = null;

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
