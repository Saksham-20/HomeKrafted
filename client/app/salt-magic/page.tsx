import { ComingSoonPage } from "@/components/coming-soon/ComingSoonPage";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "The Salt Magic — coming soon",
  description: "The Salt Magic is coming soon from Homekrafted. Leave your email or phone and hear first when it opens.",
  path: "/salt-magic",
});

/** `/salt-magic` (2026-11-29) — announced, not described yet: the copy says only that it is coming. */
export default function SaltMagicPage() {
  return (
    <ComingSoonPage
      topic="salt_magic"
      lede="A new label from Homekrafted is on its way. We’ll share more soon — leave your email or phone and you’ll hear the day it opens."
    />
  );
}
