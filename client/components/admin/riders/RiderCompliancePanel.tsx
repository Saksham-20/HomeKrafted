"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FormSection } from "@/components/portal/FormSection";
import { ConfirmStep } from "./ConfirmStep";
import { FactList } from "./FactList";
import { markRiderGovRegistered } from "@/lib/api/admin-riders";
import { apiErrorMessage } from "@/lib/api/errors";
import { formatDate } from "@/lib/format";
import { govRegisteredSentence } from "@/lib/admin-riders/rider-actions";
import { hasStamp } from "@/lib/admin-riders/riders-queue";
import type { AdminRiderDetail } from "@/lib/types/rider-admin";
import styles from "./RiderCompliancePanel.module.css";

export interface RiderCompliancePanelProps {
  rider: AdminRiderDetail;
  name: string;
  onBegin: () => void;
  onDone: (message: string) => void;
}

/**
 * Whether this rider has been reported to the government gig-worker
 * portal (R4). The button is shown only for an **approved** rider who has
 * not been stamped yet, and it is a two-step because there is no undo on
 * this screen: the server refuses a second stamp with a 409.
 */
export function RiderCompliancePanel({ rider, name, onBegin, onDone }: RiderCompliancePanelProps) {
  const reported = hasStamp(rider.govRegisteredAt);
  const canMark = rider.status === "approved" && !reported;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Where focus lands when the step closes: the facts, which are about to
  // read "Reported" — so the screen reader says what changed.
  const factsRef = useRef<HTMLDivElement>(null);

  async function handleConfirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    onBegin();
    try {
      await markRiderGovRegistered(rider.id);
      setConfirming(false);
      onDone(`${name} is marked as reported to the gig-worker portal.`);
    } catch (caught) {
      setError(apiErrorMessage(caught, "That didn't go through. Nothing was recorded — try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormSection
      id="compliance"
      title="Gig-worker portal"
      description="Tracks whether this rider has been reported to the government gig-worker portal. Download the registry file from the Riders list, upload it to the portal, then record the date here."
      status={reported ? { label: "Reported", tone: "done" } : { label: "Not reported", tone: "neutral" }}
    >
      <div ref={factsRef} tabIndex={-1} className={styles.facts}>
        <FactList
          facts={[
            {
              label: "Reported to the portal",
              value: hasStamp(rider.govRegisteredAt) ? formatDate(rider.govRegisteredAt) : "Not yet",
            },
            ...(hasStamp(rider.exitedAt) ? [{ label: "Left the platform", value: formatDate(rider.exitedAt) }] : []),
          ]}
        />
      </div>
      {canMark ? (
        <>
          <h3 className={styles.heading}>Record the report</h3>
          {confirming ? (
            <ConfirmStep
              label={`Mark ${name} as reported`}
              sentence={govRegisteredSentence(name)}
              confirmLabel="Mark as reported"
              busyLabel="Recording…"
              busy={busy}
              onConfirm={handleConfirm}
              onCancel={() => {
                setConfirming(false);
                setError(null);
              }}
              error={error}
              fallbackFocus={factsRef}
            />
          ) : (
            <div>
              <Button size="sm" variant="secondary" onClick={() => setConfirming(true)}>
                Mark reported to the gig-worker portal
              </Button>
            </div>
          )}
        </>
      ) : null}
    </FormSection>
  );
}
