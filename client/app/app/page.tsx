import { ComingSoonPage } from "@/components/coming-soon/ComingSoonPage";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Download the Homekrafted app — coming soon",
  description:
    "The Homekrafted app for iPhone and Android is coming soon. Join the waitlist and we'll tell you the day it's in the stores.",
  path: "/app",
});

/** `/app` — the header's Download App (2026-11-29). Not `/app-promo`, which is the full-meals promotion. */
export default function DownloadAppPage() {
  return (
    <ComingSoonPage
      topic="app"
      lede="Homemade food, handmade gifts and every order’s progress, on iPhone and Android. Until it lands, the whole site works in your phone’s browser."
    />
  );
}
