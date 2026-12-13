"use client";

import { useEffect } from "react";
import { RECENTLY_VIEWED_KEY, parseRecentlyViewed, rememberViewed } from "@/lib/recently-viewed";

/** Notes this listing for the shopper's "Recently viewed" shelf, on their device only. Renders nothing. */
export function RememberViewed({ productId }: { productId: string }) {
  useEffect(() => {
    try {
      const list = parseRecentlyViewed(window.localStorage.getItem(RECENTLY_VIEWED_KEY));
      window.localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(rememberViewed(list, productId)));
    } catch {
      // Storage off (private mode, quota): the shelf is a nicety, the page is not.
    }
  }, [productId]);
  return null;
}
