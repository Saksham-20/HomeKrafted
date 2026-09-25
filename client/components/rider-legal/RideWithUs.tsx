import Link from "next/link";
import clsx from "clsx";
import { ArrowRight, Check } from "lucide-react";
import { RIDER_LEGAL_DOCS, RIDE_WITH_US, formatEffectiveDate } from "@/lib/rider-legal";
import { RiderText } from "./RiderText";
import styles from "./RideWithUs.module.css";

/**
 * `/rider` — "Ride with Homekrafted", the recruitment page.
 *
 * Server component, static copy from `lib/rider-legal/recruitment.ts`. What
 * it will not do is the design brief: no earnings figure, no approval time,
 * no claim about insurance, and no store link until there is a store — the
 * Google Play line is words, not a button, because a link to an app that
 * does not exist is a broken promise on the page that is meant to recruit.
 *
 * No photograph: there is no real rider photography yet, and the rule is
 * real assets or the labelled placeholder, never a generated image. The page
 * carries its weight in type and in the "delivery, start to finish" ledger,
 * which is the receipt-provenance idea from `DESIGN.md` applied to the one
 * thing a prospective rider wants to know first: what a delivery involves.
 */
export function RideWithUs() {
  const c = RIDE_WITH_US;
  // "Ride with Homekrafted" → the last word is the italic accent.
  const words = c.title.split(" ");
  const accent = words.pop();

  return (
    <div className={clsx("container", styles.page)}>
      <div className={styles.hero}>
        <header className={styles.heroCopy}>
          <p className={styles.eyebrow}>{c.eyebrow}</p>
          <h1 className={clsx(styles.title, "hk-wonk")}>
            {words.join(" ")} <em className={styles.accent}>{accent}</em>
          </h1>
          <p className={styles.lede}>{c.lede}</p>
          <div className={styles.store}>
            <p className={styles.storePill}>{c.storeStatus}</p>
            <p className={styles.storeContact}>
              <RiderText text={c.contactLine} />
            </p>
          </div>
        </header>

        <section className={styles.ledger} aria-labelledby="ride-ledger">
          <h2 id="ride-ledger" className={styles.ledgerTitle}>
            {c.work.ledgerTitle}
          </h2>
          <ol className={styles.ledgerList} role="list">
            {c.work.steps.map((step, index) => (
              <li key={step} className={styles.ledgerRow}>
                <span className={styles.ledgerNo} aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section aria-labelledby="ride-work">
        <h2 id="ride-work" className={styles.h2}>
          {c.work.heading}
        </h2>
        <div className={styles.workGrid}>
          <p className={styles.workIntro}>{c.work.intro}</p>
          <p className={styles.note}>{c.work.independent}</p>
        </div>
      </section>

      <section aria-labelledby="ride-who">
        <h2 id="ride-who" className={styles.h2}>
          {c.who.heading}
        </h2>
        <p className={styles.sectionIntro}>{c.who.intro}</p>
        <div className={styles.whoGrid}>
          <div className={styles.card}>
            <h3 className={styles.cardTitle}>{c.who.everyoneHeading}</h3>
            <ul className={styles.checks} role="list">
              {c.who.everyone.map((item) => (
                <li key={item}>
                  <Check size={16} strokeWidth={2.2} aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className={styles.card}>
            <h3 className={styles.cardTitle}>{c.who.motorHeading}</h3>
            <ul className={styles.checks} role="list">
              {c.who.motor.map((item) => (
                <li key={item}>
                  <Check size={16} strokeWidth={2.2} aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="ride-apply">
        <h2 id="ride-apply" className={styles.h2}>
          {c.apply.heading}
        </h2>
        <ol className={styles.steps} role="list">
          {c.apply.steps.map((step, index) => (
            <li key={step.title} className={styles.step}>
              <span className={styles.stepNo} aria-hidden="true">
                {index + 1}
              </span>
              <h3 className={styles.stepTitle}>{step.title}</h3>
              <p className={styles.stepBody}>{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="ride-read">
        <h2 id="ride-read" className={styles.h2}>
          {c.read.heading}
        </h2>
        <p className={styles.sectionIntro}>{c.read.intro}</p>
        <ul className={styles.docGrid} role="list">
          {RIDER_LEGAL_DOCS.map((doc) => (
            <li key={doc.slug} className={styles.docCard}>
              <span className={styles.docMeta}>
                Version {doc.version} · Effective {formatEffectiveDate(doc.effectiveDate)}
              </span>
              <h3 className={styles.docTitle}>
                <Link href={doc.path} className={styles.docLink}>
                  {doc.title}
                </Link>
              </h3>
              <p className={styles.docBlurb}>{doc.description}</p>
              <span className={styles.docGo} aria-hidden="true">
                Read it <ArrowRight size={16} strokeWidth={2} />
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/*
        On solid pine, so the only text in here is `{{supportEmail}}`, which
        is a real address in `lib/legal.ts` (every reviewed policy names it).
        The "not published yet" stand-in is terracotta and would not clear
        contrast on pine — it is never rendered here, and a detail that could
        be a placeholder does not belong in this band.
      */}
      <section className={styles.contactBand} aria-labelledby="ride-contact">
        <h2 id="ride-contact" className={styles.contactTitle}>
          {c.contact.heading}
        </h2>
        <p className={styles.contactBody}>
          <RiderText text={c.contact.body} />
        </p>
      </section>
    </div>
  );
}
