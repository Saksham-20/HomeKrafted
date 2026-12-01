import type { SellerSpecialty } from "@/lib/types";

/**
 * The six ways to become a Home Entrepreneur (2026-11-29, client brief):
 * `/become-a-home-entrepreneur` lists them, the home page names them, and
 * `/sell?track=<id>` opens the application with the track's specialties
 * already ticked. One list, so a renamed track cannot drift between them.
 *
 * Every line is about what the platform does today. Home Services is
 * coming soon, so that track applies to wait, and says so.
 *
 * Plain data: `client/lib` is shared with the native app.
 */
export interface EntrepreneurTrack {
  id: string;
  title: string;
  /** One sentence, who it is for. */
  blurb: string;
  /** What they can sell — three short examples. */
  examples: string[];
  /** Ticked on the apply form; the server derives food/craft from these. */
  specialties: SellerSpecialty[];
  /** A lucide icon name, resolved in the component. */
  icon: "chef-hat" | "cake-slice" | "gift" | "flower" | "party-popper" | "wrench";
  /** Applications open, but the line itself is not on sale yet. */
  comingSoon?: boolean;
}

export const ENTREPRENEUR_TRACKS: EntrepreneurTrack[] = [
  {
    id: "home-chef",
    title: "Home Chefs",
    blurb: "Cook what your family asks for, for the neighbourhood.",
    examples: ["Daily tiffins & thalis", "Pickles & chutneys", "Festive sweets"],
    specialties: ["homemade_food"],
    icon: "chef-hat",
  },
  {
    id: "home-baker",
    title: "Home Bakers",
    blurb: "Celebration cakes, cookies and bakes from your own oven.",
    examples: ["Birthday cakes", "Brownies & cookies", "Eggless bakes"],
    specialties: ["bakery"],
    icon: "cake-slice",
  },
  {
    id: "gift-creator",
    title: "Handmade Gift Creators",
    blurb: "Crochet, candles, art and anything made by hand to give.",
    examples: ["Crochet & amigurumi", "Candles & decor", "Personalised gifts"],
    specialties: ["crafts", "personalised"],
    icon: "gift",
  },
  {
    id: "florist",
    title: "Florists",
    blurb: "Bouquets and arrangements, delivered on the day that matters.",
    examples: ["Bouquets", "Flower boxes", "Cake & flower combos"],
    specialties: ["florist"],
    icon: "flower",
  },
  {
    id: "event-decorator",
    title: "Event Decorators",
    blurb: "Balloon, birthday and festive decor for homes and small venues.",
    examples: ["Birthday setups", "Balloon decor", "Festive & pooja decor"],
    specialties: ["event_decor"],
    icon: "party-popper",
  },
  {
    id: "home-services",
    title: "Home Service Professionals",
    blurb: "Skilled work done in people's homes. Opening soon — apply now to be first in.",
    examples: ["Cleaning & care", "Repairs & fixes", "Tutors & trainers"],
    specialties: ["home_services"],
    icon: "wrench",
    comingSoon: true,
  },
];

/** A track by its `?track=` id, or undefined for anything else. */
export function trackById(id: string | undefined): EntrepreneurTrack | undefined {
  return id ? ENTREPRENEUR_TRACKS.find((track) => track.id === id) : undefined;
}
