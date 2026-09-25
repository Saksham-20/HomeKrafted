/**
 * `POST /rider/sos` (docs/RIDER-APP.md §2.5/§4, R2 — see the "R2 contract"
 * block in `./types.ts`). `src/sos/triggerSos.ts` is the only caller — it
 * wraps this with the "still dial 112 on failure" rule the brief requires.
 */
import { http } from "./http";
import type { SosRequest, SosResponse } from "./types";

export function sendSos(body: SosRequest): Promise<SosResponse> {
  return http.post<SosResponse>("/rider/sos", body);
}
