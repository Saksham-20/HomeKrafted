"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import { MakerPortrait } from "@/components/vendor/MakerPortrait";
import { apiErrorMessage, getFollowedVendors, unfollowVendor } from "@/lib/api";
import type { Vendor } from "@/lib/types";
import { kitchenLoading } from "@/lib/kitchen-copy";
import { AccountBackLink } from "./AccountBackLink";
import styles from "./FollowingClient.module.css";

/**
 * `/account/following` — the storefronts this buyer follows.
 *
 * The other half of M15's follow feature: following something with
 * nowhere to see what you follow is a button, not a feature. Unfollowing
 * from here removes the row optimistically and restores it if the write
 * fails.
 */
export function FollowingClient() {
  const [vendors, setVendors] = useState<Vendor[] | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  /** Bumped by Try again — the screen had no in-page path back at all. */
  const [reloadToken, setReloadToken] = useState(0);
  /** A refused unfollow, said out loud rather than only undone. */
  const [unfollowError, setUnfollowError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getFollowedVendors()
      .then((rows) => {
        if (!cancelled) setVendors(rows);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  async function handleUnfollow(vendor: Vendor) {
    const previous = vendors ?? [];
    setUnfollowError(null);
    setVendors(previous.filter((row) => row.id !== vendor.id));
    try {
      await unfollowVendor(vendor.slug);
    } catch (err) {
      // Restoring the row is right — the follow is still there — but
      // doing it silently made the button look like it had simply
      // bounced. The row reappearing with no sentence is a lie about
      // server state told by omission.
      setVendors(previous);
      setUnfollowError(apiErrorMessage(err, `We couldn't unfollow ${vendor.name}. Try again.`));
    }
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.header}>
        <AccountBackLink />
        <h1 className={styles.title}>Following</h1>
        <p className={styles.subtitle}>
          {vendors === undefined
            ? "HomeKrafters you follow"
            : `${vendors.length} HomeKrafter${vendors.length === 1 ? "" : "s"}`}
        </p>
      </div>

      {unfollowError ? (
        <p className={styles.error} role="alert">
          {unfollowError}
        </p>
      ) : null}

      {failed ? (
        <div className={styles.error} role="alert">
          {/* "Reload the page" is not a thing an app has, and it was the
              only remedy this screen offered — there was no retry
              control at all (DS-5). It also named the wrong party: we
              cannot tell from here whether it is their network or our
              box. */}
          <p>We couldn&apos;t load who you follow. That&apos;s on us, not your connection.</p>
          <button
            type="button"
            className={styles.retry}
            onClick={() => {
              setFailed(false);
              setVendors(undefined);
              setReloadToken((token) => token + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : vendors === undefined ? (
        <p className={styles.loading} role="status" aria-live="polite">
          {kitchenLoading("account/following")}
        </p>
      ) : vendors.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>You&apos;re not following anyone yet.</p>
          <p className={styles.emptyBody}>
            Follow a HomeKrafter from their storefront and their new listings will be easy to find
            again.
          </p>
          <div className={styles.emptyActions}>
            <Link href="/gifts" className={styles.emptyCta}>
              Browse makers
            </Link>
            <Link href="/shop" className={styles.emptyCtaSecondary}>
              Browse kitchens
            </Link>
          </div>
        </div>
      ) : (
        <ul className={styles.list}>
          {vendors.map((vendor) => (
            <li key={vendor.id} className={styles.row}>
              <Link href={`/storefront/${vendor.slug}`} className={styles.rowLink}>
                <span className={styles.avatar}>
                  {/* Caricature rather than the shared stock face —
                      see components/vendor/MakerPortrait. */}
                  <MakerPortrait vendor={vendor} size={56} alt="" />
                </span>
                <span className={styles.text}>
                  <span className={styles.name}>{vendor.name}</span>
                  <span className={styles.meta}>
                    {vendor.reviewCount > 0 && (
                      <>
                        <Star size={11} className={styles.ratingIcon} aria-hidden="true" />
                        {vendor.rating.toFixed(1)}
                        {" · "}
                      </>
                    )}
                    {vendor.location}
                  </span>
                </span>
              </Link>
              <button
                type="button"
                className={styles.unfollow}
                onClick={() => handleUnfollow(vendor)}
              >
                Unfollow
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
