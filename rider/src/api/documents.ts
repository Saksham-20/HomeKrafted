/**
 * Uploading one KYC document photo. Adapted from `mobile/src/platform/
 * upload.ts` for `POST /rider/documents/:kind` (docs/RIDER-APP.md R1).
 *
 * Two things carried over from that file, both forced rather than stylistic:
 *
 * * **`XMLHttpRequest`, not `fetch`.** `api/http.ts` JSON-encodes bodies,
 *   so multipart cannot go through it; `fetch` also cannot report upload
 *   progress, which on a document photo over mobile data is worth
 *   showing.
 * * **The Android `content://` trap.** A camera capture hands back a
 *   `content://media/...` URI, not a file path. React Native's `FormData`
 *   handles it, but only when the part is the exact `{ uri, name, type }`
 *   triple below — a bare string or a missing `type` uploads nothing on a
 *   real device while succeeding locally.
 *
 * **No URL ever comes back.** Per R1: the server never returns a document
 * URL, only `{ kind, status, uploadedAt }` — these are private KYC files
 * (Aadhaar, PAN, DL), streamed only to an admin from a private directory
 * nginx never serves (D11). The app has nothing to show but the status.
 */

import { API_BASE_URL } from "@/platform/env";
import { getAccessToken } from "@/platform/session";
import { ApiError, refreshOnce } from "./http";
import type { RiderDocumentKind, UploadedDocument } from "./types";

/** What the camera capture step hands over. `type` and `name` are required — see the `content://` note above. */
export interface DocumentAsset {
  uri: string;
  name: string;
  type: string;
}

/**
 * An access token can expire while somebody photographs eleven documents,
 * so a 401 gets exactly one refresh and one retry — the same rule
 * `api/http.ts` applies to JSON requests. Without it, onboarding's upload
 * step starts failing halfway through with a sentence nobody can act on.
 */
export async function uploadDocument(
  kind: RiderDocumentKind,
  asset: DocumentAsset,
  options: { onProgress?: (percent: number) => void; signal?: AbortSignal } = {},
): Promise<UploadedDocument> {
  try {
    return await sendOnce(kind, asset, options);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    const outcome = await refreshOnce();
    if (outcome !== "refreshed") throw error;
    return sendOnce(kind, asset, options);
  }
}

function sendOnce(
  kind: RiderDocumentKind,
  asset: DocumentAsset,
  options: { onProgress?: (percent: number) => void; signal?: AbortSignal },
): Promise<UploadedDocument> {
  const { onProgress, signal } = options;

  return new Promise<UploadedDocument>((resolve, reject) => {
    const form = new FormData();
    // The cast is the documented React Native shape; the DOM lib types
    // `append` as taking a Blob, and RN's implementation reads the triple.
    form.append("file", asset as unknown as Blob);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}/rider/documents/${encodeURIComponent(kind)}`);

    const token = getAccessToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    if (onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
    }

    xhr.onload = () => {
      let parsed: unknown;
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : undefined;
      } catch {
        parsed = undefined;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed as UploadedDocument);
        return;
      }

      const envelope = parsed as { error?: { code?: string; message?: string } } | undefined;
      const code = envelope?.error?.code ?? "ERROR";
      reject(
        new ApiError(
          xhr.status,
          code,
          envelope?.error?.message ?? `That photo couldn't be uploaded (${xhr.status}).`,
        ),
      );
    };

    // Not "check your connection" — on a phone the commonest reason a
    // document photo fails is a dropped connection mid-upload or a file
    // too large, and "check your connection" is right about half the
    // time (lib/api/unreachable.ts's whole reason for existing).
    xhr.onerror = () =>
      reject(
        new ApiError(
          0,
          "NETWORK_ERROR",
          "We couldn't send that photo. It may be too large, or the connection dropped — try again.",
        ),
      );
    xhr.onabort = () => reject(new ApiError(0, "ABORTED", "Upload cancelled."));

    if (signal) {
      if (signal.aborted) {
        reject(new ApiError(0, "ABORTED", "Upload cancelled."));
        return;
      }
      signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }

    xhr.send(form);
  });
}
