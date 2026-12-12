/**
 * The reads behind a listing and a kitchen's shop page.
 *
 * **Five queries, not one `Promise.all` — and that is a correction, not a
 * style.** The web storefront awaits four readers together, and they do
 * not fail alike: `getVendorProfile` swallows its own error and answers
 * `undefined`, `getVendorAvailability` never rejects at all (it falls
 * back to a working empty schedule, because a network blip must not stop
 * a kitchen taking orders), and `getProductsByVendor` and
 * `getVendorReviews` **throw**. In one `Promise.all` the first rejection
 * takes the whole page — so a reviews timeout costs the kitchen its
 * storefront rather than costing it a review list. Settled independently
 * here, which is what TanStack Query does by default; the value is in
 * *not* recombining them.
 *
 * **`getVendorAvailability` puts a slug in a field typed as an id**, in
 * the mock branch and in the network-failure catch alike
 * (`{ vendorId: slug, … }` against `VendorAvailability.vendorId: ID`).
 * Nothing here may key a cache or reconcile on that field — it matches a
 * slug in two of three modes and an id in the third. The query key below
 * uses the slug we asked with, never the one that comes back.
 *
 * **There is no by-id vendor endpoint.** `getVendorById` resolves from
 * the full list, which is `take: 60`, name-ascending, unpaginated — so a
 * listing whose kitchen sorts after roughly 'M' resolves to nothing.
 * `useVendorById` reads the one cached vendors query rather than issuing
 * a second copy of the same truncated list, and a miss renders as an
 * absent maker name rather than as "undefined".
 */
import { useQuery } from "@tanstack/react-query";

import { getProduct, getProductsByVendor } from "@shared/api/products";
import { getVendorReviews } from "@shared/api/reviews";
import { getVendor, getVendorAvailability, getVendorProfile } from "@shared/api/vendors";

import { useVendors } from "./catalogue";

export function useProduct(slug: string) {
  return useQuery({
    queryKey: ["products", "slug", slug],
    // `getProduct` swallows into `undefined`, so "not found" and "the
    // request failed" arrive identically. The screen therefore treats
    // `undefined` as not-found and says so — it does not claim a
    // connection problem it cannot see.
    queryFn: () => getProduct(slug),
  });
}

export function useVendorBySlug(slug: string) {
  return useQuery({ queryKey: ["vendors", "slug", slug], queryFn: () => getVendor(slug) });
}

export function useVendorById(id: string | undefined) {
  const vendors = useVendors();
  return {
    ...vendors,
    data: id ? vendors.data?.find((vendor) => vendor.id === id) : undefined,
  };
}

export function useVendorProfile(slug: string) {
  return useQuery({ queryKey: ["vendors", "profile", slug], queryFn: () => getVendorProfile(slug) });
}

export function useVendorProducts(vendorId: string | undefined) {
  return useQuery({
    queryKey: ["products", "vendor", vendorId],
    queryFn: () => getProductsByVendor(vendorId as string),
    enabled: Boolean(vendorId),
  });
}

export function useVendorReviews(vendorId: string | undefined) {
  return useQuery({
    queryKey: ["vendors", "reviews", vendorId],
    queryFn: () => getVendorReviews(vendorId as string),
    enabled: Boolean(vendorId),
  });
}

export function useVendorAvailability(slug: string) {
  return useQuery({
    // Keyed on the slug we ASKED with. The response's own `vendorId` is
    // a slug in two of three code paths and an id in the third.
    queryKey: ["vendors", "availability", slug],
    queryFn: () => getVendorAvailability(slug),
  });
}
