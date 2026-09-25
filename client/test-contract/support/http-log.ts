/**
 * A record of every request the client's `lib/api/**` modules make to the API,
 * so the run can prove it exercised every route those modules are able to call
 * (`routes.ts` derives that list from the source), and can assert on what the
 * client actually put on the wire — a query string that must NOT carry a
 * `status`, an `Idempotency-Key` that must be there.
 *
 * **Only the client's own traffic is recorded.** `rawFetch` is `fetch` as it
 * was before this module patched it; the operator (`support/admin.ts`) and the
 * run's own probes use it, so an admin fixture being seeded through a raw route
 * never counts as the client calling that route. Everything else — `http.ts`,
 * its refresh, `fetchAuthedBlob` — goes through the patched `fetch` and is
 * recorded.
 *
 * Install this **before** `installBrowser`: the browser shim wraps whatever
 * `fetch` is current to resolve relative URLs, and the recorder replaces
 * `fetch` outright with a wrapper around the original.
 */

/** Captured when this module first loads, which is before `installRecorder` runs. */
export const rawFetch: typeof fetch = globalThis.fetch.bind(globalThis);

export interface RecordedRequest {
  method: string;
  /** The URL's path, with the `/api/v1` prefix removed and the query string dropped. */
  path: string;
  /** The query string without its `?`, as sent. */
  search: string;
  status: number;
  /** The `Idempotency-Key` header, when the client sent one. */
  idempotencyKey?: string;
}

const requests: RecordedRequest[] = [];
let installed = false;

function headerOf(init: RequestInit | undefined, name: string): string | undefined {
  const headers = init?.headers;
  if (!headers) return undefined;
  if (headers instanceof Headers) return headers.get(name) ?? undefined;
  if (Array.isArray(headers)) return headers.find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];
  const record = headers as Record<string, string>;
  const key = Object.keys(record).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? record[key] : undefined;
}

export function installRecorder(): void {
  if (installed) return;
  installed = true;
  const base = process.env.CONTRACT_API_URL ?? "";
  const basePath = base ? new URL(base).pathname.replace(/\/$/, "") : "";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await rawFetch(input, init);
    try {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (base !== "" && url.href.startsWith(base)) {
        requests.push({
          method: (init?.method ?? "GET").toUpperCase(),
          path: url.pathname.slice(basePath.length) || "/",
          search: url.search.replace(/^\?/, ""),
          status: response.status,
          idempotencyKey: headerOf(init, "idempotency-key"),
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

/** Requests recorded since `mark` (a previous `recordedRequests().length`), for a step that asserts on what it alone sent. */
export function requestsSince(mark: number): RecordedRequest[] {
  return requests.slice(mark);
}
