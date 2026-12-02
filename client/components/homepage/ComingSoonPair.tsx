import clsx from "clsx";
import { ComingSoonCard } from "@/components/coming-soon/ComingSoonCard";
import { comingSoonLine } from "@/lib/coming-soon";
import { SectionHead } from "./SectionHead";
import styles from "./ComingSoonPair.module.css";

/**
 * The Salt Magic and Home Services, both coming soon (2026-11-29). Dashed
 * edges say "not built yet" in the picture as well as the words; the app
 * has its own section at the foot of the page.
 */
export function ComingSoonPair() {
  return (
    <section className={clsx("container", "container-wide")} aria-labelledby="hp-soon-title">
      <SectionHead id="hp-soon-title" title="Coming soon to Homekrafted" more={{ label: "What’s next", href: "/coming-soon" }} />
      <div className={styles.pair}>
        <ComingSoonCard line={comingSoonLine("salt_magic")} backdrop="/images/site/banners/salt-magic.jpg" />
        <ComingSoonCard
          line={comingSoonLine("home_services")}
          backdrop="/images/site/banners/home-services.jpg"
          className={styles.slate}
        />
      </div>
    </section>
  );
}
