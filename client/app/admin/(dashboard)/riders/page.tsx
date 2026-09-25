import { RidersQueueClient } from "@/components/admin/riders/RidersQueueClient";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Riders",
  description: "Review rider applications, documents and cash.",
  path: "/admin/riders",
  noindex: true,
});

/** `/admin/riders` (R4) — the rider review queue, opening on applications waiting for a decision. */
export default function AdminRidersPage() {
  return <RidersQueueClient />;
}
