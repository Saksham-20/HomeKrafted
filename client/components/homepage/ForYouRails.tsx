"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { getCategories, getProductsByIds, getProductsInCategories } from "@/lib/api";
import { isPurchasable } from "@/lib/catalog-availability";
import { RECENTLY_VIEWED_KEY, parseRecentlyViewed } from "@/lib/recently-viewed";
import { pickedForYou } from "@/lib/similar-products";
import type { Product } from "@/lib/types";
import { BestsellerRail } from "./BestsellerRail";
import styles from "./ForYouRails.module.css";

/** Fewer than this and it is not a shelf, just the thing they looked at a minute ago. */
const MIN_VIEWED = 2;
/** "Picked for you" needs enough to be a choice. */
const MIN_PICKED = 4;
/** Shelves "Picked for you" draws from: the latest few looked at. */
const SHELVES = 3;

type Rail = { title: string; more: { label: string; href: string } };

export interface ForYouRailsProps {
  recent: Rail;
  picked: Rail;
  /** vendorId → maker name, from the page's own read. */
  makerNames: Record<string, string>;
  /** While food cannot be ordered, "Picked for you" suggests none (the home rails' rule, 2026-11-24). */
  foodOpen: boolean;
}

/**
 * The home page's two shelves for one shopper (2026-12-13), read from their
 * own device after the page loads, so the server-rendered page is the same
 * for everybody:
 *
 * - **"You looked at these"** — what they opened lately, newest first, at
 *   two or more still buyable;
 * - **"Picked for you"** — other listings from the same shelves
 *   (`pickedForYou`), at four or more.
 *
 * "Clear" forgets the list on this device and hides both. A failed read
 * draws nothing: these are shortcuts, not content anyone is waiting for.
 */
export function ForYouRails({ recent, picked, makerNames, foodOpen }: ForYouRailsProps) {
  const [viewed, setViewed] = useState<Product[]>([]);
  const [suggested, setSuggested] = useState<Product[]>([]);

  useEffect(() => {
    let ids: string[] = [];
    try {
      ids = parseRecentlyViewed(window.localStorage.getItem(RECENTLY_VIEWED_KEY));
    } catch {
      return;
    }
    if (ids.length === 0) return;
    let ignore = false;
    (async () => {
      const [found, categories] = await Promise.all([getProductsByIds(ids), getCategories()]);
      const live = found.filter(isPurchasable);
      if (ignore) return;
      setViewed(live);
      const slugs = [...new Set(found.map((p) => p.categoryId))]
        .slice(0, SHELVES)
        .map((id) => categories.find((c) => c.id === id)?.slug)
        .filter((slug): slug is string => Boolean(slug));
      const candidates = await getProductsInCategories(slugs);
      const offerable = foodOpen ? candidates : candidates.filter((p) => p.kind !== "food");
      if (!ignore) setSuggested(pickedForYou(found, offerable));
    })().catch(() => undefined);
    return () => {
      ignore = true;
    };
  }, [foodOpen]);

  function clear() {
    try {
      window.localStorage.removeItem(RECENTLY_VIEWED_KEY);
    } catch {
      // Nothing stored or storage off: hiding the shelves is still right.
    }
    setViewed([]);
    setSuggested([]);
  }

  const toItems = (list: Product[]) =>
    list.map((product) => ({ product, makerName: makerNames[product.vendorId] ?? "" }));
  const showRecent = viewed.length >= MIN_VIEWED;
  const showPicked = suggested.length >= MIN_PICKED;
  if (!showRecent && !showPicked) return null;

  return (
    <>
      {showRecent && (
        <BestsellerRail
          title={recent.title}
          more={recent.more}
          headingId="hp-recent-title"
          items={toItems(viewed)}
          footer={
            <div className={styles.footer}>
              <span>Only kept on this device.</span>
              <Button variant="secondary" size="sm" onClick={clear}>
                Clear
              </Button>
            </div>
          }
        />
      )}
      {showPicked && (
        <BestsellerRail title={picked.title} more={picked.more} headingId="hp-picked-title" items={toItems(suggested)} />
      )}
    </>
  );
}
