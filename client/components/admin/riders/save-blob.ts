/**
 * Hands a `Blob` to the browser as a file download.
 *
 * The one place in the rider screens that touches `document` and `URL` —
 * `client/lib` may not (`shared-boundary.spec.ts`: the native app compiles
 * it), so the DOM half of an authenticated download lives here, beside the
 * hook that calls it, and `lib/api` stays a `fetch` that answers a `Blob`.
 */
export function saveBlobAs(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Long enough for the browser to have taken the click, short enough that
  // a file of somebody's date of birth does not sit behind a live URL.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
