import clsx from "clsx";
import { Handshake, MapPinned, Users } from "lucide-react";
import { FranchiseForm } from "@/components/franchise/FranchiseForm";
import { BRAND_VISION } from "@/lib/brand-story";
import { pageMetadata } from "@/lib/seo";
import styles from "@/components/marketing/MarketingPage.module.css";

export const metadata = pageMetadata({
  title: "Franchise — bring Homekrafted to your city",
  description:
    "Run Homekrafted in your city: bring home chefs, bakers and makers online and serve your neighbourhood. Send a franchise enquiry and our founding team will call you.",
  path: "/franchise",
});

const FIT = [
  {
    icon: Users,
    title: "You know your city’s makers",
    body: "The home cooks, bakers and crafters people already order from by word of mouth.",
  },
  {
    icon: MapPinned,
    title: "You can run things locally",
    body: "Onboarding new Home Entrepreneurs, quality checks and getting orders to the door.",
  },
  {
    icon: Handshake,
    title: "You want to build with impact",
    body: "A business that grows as the home entrepreneurs around you grow.",
  },
];

const STEPS = [
  { title: "Send an enquiry", body: "Tell us who you are and the city you have in mind." },
  { title: "Talk to the founders", body: "A call to understand your city and what you bring." },
  { title: "Plan your launch", body: "Which makers, which neighbourhoods, and how delivery works." },
  { title: "Go live", body: "Your city on Homekrafted, with our platform and team behind you." },
];

/**
 * `/franchise` (2026-11-29, client brief). The client has not given terms,
 * fees or territories, so the page makes none up: it says who fits and how
 * the conversation goes, and the enquiry lands on `/admin/waitlist`.
 */
export default function FranchisePage() {
  return (
    <div className={clsx("container", styles.page)}>
      <section className={styles.hero} aria-labelledby="hk-franchise-title">
        <div>
          <p className={styles.eyebrow}>Franchise</p>
          <h1 id="hk-franchise-title" className={styles.title}>
            Bring Homekrafted to your city
          </h1>
          <p className={styles.lede}>
            {BRAND_VISION.body}{" "}
            We&rsquo;re looking for partners who can make that happen city by city — people who know
            their neighbourhoods and want to build something that lasts.
          </p>
        </div>
        <div className={styles.aside} id="enquire">
          <h2 className={styles.cardTitle}>Franchise enquiry</h2>
          <FranchiseForm />
        </div>
      </section>

      <section className={styles.section} aria-labelledby="hk-franchise-fit">
        <h2 id="hk-franchise-fit" className={styles.h2}>
          Who we&rsquo;re looking for
        </h2>
        <ul className={styles.grid3}>
          {FIT.map(({ icon: Icon, title, body }) => (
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

      <section className={styles.section} aria-labelledby="hk-franchise-steps">
        <h2 id="hk-franchise-steps" className={styles.h2}>
          How it works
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
  );
}
