/**
 * Who Homekrafted says it is (2026-11-29, client brief): the mission line,
 * the vision, the achievements and the five trust points. The home page and
 * `/about` both read this, so the claims cannot drift between them.
 *
 * **The achievements are the client's own statements.** The three with a
 * backer render that backer's mark *and its stated relationship sentence*
 * from `backedBy` (`lib/data/site.ts`) — never alter a mark, never drop the
 * sentence under it (CLAUDE.md). The other three have no supplied mark, so
 * they are words only; drawing a logo for them would be inventing one.
 *
 * Plain data: `client/lib` is shared with the native app.
 */

export const BRAND_MISSION = "Building India’s largest home entrepreneur ecosystem";

export const BRAND_VISION = {
  heading: "Our vision",
  target: "100,000+",
  body: "Empowering 100,000+ home entrepreneurs through homemade food, handmade gifting, home services and technology.",
  pillars: ["Homemade food", "Handmade gifting", "Home services", "Technology"],
} as const;

export interface Achievement {
  id: string;
  /** A figure set large, when the achievement is a number. */
  stat?: string;
  label: string;
  /** A `backedBy` id: the achievement draws that mark and its sentence. */
  backerId?: "isbAic" | "cuna" | "cgc";
  /** A line icon for an achievement with no stat and no mark, so every card has the same top row. Resolved in the component. */
  icon?: "utensils" | "globe";
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: "orders", stat: "10,000+", label: "Orders delivered" },
  { id: "isb", label: "AIC ISB incubated startup", backerId: "isbAic" },
  { id: "cuna", label: "Supported by CUNA", backerId: "cuna" },
  { id: "cgc", label: "Supported by CGC Venture Nest", backerId: "cgc" },
  { id: "buns", label: "Experience backed by Buns Bistro", icon: "utensils" },
  { id: "cart-story", label: "International journey started with The Indian Cart Story", icon: "globe" },
];

export interface TrustPoint {
  id: string;
  title: string;
  /** One line, and only what the platform actually does. */
  body: string;
  /** Said instead of `body` while the feature is built but not reachable yet. */
  pendingBody?: string;
  icon: "badge-check" | "heart" | "shield-check" | "chef-hat" | "calendar-clock";
}

export const TRUST_POINTS: TrustPoint[] = [
  {
    id: "verified",
    title: "Verified Home Entrepreneurs",
    body: "Every HomeKrafter is reviewed by our team before they can sell.",
    icon: "badge-check",
  },
  { id: "love", title: "Homemade with Love", body: "Made in real home kitchens and studios, not factories.", icon: "heart" },
  { id: "secure", title: "Secure Payments", body: "UPI, cards and netbanking through Razorpay, or your wallet.", icon: "shield-check" },
  { id: "fresh", title: "Freshly Prepared", body: "Cooked or made after you order, not pulled off a shelf.", icon: "chef-hat" },
  {
    id: "scheduled",
    title: "Scheduled Deliveries",
    body: "Pick the day — and the time slot for cakes, flowers and combos.",
    // Until a checkout reaches a buyer's door (`doorstepDeliveryOpen`).
    pendingBody: "Delivery on the day and time you pick, for cakes, flowers and combos — opening soon.",
    icon: "calendar-clock",
  },
];
