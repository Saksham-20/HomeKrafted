import clsx from "clsx";
import styles from "./SoonTag.module.css";

/**
 * "Soon" beside something announced but not open (2026-11-29): The Salt
 * Magic, Home Services, the app. The same gold pill as the food "Coming
 * soon" tag — gold carries the fill and the border, never the words.
 */
export function SoonTag({ className, label = "Soon" }: { className?: string; label?: string }) {
  return <span className={clsx(styles.tag, className)}>{label}</span>;
}
