/**
 * The season (2026-11-24, the client's "Winter Edit" mockup): the home
 * page's words, pictures and doors, and the switch for the site-wide
 * seasonal dress (paper header, snowfall, winter footer). One
 * file so the next season — or none — is an edit here, not a hunt through
 * the chrome.
 *
 * Every picture is one the site already shows: Pexels stock logged in
 * `docs/IMAGE-LICENSES.md`, or the owner's own catalogue photographs from
 * the first build (the batch the log calls "an existing owner asset").
 * The mockup's images were generated, and CLAUDE.md never ships generated
 * food or product imagery — so no picture here is new. Every `href`
 * is a page that exists; a category door names its slug separately so
 * the page can fall back when that shelf is not in the live catalogue.
 *
 * Plain data: `client/lib` is shared with the native app (no React).
 */

export interface SeasonDoor {
  label: string;
  /** Where it goes when `category` is absent or unknown to the catalogue. */
  href: string;
  /** A food shelf this door narrows `/shop` to, when the shelf exists. */
  category?: string;
  image: string;
  /** CSS `object-position` for the crop, when the subject is off-centre. */
  focus?: string;
}

export interface SeasonPromo {
  /** A label above the title; the winter trio goes without. */
  eyebrow?: string;
  /** The banner's paper — the plain side of its picture, sampled (PromoPair.module.css). */
  tone: "spruce" | "forest" | "plum" | "night" | "cranberry";
  title: string;
  body: string;
  cta: { label: string; href: string };
  image: string;
}

export interface SeasonRecipient {
  label: string;
  /** A `recipient` attribute value — `/gifts?recipient=…` filters on it. */
  value: string;
  /** Generated category art (owner, 2026-12-02), shown as a circle. */
  image: string;
}

export const SEASON = {
  name: "The Winter Edit",
  /**
   * The launch banner under the hero (2026-11-29): "The Winter Edit 2026",
   * a countdown to the season's next big day, and the way into the edit.
   * The moments are dates a person sets — Lohri moves a day some years, so
   * check it before the season starts (the `Occasion.celebratedOn` rule).
   * Midnight IST each; past the last one the banner drops its countdown.
   */
  launch: {
    title: "The Winter Edit 2026",
    body: "Seasonal collections, made at home — order early, handmade gifts take 2–3 days.",
    cta: { label: "Shop the Winter Edit", href: "/#winter-edit" },
    /** Generated banner art (owner, 2026-12-02 — banners may be generated, products never). */
    image: "/images/site/banners/winter-gifts.jpg",
    moments: [
      { label: "Christmas", at: "2026-12-25T00:00:00+05:30" },
      { label: "New Year", at: "2027-01-01T00:00:00+05:30" },
      { label: "Lohri", at: "2027-01-13T00:00:00+05:30" },
    ],
  },
  /**
   * The site-wide dress. `null` takes it off everywhere at once: the
   * paper header, the snow in the hero and footer, the footer's snow cap. The
   * home page's own content stays until it is rewritten for the next
   * season.
   */
  theme: "winter" as "winter" | null,
  /** The header's seasonal tab. */
  nav: { label: "Winter Edit", href: "/#winter-edit" },
  /** The anchor the hero and the header tab point at. */
  anchor: "winter-edit",

  /**
   * The sentence over the food/gifts split (2026-11-28). The split's two
   * doors are the hero's actions; gifts are named first because they
   * lead (food is not yet buyable).
   */
  hero: {
    title: "Winter tastes better when it’s made at home.",
    body: "From thoughtful handmade gifts to comforting home-cooked meals — the little things that make winter special, from real homes near you.",
  },

  mood: {
    title: "What are you in the mood for?",
    subtitle: "A little something for every winter craving.",
    doors: [
      { label: "Comfort meals", href: "/meal-plans", image: "/images/site/hero-food.jpg", focus: "22% 50%" },
      { label: "Winter sweets", href: "/shop", category: "sweets-ladoos", image: "/images/products/motichoor-ladoo.jpg" },
      { label: "Fresh bakes", href: "/shop", category: "bakery", image: "/images/categories/cookies.jpg" },
      { label: "Chai-time snacks", href: "/snacks", image: "/images/categories/snacks.jpg" },
      { label: "Gift hampers", href: "/hamper", image: "/images/categories/hampers.jpg" },
      { label: "Handmade gifts", href: "/gifts", image: "/images/products/crochet-amigurumi-soft-toy.jpg" },
    ] satisfies SeasonDoor[],
  },

  edit: {
    kicker: "The Winter Edit",
    title: "Made for colder days. Made with more love.",
    more: { label: "Explore collections", href: "/collections" },
    doors: [
      { label: "The comfort collection", href: "/shop", image: "/images/products/masala-chai-blend.jpg" },
      { label: "Something sweet", href: "/shop", category: "sweets-ladoos", image: "/images/categories/dry-fruits.jpg" },
      { label: "Winter gifting", href: "/hamper", image: "/images/site/hero-gifts.jpg", focus: "40% 50%" },
      { label: "Made by hand", href: "/gifts", image: "/images/products/embroidered-hoop-art.jpg" },
    ] satisfies SeasonDoor[],
  },

  bestsellers: {
    title: "Bestsellers this week",
    more: { label: "View all", href: "/gifts" },
  },

  /** The newest listings (2026-12-13) — `newArrivalsRail`. */
  justAdded: {
    title: "Just added by our makers",
    more: { label: "See everything new", href: "/gifts" },
  },
  /** Drawn only for a shopper who has opened at least two listings still on sale (`RecentlyViewedRail`). */
  recentlyViewed: {
    title: "You looked at these",
    more: { label: "Keep browsing", href: "/gifts" },
  },
  /** Other listings from the shelves they looked at (`ForYouRails`), at four or more. */
  pickedForYou: {
    title: "Picked for you",
    more: { label: "See all gifts", href: "/gifts" },
  },

  promos: [
    {
      eyebrow: "Homemade food near you",
      tone: "spruce",
      title: "Not from a restaurant. From someone’s home.",
      body: "Real kitchens. Real recipes. Food made with love.",
      cta: { label: "Explore home kitchens", href: "/shop" },
      image: "/images/site/banners/promo-food-winter.jpg",
    },
    {
      eyebrow: "The gifting edit",
      tone: "plum",
      title: "Some gifts feel like a warm hug.",
      body: "Thoughtfully picked, beautifully packed.",
      cta: { label: "Explore gifts", href: "/gifts" },
      image: "/images/site/banners/promo-gifts-winter.jpg",
    },
  ] satisfies SeasonPromo[],

  /** Three winter banners (2026-12-02, the client's reference): a price, a team, a hamper. */
  trio: [
    {
      tone: "night",
      title: "Secret Santa, sorted.",
      body: "Handmade gifts under ₹500.",
      cta: { label: "Shop under ₹500", href: "/gifts?minPrice=0&maxPrice=500" },
      image: "/images/site/banners/trio-santa.jpg",
    },
    {
      tone: "forest",
      title: "Year-end gifts for the team.",
      body: "Tell us headcount and budget; we’ll come back with a quote.",
      cta: { label: "Get a quote", href: "/corporate" },
      image: "/images/site/banners/trio-corporate.jpg",
    },
    {
      tone: "cranberry",
      title: "Hampers, packed at home.",
      body: "Festive boxes put together by home kitchens near you.",
      cta: { label: "See the hampers", href: "/hamper" },
      image: "/images/site/banners/trio-hamper.jpg",
    },
  ] satisfies SeasonPromo[],

  recipients: {
    title: "Shop gifts by recipient",
    list: [
      { label: "For her", value: "her", image: "/images/site/recipients/her.jpg" },
      { label: "For him", value: "him", image: "/images/site/recipients/him.jpg" },
      { label: "For kids", value: "kids", image: "/images/site/recipients/kids.jpg" },
      { label: "For couples", value: "couple", image: "/images/site/recipients/couples.jpg" },
      { label: "For colleagues", value: "colleague", image: "/images/site/recipients/colleagues.jpg" },
      { label: "For the home", value: "host", image: "/images/site/recipients/home.jpg" },
    ] satisfies SeasonRecipient[],
  },

  mealPlans: {
    title: "A taste of home, wherever life takes you.",
    cta: { label: "Explore meal plans", href: "/meal-plans" },
  },
} as const;

/**
 * A door's link: its shelf on `/shop` when the live catalogue has that
 * shelf, otherwise its fallback page. Production's categories are not the
 * seed's, so a hardcoded `?category=` could land on an empty filter.
 */
export function seasonDoorHref(door: SeasonDoor, liveCategorySlugs: ReadonlySet<string>): string {
  if (door.category && liveCategorySlugs.has(door.category)) {
    return `${door.href}?category=${encodeURIComponent(door.category)}`;
  }
  return door.href;
}
