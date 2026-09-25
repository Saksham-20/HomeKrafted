"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, TextArea } from "@/components/portal/Field";
import { Notice } from "@/components/portal/Notice";
import { StatusPill } from "../StatusPill";
import { ConfirmStep } from "./ConfirmStep";
import { useDocumentImage } from "./useDocumentImage";
import { approveRiderDocument, rejectRiderDocument } from "@/lib/api/admin-riders";
import { apiErrorMessage } from "@/lib/api/errors";
import { formatDate } from "@/lib/format";
import { documentRejectSentence, checkReason, REASON_MAX } from "@/lib/admin-riders/rider-actions";
import {
  DOCUMENT_STATUS_LABEL,
  DOCUMENT_STATUS_TONE,
  documentImageAlt,
  documentReviewHint,
  type ChecklistRow,
} from "@/lib/admin-riders/rider-documents";
import styles from "./RiderDocumentRow.module.css";

export interface RiderDocumentRowProps {
  riderId: string;
  riderName: string;
  row: ChecklistRow;
  onBegin: () => void;
  /** A decision landed: the page announces it and re-reads the rider. */
  onDone: (message: string) => void;
}

/**
 * One line of the documents checklist (R4): what it is, whether it is
 * required, where it stands, and — for one that was uploaded — Show,
 * Approve and Reject.
 *
 * **Show is the only way a photo is fetched** (`useDocumentImage`). The
 * image is an object URL inside an `<img>` with an `alt` naming the
 * document and the rider; no document URL is ever put in an `href`.
 */
export function RiderDocumentRow({ riderId, riderName, row, onBegin, onDone }: RiderDocumentRowProps) {
  const { document: doc } = row;
  const image = useDocumentImage(riderId, row.kind);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rowRef = useRef<HTMLLIElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  async function handleApprove() {
    if (busy) return;
    setBusy(true);
    setError(null);
    onBegin();
    try {
      await approveRiderDocument(riderId, row.kind);
      onDone(`${row.label} approved.`);
      // The Approve button is about to be replaced by the new status; keep
      // the keyboard on this row instead of dropping it to the page.
      rowRef.current?.focus({ preventScroll: true });
    } catch (caught) {
      setError(apiErrorMessage(caught, "That didn't go through. The document is unchanged — try again."));
    } finally {
      setBusy(false);
    }
  }

  async function handleReject() {
    if (busy) return;
    const problem = checkReason(note);
    if (problem) {
      setNoteError(problem);
      noteRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    onBegin();
    try {
      await rejectRiderDocument(riderId, row.kind, note.trim());
      setRejecting(false);
      setNote("");
      onDone(`${row.label} rejected. ${riderName} has been sent your reason.`);
    } catch (caught) {
      setError(apiErrorMessage(caught, "That didn't go through. The document is unchanged — try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li ref={rowRef} tabIndex={-1} className={styles.row}>
      <div className={styles.head}>
        <span className={styles.label}>{row.label}</span>
        <span className={styles.required}>{row.required ? "Required" : "Optional"}</span>
        {doc ? (
          <StatusPill
            status={doc.status}
            label={DOCUMENT_STATUS_LABEL[doc.status]}
            tone={DOCUMENT_STATUS_TONE[doc.status]}
          />
        ) : (
          <span className={row.required ? styles.missingRequired : styles.missing}>Not uploaded</span>
        )}
      </div>

      {doc ? (
        <>
          <p className={styles.meta}>
            Uploaded {formatDate(doc.uploadedAt)}
            {doc.reviewedAt ? ` · Reviewed ${formatDate(doc.reviewedAt)}` : ""}
          </p>
          {doc.note ? <p className={styles.note}>Note on file: “{doc.note}”</p> : null}
          {/* A pending Aadhaar photograph: nothing masked it, so the reviewer is the check. */}
          {doc.status === "pending" && documentReviewHint(row.kind) ? (
            <p className={styles.meta}>{documentReviewHint(row.kind)}</p>
          ) : null}

          {!rejecting ? (
            <div className={styles.actions}>
              {image.state.phase === "shown" ? (
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Hide photo: ${row.label}`}
                  onClick={image.hide}
                >
                  Hide photo
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Show photo: ${row.label}`}
                  // Not `disabled` while loading (focus would drop to the page); a second press
                  // is ignored instead, since each fetch is an audit row.
                  onClick={() => {
                    if (image.state.phase !== "loading") void image.show();
                  }}
                >
                  {image.state.phase === "loading" ? "Loading…" : "Show photo"}
                </Button>
              )}
              {doc.status !== "approved" ? (
                <Button size="sm" aria-label={`Approve ${row.label}`} disabled={busy} onClick={handleApprove}>
                  {busy ? "Approving…" : "Approve"}
                </Button>
              ) : null}
              {doc.status !== "rejected" ? (
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Reject ${row.label}`}
                  disabled={busy}
                  onClick={() => {
                    setRejecting(true);
                    setNote("");
                    setNoteError(undefined);
                    setError(null);
                  }}
                >
                  Reject
                </Button>
              ) : null}
            </div>
          ) : null}

          {image.state.phase === "error" ? (
            <Notice tone="danger">{image.state.message}</Notice>
          ) : null}

          {image.state.phase === "shown" ? (
            <div className={styles.imageWrap}>
              {/* An object URL made from bytes fetched with the auth header. It cannot go through
                  `next/image` (the optimiser would fetch it unauthenticated — and must not cache a
                  KYC photo), and it is revoked when this panel hides it or unmounts. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.state.url} alt={documentImageAlt(row.kind, riderName)} className={styles.image} />
            </div>
          ) : null}

          {rejecting ? (
            <ConfirmStep
              label={`Reject ${row.label}`}
              sentence={documentRejectSentence(row.label, riderName)}
              confirmLabel={`Reject ${row.label}`}
              busyLabel="Rejecting…"
              busy={busy}
              onConfirm={handleReject}
              onCancel={() => {
                setRejecting(false);
                setNote("");
                setNoteError(undefined);
                setError(null);
              }}
              error={error}
              fallbackFocus={rowRef}
            >
              <Field
                label="Reason (sent to the rider as written)"
                error={noteError}
                hint={`Say what to upload instead. Up to ${REASON_MAX} characters.`}
              >
                <TextArea
                  ref={noteRef}
                  rows={3}
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value);
                    if (noteError) setNoteError(undefined);
                  }}
                />
              </Field>
            </ConfirmStep>
          ) : error ? (
            <Notice tone="danger">{error}</Notice>
          ) : null}
        </>
      ) : null}
    </li>
  );
}
