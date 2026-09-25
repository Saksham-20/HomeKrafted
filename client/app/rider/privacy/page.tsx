import { pageMetadata } from "@/lib/seo";
import { RiderLegalDocument } from "@/components/rider-legal/RiderLegalDocument";
import { RIDER_PRIVACY } from "@/lib/rider-legal";

/**
 * `/rider/privacy` — the Rider Privacy Policy. Our own draft pending legal
 * review, held as data in `lib/rider-legal/privacy.ts`; **not** the
 * client's `/privacy` (which covers shoppers), and not in `lib/policies`.
 *
 * Public because Google Play's data-safety form and the rider app's consent
 * screen both link to it.
 */
export const metadata = pageMetadata({
  title: RIDER_PRIVACY.title,
  description: RIDER_PRIVACY.description,
  path: RIDER_PRIVACY.path,
});

export default function RiderPrivacyPage() {
  return <RiderLegalDocument doc={RIDER_PRIVACY} />;
}
