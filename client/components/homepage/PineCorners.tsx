import clsx from "clsx";
import styles from "./PineCorners.module.css";

/**
 * Pine at a sheet's two top corners — the client's reference hangs
 * evergreen on every festive band (2026-12-02). Generated decoration
 * (`docs/IMAGE-LICENSES.md`), one picture mirrored for the right corner.
 * Behind the sheet's content, so a tile that reaches the corner sits on
 * the branches rather than under them. Decorative: hidden from assistive
 * tech, no pointer events, gone in forced colours.
 */
export function PineCorners() {
  return (
    <>
      <span className={clsx(styles.corner, styles.left)} aria-hidden="true" />
      <span className={clsx(styles.corner, styles.right)} aria-hidden="true" />
    </>
  );
}

/** One bough hung along a sheet's top edge, off to the left of the title. */
export function PineBough() {
  return <span className={styles.bough} aria-hidden="true" />;
}
