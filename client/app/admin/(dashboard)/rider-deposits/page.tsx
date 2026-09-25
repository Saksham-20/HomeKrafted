import { RiderDepositsClient } from "@/components/admin/rider-money/RiderDepositsClient";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Rider deposits",
  description: "Verify the cash riders say they have paid in by UPI.",
  path: "/admin/rider-deposits",
  noindex: true,
});

/** `/admin/rider-deposits` (R4) — the UTR-and-verify queue for rider cash. Scope: Wallet & payouts (`finance`). */
export default function AdminRiderDepositsPage() {
  return <RiderDepositsClient />;
}
