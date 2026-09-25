/**
 * `GET /rider/legal`, shared by every screen that names a document, a
 * version or a phone number (consents, Account, Help, the closed-account
 * screen).
 *
 * **A failed read is `error`, never an empty `legal`.** `legal === null`
 * with `error === null` means "still asking"; a screen that treats `null`
 * as "no support number" would hide the call button on a rider whose
 * request merely has not finished — and a consent screen that treated it
 * as "no versions" would let somebody tick a box for nothing. Once a
 * successful answer has been cached, a later failed refresh keeps it: the
 * versions it holds were genuinely obtained.
 */
import { useQuery } from "@tanstack/react-query";

import { getRiderLegal } from "@/api/legal";
import type { RiderLegal } from "@/api/types";

export const LEGAL_QUERY_KEY = ["rider", "legal"] as const;

export interface UseRiderLegalResult {
  legal: RiderLegal | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

export function useRiderLegal(): UseRiderLegalResult {
  const query = useQuery({ queryKey: LEGAL_QUERY_KEY, queryFn: getRiderLegal, staleTime: 10 * 60_000 });
  const error = query.data
    ? null
    : query.isError
      ? query.error instanceof Error
        ? query.error.message
        : "We couldn't load the Rider Agreement details."
      : null;
  return {
    legal: query.data ?? null,
    loading: query.isPending,
    error,
    reload: () => void query.refetch(),
  };
}
