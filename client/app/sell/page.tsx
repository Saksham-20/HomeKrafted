import type { Metadata } from "next";
import { SellerApplicationClient } from "@/components/sell/SellerApplicationClient";
import { getSellerBenefits, getSellerSteps } from "@/lib/api";
import { trackById } from "@/lib/entrepreneur-tracks";
import { pageMetadata } from "@/lib/seo";

/** `/sell` — seller onboarding info + application form. Real as of M9: submissions land in the admin approval queue (no longer future-flagged). */
export const metadata: Metadata = pageMetadata({
  // M22 — "homemade food" and "home kitchen" turned away half the supply
  // this marketplace is for. A candle maker reading the title of this page
  // learns it is not for them before reaching the form.
  title: "Sell what you make — become a HomeKrafter",
  description:
    "Turn what you make at home into a storefront — food, candles, ceramics, textiles, jewellery, anything homemade. List it, take orders from your own neighbourhood, and get paid — no shopfront, no commission on your first orders.",
  path: "/sell",
});

export default async function SellPage({
  searchParams,
}: {
  searchParams: Promise<{ track?: string; invite?: string }>;
}) {
  // `getSellerCategories()` is gone from this page (M22): the form no
  // longer asks applicants to file themselves as a maker/baker/artist
  // before saying what they make. The server derives it from specialties.
  const [benefits, steps, { track, invite }] = await Promise.all([getSellerBenefits(), getSellerSteps(), searchParams]);
  // "Bring a maker" (2026-12-13): only something shaped like a code is carried; the server checks whose it is.
  const inviteCode = invite && /^[A-Za-z0-9]{2,32}$/.test(invite) ? invite.toUpperCase() : undefined;
  // `?track=` from /become-a-home-entrepreneur ticks that track's
  // specialties (2026-11-29). An unknown value is the plain form.
  const chosen = trackById(track);
  // "a Home Baker" / "an Event Decorator" from the plural track title.
  const singular = chosen?.title.replace(/s$/, "");
  const trackTitle = singular ? `${/^[aeiou]/i.test(singular) ? "an" : "a"} ${singular}` : undefined;

  return (
    <SellerApplicationClient
      // A new track remounts the form, so its ticks follow the link.
      key={chosen?.id ?? "any"}
      benefits={benefits}
      steps={steps}
      initialSpecialties={chosen?.specialties}
      trackTitle={trackTitle}
      inviteCode={inviteCode}
    />
  );
}
