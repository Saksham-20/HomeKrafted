/**
 * Polls `GET /rider/offers/current` every 5s while online and holding no
 * active job (docs/RIDER-APP.md R5b: "React Query,
 * `refetchIntervalInBackground: true`" — kept polling even while the app
 * isn't the foreground-focused screen, since a rider glancing away from
 * the app for a few seconds must not miss a ring).
 *
 * A thin wrapper over `useQuery` — the "when did we first see this offer"
 * clock read lives in `OfferModal` itself (a `useState` lazy initializer,
 * reset by keying the modal on `offer.id` — see that component's own
 * doc), not here. An earlier version of this hook tried to track it in
 * state derived during render and tripped three different
 * `eslint-plugin-react-hooks` purity/effect rules in a row
 * (`react-hooks/refs`, `react-hooks/set-state-in-effect`,
 * `react-hooks/purity` on the `Date.now()` call itself) — remounting via
 * `key` is the React-sanctioned way to reset per-identity state, and it
 * sidesteps all three at once.
 */
import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { getCurrentOffer } from "@/api/offers";
import type { DeliveryOfferSummary } from "@/api/types";

export const OFFER_QUERY_KEY = ["rider", "offers", "current"] as const;

export function useCurrentOffer(enabled: boolean): UseQueryResult<DeliveryOfferSummary | null> {
  return useQuery({
    queryKey: OFFER_QUERY_KEY,
    queryFn: getCurrentOffer,
    enabled,
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    // A failed poll just tries again on the next 5s tick — react-query's
    // own exponential-backoff retry would only delay noticing a real offer.
    retry: false,
  });
}
