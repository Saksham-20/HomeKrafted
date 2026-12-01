import clsx from "clsx";
import { ComingSoonCard } from "@/components/coming-soon/ComingSoonCard";
import { COMING_SOON } from "@/lib/coming-soon";
import { pageMetadata } from "@/lib/seo";
import styles from "@/components/marketing/MarketingPage.module.css";

export const metadata = pageMetadata({
  title: "Coming soon",
  description: "What's next at Homekrafted: The Salt Magic, Home Services and the Homekrafted app. Join a list to hear first.",
  path: "/coming-soon",
});

/** `/coming-soon` (2026-11-29) — the header's Coming soon tab: every announced line, each with Notify me. */
export default function ComingSoonHubPage() {
  return (
    <div className={clsx("container", styles.page)}>
      <section className={clsx(styles.hero, styles.heroSingle)} aria-labelledby="hk-hub-title">
        <div>
          <h1 id="hk-hub-title" className={styles.title}>
            Coming soon
          </h1>
          <p className={styles.lede}>
            What we&rsquo;re building next. Join a list and we&rsquo;ll tell you the day it opens.
          </p>
        </div>
      </section>
      <ul className={styles.grid3}>
        {COMING_SOON.map((line) => (
          <li key={line.topic}>
            <ComingSoonCard line={line} headingLevel="h2" />
          </li>
        ))}
      </ul>
    </div>
  );
}
