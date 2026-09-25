import { pageMetadata } from "@/lib/seo";
import { RiderLegalDocument } from "@/components/rider-legal/RiderLegalDocument";
import { RIDER_AGREEMENT } from "@/lib/rider-legal";

/**
 * `/rider/terms` — the Rider Agreement. Our own draft pending legal review,
 * held as data in `lib/rider-legal/agreement.ts`; **not** one of the
 * client's reviewed policies, so it is not in `lib/policies`.
 *
 * Public because Google Play and the rider app both need a URL for it.
 */
export const metadata = pageMetadata({
  title: RIDER_AGREEMENT.title,
  description: RIDER_AGREEMENT.description,
  path: RIDER_AGREEMENT.path,
});

export default function RiderTermsPage() {
  return <RiderLegalDocument doc={RIDER_AGREEMENT} />;
}
