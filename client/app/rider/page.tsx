import { pageMetadata } from "@/lib/seo";
import { RideWithUs } from "@/components/rider-legal/RideWithUs";
import { RIDER_HOME_PATH } from "@/lib/rider-legal";

/**
 * `/rider` — "Ride with Homekrafted" (R4, 2026-09-25).
 *
 * Public and indexable. It is the page the Play listing and the rider app
 * point a prospective rider at, and it sits under the ordinary consumer
 * chrome: `/rider` is not a portal prefix, so `ConsumerChrome` gives it the
 * shopper header and footer and `robots.ts` leaves it open. (The seller
 * portal's `/seller` prefix would have stripped both — see the policy-path
 * rule in CLAUDE.md.)
 *
 * The title carries no brand: the root layout's `title.template` appends it.
 */
export const metadata = pageMetadata({
  title: "Become a delivery rider",
  description:
    "Deliver food and gifts from home kitchens and makers around the Chandigarh tricity. See who can apply, how to join and what we ask of riders.",
  path: RIDER_HOME_PATH,
});

export default function RiderPage() {
  return <RideWithUs />;
}
