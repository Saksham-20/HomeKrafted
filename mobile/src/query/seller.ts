/**
 * Query hooks for the HomeKrafter / Seller portal.
 *
 * Scoped to the authenticated seller's own vendorId and sellerId.
 * Never persisted to disk — seller financial data, incoming orders, and
 * customer addresses are private.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getMySeller } from "@shared/api/seller-me";
import {
  advanceSellerOrderStatus,
  getSellerDashboard,
  getSellerListings,
  getSellerMenu,
  getSellerOrder,
  getSellerOrders,
  getSellerPayouts,
  getSellerReviews,
  getSellerVendor,
  replySellerReview,
  setListingAvailability,
  setMenuItemAvailability,
  updateSellerStorefront,
  type SellerDashboardSnapshot,
  type SellerStorefrontInput,
} from "@shared/api/seller";
import type { Payout, Product, Review, Seller, SellerOrder, Snack, Vendor } from "@shared/types";

/** Read the authenticated user's own Seller record from GET /seller/me */
export function useMySeller(enabled = true) {
  return useQuery({
    queryKey: ["seller", "me"],
    queryFn: getMySeller,
    enabled,
    staleTime: 60_000,
  });
}

/** Read today's dashboard snapshot from GET /seller/dashboard */
export function useSellerDashboard(seller: Seller | undefined) {
  return useQuery<SellerDashboardSnapshot>({
    queryKey: ["seller", "dashboard", seller?.id],
    queryFn: async () => {
      if (!seller) throw new Error("NO_SELLER");
      return getSellerDashboard(seller);
    },
    enabled: Boolean(seller),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
}

/** Read active/placed orders for this kitchen */
export function useSellerOrders(vendorId: string | undefined, page = 1) {
  return useQuery({
    queryKey: ["seller", "orders", vendorId, page],
    queryFn: async () => {
      if (!vendorId) throw new Error("NO_VENDOR");
      return getSellerOrders(vendorId, page);
    },
    enabled: Boolean(vendorId),
    staleTime: 10_000,
  });
}

/** Read a single order's details */
export function useSellerOrder(vendorId: string | undefined, orderId: string | undefined) {
  return useQuery<SellerOrder | undefined>({
    queryKey: ["seller", "orders", vendorId, "detail", orderId],
    queryFn: async () => {
      if (!vendorId || !orderId) throw new Error("MISSING_PARAMS");
      return getSellerOrder(vendorId, orderId);
    },
    enabled: Boolean(vendorId && orderId),
    staleTime: 10_000,
  });
}

/** Advance order fulfillment status (Placed -> Confirmed -> Packed -> Shipped/Delivered) */
export function useAdvanceSellerOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ vendorId, orderId }: { vendorId: string; orderId: string }) => {
      return advanceSellerOrderStatus(vendorId, orderId);
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["seller", "orders", variables.vendorId] });
      void queryClient.invalidateQueries({ queryKey: ["seller", "dashboard"] });
    },
  });
}

export interface AvailabilityItem {
  id: string;
  name: string;
  price: number;
  available: boolean;
  kind: "listing" | "menu";
}

/** Combined availability switchboard for storefront listings and snacks menu */
export function useSellerAvailability(vendorId: string | undefined, sellerId: string | undefined) {
  return useQuery<AvailabilityItem[]>({
    queryKey: ["seller", "availability", vendorId, sellerId],
    queryFn: async () => {
      const [listings, menu] = await Promise.all([
        vendorId ? getSellerListings(vendorId).catch(() => [] as Product[]) : Promise.resolve([] as Product[]),
        sellerId ? getSellerMenu(sellerId).catch(() => [] as Snack[]) : Promise.resolve([] as Snack[]),
      ]);

      const items: AvailabilityItem[] = [
        ...listings.map((p) => ({
          id: p.id,
          name: p.name,
          price: p.weightOptions.find((w) => w.sku === p.defaultWeightSku)?.price ?? p.weightOptions[0]?.price ?? 0,
          available: p.isAvailable !== false,
          kind: "listing" as const,
        })),
        ...menu.map((s) => ({
          id: s.id,
          name: s.name,
          price: s.price,
          available: s.available,
          kind: "menu" as const,
        })),
      ];
      return items;
    },
    enabled: Boolean(vendorId || sellerId),
    staleTime: 30_000,
  });
}

/** Toggle item availability (In Stock / Sold Out today) */
export function useToggleItemAvailability() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      vendorId,
      sellerId,
      itemId,
      nextState,
      kind,
    }: {
      vendorId: string;
      sellerId: string;
      itemId: string;
      nextState: boolean;
      kind: "listing" | "menu";
    }) => {
      if (kind === "listing") {
        return setListingAvailability(vendorId, itemId, nextState);
      } else {
        return setMenuItemAvailability(sellerId, itemId, nextState);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["seller", "availability"] });
      void queryClient.invalidateQueries({ queryKey: ["seller", "dashboard"] });
    },
  });
}

/** Payouts & settlement ledger */
export function useSellerPayouts(sellerId: string | undefined) {
  return useQuery<Payout[]>({
    queryKey: ["seller", "payouts", sellerId],
    queryFn: async () => {
      if (!sellerId) throw new Error("NO_SELLER");
      return getSellerPayouts(sellerId);
    },
    enabled: Boolean(sellerId),
    staleTime: 60_000,
  });
}

/** Read own vendor storefront record */
export function useSellerStorefront(vendorId: string | undefined) {
  return useQuery<Vendor | undefined>({
    queryKey: ["seller", "storefront", vendorId],
    queryFn: async () => {
      if (!vendorId) throw new Error("NO_VENDOR");
      return getSellerVendor(vendorId);
    },
    enabled: Boolean(vendorId),
    staleTime: 60_000,
  });
}

/** Update storefront settings (bio, name, delivery radius) */
export function useUpdateSellerStorefront() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      vendorId,
      input,
    }: {
      vendorId: string;
      input: SellerStorefrontInput;
    }) => {
      return updateSellerStorefront(vendorId, input);
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["seller", "storefront", variables.vendorId] });
      void queryClient.invalidateQueries({ queryKey: ["catalogue"] });
    },
  });
}

/** Customer reviews for this kitchen */
export function useSellerReviews(vendorId: string | undefined) {
  return useQuery<Review[]>({
    queryKey: ["seller", "reviews", vendorId],
    queryFn: async () => {
      if (!vendorId) throw new Error("NO_VENDOR");
      return getSellerReviews(vendorId);
    },
    enabled: Boolean(vendorId),
    staleTime: 30_000,
  });
}

/** Reply to customer review */
export function useReplySellerReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ reviewId, reply }: { reviewId: string; reply: string }) => {
      return replySellerReview(reviewId, reply);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["seller", "reviews"] });
    },
  });
}
