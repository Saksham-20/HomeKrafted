import Link from "next/link";
import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import { TrackIcon } from "@/components/entrepreneur/TrackIcon";
import { SoonTag } from "@/components/ui/SoonTag";
import { getSellerBenefits, getSellerSteps } from "@/lib/api";
import { BRAND_MISSION } from "@/lib/brand-story";
import { ENTREPRENEUR_TRACKS } from "@/lib/entrepreneur-tracks";
import { pageMetadata } from "@/lib/seo";
import styles from "@/components/marketing/MarketingPage.module.css";

export const metadata = pageMetadata({
  title: "Become a Home Entrepreneur",
  description:
    "Home chefs, home bakers, handmade gift creators, florists, event decorators and home service professionals: open a storefront on Homekrafted and sell from home.",
  path: "/become-a-home-entrepreneur",
});

/**
 * `/become-a-home-entrepreneur` (2026-11-29, client brief) — the onboarding
 * page for the six tracks. Each track opens `/sell` with its specialties
 * ticked (`?track=`); `/sell` stays the one application form, so there is
 * one approval queue and one set of rules. Steps and benefits are the same
 * rows `/sell` shows (`lib/data/sell.ts`), so the two pages cannot promise
 * different things.
 */
/** "Apply as a home baker" / "Apply as an event decorator" from the plural track title. */
function applyLabel(title: string): string {
  const one = title.replace(/s$/, "").toLowerCase();
  return `Apply as ${/^[aeiou]/.test(one) ? "an" : "a"} ${one}`;
}

export default async function BecomeAHomeEntrepreneurPage() {
  const [steps, benefits] = await Promise.all([getSellerSteps(), getSellerBenefits()]);

  return (
    <div className={clsx("container", styles.page)}>
      <section className={clsx(styles.hero, styles.heroSingle)} aria-labelledby="hk-entre-title">
        <div>
          <p className={styles.eyebrow}>{BRAND_MISSION}</p>
          <h1 id="hk-entre-title" className={styles.title}>
            Become a Home Entrepreneur
          </h1>
          <p className={styles.lede}>
            Turn what you already make at home into a business. Pick what you do below — the application
            opens with it filled in, a person on our team reads every one, and we help you set up your
            storefront once you are approved.
          </p>
          <div className={styles.actions}>
            <Link href="/sell" className={styles.primary}>
              Apply now
              <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
            </Link>
            <Link href="#tracks" className={styles.secondary}>
              Who it&rsquo;s for
            </Link>
          </div>
        </div>
      </section>

      <section id="tracks" className={styles.section} aria-labelledby="hk-entre-tracks">
        <h2 id="hk-entre-tracks" className={styles.h2}>
          Who it&rsquo;s for
        </h2>
        <ul className={styles.grid3}>
          {ENTREPRENEUR_TRACKS.map((track) => (
            <li key={track.id}>
              <article className={styles.card}>
                <span className={styles.cardIcon}>
                  <TrackIcon icon={track.icon} />
                </span>
                <h3 className={styles.cardTitle}>
                  {track.title} {track.comingSoon && <SoonTag label="Opening soon" />}
                </h3>
                <p className={styles.cardBody}>{track.blurb}</p>
                <ul className={styles.list}>
                  {track.examples.map((example) => (
                    <li key={example}>{example}</li>
                  ))}
                </ul>
                <Link href={`/sell?track=${track.id}`} className={styles.cardLink}>
                  {track.comingSoon ? "Apply to be first in" : applyLabel(track.title)}
                </Link>
              </article>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="hk-entre-steps">
        <h2 id="hk-entre-steps" className={styles.h2}>
          How it works
        </h2>
        <ol className={styles.steps}>
          {steps.slice(0, 4).map((step) => (
            <li key={step.title} className={styles.step}>
              <h3 className={styles.stepTitle}>{step.title}</h3>
              <p className={styles.stepBody}>{step.description}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={styles.section} aria-labelledby="hk-entre-why">
        <h2 id="hk-entre-why" className={styles.h2}>
          What you get
        </h2>
        <ul className={styles.grid2}>
          {benefits.map((benefit) => (
            <li key={benefit.title}>
              <div className={styles.card}>
                <h3 className={styles.cardTitle}>{benefit.title}</h3>
                <p className={styles.cardBody}>{benefit.description}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.panel} aria-labelledby="hk-entre-cta">
        <div>
          <h2 id="hk-entre-cta" className={styles.panelTitle}>
            Ready when you are
          </h2>
          <p className={styles.panelBody}>
            One form, no fee to list. Thinking bigger — running Homekrafted in your city?{" "}
            <Link href="/franchise" className={styles.panelInline}>
              See franchise
            </Link>
            .
          </p>
        </div>
        <Link href="/sell" className={styles.panelCta}>
          Start your application
          <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
        </Link>
      </section>
    </div>
  );
}
