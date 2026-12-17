import { SellerOrderDetailClient } from "@/components/seller/SellerOrderDetailClient";

export interface SellerOrderDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ kind?: string }>;
}

/** `/seller/orders/[id]` — order detail + fulfilment status advance. */
export default async function SellerOrderDetailPage({ params, searchParams }: SellerOrderDetailPageProps) {
  const { id } = await params;
  const { kind } = await searchParams;
  return <SellerOrderDetailClient orderId={id} kind={kind} />;
}
