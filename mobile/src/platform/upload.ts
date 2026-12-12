/**
 * Uploading one photo, from a phone.
 *
 * Unlike the other three shims this one is **not** aliased in
 * `metro.config.js` — nothing in `client/lib` imports it, so there is no
 * module to redirect. App screens import `@/platform/upload` directly.
 * The web original (`client/lib/api/uploads.ts`) cannot be shared because
 * it takes a DOM `File`, which does not exist here.
 *
 * Everything the server does is unchanged: it sniffs the **bytes** rather
 * than trusting the filename or `Content-Type`, caps at `UPLOAD_MAX_BYTES`,
 * re-encodes to WebP q82 and strips EXIF — which on a photograph of a home
 * kitchen is a privacy control, not an optimisation (M25).
 *
 * Two things about `XMLHttpRequest`, kept from the web file for the same
 * two reasons. `http.ts` JSON-encodes bodies, so multipart cannot go
 * through it; and `fetch` cannot report upload progress, which on mobile
 * data is the whole question a photo upload has to answer.
 *
 * **The Android `content://` trap.** A picker hands back a
 * `content://media/...` URI, not a file path. React Native's
 * `FormData` handles it — but only when the part is the exact
 * `{ uri, name, type }` triple below. Passing a bare string, or omitting
 * `type`, produces a request that succeeds locally and uploads nothing on
 * a real device; it was the one un-rescued row in the plan's error
 * registry.
 */

import { ApiError } from "./http";
import { API_BASE_URL } from "./env";
import { getAccessToken } from "./session";

/** Mirrors the server's closed `UploadPurpose` set — the purpose decides the storage folder, so it can never be free-form. */
export type UploadPurpose =
  | "listing"
  | "menu"
  | "storefront"
  | "application"
  | "collection"
  | "profile";

export interface UploadedImage {
  url: string;
  key: string;
  bytes: number;
  mime: string;
}

/** What a picker hands over. `type` and `name` are required — see the `content://` note above. */
export interface UploadAsset {
  uri: string;
  name: string;
  type: string;
}

export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];

/** Display only; `UPLOAD_MAX_BYTES` on the server is the limit that binds. */
export const MAX_UPLOAD_MB = 12;

/**
 * A phone camera writes HEIC by default on iOS, and the server's byte
 * sniffer refuses it. The picker must be asked to transcode
 * (`expo-image-picker`'s HEIC handling) — this constant is here so the
 * screen that sets it and the error copy that explains it agree.
 */
export const UNSUPPORTED_IMAGE_HINT =
  "That photo is in a format we can't read. Try taking it again, or pick a JPEG or PNG.";

export function uploadImage(
  asset: UploadAsset,
  purpose: UploadPurpose,
  options: { onProgress?: (percent: number) => void; signal?: AbortSignal } = {},
): Promise<UploadedImage> {
  const { onProgress, signal } = options;

  return new Promise<UploadedImage>((resolve, reject) => {
    const form = new FormData();
    // The cast is the documented React Native shape; the DOM lib types
    // `append` as taking a Blob, and RN's implementation reads the triple.
    form.append("file", asset as unknown as Blob);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}/uploads?purpose=${encodeURIComponent(purpose)}`);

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
        resolve(parsed as UploadedImage);
        return;
      }

      const envelope = parsed as { error?: { code?: string; message?: string } } | undefined;
      const code = envelope?.error?.code ?? "ERROR";
      reject(
        new ApiError(
          xhr.status,
          code,
          envelope?.error?.message ??
            (code === "UNSUPPORTED_IMAGE" ? UNSUPPORTED_IMAGE_HINT : `Upload failed (${xhr.status})`),
        ),
      );
    };

    // Not "check your connection". On a phone the commonest reason a
    // photo does not arrive is the 12 MB cap or an unreadable format, and
    // that copy names the wrong party about half the time — the same
    // mistake `lib/api/unreachable.ts` exists to stop making (DS-7).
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
