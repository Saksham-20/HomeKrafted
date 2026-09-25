"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Field, TextArea } from "@/components/portal/Field";
import { Notice } from "@/components/portal/Notice";
import { apiErrorMessage } from "@/lib/api/errors";
import { ApiError } from "@/lib/api/http";
import type { AdminDeliveryDetail } from "@/lib/types/rider-fleet";
import clsx from "clsx";
import styles from "./ReasonPanel.module.css";

export interface ReasonPanelProps {
  /** What the button below does — said first, in full. It takes focus when the panel opens, so it is read out. */
  sentence: string;
  /** The heaviest kind of sentence (marking a delivery delivered by hand): ruled and tinted. */
  severe?: boolean;
  fieldLabel: string;
  fieldHint: string;
  confirmLabel: string;
  busyLabel: string;
  dismissLabel: string;
  /** Shown when the request never got an answer. A server refusal is shown as the server wrote it. */
  failureFallback: string;
  run: (reason: string) => Promise<AdminDeliveryDetail>;
  onDone: (updated: AdminDeliveryDetail) => void;
  onClose: () => void;
  /** Offered beside a stale refusal ("this delivery has already moved on"): the page is stale, and re-reading it is the way forward. */
  onReload: () => void;
  /**
   * A second question a decision needs answered before it can be confirmed —
   * the cash answer on "Mark as delivered". Drawn between the sentence and the
   * reason, so the order stays consequence → choice → reason → button. It is
   * handed `busy` so its controls can be held still while a request is in
   * flight (an answer changed after the press must not disagree with what was
   * sent).
   */
  extra?: (state: { busy: boolean }) => ReactNode;
  /**
   * Whether the confirm button may be pressed, given the reason typed so far.
   * **When given it is the whole rule** — it must itself require the reason —
   * so the second question and the reason are decided in one place. Absent,
   * the reason alone decides.
   */
  canConfirm?: (reason: string) => boolean;
  /**
   * The statuses that mean "the page is stale, re-read it". Default: 409 only
   * ("This delivery has already moved on."). Marking a delivery delivered also
   * passes 400, because there the only 400s left are the cash answer
   * disagreeing with a delivery whose rider changed since the page loaded.
   */
  staleStatuses?: readonly number[];
}

/**
 * The inline second step for a decision that needs a reason — cancel a
 * delivery, or mark it delivered by hand (`window.confirm` is banned in both
 * portals: it cannot say what the button does, or ask why).
 *
 * **Order matters and is the point:** the sentence saying what will happen,
 * then the reason, then the button. Focus goes to the sentence when the panel
 * opens, so a screen-reader user hears the consequence before they find the
 * control that causes it. Escape and "Keep it" do nothing while the request is
 * in flight, so a half-sent decision cannot be walked away from.
 *
 * The reason is recorded in the audit log and is required (the server takes 1
 * to 500 characters; the field stops at 500 to match, which is the one place
 * this mirrors a server limit — a longer one would be refused there anyway).
 */
export function ReasonPanel({
  sentence,
  severe,
  fieldLabel,
  fieldHint,
  confirmLabel,
  busyLabel,
  dismissLabel,
  failureFallback,
  run,
  onDone,
  onClose,
  onReload,
  extra,
  canConfirm,
  staleStatuses = [409],
}: ReasonPanelProps) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const sentenceRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    sentenceRef.current?.focus();
  }, []);

  async function handleConfirm() {
    setBusy(true);
    setError(null);
    setStale(false);
    try {
      const updated = await run(reason.trim());
      onDone(updated);
    } catch (err) {
      // The server's sentence, verbatim: "This delivery has already moved
      // on." is what tells the operator to reload rather than retry.
      setError(apiErrorMessage(err, failureFallback));
      setStale(err instanceof ApiError && staleStatuses.includes(err.status));
    } finally {
      setBusy(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && !busy) onClose();
  }

  return (
    <div className={styles.panel} onKeyDown={handleKeyDown}>
      <p ref={sentenceRef} tabIndex={-1} className={clsx(styles.sentence, severe && styles.severe)}>
        {sentence}
      </p>

      {extra ? extra({ busy }) : null}

      <Field label={fieldLabel} hint={fieldHint}>
        <TextArea rows={2} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
      </Field>

      {error ? (
        <Notice
          tone="danger"
          actions={
            stale ? (
              <Button size="sm" variant="secondary" onClick={onReload}>
                Reload this delivery
              </Button>
            ) : undefined
          }
        >
          {error}
        </Notice>
      ) : null}

      <div className={styles.actions}>
        <Button
          size="sm"
          disabled={busy || !(canConfirm ? canConfirm(reason) : reason.trim() !== "")}
          onClick={handleConfirm}
        >
          {busy ? busyLabel : confirmLabel}
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onClose}>
          {dismissLabel}
        </Button>
      </div>
    </div>
  );
}
