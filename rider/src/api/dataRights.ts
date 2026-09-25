/**
 * A rider's rights over their own data (DPDP; docs/RIDER-APP.md R4):
 * a copy of it, and a request to close the account.
 *
 * **Nothing here deletes anything.** `POST /rider/me/deletion-request`
 * records the request, takes the rider offline and refuses (409, with a
 * sentence naming the specific thing) while they owe cash, hold a job, or
 * have a payout or a cash deposit waiting. An admin fulfils it; statutory
 * retention is for the operator and their lawyer, not this app.
 */
import { http } from "./http";
import type { CancelDeletionResponse, DeletionRequestResponse, RiderDataExport } from "./types";

/** The server's own ceiling on `reason`. */
export const DELETION_REASON_MAX = 500;

/** Trimmed, capped, and `undefined` when blank — a blank reason is no reason, not an empty one. */
export function cleanDeletionReason(reason: string | undefined): string | undefined {
  const trimmed = (reason ?? "").trim();
  return trimmed ? trimmed.slice(0, DELETION_REASON_MAX) : undefined;
}

/** Throttled server-side (3 an hour): a 429 is a sentence for the screen, not a retry loop. */
export function getMyExport(): Promise<RiderDataExport> {
  return http.get<RiderDataExport>("/rider/me/export");
}

export function requestDeletion(reason?: string): Promise<DeletionRequestResponse> {
  const cleaned = cleanDeletionReason(reason);
  return http.post<DeletionRequestResponse>("/rider/me/deletion-request", cleaned ? { reason: cleaned } : {});
}

/** 409 when there is nothing to cancel (already completed, or never requested). */
export function cancelDeletion(): Promise<CancelDeletionResponse> {
  return http.post<CancelDeletionResponse>("/rider/me/deletion-request/cancel");
}
