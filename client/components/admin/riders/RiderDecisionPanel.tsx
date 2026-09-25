"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, TextArea } from "@/components/portal/Field";
import { FormSection } from "@/components/portal/FormSection";
import { Notice } from "@/components/portal/Notice";
import { ConfirmStep } from "./ConfirmStep";
import { RiderStatusPill } from "./RiderStatusPill";
import {
  approveRider,
  deactivateRider,
  reinstateRider,
  rejectRider,
  suspendRider,
} from "@/lib/api/admin-riders";
import { apiErrorMessage } from "@/lib/api/errors";
import {
  REASON_MAX,
  checkReason,
  decisionButtonLabel,
  decisionConfirmLabel,
  decisionDoneSentence,
  decisionNeedsReason,
  decisionSentence,
  decisionsFor,
  noDecisionCopy,
  reasonLabel,
  wasEverApproved,
  type RiderDecision,
} from "@/lib/admin-riders/rider-actions";
import { approvalHint } from "@/lib/admin-riders/rider-documents";
import { hasStamp } from "@/lib/admin-riders/riders-queue";
import type { AdminRiderDetail } from "@/lib/types/rider-admin";
import styles from "./RiderDecisionPanel.module.css";

export interface RiderDecisionPanelProps {
  rider: AdminRiderDetail;
  name: string;
  /** An action is starting: the page clears the last confirmation. */
  onBegin: () => void;
  /** The server said yes: the page announces it and re-reads the rider. */
  onDone: (message: string) => void;
}

/**
 * Approve, reject, suspend, reinstate, deactivate (R4) — each an inline
 * two-step with the sentence first, and a reason for the three that need
 * one. What is offered follows the status (`decisionsFor`); the server is
 * the gate for every transition and answers a stale click with a 409
 * sentence, which is shown as it is.
 *
 * **Deactivate does not delete anything**, and the sentence before its
 * button says so: statutory retention needs a lawyer's procedure. It is
 * offered for an approved or suspended rider, and — the server's rule, asked
 * of `decisionsFor` and nowhere else — for anybody else who has asked to
 * close their account, which is how an admin answers a deletion request from
 * an applicant or a rejected rider. For somebody who never rode the sentence
 * says the "Left the platform" date stays empty.
 */
export function RiderDecisionPanel({ rider, name, onBegin, onDone }: RiderDecisionPanelProps) {
  const deletionAsked = hasStamp(rider.deletionRequestedAt);
  const decisions = decisionsFor(rider.status, deletionAsked);
  const context = { neverApproved: !wasEverApproved(rider) };
  const [pending, setPending] = useState<RiderDecision | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  const hint = rider.status === "under_review" ? approvalHint(rider.vehicleType, rider.documents) : null;

  function open(decision: RiderDecision) {
    setPending(decision);
    setReason("");
    setReasonError(undefined);
    setError(null);
  }

  function close() {
    setPending(null);
    setReason("");
    setReasonError(undefined);
    setError(null);
  }

  async function confirm() {
    if (!pending || busy) return;
    if (decisionNeedsReason(pending)) {
      const problem = checkReason(reason);
      if (problem) {
        setReasonError(problem);
        reasonRef.current?.focus();
        return;
      }
    }
    setBusy(true);
    setError(null);
    onBegin();
    try {
      const why = reason.trim();
      switch (pending) {
        case "approve":
          await approveRider(rider.id);
          break;
        case "reject":
          await rejectRider(rider.id, why);
          break;
        case "suspend":
          await suspendRider(rider.id, why);
          break;
        case "reinstate":
          await reinstateRider(rider.id);
          break;
        case "deactivate":
          await deactivateRider(rider.id, why);
          break;
      }
      const message = decisionDoneSentence(pending, name, context);
      close();
      onDone(message);
    } catch (caught) {
      // A 409 here is "somebody else already decided" or "a delivery is in
      // flight" — the sentence is what says which, so it is shown verbatim.
      setError(apiErrorMessage(caught, "That didn't go through. Nothing was changed — try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormSection
      id="decision"
      title="Decision"
      description="What happens next with this rider. Each action asks you to confirm, and says what it does first."
    >
      <div ref={summaryRef} tabIndex={-1} className={styles.summary}>
        <RiderStatusPill status={rider.status} />
        {rider.statusNote ? (
          <p className={styles.note}>
            Reason on file: <q>{rider.statusNote}</q>
          </p>
        ) : null}
      </div>

      {hint ? <Notice tone="warning">{hint}</Notice> : null}

      {decisions.length > 0 ? (
        <div className={styles.buttons}>
          {decisions.map((decision) => (
            <Button
              key={decision}
              size="sm"
              variant={pending === decision || decision === "approve" ? "primary" : "secondary"}
              aria-pressed={pending === decision}
              disabled={busy}
              onClick={() => open(decision)}
            >
              {decisionButtonLabel(decision)}
            </Button>
          ))}
        </div>
      ) : (
        <p className={styles.none}>{noDecisionCopy(rider.status, deletionAsked)}</p>
      )}

      {pending ? (
        <ConfirmStep
          // Re-mounted per decision so focus moves in each time the sentence changes.
          key={pending}
          label={decisionConfirmLabel(pending, name)}
          sentence={decisionSentence(pending, name, context)}
          confirmLabel={decisionConfirmLabel(pending, name)}
          busyLabel="Working…"
          busy={busy}
          onConfirm={confirm}
          onCancel={close}
          error={error}
          fallbackFocus={summaryRef}
        >
          {decisionNeedsReason(pending) ? (
            <Field
              label={reasonLabel(pending)}
              error={reasonError}
              hint={`Up to ${REASON_MAX} characters.`}
            >
              <TextArea
                ref={reasonRef}
                rows={3}
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                  if (reasonError) setReasonError(undefined);
                }}
              />
            </Field>
          ) : null}
        </ConfirmStep>
      ) : null}
    </FormSection>
  );
}
