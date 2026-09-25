import { SosAlertsClient } from "@/components/admin/riders/SosAlertsClient";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "SOS alerts",
  description: "Rider safety alerts, open first.",
  path: "/admin/sos",
  noindex: true,
});

/** `/admin/sos` (R4) — rider SOS alerts, open first; refreshes itself while the tab is showing. */
export default function AdminSosPage() {
  return <SosAlertsClient />;
}
