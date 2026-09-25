/**
 * The little of a browser that `lib/api/http.ts`, `lib/auth/session.ts` and
 * `lib/api/unreachable.ts` ask for, so the REAL modules run in Node.
 *
 * **Why this and nothing more.** `http.ts` decides whether it is "in the
 * browser" with `typeof window !== "undefined"`: without a `window` it takes
 * its token from a Server Component's cookie (`next/headers`) and never
 * refreshes one, which is not the path an admin's browser takes. The admin
 * panel is a client-side app, so the run gives those modules the four things a
 * browser gives them and leaves every line of them untouched:
 *
 * - `window.localStorage` — a `Map`. `session.ts` keeps the token pair here,
 *   and re-reads it under the refresh lock.
 * - `window.location` — with a `href` **setter that records instead of
 *   navigating**. `http.ts` sends the browser to `/login` when a session ends
 *   and to `/set-password` on a forced password change; the run asserts it was
 *   never sent anywhere (`navigations()`).
 * - `navigator.locks.request` — a real per-name queue, so two concurrent
 *   refreshes serialise exactly as Web Locks make two tabs do. Node has no
 *   Web Locks, and `session.ts` runs the work unguarded without them, which
 *   would not exercise the single-flight refresh.
 * - `document.cookie` — `session.ts` mirrors the access token into a cookie.
 *
 * And one thing that is not a browser API but is a browser *fact*: a relative
 * URL (`/favicon.ico`, `/client-errors`) resolves against the page's own
 * origin. `unreachable.ts` probes the page's origin to tell "you are offline"
 * from "we are broken"; here the page's origin is the API server's host, so a
 * dead API path reads as "we are broken" — the case that matters.
 *
 * **Not stubbed:** `fetch`, `Headers`, `Response`, `Blob` — Node's own.
 */

export interface BrowserShim {
  /** Every URL `window.location.href` was assigned — a redirect the browser would have followed. */
  navigations(): readonly string[];
  resetNavigations(): void;
  /** What `document.cookie` was last set to (`session.ts` mirrors the access token there). */
  cookie(): string;
  /** The raw `localStorage` contents, for a check that a session really was written and removed. */
  storage(): ReadonlyMap<string, string>;
}

let installed: BrowserShim | null = null;

/** A real named-lock queue: `request(name, cb)` waits for the previous holder of `name` to finish. */
function makeLocks() {
  const tails = new Map<string, Promise<unknown>>();
  return {
    request<T>(name: string, callback: () => Promise<T> | T): Promise<T> {
      const previous = tails.get(name) ?? Promise.resolve();
      const run = previous.then(
        () => callback(),
        () => callback(),
      );
      tails.set(
        name,
        run.catch(() => undefined),
      );
      return run;
    },
  };
}

function define(name: string, value: unknown): void {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true, enumerable: false });
}

/**
 * Idempotent. Call before importing `lib/api/http.ts` or `lib/auth/session.ts`:
 * `session.ts` registers its `storage` listener at import time, only when a
 * `window` exists.
 */
export function installBrowser(pageOrigin: string): BrowserShim {
  if (installed) return installed;

  const store = new Map<string, string>();
  const redirects: string[] = [];
  let cookie = "";
  const origin = pageOrigin.replace(/\/$/, "");

  const localStorage = {
    getItem: (key: string) => (store.has(key) ? (store.get(key) as string) : null),
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  };

  const location = {
    origin,
    pathname: "/admin/riders",
    search: "",
    get href() {
      return `${origin}/admin/riders`;
    },
    set href(value: string) {
      redirects.push(value);
    },
  };

  const listeners: Array<{ type: string; listener: unknown }> = [];
  const win = {
    localStorage,
    location,
    addEventListener: (type: string, listener: unknown) => void listeners.push({ type, listener }),
    removeEventListener: () => undefined,
  };

  define("window", win);
  define("navigator", { onLine: true, locks: makeLocks() });
  define("document", {
    get cookie() {
      return cookie;
    },
    set cookie(value: string) {
      cookie = value;
    },
  });

  // A relative URL is the page's own origin.
  const realFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === "string" && input.startsWith("/")) return realFetch(`${origin}${input}`, init);
    return realFetch(input, init);
  }) as typeof fetch;

  installed = {
    navigations: () => redirects,
    resetNavigations: () => void (redirects.length = 0),
    cookie: () => cookie,
    storage: () => store,
  };
  return installed;
}

export function browser(): BrowserShim {
  if (!installed) throw new Error("the browser shim was not installed — test-contract/setup.ts runs it before every contract file");
  return installed;
}
