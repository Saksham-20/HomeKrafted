/**
 * "Your connection is down" versus "we are broken", on a phone. Adapted
 * from `mobile/src/platform/reachability.ts` — same two-code taxonomy
 * (`docs/ERROR-HANDLING.md`): a rider is never told to check a connection
 * that is working, and a rider is more likely than a desktop shopper to
 * be on a genuinely bad connection while it matters most (mid-delivery).
 *
 * Two absolute questions, because there is no page origin to probe here:
 *
 * 1. **Does this device have a network at all?** `NetInfo`'s
 *    `isInternetReachable` — `isConnected` is link state and reads `true`
 *    on a captive portal.
 * 2. **Is the server actually well?** `GET /health/db`, outside the
 *    `/api/v1` prefix. `/health` alone is liveness-only and would report
 *    healthy through a Postgres outage.
 */

import NetInfo from "@react-native-community/netinfo";

import { API_ORIGIN } from "./env";

/** How long the reachability probe may take. Short: a person is waiting. */
const PROBE_TIMEOUT_MS = 2500;

/**
 * A classification costs a network round trip, and a failing screen
 * usually fails several requests at once. Reuse a recent verdict.
 */
const CLASSIFY_COOLDOWN_MS = 10_000;
let lastVerdict: { at: number; kind: Reachability } | null = null;

export type Reachability = "offline" | "server-unreachable" | "unknown";

async function withTimeout(url: string, init?: RequestInit): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: controller.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function deviceHasNetwork(): Promise<boolean | undefined> {
  try {
    const state = await NetInfo.fetch();
    // `isInternetReachable` is `null` until NetInfo has finished probing.
    // Undefined means "we were not told", not "no" — the absence rule
    // this codebase applies everywhere else.
    if (state.isInternetReachable === null || state.isInternetReachable === undefined) {
      return state.isConnected === false ? false : undefined;
    }
    return state.isInternetReachable;
  } catch {
    return undefined;
  }
}

/** Classify a rejected `fetch`. Returns the classification so the caller can choose its wording. */
export async function classify(): Promise<Reachability> {
  const now = Date.now();
  if (lastVerdict && now - lastVerdict.at < CLASSIFY_COOLDOWN_MS) return lastVerdict.kind;

  const online = await deviceHasNetwork();
  if (online === false) {
    lastVerdict = { at: now, kind: "offline" };
    return "offline";
  }

  const health = await withTimeout(`${API_ORIGIN}/health/db`);
  const kind: Reachability = health ? "server-unreachable" : online === true ? "server-unreachable" : "offline";
  lastVerdict = { at: now, kind };
  return kind;
}

/** Test-only reset. Never called from app code. */
export function __resetReachabilityForTests(): void {
  lastVerdict = null;
}
