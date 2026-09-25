/**
 * The job lifecycle (docs/RIDER-APP.md §4/§2.3) — confirmed against
 * `server/src/rider/rider-jobs.controller.ts`/`rider-jobs.service.ts`
 * (R2 landed its controller while this milestone was being built; see
 * the "R2 contract" block in `./types.ts` for what changed). Every
 * transition here is a guarded state change server-side (one
 * `updateMany({ where: { status: from } })` per step) — a refusal (wrong
 * state, too far from the geofence, missing proof, wrong OTP) is an
 * `ApiError` whose `.message` is shown verbatim and retried, never queued
 * (docs/RIDER-APP.md R5b: "Offline queue for transitions is NOT built —
 * a queued 'delivered' that lands an hour later is worse").
 *
 * `deliverJob`/`failJob` are typed `Promise<ActiveDeliveryJob | null>`,
 * not `Promise<ActiveDeliveryJob>` — see point 3 in `./types.ts`'s R2
 * block: both end in a status outside what `GET /rider/jobs/active`
 * returns, so a successful call's body is `null`. Neither caller in this
 * app reads the resolved value (the job screen moves to its own terminal
 * copy regardless of what comes back), so this is a type-accuracy fix,
 * not a behaviour change.
 *
 * Proof photos are a separate multipart call — see `./jobPhotos.ts`.
 */
import { http } from "./http";
import type { ActiveDeliveryJob, ArriveRequest, DeliverRequest, FailJobRequest, JobHistoryPage } from "./types";

/** Empty 200 body when there is no active job — see `getCurrentOffer`. */
export async function getActiveJob(): Promise<ActiveDeliveryJob | null> {
  return (await http.get<ActiveDeliveryJob | undefined>("/rider/jobs/active")) ?? null;
}

/** `GET /rider/jobs?page` — `pageSize` left to the server's own default (20, `ListJobsQueryDto`). */
export function getJobHistory(page = 1): Promise<JobHistoryPage> {
  return http.get<JobHistoryPage>("/rider/jobs", { query: { page } });
}

export function arrivedPickup(jobId: string, body: ArriveRequest): Promise<ActiveDeliveryJob> {
  return http.post<ActiveDeliveryJob>(`/rider/jobs/${encodeURIComponent(jobId)}/arrived-pickup`, body);
}

export function confirmPickedUp(jobId: string): Promise<ActiveDeliveryJob> {
  return http.post<ActiveDeliveryJob>(`/rider/jobs/${encodeURIComponent(jobId)}/picked-up`);
}

export function arrivedDrop(jobId: string, body: ArriveRequest): Promise<ActiveDeliveryJob> {
  return http.post<ActiveDeliveryJob>(`/rider/jobs/${encodeURIComponent(jobId)}/arrived-drop`, body);
}

/**
 * The server answers an EMPTY 200 here (the handler returns `null`, and Nest
 * sends nothing for it — the job has just left the active set), which
 * `http` reads as `undefined`, not `null`. The type has said `| null` since
 * R2; `npm run contract` found the runtime value was `undefined`. Coerced
 * here, the same way `getActiveJob`/`getCurrentOffer` do, so the value a
 * caller sees is the one the type promises.
 */
export async function deliverJob(jobId: string, body: DeliverRequest): Promise<ActiveDeliveryJob | null> {
  return (await http.post<ActiveDeliveryJob | null | undefined>(`/rider/jobs/${encodeURIComponent(jobId)}/deliver`, body)) ?? null;
}

/** Empty 200 body on success — see `deliverJob`. */
export async function failJob(jobId: string, body: FailJobRequest): Promise<ActiveDeliveryJob | null> {
  return (await http.post<ActiveDeliveryJob | null | undefined>(`/rider/jobs/${encodeURIComponent(jobId)}/fail`, body)) ?? null;
}
