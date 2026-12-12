/**
 * "Your connection is down" versus "we are broken", on a phone — the
 * shim Metro puts in place of `client/lib/api/unreachable.ts`.
 *
 * The web module's two-code taxonomy is the whole point of
 * `docs/ERROR-HANDLING.md` and it survives here unchanged: a visitor is
 * never told to check a connection that is working. What cannot survive
 * is how it answers the question. The web asks whether *the page's own
 * origin* still responds; an app has no page origin, `navigator.onLine`
 * does not exist, and `fetch("/favicon.ico")` has no base to resolve
 * against.
 *
 * So the probe becomes two absolute questions:
 *
 * 1. **Does this device have a network at all?** `NetInfo`'s
 *    `isInternetReachable` is the honest field — `isConnected` is link
 *    state and reads `true` on a captive portal, the same trap
 *    `navigator.onLine` was on the web.
 *
 * 2. **Is the server actually well?** `GET /health/db`, on an absolute
 *    path off the API's origin. Two corrections live in that sentence
 *    (E16). `/health` is **liveness only**, so a Postgres outage reports
 *    healthy and the app would tell the user *they* are offline — which
 *    `docs/ERROR-HANDLING.md` explicitly bans. And it is served
 *    **outside** the `api/v1` prefix (`server/src/main.ts:88` excludes
 *    `health` and `health/db`), so `${API_BASE_URL}/health` is a 404 and
 *    would classify every outage as "we are broken" whether or not we
 *    were.
 *
 * Nothing here throws or blocks. A diagnostic that breaks the error path
 * makes an outage worse.
 */

import NetInfo from "@react-native-community/netinfo";

import { API_ORIGIN, API_BASE_URL, WEB_ORIGIN } from "./env";

/** How long the reachability probe may take. Short: a person is waiting. */
const PROBE_TIMEOUT_MS = 2500;

/** Don't beacon the same fault over and over. The web caps per page load; an app has no page loads. */
const MAX_REPORTS_PER_SESSION = 10;
let reportsSent = 0;

/**
 * A classification costs a network round trip, and a failing screen
 * usually fails several requests at once. Reuse a recent verdict rather
 * than probing once per rejected call.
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
    // Undefined means "we were not told", which is not the same as "no"
    // — the absence rule this codebase applies everywhere else.
    if (state.isInternetReachable === null || state.isInternetReachable === undefined) {
      return state.isConnected === false ? false : undefined;
    }
    return state.isInternetReachable;
  } catch {
    return undefined;
  }
}

/**
 * Classify a rejected `fetch`, and report it when the fault looks like
 * ours. Returns the classification so the caller can choose its wording.
 */
export async function classifyAndReport(target: string): Promise<Reachability> {
  const now = Date.now();
  if (lastVerdict && now - lastVerdict.at < CLASSIFY_COOLDOWN_MS) return lastVerdict.kind;

  const online = await deviceHasNetwork();
  if (online === false) {
    lastVerdict = { at: now, kind: "offline" };
    return "offline";
  }

  // The device believes it has a network (or would not say). Ask the
  // server whether it is well. A refusal *with a status* is still an
  // answer — the box is up and something inside it is not, which is
  // squarely our fault and not the visitor's.
  const health = await withTimeout(`${API_ORIGIN}/health/db`);
  const kind: Reachability = health ? "server-unreachable" : online === true ? "server-unreachable" : "offline";

  if (kind === "server-unreachable") {
    void report({
      kind: "api-unreachable",
      message: health
        ? `fetch rejected while /health/db answered ${health.status}`
        : "fetch rejected while the device reported a working network",
      target,
      online,
      selfReachable: Boolean(health),
    });
  }

  lastVerdict = { at: now, kind };
  return kind;
}

export interface ClientErrorReport {
  kind: string;
  message?: string;
  target?: string;
  online?: boolean;
  selfReachable?: boolean;
}

/**
 * Fire-and-forget beacon. Never throws, never awaited by a render path.
 *
 * It goes to `/client-errors` on the **web** origin, which is the native
 * twin of the web module's rule: report to something other than the thing
 * that just failed. On the web that meant "a Next route rather than the
 * API"; here the Next app is a genuinely separate process from the API,
 * so the same property holds even though the URL is now absolute.
 */
export async function report(entry: ClientErrorReport): Promise<void> {
  if (reportsSent >= MAX_REPORTS_PER_SESSION) return;
  reportsSent += 1;

  const body = JSON.stringify({
    ...entry,
    page: "native",
    apiBase: API_BASE_URL,
  });

  await withTimeout(`${WEB_ORIGIN}/client-errors`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

/** Test-only reset. Never called from app code. */
export function __resetReachabilityForTests(): void {
  reportsSent = 0;
  lastVerdict = null;
}
