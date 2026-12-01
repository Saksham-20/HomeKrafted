import Link from "next/link";
import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import { ENTREPRENEUR_TRACKS } from "@/lib/entrepreneur-tracks";
import { TrackIcon } from "@/components/entrepreneur/TrackIcon";
import { SoonTag } from "@/components/ui/SoonTag";
import styles from "./EntrepreneurBand.module.css";

/**
 * "Become a Home Entrepreneur" (2026-11-29): the supply side's door, on a
 * pine panel so it reads as an invitation rather than another shelf. Six
 * tracks, each opening the application with its specialty ticked.
 */
export function EntrepreneurBand() {
  return (
    <section className={clsx("container", "container-wide")} aria-labelledby="hp-entrepreneur-title">
      <div className={styles.panel}>
        <div className={styles.copy}>
          <h2 id="hp-entrepreneur-title" className={styles.title}>
            Become a Home Entrepreneur
          </h2>
          <p className={styles.body}>
            Cook, bake, craft, arrange or decorate from home? Open a storefront, take orders from your
            neighbourhood and get paid — our team walks you through it.
          </p>
          <Link href="/become-a-home-entrepreneur" className={styles.cta}>
            See how it works
            <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>
        <ul className={styles.tracks}>
          {ENTREPRENEUR_TRACKS.map((track) => (
            <li key={track.id}>
              <Link href={`/sell?track=${track.id}`} className={styles.track}>
                <TrackIcon icon={track.icon} size={20} />
                <span className={styles.trackName}>{track.title}</span>
                {track.comingSoon && <SoonTag />}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
