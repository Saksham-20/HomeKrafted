/**
 * The three proof-photo uploads a job needs (docs/RIDER-APP.md §2.3),
 * confirmed against `server/src/rider/rider-jobs.controller.ts` +
 * `rider-jobs.service.ts`. Same forced shape as `./documents.ts`'s KYC
 * upload — `XMLHttpRequest`, not `fetch` (multipart bodies and
 * upload-progress reporting), the exact `{ uri, name, type }` triple for
 * a `content://` camera capture, and a single 401-refresh retry —
 * factored out here rather than duplicated three times.
 *
 * **All three paths are confirmed:** `pickup-photo`, `drop-photo`, and
 * `failed-photo` — the third isn't in docs/RIDER-APP.md §4's literal
 * route list (only two proof routes are named there), but the
 * controller's own comment explains why it exists: the doc's OWN
 * cross-cutting rule requires a `failed_attempt` proof before `POST
 * .../fail` succeeds, and nothing else opens a way to upload one. Note
 * the exact spelling — `failed-photo`, not `fail-photo` (an earlier draft
 * of this file assumed the latter).
 *
 * **The GPS fix is currently a no-op field.** `RiderJobsService#pickupPhoto`/
 * `#dropPhoto`/`#failedPhoto` take no `@Body()` DTO at all — only
 * `@UploadedFile()` — so `lat`/`lng` appended to the form are parsed by
 * nobody server-side today, even though `DeliveryProof.lat/lng` exist as
 * columns. Still sent, because it costs nothing and the schema clearly
 * intends to use it; if a future server change adds the `@Body()` DTO,
 * this file needs no edit.
 *
 * **Unlike KYC documents, a proof photo's URL comes back** — `{ stage, url }`,
 * confirmed exactly against `RiderJobsService`'s three handlers (no
 * `takenAt` — an earlier draft of this file guessed one).
 */
import { API_BASE_URL } from "@/platform/env";
import { getAccessToken } from "@/platform/session";
import { ApiError, refreshOnce } from "./http";
import type { UploadedJobProof } from "./types";

export interface ProofAsset {
  uri: string;
  name: string;
  type: string;
}

export interface ProofLocation {
  lat: number;
  lng: number;
}

const PROOF_ENDPOINT: Record<"pickup_rider" | "drop" | "failed_attempt", string> = {
  pickup_rider: "pickup-photo",
  drop: "drop-photo",
  failed_attempt: "failed-photo",
};

export type UploadableProofStage = keyof typeof PROOF_ENDPOINT;

export async function uploadJobProof(
  jobId: string,
  stage: UploadableProofStage,
  asset: ProofAsset,
  location: ProofLocation | undefined,
  options: { onProgress?: (percent: number) => void; signal?: AbortSignal } = {},
): Promise<UploadedJobProof> {
  try {
    return await sendOnce(jobId, stage, asset, location, options);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    const outcome = await refreshOnce();
    if (outcome !== "refreshed") throw error;
    return sendOnce(jobId, stage, asset, location, options);
  }
}

function sendOnce(
  jobId: string,
  stage: UploadableProofStage,
  asset: ProofAsset,
  location: ProofLocation | undefined,
  options: { onProgress?: (percent: number) => void; signal?: AbortSignal },
): Promise<UploadedJobProof> {
  const { onProgress, signal } = options;
  const path = PROOF_ENDPOINT[stage];

  return new Promise<UploadedJobProof>((resolve, reject) => {
    const form = new FormData();
    // Same cast as `documents.ts` — RN's `FormData` reads the `{ uri,
    // name, type }` triple, the DOM lib types this as `Blob`.
    form.append("file", asset as unknown as Blob);
    if (location) {
      form.append("lat", String(location.lat));
      form.append("lng", String(location.lng));
    }

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}/rider/jobs/${encodeURIComponent(jobId)}/${path}`);

    const token = getAccessToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    if (onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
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
        resolve((parsed as UploadedJobProof | undefined) ?? { stage, url: "" });
        return;
      }

      const envelope = parsed as { error?: { code?: string; message?: string } } | undefined;
      reject(
        new ApiError(
          xhr.status,
          envelope?.error?.code ?? "ERROR",
          envelope?.error?.message ?? `That photo couldn't be uploaded (${xhr.status}).`,
        ),
      );
    };

    // Same reasoning as `documents.ts`: a dropped connection or an
    // oversized file, not "check your connection" (docs/ERROR-HANDLING.md).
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
