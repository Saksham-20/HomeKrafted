"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { MoreLink } from "@/components/ui/MoreLink";
import { nextMoment, timeLeft, type SeasonMoment, type TimeLeft } from "@/lib/countdown";
import { formatDate } from "@/lib/format";
import styles from "./WinterLaunch.module.css";

export interface WinterLaunchProps {
  title: string;
  body: string;
  cta: { label: string; href: string };
  moments: readonly SeasonMoment[];
}

const UNITS: { key: keyof TimeLeft; label: string }[] = [
  { key: "days", label: "days" },
  { key: "hours", label: "hrs" },
  { key: "minutes", label: "min" },
  { key: "seconds", label: "sec" },
];

/**
 * The Winter Edit 2026 launch banner (2026-11-29): the season's name, a
 * countdown to its next big day, and the way into the edit.
 *
 * **The clock is read only after mount.** The server cannot know the
 * visitor's "now" without a hydration mismatch (the M12 React #418 rule),
 * so the first paint shows the moment's date in words and the digits
 * arrive with the effect. The ticking digits are `aria-hidden` and the
 * date is the accessible text: a screen reader hearing a number change
 * every second is noise, and the date is the fact. Past the season's last
 * moment the countdown is simply not drawn.
 */
export function WinterLaunch({ title, body, cta, moments }: WinterLaunchProps) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Before mount: the first moment in list order, as words only. The date
  // is formatted in IST so the UTC box and an Indian browser print the same day.
  const moment = now ? nextMoment(moments, now) : moments[0];
  const left = moment && now ? timeLeft(moment.at, now) : undefined;

  return (
    <section className={clsx("container", "container-wide")} aria-labelledby="hp-launch-title">
      <div className={styles.banner}>
        <div className={styles.copy}>
          <h2 id="hp-launch-title" className={styles.title}>
            {title}
          </h2>
          <p className={styles.body}>{body}</p>
        </div>

        {moment && (
          <div className={styles.countdown}>
            <p className={styles.until}>
              {moment.label} is on{" "}
              <time dateTime={moment.at}>{formatDate(moment.at, { day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}</time>
            </p>
            <div className={styles.digits} aria-hidden="true">
              {UNITS.map(({ key, label }) => (
                <span key={key} className={styles.unit}>
                  <span className={styles.number}>{left ? String(left[key]).padStart(2, "0") : "--"}</span>
                  <span className={styles.unitLabel}>{label}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        <MoreLink href={cta.href} className={styles.cta}>
          {cta.label}
        </MoreLink>
      </div>
    </section>
  );
}
