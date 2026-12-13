import clsx from "clsx";
import { getCategories, getCollections, getOccasions, getProducts, getPublicSettings, getVendors } from "@/lib/api";
import { isPurchasable } from "@/lib/catalog-availability";
import { compareTopRated, newArrivalsRail, uncuratedRail } from "@/lib/home-rails";
import { resolveHomeCopy } from "@/lib/home-content";
import { interleave } from "@/lib/landing/register";
import { SEASON, seasonDoorHref, type SeasonDoor } from "@/lib/season";
import type { Product } from "@/lib/types";
import { SplitHero } from "./SplitHero";
import { MoodTiles } from "./MoodTiles";
import { EditBand } from "./EditBand";
import { BestsellerRail } from "./BestsellerRail";
import { ForYouRails } from "./ForYouRails";
import { MakerOfWeekBand } from "./MakerOfWeekBand";
import { PromoPair } from "./PromoPair";
import { RecipientRow } from "./RecipientRow";
import { AppSoon } from "./AppSoon";
import { WinterLaunch } from "./WinterLaunch";
import { TrustStrip } from "./TrustStrip";
import { OccasionsBand } from "./OccasionsBand";
import { MissionBand } from "./MissionBand";
import { ComingSoonPair } from "./ComingSoonPair";
import { EntrepreneurBand } from "./EntrepreneurBand";
import { TRUST_POINTS } from "@/lib/brand-story";
import { doorstepDeliveryOpen } from "@/lib/checkout/destinations";
import styles from "./HomePage.module.css";

/**
 * The home page — the client's seasonal mockup (2026-11-24), built from
 * the catalogue rather than from the mockup's invented listings.
 *
 * Words and pictures come from `lib/season.ts`. Products come
 * from the live catalogue: the admin's "bestsellers" collections when
 * they exist and have live listings (food only while food orders are
 * open), otherwise featured-then-top-rated
 * (`home-rails`), the same fallback the page before this one used. A
 * catalogue with nothing live shows no bestseller row at all rather than
 * an empty frame.
 */
export async function HomePage() {
  const [categories, allProducts, vendors, collections, settings, occasions] = await Promise.all([
    getCategories(),
    getProducts(),
    getVendors(),
    getCollections(),
    // Unknown counts as closed food and no express: the page can do without either for a request.
    getPublicSettings().catch(() => undefined),
    // The occasion doors are an extra — a failed read draws the band without them.
    getOccasions().catch(() => []),
  ]);
  const foodOpen = settings?.foodOrdersOpen ?? false;
  const copy = resolveHomeCopy(settings?.homeContent);
  // Slots, express and add-ons exist only on a doorstep delivery; while no
  // checkout reaches a door (food closed, gifts campus-only) they are
  // "opening soon", not promised.
  const slotsOpen = doorstepDeliveryOpen(foodOpen);

  const liveShelves = new Set(categories.filter((category) => !category.archivedAt).map((category) => category.slug));
  const vendorNames = new Map(vendors.map((vendor) => [vendor.id, vendor.name]));
  const productById = new Map(allProducts.map((product) => [product.id, product]));
  const isLive = (product?: Product): product is Product => Boolean(product && isPurchasable(product));

  function resolveCollection(slug: string, kind: "food" | "craft", limit: number): Product[] {
    const collection = collections.find((item) => item.slug === slug);
    const curated = (collection?.productIds ?? [])
      .map((id) => productById.get(id))
      .filter(isLive)
      .slice(0, limit);
    if (curated.length > 0) return curated;
    return uncuratedRail(
      allProducts.filter((product) => product.kind === kind && isLive(product)),
      limit,
    );
  }

  // Food only while food can be bought (owner, 2026-11-24): a bestseller
  // row of "Coming soon" buttons sells nothing. Gifts fill the row instead.
  const bestsellers = (
    foodOpen
      ? interleave(
          resolveCollection("bestsellers-craft", "craft", 6),
          resolveCollection("bestsellers-food", "food", 6),
        )
      : resolveCollection("bestsellers-craft", "craft", 10)
  ).map((product) => ({ product, makerName: vendorNames.get(product.vendorId) ?? "" }));

  /**
   * "Just added" (2026-12-13): the newest buyable listings not already in
   * Bestsellers, at most two per maker. It is how a maker who joined this
   * week gets seen before anybody has reviewed them. Drawn only with enough
   * to be a row.
   */
  const inBestsellers = new Set(bestsellers.map((entry) => entry.product.id));
  const justAdded = newArrivalsRail(
    allProducts.filter(
      (product) => isLive(product) && !inBestsellers.has(product.id) && (foodOpen || product.kind === "craft"),
    ),
    10,
  ).map((product) => ({ product, makerName: vendorNames.get(product.vendorId) ?? "" }));

  // Maker of the week (2026-12-13): drawn only for a maker who still exists, with their buyable things.
  const motw = settings?.makerOfTheWeek;
  const motwVendor = motw ? vendors.find((vendor) => vendor.id === motw.vendorId) : undefined;
  const motwProducts = motwVendor
    ? allProducts
        .filter((product) => product.vendorId === motwVendor.id && isLive(product) && (foodOpen || product.kind === "craft"))
        .sort(compareTopRated)
    : [];

  const withHref = (door: SeasonDoor) => ({ ...door, href: seasonDoorHref(door, liveShelves) });

  return (
    <div className={clsx(styles.root, SEASON.theme === "winter" && styles.winter)}>
      <SplitHero hero={copy.hero} />
      <WinterLaunch
        title={copy.launch.title}
        body={copy.launch.body}
        cta={copy.launch.cta}
        moments={SEASON.launch.moments}
        image={SEASON.launch.image}
      />
      <TrustStrip points={TRUST_POINTS} pending={!slotsOpen} />
      <MoodTiles title={SEASON.mood.title} subtitle={SEASON.mood.subtitle} doors={SEASON.mood.doors.map(withHref)} />
      <EditBand
        anchor={SEASON.anchor}
        kicker={SEASON.edit.kicker}
        title={SEASON.edit.title}
        more={SEASON.edit.more}
        doors={SEASON.edit.doors.map(withHref)}
      />
      {/* The first six in table order — never "next by date", which needs the clock during SSR. */}
      <OccasionsBand
        occasions={occasions.slice(0, 6)}
        slotsOpen={slotsOpen}
        expressOffered={slotsOpen && (settings?.expressDeliveryFee ?? 0) > 0}
      />
      {motw && motwVendor ? (
        <MakerOfWeekBand vendor={motwVendor} blurb={motw.blurb} products={motwProducts} />
      ) : null}
      {bestsellers.length > 0 && (
        <BestsellerRail title={copy.bestsellersTitle} more={SEASON.bestsellers.more} items={bestsellers} />
      )}
      <ForYouRails
        recent={SEASON.recentlyViewed}
        picked={SEASON.pickedForYou}
        makerNames={Object.fromEntries(vendorNames)}
        foodOpen={foodOpen}
      />
      {justAdded.length >= 4 && (
        <BestsellerRail
          title={copy.justAddedTitle}
          more={SEASON.justAdded.more}
          items={justAdded}
          headingId="hp-new-title"
        />
      )}
      <PromoPair promos={copy.promos} label="Ways in" />
      <RecipientRow title={SEASON.recipients.title} recipients={SEASON.recipients.list} mealPlans={SEASON.mealPlans} />
      <PromoPair promos={SEASON.trio} label={SEASON.name} />
      <MissionBand />
      <ComingSoonPair />
      <EntrepreneurBand />
      <AppSoon />
    </div>
  );
}
