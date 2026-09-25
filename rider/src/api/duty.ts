/**
 * `POST /rider/duty` (docs/RIDER-APP.md §4, R2 — not yet built on the
 * server; see the "R2 contract" block in `./types.ts`).
 *
 * Going online requires approved status, both location permissions and a
 * fix — all enforced by `src/duty/useDuty.ts` BEFORE this is ever called,
 * so a refusal here is always a genuine server-side rule (over the cash
 * limit is explicitly NOT one of them per R2 — "COD block only filters
 * offers"), never a permission gap the app should have caught. Going
 * offline while holding a job is refused server-side (R2); the caller
 * shows `ApiError.message` verbatim rather than guessing the sentence.
 */
import { http } from "./http";
import type { DutyRequest, DutyResponse } from "./types";

export function setDuty(body: DutyRequest): Promise<DutyResponse> {
  return http.post<DutyResponse>("/rider/duty", body);
}
