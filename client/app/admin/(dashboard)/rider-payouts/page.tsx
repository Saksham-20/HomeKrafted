import { RiderPayoutsClient } from "@/components/admin/rider-money/RiderPayoutsClient";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Rider payouts",
  description: "Generate and settle rider earnings by period.",
  path: "/admin/rider-payouts",
  noindex: true,
});

/** `/admin/rider-payouts` (R4) — the weekly rider settlement queue. Scope: Wallet & payouts (`finance`). */
export default function AdminRiderPayoutsPage() {
  return <RiderPayoutsClient />;
}
