"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { getSellerProfile, type SellerDashboardSnapshot } from "@/lib/api";
import { gettingStartedSteps, hasStepsLeft } from "@/lib/seller-getting-started";
import styles from "./GettingStarted.module.css";

/**
 * "Getting your shop ready" — the first-week checklist on the dashboard
 * (`lib/seller-getting-started.ts`). Gone once every step it can see is done.
 */
export function GettingStarted({ snapshot }: { snapshot: SellerDashboardSnapshot }) {
  // undefined until read, and left undefined by a failed read: that step is then omitted.
  const [profilePercent, setProfilePercent] = useState<number | undefined>();
  useEffect(() => {
    let live = true;
    void getSellerProfile().then((profile) => {
      if (live) setProfilePercent(profile?.completion.percent);
    });
    return () => {
      live = false;
    };
  }, []);

  const steps = gettingStartedSteps({
    profilePercent,
    listingsCount: snapshot.listingsCount,
    activeListingsCount: snapshot.activeListingsCount,
    pendingListingsCount: snapshot.pendingListingsCount,
  });
  if (!hasStepsLeft(steps)) return null;
  const done = steps.filter((step) => step.done).length;

  return (
    <section className={styles.card} aria-labelledby="getting-started-heading">
      <div className={styles.head}>
        <h2 id="getting-started-heading" className={styles.heading}>
          Getting your shop ready
        </h2>
        <span className={styles.count}>{`${done} of ${steps.length} done`}</span>
      </div>
      <ol className={styles.steps}>
        {steps.map((step) => (
          <li key={step.id} className={step.done ? styles.done : undefined}>
            {step.done ? (
              <CheckCircle2 size={20} strokeWidth={1.8} className={styles.tick} aria-hidden="true" />
            ) : (
              <Circle size={20} strokeWidth={1.8} className={styles.open} aria-hidden="true" />
            )}
            <span className={styles.text}>
              {step.done ? (
                <span>{step.label}</span>
              ) : (
                <Link href={step.href} className={styles.link}>
                  {step.label}
                </Link>
              )}
              {step.detail ? <span className={styles.detail}>{step.detail}</span> : null}
            </span>
            <span className="hk-sr-only">{step.done ? " (done)" : " (to do)"}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
