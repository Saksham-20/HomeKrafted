/**
 * What changed for HomeKrafters, newest first — the walkthrough an
 * already-onboarded maker gets when the portal changes under them.
 *
 * `/seller` shows the entries they have not seen yet as a card;
 * `/seller/whats-new` keeps the whole list. **Add an entry in the same
 * change as anything a HomeKrafter can see** (CLAUDE.md, Docs upkeep) and
 * only once it is live on production: a walkthrough of a screen they
 * do not have yet is worse than none. Ids never change — the "seen"
 * marker is the newest id a maker dismissed.
 *
 * Plain words, written to a home cook, not a changelog: what is new, then
 * the steps to try it, then the page it lives on.
 */
export interface WhatsNewEntry {
  /** `YYYY-MM-DD-slug`, never reused or renamed. */
  id: string;
  /** The day it reached production, `YYYY-MM-DD`. */
  date: string;
  title: string;
  summary: string;
  /** The walkthrough — each a step they can do now. */
  steps: string[];
  /** Where to try it — left out when the change is everywhere (the phone bar). */
  link?: { href: string; label: string };
}

export const SELLER_WHATS_NEW: WhatsNewEntry[] = [
  {
    id: "2026-12-18-your-portal-fits-you",
    date: "2026-12-18",
    title: "Your portal fits what you make",
    summary: "If you make handmade things and no food, the portal now leaves out the food pages and talks about your shop, not a kitchen.",
    steps: [
      "Snacks menu and Meal plans only show if you make food. Change what you make in About you.",
      "Your notifications show each order once, not once per email and WhatsApp.",
      "The button in an order email now opens the order in your portal.",
    ],
    link: { href: "/seller/profile", label: "Open About you" },
  },
  {
    id: "2026-12-13-invite-a-maker",
    date: "2026-12-13",
    title: "Invite a maker you know",
    summary: "You have your own invite link, with a ready WhatsApp message. When a friend who joins with it has 5 products on sale, you both get your best product featured for a week.",
    steps: [
      "Open Invite a maker and copy your link, or tap the WhatsApp button.",
      "See how each friend you invited is getting on, on the same page.",
    ],
    link: { href: "/seller/invite", label: "Open Invite a maker" },
  },
  {
    id: "2026-12-13-personal-touch-and-breaks",
    date: "2026-12-13",
    title: "Personal touches and shop breaks",
    summary: "Shoppers can ask for a name or message on your product, and you can pause your shop until a date you choose.",
    steps: [
      "On a product, tick “Can the buyer ask for a personal touch?” and say what to ask for. Their answer shows on the order.",
      "Going away? On Shop page, use Take a break and pick the day you are back. Shoppers see when you return.",
      "Gift wrap is ₹40 an item, and that money is yours.",
    ],
    link: { href: "/seller/storefront", label: "Open Shop page" },
  },
  {
    id: "2026-12-04-phone-dock",
    date: "2026-12-04",
    title: "The portal on your phone",
    summary: "On a phone, your main pages now sit in a bar at the bottom of the screen, right under your thumb.",
    steps: [
      "Open the portal on your phone — the bar shows Today, Orders, Products and Earnings.",
      "Tap More for everything else: Shop page, About you, Reviews, Sales & trends, What's new.",
      "Switch to shopping and Sign out are in More too.",
    ],
  },
  {
    id: "2026-11-24-quicker-add-product",
    date: "2026-11-24",
    title: "Adding a product is quicker",
    summary: "The Add a product form asks only what your kind of product needs, and saves your work as you go.",
    steps: [
      "Photos are shrunk on your phone before they upload, so they go up much faster.",
      "Left halfway? Your unfinished product is kept on this device — open Add a product again to carry on.",
      "Listing something similar? On Products, use the copy icon (Duplicate) and change only what's different.",
    ],
    link: { href: "/seller/listings", label: "Go to Products" },
  },
];

/**
 * The entries newer than the one a maker last dismissed. Nothing dismissed
 * yet (or an id that no longer exists): the newest `firstVisitLimit`, so a
 * maker who has never seen the card is not handed the whole history.
 */
export function unseenWhatsNew(
  entries: WhatsNewEntry[],
  lastSeenId: string | null | undefined,
  firstVisitLimit = 2,
): WhatsNewEntry[] {
  const seenAt = lastSeenId ? entries.findIndex((entry) => entry.id === lastSeenId) : -1;
  return seenAt === -1 ? entries.slice(0, firstVisitLimit) : entries.slice(0, seenAt);
}
