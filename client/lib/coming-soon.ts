import type { InterestTopic } from "@/lib/api/interest";

/**
 * What is announced and not open yet (2026-11-29): The Salt Magic, Home
 * Services and the Homekrafted app. The home page's teasers, the
 * `/coming-soon` hub and each line's own page read this one list.
 *
 * **Claims are kept to what is known.** The client has named The Salt Magic
 * and not described it, so its copy says it is coming and nothing about
 * what it is — fill `blurb` and `points` once the client does. Home
 * Services is not laundry/cleaning revived (withdrawn in M19): it is a new
 * line, so nothing here links to the old module.
 *
 * Plain data: `client/lib` is shared with the native app.
 */
export interface ComingSoonLine {
  topic: Exclude<InterestTopic, "franchise">;
  href: string;
  title: string;
  /** One sentence for a card. */
  blurb: string;
  /** What the page lists under "What to expect". Empty = nothing promised yet. */
  points: string[];
  /** A lucide icon name, resolved in the component. */
  icon: "sparkles" | "wrench" | "smartphone";
}

export const COMING_SOON: ComingSoonLine[] = [
  {
    topic: "salt_magic",
    href: "/salt-magic",
    title: "The Salt Magic",
    blurb: "A new Homekrafted label is on its way. Leave an email or number and hear first when it opens.",
    points: [],
    icon: "sparkles",
  },
  {
    topic: "home_services",
    href: "/home-services",
    title: "Home Services",
    blurb: "Help around the house from verified local professionals, booked like everything else here.",
    points: ["Cleaning & home care", "Repairs & small fixes", "Tutors, trainers & more"],
    icon: "wrench",
  },
  {
    topic: "app",
    href: "/app",
    title: "The Homekrafted app",
    blurb: "Homemade food, handmade gifts and every order’s progress, on iPhone and Android.",
    points: ["Order and reorder in a tap", "Follow every order to the door", "Your wallet and offers in one place"],
    icon: "smartphone",
  },
];

export function comingSoonLine(topic: ComingSoonLine["topic"]): ComingSoonLine {
  return COMING_SOON.find((line) => line.topic === topic)!;
}
