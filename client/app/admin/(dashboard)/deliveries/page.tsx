import { DeliveriesClient } from "@/components/admin/fleet/DeliveriesClient";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Rider deliveries",
  description: "The queue of Homekrafted rider deliveries: who holds each one and which need a hand.",
  path: "/admin/deliveries",
  noindex: true,
});

/**
 * `/admin/deliveries` — the rider despatch queue. A thin wrapper; see `DeliveriesClient`.
 * Titled "Rider deliveries" (as its nav label is) so it is not mistaken for the
 * courier queue, which the nav calls Dispatch.
 */
export default function AdminDeliveriesPage() {
  return <DeliveriesClient />;
}
