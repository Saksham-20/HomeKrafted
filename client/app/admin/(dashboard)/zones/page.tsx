import { ZonesClient } from "@/components/admin/fleet/ZonesClient";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Zones",
  description: "The areas Homekrafted riders are assigned and offered work by.",
  path: "/admin/zones",
  noindex: true,
});

/**
 * `/admin/zones` — delivery zones. The web route is here, not under
 * `/admin/deliveries/zones`: the admin nav highlights by path prefix, and a
 * nested route would light "Deliveries" as well as "Zones". The API it talks
 * to is `/admin/riders/zones`.
 *
 * A thin server wrapper, with no `loading.tsx` over it (M31: a boundary over a
 * client-component page covers nothing but its own throttle).
 */
export default function AdminZonesPage() {
  return <ZonesClient />;
}
