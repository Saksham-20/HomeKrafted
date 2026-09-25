/**
 * `POST /rider/location` — confirmed against `server/src/rider/
 * rider-duty.controller.ts` + `dto/record-location.dto.ts`: the body is
 * `{ pings: [...] }` (a wrapped array, as guessed), and each ping may
 * optionally carry `jobId` — "present while the rider is on a job, absent
 * between jobs" per the DTO's own comment; see `src/location/currentJob.ts`.
 * `src/location/queueStore.ts` is the only caller: it takes a batch off
 * the AsyncStorage-backed queue (`src/location/pingQueue.ts#takeBatch`,
 * capped at the server's own ≤ 50) and removes only what this call
 * actually accepted.
 */
import { http } from "./http";
import type { LocationBatchResponse, LocationPingBody } from "./types";

export function postLocationPings(pings: LocationPingBody[]): Promise<LocationBatchResponse> {
  return http.post<LocationBatchResponse>("/rider/location", { pings });
}
