import type { CSSProperties } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ArrowUpRight, CalendarDays, Clock, Gift, MessageSquareHeart, PackagePlus, Zap, type LucideIcon } from "lucide-react";
import { ImageSlot } from "@/components/placeholder/ImageSlot";
import { CraftIcon, occasionArt } from "@/components/ui/icons/CraftIcon";
import { MoreLink } from "@/components/ui/MoreLink";
import { SoonTag } from "@/components/ui/SoonTag";
import { occasionTileArt } from "@/lib/occasion-tiles";
import type { Occasion } from "@/lib/types";
import { Bunting } from "./Bunting";
import swatch from "./Swatches.module.css";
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
 * "Occasions by Homekrafted" (2026-11-29; rebuilt 2026-12-02 on the
 * client's "make the occasions section more beautiful"): the days people
 * buy for, and what an occasion order can carry — a delivery day, a time
 * slot, express, a message, wrapping and add-ons. Each promise is a
 * control that exists at checkout for a scheduled-delivery shelf; express
 * is listed only while its fee is set, because a promise the checkout
 * will not offer is a lie.
 *
 * Composition: a white sheet under a string of bunting, the heading on one
 * line with its door, then a row of colour-blocked occasion doors (each a
 * pastel card whose picture sits on the same pastel — `lib/occasion-tiles`)
 * and the promises as one strip along the foot. An occasion with no
 * picture shows its drawn mark on its colour.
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
        <Bunting className={styles.bunting} />

        <div className={styles.head}>
          <div className={styles.lead}>
            <h2 id="hp-occasions-title" className={styles.title}>
              Occasions by Homekrafted
            </h2>
            <p className={styles.body}>
              Cakes, flowers and gift combos for birthdays, anniversaries and every festival — made at home
              and delivered when it matters.
            </p>
          </div>
          <MoreLink href="/collections" className={styles.more}>
            All occasions
          </MoreLink>
        </div>

        {occasions.length > 0 && (
          <ul className={styles.doors}>
            {occasions.map((occasion, index) => {
              const art = occasionTileArt(occasion.slug, index, occasion.imageSrc);
              const mark = art.image ? undefined : occasionArt(occasion.slug);
              return (
                <li key={occasion.id}>
                  <Link
                    href={`/collections/${occasion.slug}`}
                    className={styles.door}
                    // The colour is data (one per occasion), so it travels as custom properties.
                    style={{ "--occ-tint": art.tint, "--occ-ink": art.ink } as CSSProperties}
                  >
                    {art.image ? (
                      <ImageSlot
                        ratio="1/1"
                        src={art.image}
                        label={occasion.name}
                        alt=""
                        sizes="(max-width: 640px) 42vw, (max-width: 1100px) 30vw, 220px"
                        className={styles.photo}
                      />
                    ) : (
                      <span className={styles.markCell} aria-hidden="true">
                        {mark ? (
                          <CraftIcon art={mark} size={64} />
                        ) : (
                          <span className={styles.initial}>{occasion.initial}</span>
                        )}
                      </span>
                    )}
                    <span className={styles.words}>
                      <span className={styles.name}>
                        <span className={styles.nameText}>{occasion.name}</span>
                        <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" className={styles.arrow} />
                      </span>
                      {occasion.tagline && <span className={styles.tagline}>{occasion.tagline}</span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        <ul className={clsx(styles.promises, swatch.cycle)} aria-label="What an occasion order can carry">
          {promises.map(({ icon: Icon, title, body, soon }) => (
            <li key={title} className={styles.promise}>
              <span className={styles.promiseIcon} aria-hidden="true">
                <Icon size={17} strokeWidth={1.8} />
              </span>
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
      </div>
    </section>
  );
}
