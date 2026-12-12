import clsx from "clsx";
import { BadgeCheck, CalendarClock, ChefHat, Heart, ShieldCheck, type LucideIcon } from "lucide-react";
import frost from "@/components/season/FrostBadge.module.css";
import type { TrustPoint } from "@/lib/brand-story";
import { SEASON } from "@/lib/season";
import swatch from "./Swatches.module.css";
import styles from "./TrustStrip.module.css";

const ICONS: Record<TrustPoint["icon"], LucideIcon> = {
  "badge-check": BadgeCheck,
  heart: Heart,
  "shield-check": ShieldCheck,
  "chef-hat": ChefHat,
  "calendar-clock": CalendarClock,
};

/**
 * Five reasons to trust a stranger's kitchen (2026-11-29), in one quiet
 * row under the launch banner — a line of facts, not a band of cards. Each
 * sentence is something the platform actually does (`lib/brand-story.ts`);
 * `pending` swaps in a point's "opening soon" line while what it describes
 * is built but not reachable yet.
 */
export function TrustStrip({ points, pending = false }: { points: readonly TrustPoint[]; pending?: boolean }) {
  return (
    <section className={clsx("container", "container-wide")} aria-labelledby="hp-trust-title">
      <h2 id="hp-trust-title" className="hk-sr-only">
        Why people trust Homekrafted
      </h2>
      <ul className={clsx(styles.row, swatch.cycle)}>
        {points.map((point) => {
          const Icon = ICONS[point.icon];
          return (
            <li key={point.id} className={styles.point}>
              <span className={clsx(styles.mark, SEASON.theme === "winter" && frost.frost)} aria-hidden="true">
                <Icon size={20} strokeWidth={1.7} />
              </span>
              <span className={styles.words}>
                <span className={styles.title}>{point.title}</span>
                <span className={styles.body}>{pending && point.pendingBody ? point.pendingBody : point.body}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
