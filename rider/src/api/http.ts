/**
 * The rider app's HTTP client — adapted from `mobile/src/platform/http.ts`,
 * which is itself a fork of `client/lib/api/http.ts`. `rider/` does not
 * compile `client/lib` (docs/RIDER-APP.md D2), so this is a standalone
 * ~150-line file rather than an aliased shim — the brief's own estimate
 * for "the rider app has its own ~200-line API client."
 *
 * What it keeps from the web/mobile lineage, because each is a rule that
 * took an incident to learn:
 *
 * 1. **Single-flight refresh.** Concurrent 401s from several in-flight
 *    requests trigger exactly one `/auth/refresh` call.
 * 2. **Network failure is never a sign-out** (CLAUDE.md, 2026-09-06):
 *    status `0` (no response), a timeout, and a 5xx all survive — only a
 *    401 with a failed refresh clears the session. A rider losing signal
 *    mid-shift must not be signed out by it.
 * 3. **The two-code offline taxonomy**, via `platform/reachability.ts`.
 * 4. **A `429` is not retried here** — `@nestjs/throttler` returns the
 *    whole remaining window, so sleeping for it inside a fetch is
 *    indistinguishable from a hang.
 *
 * What it does NOT carry from the web/mobile fork: there is no
 * `PASSWORD_CHANGE_REQUIRED` interceptor. A rider signs in by phone OTP
 * only (D3) — nobody issues a rider a temporary password — so that whole
 * class of redirect does not apply here.
 */

import { API_BASE_URL } from "@/platform/env";
import { classify } from "@/platform/reachability";
import { clearSession, getAccessToken, getRefreshToken, updateTokens } from "@/platform/session";
import { currentPath, redirect } from "@/platform/navigation";

const LOGIN_PATH = "/login";

export class ApiError extends Error {
  status: number;
  code: string;
  /** Server-assigned id for a 5xx, present only on those. */
  reference?: string;
  /**
   * The server's own 400 refusal body for `POST /rider/me/submit`, which
   * carries a `missing: string[]` list rather than a plain message. Kept
   * as the raw envelope so a caller that cares (the review screen) can
   * read it without a second parse.
   */
  body?: unknown;
  /**
   * Set only by `api/rider.ts#submitApplication` when `body` is the
   * `POST /rider/me/submit` refusal shape (`{ message, missing }`) — a
   * typed escape hatch rather than a second error class, so the review
   * screen can read `err.missing` without re-parsing `err.body`.
   */
  missing?: string[];

  constructor(status: number, code: string, message: string, reference?: string, body?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.reference = reference;
    this.body = body;
  }
}

/**
 * What a refresh attempt proved. Only `rejected` — the server itself
 * answering 401/403 to the refresh token — means the session is over.
 * A dropped connection or a 5xx proves nothing about the credential, and
 * deleting it on one would sign a rider out in a lift shaft (CLAUDE.md,
 * 2026-09-06: a failed request is never an answer).
 */
export type RefreshOutcome = "refreshed" | "rejected" | "unknown";

let refreshPromise: Promise<RefreshOutcome> | null = null;

export function refreshOnce(): Promise<RefreshOutcome> {
  if (!refreshPromise) {
    refreshPromise = doRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function doRefresh(): Promise<RefreshOutcome> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return "rejected";
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
  } catch {
    return "unknown";
  }
  if (res.status === 401 || res.status === 403) return "rejected";
  if (!res.ok) return "unknown";
  try {
    const data = (await res.json()) as { accessToken: string; refreshToken: string };
    updateTokens(data.accessToken, data.refreshToken);
    return "refreshed";
  } catch {
    return "unknown";
  }
}

function handleSessionExpired(): void {
  clearSession();
  const path = currentPath();
  if (path?.startsWith(LOGIN_PATH)) return;
  redirect(LOGIN_PATH);
}

/**
 * Human-readable copy for a `429`, with the wait when the server states
 * one. Both limits key on client IP, and Indian carrier-grade NAT puts
 * thousands of subscribers behind one address.
 */
function rateLimitMessage(res: Response): string {
  const seconds = Number(res.headers.get("Retry-After"));
  if (Number.isFinite(seconds) && seconds > 0) {
    const wait = seconds >= 60 ? `${Math.ceil(seconds / 60)} minute(s)` : `${seconds} seconds`;
    return `Too many requests. Try again in about ${wait}.`;
  }
  return "Too many requests just now — wait a moment and try again.";
}

export interface RequestOptions {
  /** Attach the bearer token when present. Default `true` — pass `false` for a public endpoint called with no session. */
  auth?: boolean;
  /** Idempotency-Key header — for a future money-mutating endpoint (none in R5a). */
  idempotencyKey?: string;
  /** Extra query params, appended + URL-encoded. */
  query?: Record<string, string | number | boolean | undefined>;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const url = path.startsWith("http") ? path : `${API_BASE_URL}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

async function request<T>(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const { auth = true, idempotencyKey, query, signal } = options;
  const url = buildUrl(path, query);

  const doFetch = async (): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    if (auth) {
      const token = getAccessToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    try {
      return await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal,
      });
    } catch (cause) {
      // A dropped connection or a killed API rejects `fetch` with a
      // `TypeError`, not an HTTP status. Status `0` is deliberately not a
      // plausible HTTP number, so a caller branching on `status >= 500`
      // never mistakes an unreachable server for a failing one.
      if (cause instanceof Error && cause.name === "AbortError") throw cause;

      const kind = await classify();
      throw new ApiError(
        0,
        kind === "server-unreachable" ? "SERVER_UNREACHABLE" : "NETWORK_ERROR",
        kind === "server-unreachable"
          ? "Something on our end isn't responding. This one is us, not you — please try again in a moment."
          : "You appear to be offline. Check your connection and try again.",
      );
    }
  };

  let res = await doFetch();

  if (res.status === 401 && auth) {
    const outcome = await refreshOnce();
    if (outcome === "refreshed") {
      res = await doFetch();
    } else if (outcome === "rejected") {
      handleSessionExpired();
    } else {
      // Could not reach the refresh endpoint: keep the credential, and tell
      // the rider the truth rather than "you're signed out".
      throw new ApiError(
        0,
        "SESSION_UNVERIFIED",
        "We couldn't confirm your sign-in just now. Check your connection and try again.",
      );
    }
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    // A proxy error page (nginx 502) is HTML, not our envelope.
    data = undefined;
    if (res.ok) {
      throw new ApiError(res.status, "BAD_RESPONSE", "We got an answer we couldn't read. Please try again.");
    }
  }

  if (!res.ok) {
    const envelope = data as
      | { error?: { code?: string; message?: string; reference?: string } }
      | undefined;

    const fallback =
      res.status === 429 ? rateLimitMessage(res) : `Request to ${path} failed (${res.status})`;
    const serverMessage = envelope?.error?.message;
    const message =
      res.status === 429 && (!serverMessage || /throttler|too many requests$/i.test(serverMessage))
        ? fallback
        : (serverMessage ?? fallback);
    const reference = envelope?.error?.reference;
    throw new ApiError(
      res.status,
      envelope?.error?.code ?? (res.status === 429 ? "RATE_LIMITED" : "ERROR"),
      reference ? `${message} (reference ${reference})` : message,
      reference,
      data,
    );
  }

  return data as T;
}

export const http = {
  get: <T>(path: string, options?: RequestOptions): Promise<T> => request<T>("GET", path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> =>
    request<T>("POST", path, body ?? {}, options),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> =>
    request<T>("PATCH", path, body ?? {}, options),
  put: <T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> =>
    request<T>("PUT", path, body ?? {}, options),
  delete: <T>(path: string, options?: RequestOptions): Promise<T> =>
    request<T>("DELETE", path, undefined, options),
};
