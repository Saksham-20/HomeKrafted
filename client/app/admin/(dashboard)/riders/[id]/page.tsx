import type { Metadata } from "next";
import { RiderDetailClient } from "@/components/admin/riders/RiderDetailClient";
import { pageMetadata } from "@/lib/seo";

/**
 * `/admin/riders/[id]` (R4) — one rider, whole.
 *
 * No `loading.tsx`, deliberately: the page is a thin wrapper around a
 * client component, so a Suspense boundary would cover nothing but its own
 * ~285ms throttle (M31).
 *
 * The title never carries the rider's name: it would be a person's name in
 * a browser history and a tab strip, on a page that exists to protect their
 * identity documents.
 */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return pageMetadata({
    title: "Rider",
    description: "One rider: application, documents, cash and compliance.",
    path: `/admin/riders/${id}`,
    noindex: true,
  });
}

export default async function AdminRiderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RiderDetailClient riderId={id} />;
}
