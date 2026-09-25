"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/portal/Notice";
import styles from "./ConfirmStep.module.css";

export interface ConfirmStepProps {
  /**
   * What confirming does — said **before** the button that does it. The
   * portal kit's rule for anything that needs a reason or a second look:
   * an inline two-step in our own type, never `window.confirm`.
   */
  sentence: string;
  confirmLabel: string;
  busyLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  confirmDisabled?: boolean;
  /** The refusal, in the server's own words. Announced. */
  error?: string | null;
  /** Fields the step asks for (a reason box) — rendered between the sentence and the buttons. */
  children?: ReactNode;
  /** Where focus lands on close if the control that opened the step is gone (it usually re-renders). */
  fallbackFocus?: RefObject<HTMLElement | null>;
  /** The accessible name of the group — "Confirm suspending Ravi Kumar". */
  label: string;
}

/**
 * The inline two-step, as one component (R4).
 *
 * **Focus is the part that is easy to get wrong.** On open, focus moves to
 * the first control inside — the reason box, or the confirm button when
 * there is nothing to type — so a keyboard user is not left on the button
 * that just disappeared under them. On close, it goes back to whatever had
 * it when the step opened; if that element was replaced by the re-render
 * (a decision button that changes with the status), `fallbackFocus` takes
 * it. Without both, closing drops focus to `<body>` and a screen-reader
 * user has lost their place in a long form.
 */
export function ConfirmStep({
  sentence,
  confirmLabel,
  busyLabel,
  busy,
  onConfirm,
  onCancel,
  confirmDisabled,
  error,
  children,
  fallbackFocus,
  label,
}: ConfirmStepProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    // `<body>` is what `activeElement` reads once the control that opened the
    // step has been removed by the re-render — not an opener worth returning to.
    const active = document.activeElement;
    const opener = active instanceof HTMLElement && active !== document.body ? active : null;
    root
      ?.querySelector<HTMLElement>("textarea, input, select, button:not([disabled])")
      ?.focus({ preventScroll: false });
    return () => {
      // Read at cleanup time on purpose: the fallback usually mounts in the
      // very commit that unmounts this step (the buttons the step replaced
      // come back), so a value copied when the step opened would be null.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const target = opener?.isConnected ? opener : fallbackFocus?.current;
      target?.focus({ preventScroll: true });
    };
    // Once per open: `fallbackFocus` is a ref object, stable for the life of the parent.
  }, [fallbackFocus]);

  // A refusal from the server disables the confirm button while it is in
  // flight, and a browser drops focus from a control that becomes disabled.
  // When the refusal arrives, put focus back on the button that was pressed,
  // so a keyboard user reads the sentence and can press it again (or Cancel)
  // instead of starting over from the top of the page.
  useEffect(() => {
    if (error) rootRef.current?.querySelector<HTMLElement>("button:not([disabled])")?.focus();
  }, [error]);

  return (
    <div ref={rootRef} role="group" aria-label={label} className={styles.step}>
      <p className={styles.sentence}>{sentence}</p>
      {children}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div className={styles.buttons}>
        <Button size="sm" disabled={busy || confirmDisabled} onClick={onConfirm}>
          {busy ? busyLabel : confirmLabel}
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
