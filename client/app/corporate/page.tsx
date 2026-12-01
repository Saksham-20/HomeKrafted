import type { Metadata } from "next";
import { CorporateInquiryClient } from "@/components/corporate/CorporateInquiryClient";
import { CorporateDetails } from "@/components/corporate/CorporateDetails";
import { getCorporateBudgetRanges, getCorporateOccasions } from "@/lib/api";
import { pageMetadata } from "@/lib/seo";

/** `/corporate` (M7b) — Corporate & Bulk Orders: the inquiry form, then what we make and how a quote works (2026-11-29). */
export const metadata: Metadata = pageMetadata({
  title: "Corporate & Bulk Orders",
  description:
    "Corporate gifting and bulk orders from home entrepreneurs: festive hampers, employee kits, client gifts and party-size food. Tell us headcount and budget and we'll come back with a quote.",
  path: "/corporate",
});

export default async function CorporatePage() {
  const [occasions, budgetRanges] = await Promise.all([
    getCorporateOccasions(),
    getCorporateBudgetRanges(),
  ]);

  return (
    <>
      <CorporateInquiryClient occasions={occasions} budgetRanges={budgetRanges} />
      <CorporateDetails />
    </>
  );
}
