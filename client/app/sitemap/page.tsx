import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { LegalPage } from "@/components/legal/LegalPage";
import { SITEMAP_GROUPS } from "@/lib/policies";
import { RIDER_SITEMAP_GROUP } from "@/lib/rider-legal";
import { RIDER_ENABLED } from "@/lib/rider-flag";

export const metadata = pageMetadata({
  title: "Homekrafted Sitemap",
  description:
    "Every public page on Homekrafted in one place — food, gifting, support, policies for shoppers and sellers.",
  path: "/sitemap",
});

/**
 * The human-readable sitemap the client asked for. **Not** `/sitemap.xml`
 * (`app/sitemap.ts`), which is the crawler's and is built from the live
 * catalogue; this page is the fixed set of pages a person can navigate to.
 * Groups and labels come from `lib/policies`, the same list the footer is
 * built from, so the two cannot drift. The last group, "Ride with
 * Homekrafted", is appended from `lib/rider-legal` rather than added to that
 * list: the rider documents are our own drafts, and `lib/policies` is the
 * client's reviewed wording and the footer's source.
 */
export default function SitemapPage() {
  return (
    <LegalPage
      title="Homekrafted Sitemap"
      intro="Every public page on Homekrafted, grouped the way the footer is."
    >
      {[...SITEMAP_GROUPS, ...(RIDER_ENABLED ? [RIDER_SITEMAP_GROUP] : [])].map((group) => (
        <section key={group.title}>
          <h2>{group.title}</h2>
          <ul>
            {group.links.map((link) => (
              <li key={link.href + link.label}>
                <Link href={link.href}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </LegalPage>
  );
}
