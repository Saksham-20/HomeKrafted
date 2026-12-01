import { Briefcase, CakeSlice, Gift, Handshake, PartyPopper } from "lucide-react";
import styles from "@/components/marketing/MarketingPage.module.css";

const USES = [
  { icon: Gift, title: "Festive hampers", body: "Diwali, Christmas, New Year and Lohri boxes for every desk or every client." },
  { icon: Briefcase, title: "Employee & onboarding kits", body: "Welcome boxes, work anniversaries and thank-yous, packed per person." },
  { icon: Handshake, title: "Client gifting", body: "Handmade, branded-note gifts that do not look like everyone else’s." },
  { icon: PartyPopper, title: "Events & parties", body: "Bulk sweets, snacks and bakes for offsites, launches and celebrations." },
  { icon: CakeSlice, title: "Celebration cakes", body: "Birthday and milestone cakes for the team, on the day you choose." },
];

const STEPS = [
  { title: "Tell us the brief", body: "Headcount, budget per gift and the date it has to arrive." },
  { title: "Get a proposal", body: "Options from our home makers, priced per piece, on a quote you can accept online." },
  { title: "Approve and pay", body: "Accept the quote; we line up the makers and the packing." },
  { title: "Delivered", body: "To one office, or split across the addresses you give us." },
];

/**
 * The content half of `/corporate` (2026-11-29, "a dedicated Corporate &
 * Bulk Orders page"): what can be ordered and how a quote goes. Under the
 * form, so the form stays the first thing a buyer reaches. The steps are
 * the M20 quote flow as it works — accept online at `/corporate/quote/…`.
 */
export function CorporateDetails() {
  return (
    <div className="container">
      <div className={styles.page}>
        <section className={styles.section} aria-labelledby="hk-corp-uses">
          <h2 id="hk-corp-uses" className={styles.h2}>
            What we can make for you
          </h2>
          <ul className={styles.grid3}>
            {USES.map(({ icon: Icon, title, body }) => (
              <li key={title} className={styles.card}>
                <span className={styles.cardIcon}>
                  <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
                </span>
                <h3 className={styles.cardTitle}>{title}</h3>
                <p className={styles.cardBody}>{body}</p>
              </li>
            ))}
          </ul>
        </section>
        <section className={styles.section} aria-labelledby="hk-corp-steps">
          <h2 id="hk-corp-steps" className={styles.h2}>
            How a bulk order works
          </h2>
          <ol className={styles.steps}>
            {STEPS.map((step) => (
              <li key={step.title} className={styles.step}>
                <h3 className={styles.stepTitle}>{step.title}</h3>
                <p className={styles.stepBody}>{step.body}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
