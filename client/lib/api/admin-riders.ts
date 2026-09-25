import { API_BASE_URL, ApiError, http, isMockMode, refreshSessionNow } from "./http";
import { classifyAndReport } from "./unreachable";
import { getAccessToken, isAccessTokenStale } from "@/lib/auth/session";
import {
  riderSettingsFromWire,
  riderSettingsToWire,
  type RiderContactSettings,
} from "@/lib/admin-riders/rider-settings";
import type {
  AdminRiderDetail,
  AdminRiderPage,
  RiderCashAdjustmentResult,
  RiderDocumentKind,
  RiderStatus,
} from "@/lib/types/rider-admin";

/**
 * The rider review queue and detail (R4) — `/admin/riders*`.
 *
 * **Mock mode has no riders, and this file does not invent any.** A rider
 * is a real person's name, phone, Aadhaar digits and bank account; a
 * plausible-looking fixture on the panel that reviews them would be worse
 * than an empty one. So a **read** answers empty (the screen says it needs
 * the live API) and a **write** throws `501 MOCK_UNSUPPORTED` — never a
 * quiet success that changed nothing.
 *
 * **Every write here rethrows its refusal** (`silent-failure.spec.ts`, the
 * M36 rule). The server's sentence — "Every required document has to be
 * approved…", "A delivery is still in flight" — is the only thing telling
 * an admin what to do next.
 */

function mockUnsupported(): ApiError {
  return new ApiError(
    501,
    "MOCK_UNSUPPORTED",
    "This needs the live API. Riders exist only on a real server, so nothing can be changed in mock mode.",
  );
}

function riderPath(id: string, tail = ""): string {
  return `/admin/riders/${encodeURIComponent(id)}${tail}`;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export interface ListAdminRidersParams {
  /**
   * Omit to let the server default (`under_review` — and, with `q` or
   * `deletionRequested`, every status). `all` is every status spelled out,
   * which is what a search sends. Not sent with `deletionRequested`.
   */
  status?: RiderStatus | "all";
  deletionRequested?: boolean;
  /**
   * A name, phone or id prefix (round-2 contract S-2). **The server accepts 2
   * to 80 characters and answers a 400 outside that**, so the caller builds
   * this with `searchTerm()` (`lib/admin-riders/riders-queue.ts`), which
   * returns `undefined` for anything shorter — a half-typed search must not
   * reach the network. Narrows within an explicit `status`, and with `status`
   * omitted or `all` it looks at every status.
   */
  q?: string;
  page?: number;
  pageSize?: number;
  signal?: AbortSignal;
}

export async function listAdminRiders(params: ListAdminRidersParams = {}): Promise<AdminRiderPage> {
  if (isMockMode()) {
    return { items: [], total: 0, page: params.page ?? 1, pageSize: params.pageSize ?? 20 };
  }
  return http.get<AdminRiderPage>("/admin/riders", {
    query: {
      status: params.status,
      deletionRequested: params.deletionRequested ? true : undefined,
      q: params.q,
      page: params.page,
      pageSize: params.pageSize,
    },
    signal: params.signal,
  });
}

/**
 * One rider, whole. **`revealBank` is the only way the full account number
 * leaves masked, and the server writes an audit row for it** — so nothing
 * passes it on load; it is a button. A 404 throws (the screen tells "no
 * such rider" from "could not load" by status).
 */
export async function getAdminRider(
  id: string,
  options: { revealBank?: boolean; signal?: AbortSignal } = {},
): Promise<AdminRiderDetail | undefined> {
  if (isMockMode()) return undefined;
  return http.get<AdminRiderDetail>(riderPath(id), {
    query: { reveal: options.revealBank ? "bank" : undefined },
    signal: options.signal,
  });
}

// ---------------------------------------------------------------------------
// Decisions — each is one guarded transition on the server (409 with a sentence otherwise)
// ---------------------------------------------------------------------------

export async function approveRider(id: string): Promise<void> {
  if (isMockMode()) throw mockUnsupported();
  await http.post<unknown>(riderPath(id, "/approve"), {});
}

export async function rejectRider(id: string, reason: string): Promise<void> {
  if (isMockMode()) throw mockUnsupported();
  await http.post<unknown>(riderPath(id, "/reject"), { reason });
}

export async function suspendRider(id: string, reason: string): Promise<void> {
  if (isMockMode()) throw mockUnsupported();
  await http.post<unknown>(riderPath(id, "/suspend"), { reason });
}

export async function reinstateRider(id: string): Promise<void> {
  if (isMockMode()) throw mockUnsupported();
  await http.post<unknown>(riderPath(id, "/reinstate"), {});
}

/**
 * Ends a rider's time on the platform (R4): offline, offers cancelled,
 * sessions revoked, `exitedAt` stamped. **Deletes and anonymises nothing**
 * — statutory retention needs a lawyer's procedure, and no code here
 * pretends otherwise.
 */
export async function deactivateRider(id: string, reason: string): Promise<void> {
  if (isMockMode()) throw mockUnsupported();
  await http.post<unknown>(riderPath(id, "/deactivate"), { reason });
}

/** Stamps `govRegisteredAt = now`. 409 when already stamped or the rider was never approved. */
export async function markRiderGovRegistered(id: string): Promise<void> {
  if (isMockMode()) throw mockUnsupported();
  await http.post<unknown>(riderPath(id, "/gov-registered"), {});
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

export async function approveRiderDocument(id: string, kind: RiderDocumentKind): Promise<void> {
  if (isMockMode()) throw mockUnsupported();
  await http.patch<unknown>(riderPath(id, `/documents/${encodeURIComponent(kind)}`), { status: "approved" });
}

/** A rejection needs a reason (`ReviewDocumentDto`): it reaches the rider verbatim. */
export async function rejectRiderDocument(id: string, kind: RiderDocumentKind, note: string): Promise<void> {
  if (isMockMode()) throw mockUnsupported();
  await http.patch<unknown>(riderPath(id, `/documents/${encodeURIComponent(kind)}`), {
    status: "rejected",
    note,
  });
}

// ---------------------------------------------------------------------------
// Cash
// ---------------------------------------------------------------------------

/** `PATCH /admin/riders/:id/cash-limit` — `riders` scope; audited with before/after. */
export async function setRiderCashLimit(id: string, amount: number): Promise<void> {
  if (isMockMode()) throw mockUnsupported();
  await http.patch<unknown>(riderPath(id, "/cash-limit"), { amount });
}

/**
 * `PUT /admin/riders/:id/cash-adjustment` — **`finance` scope**, and a
 * direct write to the cash ledger.
 *
 * `amount` is signed: positive adds to what the rider owes, negative
 * reduces it. **The `Idempotency-Key` is minted once per operation by the
 * caller** (when the confirm step opens), never here and never per click:
 * a per-click key does nothing for the retry a timeout provokes, which is
 * the double-write this header exists to stop.
 */
export async function adjustRiderCash(
  id: string,
  body: { amount: number; note: string },
  idempotencyKey: string,
): Promise<RiderCashAdjustmentResult> {
  if (isMockMode()) throw mockUnsupported();
  return http.put<RiderCashAdjustmentResult>(riderPath(id, "/cash-adjustment"), body, { idempotencyKey });
}

// ---------------------------------------------------------------------------
// Bytes — a KYC photo and the gig-worker CSV
// ---------------------------------------------------------------------------

/**
 * Not on `http.ts`: that helper reads every body as JSON, and these two
 * answers are an image and a CSV. The bytes are fetched **with the auth
 * header** and handed back as a `Blob`, because neither may be a link —
 * a KYC photo behind an `href` is a URL an admin can paste into a chat,
 * and the whole point of streaming it through the API is that no such URL
 * exists (`RiderDocumentsService`).
 *
 * The token goes through `http.ts`'s one refresh — same lock, same re-read
 * of storage, same three-way answer — for the reason `uploads.ts` spells
 * out: a hand-rolled refresh here could spend a refresh token another tab
 * already rotated. It never clears the session, whatever happens; the next
 * ordinary request runs the same refresh and does that if it must.
 */
async function tokenAfterRefresh(): Promise<string> {
  const outcome = await refreshSessionNow();
  if (outcome === "ok") {
    const token = getAccessToken();
    if (token) return token;
  }
  if (outcome === "unavailable") {
    throw new ApiError(
      0,
      "SESSION_UNVERIFIED",
      "We couldn't check your sign-in just now, so nothing was fetched. Try again in a moment.",
    );
  }
  throw new ApiError(401, "UNAUTHORIZED", "Your session expired — sign in again.");
}

async function sendAuthed(url: string, token: string | null, accept: string): Promise<Response> {
  const headers: Record<string, string> = { Accept: accept };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    // `no-store` on the request too: the browser's own disk cache must not
    // keep somebody's Aadhaar photo (the server sends it on the response).
    return await fetch(url, { headers, cache: "no-store" });
  } catch (cause) {
    if (cause instanceof Error && cause.name === "AbortError") throw cause;
    // Asks whether our own origin still answers, so "you are offline" and
    // "we are broken" stay different sentences (`ERROR-HANDLING.md`).
    const kind = await classifyAndReport(url);
    throw kind === "server-unreachable"
      ? new ApiError(
          0,
          "SERVER_UNREACHABLE",
          "Something on our end isn't responding. This one is us, not you — please try again in a moment.",
        )
      : new ApiError(0, "NETWORK_ERROR", "You appear to be offline. Check your connection and try again.");
  }
}

async function errorFrom(res: Response, path: string): Promise<ApiError> {
  let envelope: { error?: { code?: string; message?: string; reference?: string } } | undefined;
  try {
    envelope = (await res.json()) as typeof envelope;
  } catch {
    envelope = undefined;
  }
  const message =
    envelope?.error?.message ??
    (res.status === 429
      ? "Too many requests just now — wait a moment and try again."
      : `Request to ${path} failed (${res.status})`);
  const reference = envelope?.error?.reference;
  return new ApiError(
    res.status,
    envelope?.error?.code ?? (res.status === 429 ? "RATE_LIMITED" : "ERROR"),
    reference ? `${message} (reference ${reference})` : message,
    reference,
  );
}

async function fetchAuthedBlob(path: string, accept: string, expect: "image/" | "text/"): Promise<Blob> {
  const url = `${API_BASE_URL}${path}`;
  let token = getAccessToken();
  if (token && isAccessTokenStale(token)) token = await tokenAfterRefresh();

  let res = await sendAuthed(url, token, accept);
  // One retry, and only when a token was sent: a token revoked or rotated
  // since, another tab having refreshed. Not a loop.
  if (res.status === 401 && token) res = await sendAuthed(url, await tokenAfterRefresh(), accept);
  if (!res.ok) throw await errorFrom(res, path);

  const blob = await res.blob();
  // A proxy that answers 200 with an HTML page would otherwise render as a
  // broken image or a "CSV" that is a web page — say so instead.
  if (!blob.type.startsWith(expect)) {
    throw new ApiError(502, "UNEXPECTED_RESPONSE", "The server answered with something that isn't the file we asked for. Try again, and tell us if it keeps happening.");
  }
  return blob;
}

/**
 * The bytes of one KYC photo. **Every call is an audit row on the server**
 * (`rider.document_view`), so it is only ever made from a "Show" button —
 * opening a rider's page must not view a single document.
 */
export async function fetchRiderDocumentImage(id: string, kind: RiderDocumentKind): Promise<Blob> {
  if (isMockMode()) throw mockUnsupported();
  return fetchAuthedBlob(riderPath(id, `/documents/${encodeURIComponent(kind)}/file`), "image/*", "image/");
}

/**
 * The gig-worker registry CSV for a range of calendar days — onboard and
 * exit events. Audited server-side with the range and the row count, never
 * the rows. The column set is a best reading of the government portal's
 * upload template and **has to be checked against it** before a file is
 * uploaded there.
 */
export async function downloadGigRegistryCsv(from: string, to: string): Promise<Blob> {
  if (isMockMode()) throw mockUnsupported();
  const qs = new URLSearchParams({ from, to });
  return fetchAuthedBlob(`/admin/riders/export/gig-registry?${qs.toString()}`, "text/csv", "text/");
}

// ---------------------------------------------------------------------------
// Rider settings on /admin/settings (round-2 contract S-6)
// ---------------------------------------------------------------------------

/**
 * The three rider settings — support phone, emergency phone, company UPI id
 * — read from `GET /admin/settings`, which carries them beside every other
 * platform value under their `rider.*` names.
 *
 * **Not `getPlatformSettings`, on purpose.** That one swallows a failure into
 * `undefined`, so a dropped connection and "no such setting" look the same,
 * and a screen that cannot tell them apart shows blank boxes over real
 * values (the M39 shape). This read **throws** a failure and answers
 * `undefined` for exactly one thing: there is nothing to edit here — mock
 * mode, or a server older than S-6 that does not send the keys. The screen
 * says so in a sentence instead of offering three empty fields that would
 * save into nothing.
 */
export async function getRiderContactSettings(signal?: AbortSignal): Promise<RiderContactSettings | undefined> {
  if (isMockMode()) return undefined;
  const body = await http.get<unknown>("/admin/settings", { signal });
  return riderSettingsFromWire(body);
}

/**
 * Saves the fields in `patch` — **only those**: the server writes just the
 * keys it is sent, so the rest of the settings page (and any rider value
 * nobody touched) is left exactly as it was. A blank string removes a
 * setting. The server checks the shape and its refusal — "The rider support
 * phone must be an international number such as +911800123456 …" — is thrown
 * as it came, for the screen to show as written. Returns what the server now
 * holds. Audited server-side (`platform_settings.update`).
 */
export async function updateRiderContactSettings(patch: Partial<RiderContactSettings>): Promise<RiderContactSettings> {
  if (isMockMode()) throw mockUnsupported();
  const body = await http.patch<unknown>("/admin/settings", riderSettingsToWire(patch));
  const stored = riderSettingsFromWire(body);
  if (!stored) {
    throw new ApiError(
      502,
      "UNEXPECTED_RESPONSE",
      "The server answered but did not say what the rider settings now are. Reload the page to check them.",
    );
  }
  return stored;
}
