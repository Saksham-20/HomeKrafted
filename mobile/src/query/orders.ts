/**
 * The buyer's own orders, and the parcels a courier carries for them.
 *
 * **Nothing here is persisted.** `orders` and `shipping` are absent from
 * `PERSISTED_ROOTS`, and that is the point of the allowlist: a cached
 * catalogue is a catalogue anybody could browse, a cached order list is
 * somebody's address, their name and what they eat — sitting in a
 * plaintext file on Android.
 *
 * **`GET /orders` is `pageSize: 100` and unpaginated by the shared
 * reader.** `getPlacedOrders` asks for one page of a hundred and returns
 * `items`, dropping the envelope's `total`. Past a hundred orders the
 * list silently ends, with no "show older" to press because nothing here
 * knows there is more. That needs the shared reader to expose the
 * envelope; it is written down rather than worked around, so the first
 * person to see it does not go looking in the app.
 *
 * **A parcel list is not an order status.** `getOrderConsignments`
 * answers `[]` for an order the courier does not carry — which is every
 * food order, by design (`courier-eligibility.ts`: a rider books
 * `ProductKind.craft` only). An empty list therefore means "the kitchen
 * delivers this itself", never "we lost it", and the timeline has to say
 * so.
 */
import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  cancelOrder,
  getOrder,
  getPlacedOrders,
  reorder,
  requestReturn,
  returnOrderToCart,
} from "@shared/api/orders";
import { getOrderConsignments } from "@shared/api/shipping";

export function useOrders(enabled = true) {
  return useQuery({
    queryKey: ["orders"],
    queryFn: getPlacedOrders,
    enabled,
    // Shorter than the catalogue's: a kitchen advancing an order is the
    // whole reason somebody opens this screen.
    staleTime: 15_000,
  });
}

export function useOrder(id: string | undefined) {
  return useQuery({
    queryKey: ["orders", id],
    queryFn: async () => {
      // `getOrder` answers `undefined` for anything that is not an order —
      // including a failure it cannot classify, because it ends in a bare
      // catch. Turned into a rejection here so a screen can tell "no such
      // order" from "we could not load it" and show a retry rather than a
      // 404 page over a working order.
      const order = await getOrder(id ?? "");
      if (!order) throw new Error("ORDER_UNREADABLE");
      return order;
    },
    enabled: Boolean(id),
    staleTime: 15_000,
  });
}

/**
 * The parcels for one order. Absent is a real answer, so this never
 * blocks the timeline: a failed read renders the order's own stages and
 * says the parcel detail is missing, rather than hiding the order.
 */
export function useConsignments(orderId: string | undefined) {
  return useQuery({
    queryKey: ["shipping", orderId],
    queryFn: () => getOrderConsignments(orderId ?? ""),
    enabled: Boolean(orderId),
    staleTime: 15_000,
  });
}

/**
 * Cancel, return and reorder — the three writes on this screen, and each
 * one's result is the server's.
 *
 * They invalidate rather than patching the cache: `cancelOrder` restocks
 * and may refund to the wallet, `reorder` writes the cart, and a client
 * that edits its own copy of any of those is the drift that ends with a
 * cart and a checkout disagreeing.
 */
export function useCancelOrder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => cancelOrder(id, reason),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["orders"] });
      // A cancellation refunds to the wallet when money was actually
      // taken (and, for an order placed before cashback was removed,
      // unwinds the cashback that placement credited).
      void client.invalidateQueries({ queryKey: ["wallet"] });
    },
  });
}

export function useRequestReturn() {
  const client = useQueryClient();
  return useMutation({
    // `reason` is required here and optional on a cancellation: somebody
    // cancelling a minute after checkout has usually just changed their
    // mind, and a return is a claim a person has to read.
    mutationFn: ({ id, reason }: { id: string; reason: string }) => requestReturn(id, reason),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["orders"] });
      // Deliberately NOT the wallet: a return request moves no money. An
      // admin resolves it, because auto-refunding would make the most
      // abusable path the most frictionless one and the loss lands on a
      // home cook.
    },
  });
}

/**
 * Reorder puts a past order back in the **server** cart, and the cart in
 * this app is `CartContext`, not a query — so there is nothing here to
 * invalidate and the caller must `cart.refresh()`. Said out loud because
 * an `invalidateQueries(["cart"])` here would look like it worked and
 * would do nothing at all.
 *
 * **Partial success is the normal outcome.** A home kitchen pauses items,
 * sells out and retires weights between one order and the next, so the
 * server checks every line against today's catalogue and answers with
 * both halves. The caller must render `skipped`: a reorder that quietly
 * drops half the order is worse than one that says which half.
 */
export function useReorder() {
  return useMutation({
    mutationFn: (orderId: string) => reorder(orderId),
  });
}

/**
 * Take an unpaid order's items back into the cart and call the order off
 * (`POST /orders/:id/return-to-cart`).
 *
 * Like reorder, it writes the **server** cart, so the caller must
 * `cart.refresh()` — there is nothing here to invalidate that would reach
 * it. What this does invalidate is the order list, and on **every** outcome
 * rather than only success: an `ORDER_NOT_PENDING` refusal means the list
 * on screen is behind the server (paid or already returned elsewhere), and
 * the refetch is what corrects it. The server also drops a returned order
 * from `GET /orders` (`Order.abandonedAt` — it is not an order the buyer
 * has), so the row leaves the list as soon as that refetch lands, and this
 * app needs no filter of its own.
 *
 * It never fires on its own. A dismissed payment sheet also fires after a
 * decline and after a stray tap on the backdrop, so calling an order off
 * there would destroy work somebody only meant to pause.
 */
export function useReturnToCart() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (orderId: string) => returnOrderToCart(orderId),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["orders"] });
    },
  });
}

/**
 * After an order has been paid from a screen that did not create it: the
 * list row still says "Needs payment" for up to its 15s `staleTime`, and
 * a wallet payment moved the balance. `["wallet"]` is a prefix, so the
 * ledger goes with it.
 */
export function useRefreshAfterPayment() {
  const client = useQueryClient();
  return useCallback(() => {
    void client.invalidateQueries({ queryKey: ["orders"] });
    void client.invalidateQueries({ queryKey: ["wallet"] });
  }, [client]);
}
