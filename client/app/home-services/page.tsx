import { ComingSoonPage } from "@/components/coming-soon/ComingSoonPage";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Home Services — coming soon",
  description:
    "Home Services is coming soon to Homekrafted: help around the house from verified local professionals. Join the list to hear first.",
  path: "/home-services",
});

/**
 * `/home-services` (2026-11-29) — a new line, announced. Not the withdrawn
 * laundry module (M19): nothing here books anything, and `/laundry` stays a 404.
 */
export default function HomeServicesPage() {
  return (
    <ComingSoonPage
      topic="home_services"
      lede="Help around the house from verified local professionals, booked as easily as a gift. We’re lining up the first professionals now — join the list to hear the day it opens near you."
    />
  );
}
