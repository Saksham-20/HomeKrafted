import type { ReactNode } from "react";
import clsx from "clsx";
import styles from "./FactList.module.css";

export interface Fact {
  label: string;
  /** Absent renders "Not provided" — a blank would leave an admin wondering whether it failed to load. */
  value?: ReactNode;
  mono?: boolean;
  /** Take a whole row on a wide screen — an address, a note. */
  wide?: boolean;
}

/**
 * A read-only definition list — the detail page's "key: value" panel.
 * A real `<dl>` so a screen reader announces each label with its value.
 */
export function FactList({ facts, className }: { facts: Fact[]; className?: string }) {
  return (
    <dl className={clsx(styles.list, className)}>
      {facts.map((fact) => (
        <div key={fact.label} className={clsx(styles.item, fact.wide && styles.wide)}>
          <dt className={styles.label}>{fact.label}</dt>
          <dd className={clsx(styles.value, fact.mono && styles.mono)}>
            {fact.value === undefined || fact.value === null || fact.value === "" ? (
              <span className={styles.absent}>Not provided</span>
            ) : (
              fact.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
