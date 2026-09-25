import { DeliveryDetailClient } from "@/components/admin/fleet/DeliveryDetailClient";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Delivery",
  description: "One Homekrafted rider delivery: its rider, timeline and the actions an operator can take.",
  path: "/admin/deliveries",
  noindex: true,
});

/**
 * `/admin/deliveries/[id]` — one delivery, whole. No `loading.tsx`, deliberately:
 * the page is a thin wrapper around a client component, so a Suspense boundary
 * would cover nothing but its own ~285ms throttle (M31).
 */
export default async function AdminDeliveryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DeliveryDetailClient deliveryId={id} />;
}
