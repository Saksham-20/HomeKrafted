/**
 * What was added to Homekrafted, newest first — the admin panel's
 * "What's new" (`/admin/whats-new`, 2026-12-13). Written for the people who
 * run the business, not for developers: what it does, where it is, who sees
 * it, and whether HomeKrafters can see it.
 *
 * **Add an entry in the same change as any feature** (CLAUDE.md, Docs
 * upkeep). Ids never change. Whether an entry is on the live site is not
 * stored per entry: everything dated on or before `LAST_RELEASED` is live,
 * so a deploy moves one date (docs/DEPLOY.md) instead of editing every row.
 */

/** The date of the last release to homekrafted.in, `YYYY-MM-DD`. Move it forward at each deploy. */
export const LAST_RELEASED = "2026-12-18";

export type Audience = "shoppers" | "homekrafters" | "admins" | "riders";

/**
 * - `visible`: HomeKrafters see it in their portal.
 * - `hidden`: deliberately kept from HomeKrafters for now.
 * - `not-theirs`: nothing to do with the HomeKrafter portal.
 */
export type SellerVisibility = "visible" | "hidden" | "not-theirs";

export interface AdminWhatsNewEntry {
  /** `YYYY-MM-DD-slug`, never reused or renamed. */
  id: string;
  /** The day it was finished, `YYYY-MM-DD`. */
  date: string;
  title: string;
  /** Two or three plain sentences: what it does and why it matters. */
  summary: string;
  audience: Audience[];
  sellers: SellerVisibility;
  /** Where to see it, when it has one place. */
  link?: { href: string; label: string };
}

export const AUDIENCE_LABEL: Record<Audience, string> = {
  shoppers: "Shoppers",
  homekrafters: "HomeKrafters",
  admins: "Admins",
  riders: "Riders",
};

export const SELLER_VISIBILITY_LABEL: Record<SellerVisibility, string> = {
  visible: "HomeKrafters can see this",
  hidden: "Hidden from HomeKrafters",
  "not-theirs": "Not in the HomeKrafter portal",
};

export const ADMIN_WHATS_NEW: AdminWhatsNewEntry[] = [
  {
    id: "2026-12-18-food-and-gifts-everywhere",
    date: "2026-12-18",
    title: "Food reads as food, gifts as gifts — everywhere",
    summary:
      "Every screen now follows what is being bought or sold. A gift order says made and packed, a food order cooked and delivered, in the cart, checkout, order pages and messages. Listing forms ask food questions (ingredients, allergens, shelf life) only for food and craft ones (materials, size, care) only for gifts. Admin rows say at a glance whether a maker or listing is food or gifts.",
    audience: ["shoppers", "homekrafters", "admins"],
    sellers: "visible",
  },
  {
    id: "2026-12-18-food-or-gifts",
    date: "2026-12-18",
    title: "Gift makers no longer see a kitchen",
    summary:
      "A HomeKrafter who makes only handmade things no longer sees Snacks menu, Meal plans, a kitchen status or a “Today’s menu” — their dashboard says shop and products. Approval now sends one email, not two; the welcome waits in their portal inbox. Applications show what each person makes, FSSAI checks appear only for food makers, and the sidebar counts update as soon as you work a queue.",
    audience: ["homekrafters", "admins"],
    sellers: "visible",
  },
  {
    id: "2026-12-13-bring-a-maker",
    date: "2026-12-13",
    title: "Bring a maker: HomeKrafters invite their friends",
    summary:
      "Every HomeKrafter has an invite link under “Invite a maker” in their portal, with a ready WhatsApp message. When a friend who applied with it has 5 products on sale, both get their best product featured for 7 days (no cash). Three such friends earn a “Community maker” badge on their shop page. Applications show the invite code they came with. Rewards appear under Paid placements at ₹0.",
    audience: ["homekrafters", "admins"],
    sellers: "visible",
    link: { href: "/admin/catalog/placements", label: "See rewards in Paid placements" },
  },
  {
    id: "2026-12-13-maker-of-the-week",
    date: "2026-12-13",
    title: "Maker of the week",
    summary:
      "Pick one HomeKrafter each week and write a line about them: they lead the home page, and the screen gives you a ready caption for Instagram, Facebook or a WhatsApp status. Community makers come first.",
    audience: ["admins", "shoppers", "homekrafters"],
    sellers: "visible",
    link: { href: "/admin/collections/maker", label: "Open Maker of the week" },
  },
  {
    id: "2026-12-13-weekly-maker-email",
    date: "2026-12-13",
    title: "A Monday email to every HomeKrafter",
    summary:
      "Every Monday at 10 am, each HomeKrafter gets “Your week on Homekrafted”: their orders that week, this week’s Maker of the week, and their invite link with how their friends are doing. It follows their notification settings and also lands in their portal notifications.",
    audience: ["homekrafters"],
    sellers: "visible",
  },
  {
    id: "2026-12-13-back-in-stock",
    date: "2026-12-13",
    title: "“It’s back” alerts for saved products",
    summary:
      "When a product on a shopper’s wishlist sells out and later comes back, they get one message saying it can be ordered again, by email and in their notifications (as their settings allow; not on WhatsApp). It waits until the product can really be bought: in stock, not paused, shop not on a break. Checked every 15 minutes.",
    audience: ["shoppers"],
    sellers: "not-theirs",
  },
  {
    id: "2026-12-13-more-like-this",
    date: "2026-12-13",
    title: "“More like this” and “Picked for you”",
    summary:
      "Every product page now ends with similar products from other makers on the same shelf. Shoppers who have looked at a few products also get “Picked for you” on the home page: more from the shelves they browsed. The phone app has both, and “You looked at these”.",
    audience: ["shoppers"],
    sellers: "not-theirs",
  },
  {
    id: "2026-12-13-recently-viewed",
    date: "2026-12-13",
    title: "“You looked at these” on the home page",
    summary:
      "A shopper who has opened two or more products sees them again on the home page, newest first, so they can get back to something they liked. It is kept on their own phone or computer only, and a Clear button forgets it. Sold-out, paused and hidden products are left out.",
    audience: ["shoppers"],
    sellers: "not-theirs",
    link: { href: "/", label: "Open the home page" },
  },
  {
    id: "2026-12-13-admin-whats-new",
    date: "2026-12-13",
    title: "This page: What’s new",
    summary: "Every feature added, when, who it is for, and whether HomeKrafters can see it.",
    audience: ["admins"],
    sellers: "hidden",
  },
  {
    id: "2026-12-13-paid-placements",
    date: "2026-12-13",
    title: "Paid featured placements",
    summary:
      "When a HomeKrafter pays to be featured, record the sale (listing, days, amount, payment reference). The listing is featured straight away and drops off on its own when the days run out. Every sale is kept with a running total. HomeKrafters cannot buy this themselves yet; payment is taken outside the site.",
    audience: ["admins"],
    sellers: "hidden",
    link: { href: "/admin/catalog/placements", label: "Open Paid placements" },
  },
  {
    id: "2026-12-13-home-page-words",
    date: "2026-12-13",
    title: "Change the home page wording yourself",
    summary:
      "The hero, the launch banner, the shelf titles and the two promo cards can be reworded from the admin panel. Leave a box empty to keep the season’s wording.",
    audience: ["admins", "shoppers"],
    sellers: "not-theirs",
    link: { href: "/admin/collections/promo", label: "Open Home page words" },
  },
  {
    id: "2026-12-13-home-ranking",
    date: "2026-12-13",
    title: "Fairer home page shelves, and “Just added”",
    summary:
      "Featured products come first, then the best rated; among equals, the newest. No maker gets more than two places on a shelf, so new makers get seen. A new “Just added by our makers” shelf shows the newest products. Shops on a break are left out.",
    audience: ["shoppers", "homekrafters"],
    sellers: "not-theirs",
  },
  {
    id: "2026-12-13-indian-rules",
    date: "2026-12-13",
    title: "Indian e-commerce details on every product",
    summary:
      "Product pages now show who sells it and where from, the country of origin, net quantity where it applies, and “Inclusive of all taxes” under the price. Sign-in shows a consent line linking the Terms and Privacy policy. Complaints are promised an answer within 48 hours. The site also sends standard security headers.",
    audience: ["shoppers"],
    sellers: "not-theirs",
  },
  {
    id: "2026-12-13-personalisation",
    date: "2026-12-13",
    title: "Personalised gifts, gift wrap at ₹40, shop breaks",
    summary:
      "A HomeKrafter can let shoppers add a name or message to a product, with an optional fee. Gift wrap is ₹40 per item and the money goes to the maker. A HomeKrafter can pause their shop until a date (“back on …”), and shoppers see when they return.",
    audience: ["shoppers", "homekrafters"],
    sellers: "visible",
  },
  {
    id: "2026-12-13-account-deletion",
    date: "2026-12-13",
    title: "Shoppers can delete their account",
    summary:
      "From their account page, a shopper can delete their account. Their orders, reviews and Wallet entries stay on record, shown as “Deleted account”, because a maker’s sales and tax records depend on them. It is refused while an order is on its way, a meal plan is running or there is money in their Wallet. Apple requires this before the app can go on the App Store.",
    audience: ["shoppers"],
    sellers: "not-theirs",
  },
  {
    id: "2026-12-13-getting-started",
    date: "2026-12-13",
    title: "“Getting your shop ready” checklist and portal What’s new",
    summary:
      "A new HomeKrafter’s dashboard shows the few steps to a first sale: tell buyers about yourself, add a first product, then have a few products on sale. Their portal also has its own “What’s new” walkthrough for changes that reach them.",
    audience: ["homekrafters"],
    sellers: "visible",
    link: { href: "/seller", label: "HomeKrafter dashboard" },
  },
  {
    id: "2026-12-13-referral-giftwrap-fixes",
    date: "2026-12-13",
    title: "Gift wrap is saved on the order; referral links work",
    summary:
      "Choosing gift wrap now reaches the order, so the maker knows to wrap it. The “invite a friend” link no longer leads to a missing page.",
    audience: ["shoppers", "homekrafters"],
    sellers: "visible",
  },
  {
    id: "2026-12-12-bulk-listings",
    date: "2026-12-12",
    title: "Add several products for a HomeKrafter at once",
    summary:
      "Type up a maker’s WhatsApp photos and prices as one card per product on one screen, then submit them together. Each is checked the same way as a single listing.",
    audience: ["admins"],
    sellers: "not-theirs",
    link: { href: "/admin/catalog/bulk", label: "Open Add several" },
  },
  {
    id: "2026-12-04-portal-on-phones",
    date: "2026-12-04",
    title: "The HomeKrafter portal on a phone",
    summary:
      "On phones the portal has a bar at the bottom (Today, Orders, Products, Earnings, More) instead of a strip that hid most items. The “Sell with us” page also fits a phone.",
    audience: ["homekrafters"],
    sellers: "visible",
  },
  {
    id: "2026-12-04-admin-search",
    date: "2026-12-04",
    title: "Search on every admin queue",
    summary:
      "Payouts, Support, Wallet, Corporate & bulk, Waitlists and HomeKrafters each have a search box and the filters they were missing.",
    audience: ["admins"],
    sellers: "not-theirs",
  },
  {
    id: "2026-12-02-festive-home",
    date: "2026-12-02",
    title: "A more festive home page",
    summary: "More colour, photographed banners and a new Occasions band, with less empty space between sections.",
    audience: ["shoppers"],
    sellers: "not-theirs",
    link: { href: "/", label: "Open the home page" },
  },
  {
    id: "2026-12-01-whatsapp",
    date: "2026-12-01",
    title: "WhatsApp messages for snacks, deliveries and riders",
    summary:
      "Snack orders sent on WhatsApp reach the system again. Shoppers get their doorstep code on WhatsApp when the rider picks up. Co-makers and riders get their notices too. Needs the WhatsApp provider’s balance and approved templates.",
    audience: ["shoppers", "homekrafters", "riders"],
    sellers: "visible",
  },
  {
    id: "2026-11-29-winter-edit",
    date: "2026-11-29",
    title: "Winter Edit launch, the new menu, delivery slots",
    summary:
      "The home page opens on the Winter Edit with a countdown to the next festival. The top menu follows your list. Home Entrepreneur sign-up has its own path. Delivery days and time slots are built and stay hidden until doorstep delivery opens.",
    audience: ["shoppers", "homekrafters"],
    sellers: "visible",
  },
  {
    id: "2026-11-22-add-product",
    date: "2026-11-22",
    title: "Adding a product is quicker",
    summary:
      "The Add a product form asks only what that kind of product needs and saves work in progress, so makers are no longer stopped at the end by a question they were never shown.",
    audience: ["homekrafters"],
    sellers: "visible",
    link: { href: "/seller/listings", label: "HomeKrafter products" },
  },
  {
    id: "2026-11-21-whatsapp-otp",
    date: "2026-11-21",
    title: "Sign-in codes on WhatsApp",
    summary: "Shoppers can get their sign-in code on WhatsApp. All WhatsApp messages now go through MSG91 as approved templates.",
    audience: ["shoppers", "homekrafters"],
    sellers: "visible",
  },
];

/** Whether an entry is on homekrafted.in yet. */
export function isReleased(entry: Pick<AdminWhatsNewEntry, "date">, lastReleased = LAST_RELEASED): boolean {
  return entry.date <= lastReleased;
}
