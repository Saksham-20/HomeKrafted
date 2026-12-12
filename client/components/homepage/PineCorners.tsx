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

/**
 * A garland for a section heading's ornament slot (`SectionHead`), in
 * place of its hairlines: the left half of one garland before the title,
 * the right half after, so it reads as one garland hung behind the words.
 */
export function PineGarland() {
  return <span className={styles.garland} aria-hidden="true" />;
}
