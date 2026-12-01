import clsx from "clsx";
import { CalendarDays, Clock, Gift, MessageSquareHeart, PackagePlus, Zap, type LucideIcon } from "lucide-react";
import { MoreLink } from "@/components/ui/MoreLink";
import { OccasionTile } from "@/components/ui/OccasionTile";
import { SoonTag } from "@/components/ui/SoonTag";
import type { Occasion } from "@/lib/types";
import styles from "./OccasionsBand.module.css";

export interface OccasionsBandProps {
  /** The live occasion table, first few in table order (never "next by date" — no clock during SSR). */
  occasions: Occasion[];
  /**
   * A checkout can reach a buyer's door today (`doorstepDeliveryOpen`) —
   * until then the day, time and add-on lines are marked "Opening soon"
   * rather than promised.
   */
  slotsOpen: boolean;
  /** Express is promised only when doorstep delivery is open and its fee is set. */
  expressOffered: boolean;
}

interface DeliveryPromise {
  icon: LucideIcon;
  title: string;
  body: string;
  /** Built, but not reachable at checkout yet. */
  soon?: boolean;
}

/**
 * "Occasions by Homekrafted" (2026-11-29): the days people buy for, and
 * what an occasion order can carry — a delivery day, a time slot, express,
 * a message, wrapping and add-ons. Each line is a control that exists at
 * checkout for a scheduled-delivery shelf; express is listed only while
 * its fee is set, because a promise the checkout will not offer is a lie.
 *
 * Composition: a tinted sheet with the promise list on the left and the
 * occasion doors on the right — unlike the photo rows around it. The doors
 * are the site's `OccasionTile` (a drawn mark per occasion): an occasion row
 * rarely has a photograph, and a striped placeholder wall reads unfinished.
 */
export function OccasionsBand({ occasions, slotsOpen, expressOffered }: OccasionsBandProps) {
  const promises: DeliveryPromise[] = [
    { icon: CalendarDays, title: "Pick the day", body: "Tomorrow or any day in the week ahead.", soon: !slotsOpen },
    { icon: Clock, title: "Pick the time", body: "Four delivery slots from 9 AM to 9 PM.", soon: !slotsOpen },
    ...(expressOffered ? [{ icon: Zap, title: "Express", body: "Same day, ordered by 5 PM." }] : []),
    { icon: MessageSquareHeart, title: "A personal message", body: "Written on a card by hand." },
    { icon: Gift, title: "Gift wrapping", body: "Wrapped by the maker before it leaves." },
    {
      icon: PackagePlus,
      title: "Add-ons",
      body: "Flowers, chocolates, balloons or a soft toy, where the maker offers them.",
      soon: !slotsOpen,
    },
  ];

  return (
    <section className={clsx("container", "container-wide")} aria-labelledby="hp-occasions-title">
      <div className={styles.sheet}>
        <div className={styles.lead}>
          <h2 id="hp-occasions-title" className={styles.title}>
            Occasions by Homekrafted
          </h2>
          <p className={styles.body}>
            Cakes, flowers and gift combos for birthdays, anniversaries and every festival — made at home
            and delivered when it matters.
          </p>
          <ul className={styles.promises}>
            {promises.map(({ icon: Icon, title, body, soon }) => (
              <li key={title} className={styles.promise}>
                <Icon size={18} strokeWidth={1.7} aria-hidden="true" className={styles.promiseIcon} />
                <span>
                  <span className={styles.promiseTitle}>
                    {title}
                    {soon && <SoonTag label="Opening soon" className={styles.promiseSoon} />}
                  </span>
                  <span className={styles.promiseBody}>{body}</span>
                </span>
              </li>
            ))}
          </ul>
          <MoreLink href="/collections">All occasions</MoreLink>
        </div>

        {occasions.length > 0 && (
          <ul className={styles.doors}>
            {occasions.map((occasion) => (
              <li key={occasion.id}>
                <OccasionTile
                  occasion={occasion}
                  href={`/collections/${occasion.slug}`}
                  showTagline
                  className={styles.door}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
