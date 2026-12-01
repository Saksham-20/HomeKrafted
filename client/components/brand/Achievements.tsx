import clsx from "clsx";
import { Globe2, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { ImageSlot } from "@/components/placeholder/ImageSlot";
import { ACHIEVEMENTS, type Achievement } from "@/lib/brand-story";
import { backedBy } from "@/lib/data";
import styles from "./Achievements.module.css";

const ICONS: Record<NonNullable<Achievement["icon"]>, LucideIcon> = {
  utensils: UtensilsCrossed,
  globe: Globe2,
};

/**
 * "Our achievements" (2026-11-29) — shared by the home page and `/about`.
 *
 * A backer's achievement draws that backer's mark **untouched** with its
 * stated-relationship sentence beneath (`backedBy` in `lib/data/site.ts`):
 * the mark identifies the organisation, the sentence states the
 * relationship, and the client's shorter label rides above as the claim.
 * The others carry a plain line icon, never a stand-in logo — no mark was
 * supplied, and drawing one would be inventing it.
 *
 * Every card has the same top row (the stat, the mark or the icon) at a
 * fixed height, then the claim, then the sentence, all from the top: a
 * card with less to say is shorter inside, not centred differently from
 * its neighbours (2026-12-01).
 */
export function Achievements({ headingId, headingLevel = "h3" }: { headingId: string; headingLevel?: "h2" | "h3" }) {
  const Heading = headingLevel;
  return (
    <div className={styles.root}>
      <Heading id={headingId} className={styles.heading}>
        Our achievements
      </Heading>
      <ul className={styles.grid}>
        {ACHIEVEMENTS.map((item) => {
          const backer = item.backerId ? backedBy.find((b) => b.id === item.backerId) : undefined;
          const Icon = item.icon ? ICONS[item.icon] : undefined;
          return (
            <li key={item.id} className={styles.item}>
              <span className={styles.top}>
                {item.stat && <span className={styles.stat}>{item.stat}</span>}
                {backer?.logoSrc && backer.logoRatio && (
                  <span className={clsx(styles.mark, styles[backer.id])}>
                    <ImageSlot
                      ratio={backer.logoRatio}
                      label={backer.label}
                      alt={backer.logoAlt ?? backer.label}
                      src={backer.logoSrc}
                      sizes={backer.logoSizes}
                    />
                  </span>
                )}
                {Icon && (
                  <span className={styles.icon} aria-hidden="true">
                    <Icon size={20} strokeWidth={1.6} />
                  </span>
                )}
              </span>
              <span className={styles.label}>{item.label}</span>
              {backer && <span className={styles.detail}>{backer.detail}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
