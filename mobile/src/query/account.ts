/**
 * The owner-scoped reads checkout needs: the address book, the wallet
 * balance, and whether a card payment can complete here.
 *
 * **None of these is persisted.** `PERSISTED_ROOTS` is an allowlist and
 * `addresses`, `wallet` and `payments` are absent from it, so they live in
 * memory only — an address is somebody's home and a balance is their
 * money, and AsyncStorage on Android is a plaintext file. `query-policy`
 * asserts exactly that for these roots.
 *
 * **`usePaymentsConfig` fails closed and must be read before offering the
 * tile, not after creating something that needs collecting.** The shared
 * reader already turns an unreachable API into `cardPaymentsEnabled:
 * false`; what matters here is the *order* of operations, because a
 * checkout opened against an unconfigured key strands a real order at
 * `pending-payment`.
 */
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { getAddresses } from "@shared/api/site";
import { getPublicSettings } from "@shared/api/settings";
import { getPaymentsConfig, getTransactions, getWallet } from "@shared/api/wallet";

export function useAddresses(enabled = true) {
  return useQuery({
    queryKey: ["addresses"],
    queryFn: getAddresses,
    enabled,
    // An address book changes when this screen changes it, and every
    // mutation here sets the cache from its own response — so re-reading
    // on a remount is a round trip to draw the same list.
    staleTime: 60_000,
  });
}

export function useWalletBalance(enabled = true) {
  return useQuery({
    queryKey: ["wallet"],
    queryFn: getWallet,
    enabled,
    // Shorter than the catalogue's: a top-up made on another screen (or
    // another device) should be spendable here without a relaunch.
    staleTime: 15_000,
  });
}

export function usePaymentsConfig() {
  return useQuery({
    queryKey: ["payments", "config"],
    queryFn: getPaymentsConfig,
    // Deployment configuration, not per-visit data. It changes when
    // somebody sets a server env var and restarts.
    staleTime: 5 * 60_000,
  });
}

/**
 * `GET /settings/public` — the delivery rule and the gift wrap price
 * (2026-12-13). It throws on failure, so a screen that cannot read it shows
 * no price rather than a guessed one.
 */
export function usePublicSettings() {
  return useQuery({
    queryKey: ["settings", "public"],
    queryFn: getPublicSettings,
    staleTime: 5 * 60_000,
  });
}

/**
 * The ledger, a page at a time.
 *
 * `GET /wallet/transactions` is cursor-paged and answers `nextCursor:
 * null` on the last page — which is the only way to know there is no
 * more. A client cannot tell a full page from the last one, so "there is
 * more" is the server's answer and never a length check here.
 *
 * `getTransactions` swallows nothing, so a failed page is an error the
 * screen shows with a retry rather than an empty list.
 */
export function useTransactions(enabled = true) {
  return useInfiniteQuery({
    queryKey: ["wallet", "transactions"],
    queryFn: ({ pageParam }) => getTransactions(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled,
    staleTime: 15_000,
  });
}
