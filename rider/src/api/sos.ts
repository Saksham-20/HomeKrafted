/**
 * `POST /rider/sos` (docs/RIDER-APP.md §2.5/§4, R4 — see the "R4
 * contract" block in `./types.ts`). `src/sos/triggerSos.ts` is the only
 * caller — it wraps this with the "still dial 112 on failure" rule.
 *
 * Coordinates and `jobId` are all optional: with no fix the server falls
 * back to the rider's newest location ping (if under 15 minutes old) and
 * otherwise stores none — never 0,0. A `jobId` that is not this rider's is
 * dropped by the server rather than refused, so a safety report is never
 * turned away over an optional field. A second press while this rider's
 * earlier alert is still open and under TEN minutes old
 * (`SOS_DUPLICATE_WINDOW_MS` in `server/src/rider/sos.ts`; it was two until
 * a nervous rider's press every two minutes paged the whole admin team
 * thirty times an hour) comes back as `duplicate: true`, refreshes the
 * position and notifies no one twice. An alert an admin has already
 * acknowledged never absorbs a press: the next one is a new emergency and
 * comes back `duplicate: false`. The route is also throttled per rider
 * (five a minute): a sixth press inside a minute is a 429, which
 * `triggerSos` treats like any other failure (dials 112, says NOT sent).
 */
import { ApiError, http } from "./http";
import type { SosRequest, SosResponse } from "./types";

/**
 * How long a rider waits on our server before the failure path (Call 112,
 * Try again) takes over. React Native's `fetch` has no timeout of its own —
 * a stalled connection leaves the promise pending for as long as the OS
 * keeps the socket, which can be minutes — and `triggerSos` dials 112 only
 * when its send REJECTS. Without a cap "never block an emergency on our
 * server" holds for a dead network and not for a slow one, which is the
 * state patchy mobile data actually produces.
 */
export const SOS_SEND_TIMEOUT_MS = 10_000;

/**
 * The cap covers the whole call — the request, and the token refresh a 401
 * can trigger (which carries no signal of its own) — so it is a race, with
 * the abort a courtesy that frees the socket.
 *
 * A timeout means "we did not hear back", not "it did not arrive": the
 * server may have committed the alert and lost the answer. Try again is
 * still safe — a second press inside ten minutes comes back
 * `duplicate: true` and pages nobody twice.
 */
export function sendSos(body: SosRequest, timeoutMs: number = SOS_SEND_TIMEOUT_MS): Promise<SosResponse> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ApiError(0, "TIMEOUT", "We didn't hear back from Homekrafted in time."));
    }, timeoutMs);
  });
  return Promise.race([http.post<SosResponse>("/rider/sos", body, { signal: controller.signal }), timedOut]).finally(() =>
    clearTimeout(timer),
  );
}
