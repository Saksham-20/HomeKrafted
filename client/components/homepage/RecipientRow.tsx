import Link from "next/link";
import clsx from "clsx";
import { ArrowRight, CookingPot } from "lucide-react";
import { ImageSlot } from "@/components/placeholder/ImageSlot";
import snowCap from "@/components/season/SnowCap.module.css";
import { SEASON, type SeasonRecipient } from "@/lib/season";
import sheet from "./Sheet.module.css";
import swatch from "./Swatches.module.css";
import styles from "./RecipientRow.module.css";

export interface RecipientRowProps {
  title: string;
  recipients: readonly SeasonRecipient[];
  mealPlans: { title: string; cta: { label: string; href: string } };
}

/**
 * Who it is for, as six doors into `/gifts` already filtered by the
 * listing's own "Who is it for?" answer — plus the meal-plans card.
 *
 * Each door is a round picture, FNP-style (client, 2026-12-02: "personalised
 * to the brand"): generated category art — kraft paper, crochet, brass —
 * never a product photograph (`docs/IMAGE-LICENSES.md`). The whole row sits
 * on the cinnamon sheet.
 */
export function RecipientRow({ title, recipients, mealPlans }: RecipientRowProps) {
  return (
    <section className={clsx("container", "container-wide")} aria-labelledby="hp-for-title">
      <div className={clsx(sheet.sheet, sheet.cinnamon, styles.layout)}>
        <div className={styles.recipients}>
          <h2 id="hp-for-title" className={styles.title}>
            <Spark />
            {title}
            <Spark mirrored />
          </h2>
          <ul className={clsx(styles.grid, swatch.cycle)}>
            {recipients.map((recipient) => (
              <li key={recipient.value}>
                <Link href={`/gifts?recipient=${recipient.value}`} className={styles.door}>
                  <ImageSlot
                    ratio="1/1"
                    src={recipient.image}
                    label={recipient.label}
                    alt=""
                    sizes="(max-width: 780px) 30vw, 150px"
                    className={styles.art}
                  />
                  <span className={styles.label}>{recipient.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <Link
          href={mealPlans.cta.href}
          className={clsx(styles.meal, SEASON.theme === "winter" && [snowCap.cap, snowCap.hug, styles.mealCapped])}
        >
          <span className={styles.mealTitle}>{mealPlans.title}</span>
          <span className={styles.mealCta}>
            {mealPlans.cta.label}
            <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
          </span>
          <span className={styles.mealArtClip} aria-hidden="true">
            <CookingPot className={styles.mealArt} size={112} strokeWidth={1} />
          </span>
        </Link>
      </div>
    </section>
  );
}

/** Three short strokes either side of the heading — the mockup's hand-drawn accent. */
function Spark({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <svg
      className={clsx(styles.spark, mirrored && styles.sparkMirrored)}
      width="22"
      height="22"
      viewBox="0 0 22 22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 5 L10 9" />
      <path d="M3 11 H10" />
      <path d="M4 17 L10 13" />
    </svg>
  );
}
