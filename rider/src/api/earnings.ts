/**
 * `GET /rider/earnings?from&to` — confirmed against
 * `server/src/rider/rider-cash.controller.ts`/`rider-cash.service.ts`
 * (R3 landed while this milestone was being built; see the "R3 contract"
 * block in `./types.ts` for the full reconciliation).
 */
import { http } from "./http";
import type { EarningsSummary } from "./types";

/**
 * Confirmed: this endpoint always answers a real object, even for an
 * empty range (`{ jobs: [], totals: { jobCount: 0, totalEarnings: 0 },
 * payouts: [] }`) — never an empty 200 body. The `?? null` coercion below
 * is still applied, the same shape every GET in this app uses
 * (`offers.ts#getCurrentOffer`, `jobs.ts#getActiveJob`) — it is provably
 * inert against the confirmed contract (a defined response passes
 * straight through, see `test/moneyApi.spec.ts`) and costs nothing to
 * keep as the one consistent pattern rather than a special case for the
 * one query fn that happens not to need it today.
 */
export async function getEarnings(from: string, to: string): Promise<EarningsSummary | null> {
  return (await http.get<EarningsSummary | undefined>("/rider/earnings", { query: { from, to } })) ?? null;
}
