import Link from "next/link";
import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import { ImageSlot } from "@/components/placeholder/ImageSlot";
import type { SeasonPromo } from "@/lib/season";
import styles from "./PromoPair.module.css";

export interface PromoPairProps {
  promos: readonly SeasonPromo[];
  /** The landmark's name — "Ways in" for the pair, the season for the trio. */
  label: string;
}

/**
 * The two doors that say what the place is — food from someone's home,
 * gifts that feel like a hug. Since 2026-12-02 (client: "beautiful
 * banners") each is a photographed banner: generated art whose left side
 * is a plain deep colour (spruce for food, plum for gifts) the words sit
 * on, with its subject on the right. The first speaks in a solid label, the
 * second in an outlined one, so the pair reads as two voices rather than
 * one card printed twice.
 *
 * The same banner deals out the winter trio (three across, no labels);
 * each banner's paper is its own `tone`.
 */
export function PromoPair({ promos, label }: PromoPairProps) {
  return (
    <section
      className={clsx("container", "container-wide", styles.pair, promos.length > 2 && styles.trio)}
      aria-label={label}
    >
      {promos.map((promo, index) => (
        <article key={promo.title} className={clsx(styles.card, styles[promo.tone])}>
          {/* Positioned so the words set the card's height and the picture
              fills it behind them, rather than its own ratio stretching the card. */}
          <div className={styles.photoCell}>
            <ImageSlot
              ratio="16/9"
              src={promo.image}
              label={promo.title}
              alt=""
              sizes={promos.length > 2 ? "(max-width: 1100px) 100vw, 480px" : "(max-width: 1100px) 100vw, 720px"}
              className={styles.photo}
            />
          </div>
          <div className={styles.copy}>
            {promo.eyebrow && (
              <p className={clsx(styles.eyebrow, index === 1 && styles.eyebrowOutline)}>{promo.eyebrow}</p>
            )}
            <h2 className={styles.title}>{promo.title}</h2>
            <p className={styles.body}>{promo.body}</p>
            <Link href={promo.cta.href} className={styles.cta}>
              {promo.cta.label}
              <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>
        </article>
      ))}
    </section>
  );
}
