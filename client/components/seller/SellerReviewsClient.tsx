"use client";

import { makerCopy } from "@/lib/sell/kind-copy";
import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/feedback/EmptyState";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { SellerPageHeader } from "./SellerPageHeader";
import { SellerReviewCard } from "./SellerReviewCard";
import { ModuleUnavailable, isForbidden } from "./ModuleUnavailable";
import { useAuth } from "@/lib/auth/AuthContext";
import { isMockMode } from "@/lib/api/http";
import { apiErrorMessage, getSellerListings, getSellerReviews, replySellerReview } from "@/lib/api";
import { kitchenLoading, MAKER_LOADING } from "@/lib/kitchen-copy";
import type { Review } from "@/lib/types";
import styles from "./SellerReviewsClient.module.css";
import { Notice } from "@/components/portal/Notice";
import { Button } from "@/components/ui/Button";

/** `/seller/reviews` (M10a) — reviews on this maker's products + vendor storefront, newest first, with a mock reply. */
export function SellerReviewsClient() {
  const { ready, seller, sellerDataReady } = useAuth();
  const copy = makerCopy(seller?.specialties);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [productNames, setProductNames] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Read through a ref so `load` has a stable identity: it is also the
  // reply handler's refresh, and re-creating it on every `seller` change
  // re-ran the effect below. See `SellerDashboardClient` for the full
  // note (M31).
  const sellerRef = useRef(seller);
  useEffect(() => {
    sellerRef.current = seller;
  }, [seller]);

  const load = useCallback(async () => {
    // Only mock mode needs the vendor id — it filters fixtures by it. The
    // real read is `GET /seller/reviews`, scoped by the JWT, so requiring
    // a `vendorId` there meant this screen could not fetch until
    // `/seller/me` landed: a whole round trip in front of a request that
    // ignores its answer, which is exactly what `sellerDataReady` exists
    // to avoid.
    if (isMockMode() && !sellerRef.current?.vendorId) return;
    const vendorId = sellerRef.current?.vendorId ?? "";
    // Names for the "Review of …" tag. Not part of the answer: if this
    // read fails the tag falls back to "Product review", it never blocks
    // or blanks the list.
    void getSellerListings(vendorId)
      .then((listings) => setProductNames(new Map(listings.map((p) => [p.id, p.name]))))
      .catch(() => undefined);
    try {
      const list = await getSellerReviews(vendorId);
      setReviews(list);
    } catch (error) {
      if (isForbidden(error)) {
        setUnavailable(true);
        return;
      }
      // A failed read is not an empty screen. Rethrowing here reached no
      // boundary (an effect's rejection is not a render error), so a
      // rate-limited fetch rendered the empty state over real data — the
      // M37 dashboard rule, applied to every list (2026-09-04).
      setLoadError(apiErrorMessage(error, "Couldn't load your reviews. Try again."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Reviews hang off a vendor storefront — a HomeKrafter without one
    // has no reviews module, and the nav now surfaces it to everyone.
    // Derived at render time (`noStorefront`), so this effect just skips.
    if (!sellerDataReady) return;
    (async () => {
      await load();
    })();
  }, [sellerDataReady, load]);

  async function handleReply(reviewId: string, body: string): Promise<string | null> {
    try {
      await replySellerReview(reviewId, body);
    } catch (error) {
      return apiErrorMessage(error, "Couldn't post your reply. Your words are still here — try again.");
    }
    await load();
    return null;
  }

  const noStorefront = ready && !!seller && !seller.vendorId;
  if (loadError) {
    return (
      <div>
        <SellerPageHeader title="Reviews" />
        <Notice
          tone="danger"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setLoadError(null);
                setLoading(true);
                void load();
              }}
            >
              Try again
            </Button>
          }
        >
          {loadError}
        </Notice>
      </div>
    );
  }

  if (noStorefront || unavailable) {
    return <ModuleUnavailable module="Reviews" />;
  }

  if (!ready || loading) {
    return (
      <div>
        <SellerPageHeader title="Reviews" />
        <LoadingRows rows={3} showLabel label={kitchenLoading("seller/reviews", MAKER_LOADING)} />
      </div>
    );
  }

  return (
    <div>
      <SellerPageHeader
        title="Reviews"
        subtitle={`${reviews.length} review${reviews.length === 1 ? "" : "s"} on your ${copy.products} and storefront`}
      />

      {reviews.length === 0 ? (
        <EmptyState
          title="No reviews yet."
          body="A review can only be left by someone whose order was delivered, so the first one arrives after your first completed order. They show on your storefront as they come in."
          action={{ href: "/seller/orders", label: "Your orders" }}
        />
      ) : (
        <div className={styles.list}>
          {reviews.map((review) => (
            <SellerReviewCard
              key={review.id}
              review={review}
              productName={review.targetType === "product" ? productNames.get(review.targetId) : undefined}
              onReply={handleReply}
            />
          ))}
        </div>
      )}
    </div>
  );
}
