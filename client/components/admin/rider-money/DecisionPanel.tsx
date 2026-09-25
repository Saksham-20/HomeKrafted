"use client";

import { useEffect, useId, useRef, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import styles from "./RiderMoney.module.css";

export interface DecisionPanelProps {
  /** The accessible name of the panel — "Verify this deposit". */
  label: string;
  /**
   * What the button does — and what it does not — in words. Printed
   * **before** the button, and read out when the panel takes focus
   * (`aria-describedby`), which is what makes it an inline two-step rather
   * than a button that acts on its first press.
   */
  sentence: string;
  confirmLabel: string;
  busyLabel: string;
  busy: boolean;
  confirmDisabled?: boolean;
  /** A refusal, announced. Kept in the panel so the operator can correct and retry. */
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  /** The fields this decision needs, if any — a reference, a reason. */
  children?: ReactNode;
}

/**
 * The inline confirmation step the portal uses in place of
 * `window.confirm`/`window.prompt` (CLAUDE.md "The portal kit").
 *
 * - **Focus moves to the panel when it opens**, so a keyboard or screen
 *   reader user lands on the sentence, not on a button that has silently
 *   moved. The effect runs once; `tabIndex={-1}` makes a form focusable
 *   without putting it in the tab order.
 * - **Escape cancels**, unless a request is in flight — closing the panel
 *   then would leave the operator not knowing whether it went through.
 * - Enter submits from a field (it is a real `<form>`), and the confirm
 *   button is the submit button.
 */
export function DecisionPanel({
  label,
  sentence,
  confirmLabel,
  busyLabel,
  busy,
  confirmDisabled,
  error,
  onConfirm,
  onCancel,
  children,
}: DecisionPanelProps) {
  const panelRef = useRef<HTMLFormElement>(null);
  const sentenceId = useId();

  useEffect(() => {
    panelRef.current?.focus();
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy && !confirmDisabled) onConfirm();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Escape" && !busy) {
      event.stopPropagation();
      onCancel();
    }
  }

  return (
    <form
      ref={panelRef}
      className={styles.panel}
      tabIndex={-1}
      aria-label={label}
      aria-describedby={sentenceId}
      onSubmit={handleSubmit}
      onKeyDown={handleKeyDown}
    >
      <p id={sentenceId} className={styles.sentence}>
        {sentence}
      </p>
      {children}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.actions}>
        <Button type="submit" disabled={busy || confirmDisabled}>
          {busy ? busyLabel : confirmLabel}
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
