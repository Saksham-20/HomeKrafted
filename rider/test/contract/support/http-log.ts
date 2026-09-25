/**
 * A record of every request the rider app makes to the API, so the run can
 * prove it exercised every route the app's `src/api/**` modules are able to
 * call (`routes.ts` derives that list from the source).
 *
 * **Only the app's own traffic is recorded.** `rawFetch` is `fetch` as it was
 * before this module patched it; the operator (`support/admin.ts`) and the
 * run's own probes use it, so an admin approving a rider never counts as the
 * app calling that route. Everything else — the app's `http.ts`, the refresh,
 * and the XHR shim the upload modules send through — goes through the patched
 * `fetch` and is recorded.
 */

/** Captured at the moment this module first loads, which is before `installRecorder` runs. */
export const rawFetch: typeof fetch = globalThis.fetch.bind(globalThis);

export interface RecordedRequest {
  method: string;
  /** The URL's path, with the `/api/v1` prefix removed and the query string dropped. */
  path: string;
  status: number;
}

const requests: RecordedRequest[] = [];
let installed = false;

export function installRecorder(): void {
  if (installed) return;
  installed = true;
  const base = process.env.CONTRACT_API_URL ?? "";
  const basePath = base ? new URL(base).pathname.replace(/\/$/, "") : "";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await rawFetch(input, init);
    try {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      const isApi = base !== "" && url.href.startsWith(base);
      if (isApi) {
        requests.push({
          method: (init?.method ?? "GET").toUpperCase(),
          path: url.pathname.slice(basePath.length) || "/",
          status: response.status,
        });
      }
    } catch {
      // A request whose URL cannot be parsed is not one the recorder can name; the request itself is unaffected.
    }
    return response;
  }) as typeof fetch;
}

export function recordedRequests(): readonly RecordedRequest[] {
  return requests;
}
