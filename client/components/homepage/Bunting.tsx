import clsx from "clsx";
import styles from "./Bunting.module.css";

/**
 * A string of festive pennants (client brief, 2026-12-02: "festive
 * design"). Pure decoration: one repeating drawing in the stylesheet, so
 * it costs no request and no markup per flag, and it never carries
 * meaning — `aria-hidden`, no pointer. The caller positions it.
 */
export function Bunting({ className }: { className?: string }) {
  return <span className={clsx(styles.bunting, className)} aria-hidden="true" />;
}
