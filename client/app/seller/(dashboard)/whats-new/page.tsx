import { SellerPageHeader } from "@/components/seller/SellerPageHeader";
import { WhatsNewList } from "@/components/seller/WhatsNew";

/** `/seller/whats-new` — every change to the portal, as a walkthrough, newest first. */
export default function SellerWhatsNewPage() {
  return (
    <div>
      <SellerPageHeader title="What's new" subtitle="Changes to your portal, and how to use them." />
      <WhatsNewList />
    </div>
  );
}
