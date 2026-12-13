"use client";

import { useEffect, useState } from "react";
import { getProductsByIds } from "@/lib/api";
import { isPurchasable } from "@/lib/catalog-availability";
import { RECENTLY_VIEWED_KEY, parseRecentlyViewed } from "@/lib/recently-viewed";
import type { Product } from "@/lib/types";
import { BestsellerRail } from "./BestsellerRail";

/** Fewer than this and it is not a shelf, just the thing they looked at a minute ago. */
const MIN_ITEMS = 2;

export interface RecentlyViewedRailProps {
  title: string;
  more: { label: string; href: string };
  /** vendorId → maker name, from the page's own read. */
  makerNames: Record<string, string>;
}

/**
 * "Recently viewed" (2026-12-13): what this shopper opened lately, read from
 * their own device after the page loads, so the server-rendered page stays
 * the same for everybody. Draws nothing until there are `MIN_ITEMS` that can
 * still be bought; a failed read draws nothing either — it is a shortcut,
 * not content anyone is waiting for.
 */
export function RecentlyViewedRail({ title, more, makerNames }: RecentlyViewedRailProps) {
  const [items, setItems] = useState<Product[]>([]);

  useEffect(() => {
    let ids: string[] = [];
    try {
      ids = parseRecentlyViewed(window.localStorage.getItem(RECENTLY_VIEWED_KEY));
    } catch {
      return;
    }
    if (ids.length < MIN_ITEMS) return;
    let ignore = false;
    getProductsByIds(ids)
      .then((found) => !ignore && setItems(found.filter(isPurchasable)))
      .catch(() => undefined);
    return () => {
      ignore = true;
    };
  }, []);

  if (items.length < MIN_ITEMS) return null;
  return (
    <BestsellerRail
      title={title}
      more={more}
      headingId="hp-recent-title"
      items={items.map((product) => ({ product, makerName: makerNames[product.vendorId] ?? "" }))}
    />
  );
}
