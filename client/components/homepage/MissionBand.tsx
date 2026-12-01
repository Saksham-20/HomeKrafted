import clsx from "clsx";
import { Achievements } from "@/components/brand/Achievements";
import { BRAND_MISSION, BRAND_VISION } from "@/lib/brand-story";
import styles from "./MissionBand.module.css";

/**
 * The brand's sentence, its vision and what it has done so far
 * (2026-11-29, client brief): "Building India's largest home entrepreneur
 * ecosystem", the 100,000+ vision across four pillars, then the
 * achievements. A typographic chapter — the one section on the page carried
 * by words and figures rather than photographs.
 */
export function MissionBand() {
  return (
    <section className={clsx("container", "container-wide")} aria-labelledby="hp-mission-title">
      <div className={styles.sheet}>
        <div className={styles.statement}>
          <h2 id="hp-mission-title" className={styles.mission}>
            {BRAND_MISSION}
          </h2>
          <div className={styles.vision}>
            <p className={styles.visionLabel}>{BRAND_VISION.heading}</p>
            <p className={styles.visionBody}>{BRAND_VISION.body}</p>
            <ul className={styles.pillars}>
              {BRAND_VISION.pillars.map((pillar) => (
                <li key={pillar} className={styles.pillar}>
                  {pillar}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <Achievements headingId="hp-achievements-title" />
      </div>
    </section>
  );
}
