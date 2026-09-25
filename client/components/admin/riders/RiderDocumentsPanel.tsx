"use client";

import { FormSection } from "@/components/portal/FormSection";
import { RiderDocumentRow } from "./RiderDocumentRow";
import {
  documentChecklist,
  unapprovedRequired,
} from "@/lib/admin-riders/rider-documents";
import type { AdminRiderDetail } from "@/lib/types/rider-admin";
import styles from "./RiderDocumentsPanel.module.css";

export interface RiderDocumentsPanelProps {
  rider: AdminRiderDetail;
  name: string;
  onBegin: () => void;
  onDone: (message: string) => void;
}

/**
 * The documents checklist (R4). Required documents come first whether or
 * not they were uploaded — the detail read carries only what exists, and a
 * missing one is the thing an admin most needs to see before approving.
 */
export function RiderDocumentsPanel({ rider, name, onBegin, onDone }: RiderDocumentsPanelProps) {
  const rows = documentChecklist(rider.vehicleType, rider.documents);
  const outstanding = unapprovedRequired(rider.vehicleType, rider.documents).length;

  return (
    <FormSection
      id="documents"
      title="Documents"
      description="Every required document has to be approved before the rider can be. A photo is fetched only when you press Show photo, and each view is recorded in the audit log."
      status={
        outstanding === 0
          ? { label: "All approved", tone: "done" }
          : { label: `${outstanding} to approve`, tone: "todo" }
      }
    >
      <ul className={styles.list}>
        {rows.map((row) => (
          <RiderDocumentRow
            key={`${rider.id}-${row.kind}`}
            riderId={rider.id}
            riderName={name}
            row={row}
            onBegin={onBegin}
            onDone={onDone}
          />
        ))}
      </ul>
    </FormSection>
  );
}
