/**
 * `GET /rider/offers/current` + accept/decline — confirmed against
 * `server/src/rider/rider-offers.controller.ts` + `dispatch.service.ts`.
 * Polled every 5s while online and holding no active job —
 * `src/offers/useOfferPolling.ts` is the one caller of `getCurrentOffer`.
 */
import { http } from "./http";
import type { ActiveDeliveryJob, DeliveryOfferSummary } from "./types";

/**
 * "No offer" arrives as an empty 200 body (Nest sends nothing for a
 * handler returning `null`), which `http` reads as `undefined` — and React
 * Query treats `undefined` query data as an error, so the Home screen
 * would sit in an error state every time there was simply nothing to do.
 */
export async function getCurrentOffer(): Promise<DeliveryOfferSummary | null> {
  return (await http.get<DeliveryOfferSummary | undefined>("/rider/offers/current")) ?? null;
}

/** Accepting hands back the job it just created a claim on (`DispatchService#acceptOffer` returns `mapActiveJobForRider(job)` directly) — the offer modal navigates straight to `/job/[id]` with this. */
export function acceptOffer(offerId: string): Promise<ActiveDeliveryJob> {
  return http.post<ActiveDeliveryJob>(`/rider/offers/${encodeURIComponent(offerId)}/accept`);
}

export function declineOffer(offerId: string): Promise<{ declined: true }> {
  return http.post<{ declined: true }>(`/rider/offers/${encodeURIComponent(offerId)}/decline`);
}
