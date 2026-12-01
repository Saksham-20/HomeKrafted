import Link from "next/link";
import clsx from "clsx";
import { Check } from "lucide-react";
import { NotifyForm } from "@/components/interest/NotifyForm";
import { SoonTag } from "@/components/ui/SoonTag";
import { StoreBadges } from "@/components/ui/StoreBadges";
import { comingSoonLine, type ComingSoonLine } from "@/lib/coming-soon";
import styles from "@/components/marketing/MarketingPage.module.css";

/**
 * One announced line's own page — `/salt-magic`, `/home-services`, `/app`
 * (2026-11-29). Its words are `lib/coming-soon.ts`'s; "What to expect" is
 * drawn only when that list says something, so a line the client has not
 * described yet promises nothing. The app page adds the store badges as
 * labels (no store links until it is published).
 */
export function ComingSoonPage({ topic, lede }: { topic: ComingSoonLine["topic"]; lede: string }) {
  const line = comingSoonLine(topic);
  return (
    <div className={clsx("container", styles.page)}>
      <section className={styles.hero} aria-labelledby="hk-soon-title">
        <div>
          <p className={styles.eyebrow}>
            <SoonTag label="Coming soon" />
          </p>
          <h1 id="hk-soon-title" className={styles.title}>
            {line.title}
          </h1>
          <p className={styles.lede}>{lede}</p>
          {topic === "app" && <StoreBadges variant="solid" className={styles.actions} />}
        </div>
        <div className={styles.aside}>
          <h2 className={styles.cardTitle}>Be the first to know</h2>
          <p className={styles.cardBody}>
            Leave an email or a phone number. We&rsquo;ll tell you the day it opens — and nothing else.
          </p>
          <NotifyForm topic={topic} cta={topic === "app" ? "Join the waitlist" : "Notify me"} />
        </div>
      </section>

      {line.points.length > 0 && (
        <section className={styles.section} aria-labelledby="hk-soon-expect">
          <h2 id="hk-soon-expect" className={styles.h2}>
            What to expect
          </h2>
          <ul className={styles.grid3}>
            {line.points.map((point) => (
              <li key={point} className={styles.card}>
                <span className={styles.cardIcon}>
                  <Check size={20} strokeWidth={2} aria-hidden="true" />
                </span>
                <p className={styles.cardTitle}>{point}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={styles.panel} aria-labelledby="hk-soon-now">
        <div>
          <h2 id="hk-soon-now" className={styles.panelTitle}>
            Open today on Homekrafted
          </h2>
          <p className={styles.panelBody}>
            Handmade gifts, hampers and occasion orders from home makers near you.
          </p>
        </div>
        <Link href="/gifts" className={styles.panelCta}>
          Browse gifts
        </Link>
      </section>
    </div>
  );
}
