import { CakeSlice, ChefHat, Flower2, Gift, PartyPopper, Wrench, type LucideIcon } from "lucide-react";
import type { EntrepreneurTrack } from "@/lib/entrepreneur-tracks";

const ICONS: Record<EntrepreneurTrack["icon"], LucideIcon> = {
  "chef-hat": ChefHat,
  "cake-slice": CakeSlice,
  gift: Gift,
  flower: Flower2,
  "party-popper": PartyPopper,
  wrench: Wrench,
};

/** A track's line icon — decorative; the track's name always sits beside it. */
export function TrackIcon({ icon, size = 22 }: { icon: EntrepreneurTrack["icon"]; size?: number }) {
  const Icon = ICONS[icon];
  return <Icon size={size} strokeWidth={1.6} aria-hidden="true" />;
}
