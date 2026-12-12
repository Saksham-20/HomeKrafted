/**
 * Server state — TanStack Query over the shared `lib/api` functions,
 * unchanged.
 *
 * The point of using it at all is that order tracking needs polling and
 * every list needs pull-to-refresh, and hand-rolling either produces the
 * loop that keeps running in the background. What needs deciding here is
 * the policy, because the defaults are wrong for this API in three ways.
 *
 * **1. A refusal is an answer, and must never be retried.** The server
 * says no on purpose — sold out, delisted, not yours, sign in again — and
 * each refusal carries the sentence saying what to do next. Retrying a
 * 4xx three times turns one clear message into a four-second wait
 * followed by the same message. Only a *status 0* (the two-code
 * unreachable taxonomy from `platform/reachability.ts`) and a 5xx are
 * worth trying again.
 *
 * **2. A 429 is never retried, at any level.** `@nestjs/throttler`
 * returns the whole remaining window — measured at 60s on this server —
 * so a retry inside it cannot succeed and only spends the budget again.
 * Worse, both limits key on **client IP**, and Indian carrier-grade NAT
 * puts thousands of subscribers behind one address: an app that retries
 * on 429 can 429 an entire carrier rather than one user (F6). The floor
 * on any poll is 30 seconds for the same reason.
 *
 * **3. Only public catalogue data is persisted to disk.** Offline cache
 * is worth having on this network, but AsyncStorage on Android is a
 * plaintext file readable by anything with a root shell or an ADB backup.
 * A cached product list is a catalogue anybody could have browsed; a
 * cached order list is somebody's address, their name and what they eat.
 * So `PERSISTED_ROOTS` is an allowlist and the default is **not**
 * persisted — the opposite direction from "cache everything and exclude
 * the sensitive bits", which fails open the first time somebody adds a
 * query key nobody thought about.
 */
import { QueryClient, type Query } from "@tanstack/react-query";

import { ApiError } from "@/platform/http";

/** The slowest a foreground poll may run. Carrier NAT makes this a real limit, not a courtesy. */
export const POLL_FLOOR_MS = 30_000;

const MAX_RETRIES = 2;

/**
 * Query-key roots whose data is public catalogue and may be written to
 * disk. Anything absent is memory-only.
 *
 * Add a root here only after answering: would I be comfortable with this
 * sitting in a plaintext file on a shared or rooted device?
 */
export const PERSISTED_ROOTS = new Set([
  "products",
  "vendors",
  "categories",
  "occasions",
  "collections",
  "snacks",
  "meal-plans",
  "settings",
]);

export function isRetryable(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  // Status 0 is our own code for "no response at all" — offline, or our
  // box is down. Deliberately not a plausible HTTP number, so this test
  // cannot collide with a real status.
  if (err.status === 0) return true;
  if (err.status === 429) return false;
  return err.status >= 500;
}

export function shouldPersist(query: Query): boolean {
  const root = query.queryKey[0];
  return typeof root === "string" && PERSISTED_ROOTS.has(root);
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => failureCount < MAX_RETRIES && isRetryable(error),
        // Exponential, and it starts above a second: on a metered mobile
        // connection a fast retry is a second failed request, not a
        // second chance.
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
        // The catalogue is fetched a page of 100 at a time and filtered
        // on the device, so re-fetching on every screen focus would be a
        // round trip to render the same list.
        staleTime: 60_000,
        gcTime: 24 * 60 * 60 * 1000,
        // The app decides when to refetch; a window-focus refetch has no
        // meaning on a phone and fires on every alert dismissal.
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
      },
      mutations: {
        // A mutation is a deliberate act with a body. Retrying one
        // automatically is how a single tap becomes two orders — every
        // money path already mints an Idempotency-Key once per operation,
        // and a retry that reuses it is fine, but nothing here should
        // decide that on the caller's behalf.
        retry: false,
        // The same rule, met from the other side. The default is `online`:
        // with `onlineManager` reading offline (`QueryProvider` feeds it from
        // NetInfo) a mutation is *paused* — `mutateAsync` neither resolves
        // nor rejects, the screen sits on its busy state with its buttons
        // disabled, and when the connection returns the request fires
        // unattended, with no screen left to hear the answer. That is a
        // deferred automatic retry of a deliberate act: "Return items to
        // cart" would cancel the order and rebuild the basket while the
        // buyer is somewhere else. `always` sends it now and lets the
        // transport fail it (`ApiError` status 0), which every caller already
        // words — the same way `payOrder` and the Razorpay calls, which never
        // went through here, already behave.
        networkMode: "always",
      },
    },
  });
}
