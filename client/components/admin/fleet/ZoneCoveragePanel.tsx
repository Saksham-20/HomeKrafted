import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import {
  coverageFigures,
  moreKitchensLine,
  noZoneCoversKitchen,
  outsideKitchensSentence,
  unzonedJobsSentence,
} from "@/lib/fleet/zone-cell-copy";
import type { ZoneCoverage } from "@/lib/types/rider-fleet";
import styles from "./ZoneCoveragePanel.module.css";

export interface ZoneCoveragePanelProps {
  /** `null` until the read answers. */
  coverage: ZoneCoverage | null;
  /** The read failed. Kept apart from "no coverage yet": a hole we could not check is not a hole that is not there. */
  failed: boolean;
  onRetry: () => void;
}

/**
 * What the zones do not cover: counts, the kitchens outside every open zone
 * (the server caps the list at 50 and says the true total), and how many open
 * deliveries have no zone.
 *
 * **A hole is named, not hidden.** An unclaimed cell keeps the fail-open rule (a
 * job in it is offered to everybody), so a gap would otherwise turn a zoned city
 * into an unzoned one for that order without anybody noticing
 * (`docs/RIDER-APP.md` §3a). This panel is the "somebody notices".
 *
 * Kitchens are named by **name and coarse area only** — the endpoint carries no
 * pickup address and no coordinates, and this panel would not print them if it
 * did. **A failed read is a Notice with Try again, never zeros.**
 */
export function ZoneCoveragePanel({ coverage, failed, onRetry }: ZoneCoveragePanelProps) {
  if (failed) {
    return (
      <Notice
        tone="danger"
        title="Coverage did not load"
        actions={
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        }
      >
        We could not read which kitchens and deliveries the zones leave out. The zones themselves are unaffected.
      </Notice>
    );
  }
  if (!coverage) return <LoadingRows rows={2} />;

  const more = moreKitchensLine(coverage.kitchensOutside.length, coverage.kitchensOutsideTotal);

  return (
    <section className={styles.panel} aria-labelledby="zone-coverage-title">
      <h2 id="zone-coverage-title" className={styles.title}>
        What the zones leave out
      </h2>

      <dl className={styles.figures}>
        {coverageFigures(coverage).map((figure) => (
          <div key={figure.label} className={styles.figure}>
            <dt>{figure.label}</dt>
            <dd>{figure.value}</dd>
          </div>
        ))}
      </dl>

      <p className={styles.sentence}>{outsideKitchensSentence(coverage.kitchensOutsideTotal)}</p>
      {coverage.kitchensOutside.length > 0 ? (
        <>
          <ul className={styles.kitchens}>
            {coverage.kitchensOutside.map((kitchen) => (
              <li key={kitchen.vendorId}>{noZoneCoversKitchen(kitchen.name, kitchen.location)}</li>
            ))}
          </ul>
          {more ? <p className={styles.more}>{more}</p> : null}
        </>
      ) : null}

      <p className={styles.sentence}>
        {unzonedJobsSentence(coverage.unzonedOpenJobs)}
        {coverage.unzonedOpenJobs > 0 ? (
          <>
            {" "}
            <Link href="/admin/deliveries" className={styles.link}>
              Open the delivery queue
            </Link>
            .
          </>
        ) : null}
      </p>
    </section>
  );
}
