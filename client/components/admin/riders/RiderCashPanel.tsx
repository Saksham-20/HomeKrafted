"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, FieldGrid, Input, Select, TextArea } from "@/components/portal/Field";
import { FormSection } from "@/components/portal/FormSection";
import { Notice } from "@/components/portal/Notice";
import { ConfirmStep } from "./ConfirmStep";
import { FactList } from "./FactList";
import { adjustRiderCash, setRiderCashLimit } from "@/lib/api/admin-riders";
import { apiErrorMessage } from "@/lib/api/errors";
import {
  CASH_NOTE_MAX,
  adjustmentDoneSentence,
  adjustmentSentence,
  checkCashNote,
  formatRupees,
  parseCashLimit,
  settlementLabel,
  signedAdjustment,
  type CashDirection,
} from "@/lib/admin-riders/rider-actions";
import {
  cashPositionFacts,
  closureBlockers,
  creditExplanation,
  isCashPositionKnown,
} from "@/lib/admin-riders/rider-cash-facts";
import { hasStamp } from "@/lib/admin-riders/riders-queue";
import type { AdminRiderDetail } from "@/lib/types/rider-admin";
import styles from "./RiderCashPanel.module.css";

export interface RiderCashPanelProps {
  rider: AdminRiderDetail;
  name: string;
  /**
   * `false` only when this admin's scopes are known and lack `finance`.
   * Hiding is the courtesy; the server's 403 is the gate, and an admin
   * whose scopes are unknown (`undefined`) is offered the form and reads
   * the 403 sentence if it comes.
   */
  canAdjust: boolean;
  onBegin: () => void;
  onDone: (message: string) => void;
}

/**
 * Mints the operation's idempotency key. `crypto.randomUUID` exists in a
 * secure context (https, localhost); the fallback keeps a plain-http dev
 * box from throwing at the moment somebody presses Review.
 */
function mintKey(riderId: string): string {
  const unique =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `admin-rider-cash-${riderId}-${unique}`;
}

/**
 * A rider's cash (R4): what they owe, the limit, how they settle, and —
 * behind the `finance` scope — a manual adjustment to the ledger.
 *
 * **The balance is said in the ledger's terms, in words.** Positive is cash
 * the rider owes Homekrafted; negative means they have paid in more than they
 * collected and are *in credit* (`lib/admin-riders/rider-cash-facts.ts`) — a
 * bare "−₹80" would be read as a debt to somebody. When the rider has asked
 * for their account to be deleted, what stands between them and a clean close
 * (cash owed, deposits waiting, payouts unpaid) is listed above the limit, so
 * the admin who is about to Deactivate sees it first.
 *
 * **The adjustment is asked for in words, not with a sign.** "Add to what
 * they owe" and "Reduce what they owe" over a positive amount, because the
 * sign convention is exactly what a hurried operator gets backwards; the
 * confirm sentence then states the figure and the direction again.
 *
 * **The idempotency key is minted once per operation** — when the confirm
 * step opens — and kept across a failed attempt, so a retry after a
 * timeout lands on the same server record instead of writing the
 * adjustment twice. Cancelling discards it; the next operation gets its
 * own.
 */
export function RiderCashPanel({ rider, name, canAdjust, onBegin, onDone }: RiderCashPanelProps) {
  // ---- limit ---------------------------------------------------------
  const [savedLimit, setSavedLimit] = useState(rider.cashLimit);
  const [limitText, setLimitText] = useState(String(rider.cashLimit));
  const [limitError, setLimitError] = useState<string | undefined>();
  const [limitBusy, setLimitBusy] = useState(false);
  const [limitFailure, setLimitFailure] = useState<string | null>(null);

  const limitInputRef = useRef<HTMLInputElement>(null);
  const deletionAsked = hasStamp(rider.deletionRequestedAt);
  const blockers = closureBlockers(rider);
  const credit = rider.cashBalance !== undefined ? creditExplanation(rider.cashBalance) : "";
  const parsedLimit = parseCashLimit(limitText);
  const limitChanged = parsedLimit.ok && parsedLimit.value !== savedLimit;

  async function handleSaveLimit() {
    if (limitBusy) return;
    const parsed = parseCashLimit(limitText);
    if (!parsed.ok) {
      setLimitError(parsed.error);
      return;
    }
    setLimitBusy(true);
    setLimitError(undefined);
    setLimitFailure(null);
    onBegin();
    try {
      await setRiderCashLimit(rider.id, parsed.value);
      setSavedLimit(parsed.value);
      setLimitText(String(parsed.value));
      onDone(`Cash limit for ${name} is now ${formatRupees(parsed.value)}.`);
      // Save disables itself now that nothing differs; keep focus on the field.
      limitInputRef.current?.focus({ preventScroll: true });
    } catch (caught) {
      setLimitFailure(apiErrorMessage(caught, "Couldn't save that limit. Nothing was changed — try again."));
    } finally {
      setLimitBusy(false);
    }
  }

  // ---- adjustment ----------------------------------------------------
  const [direction, setDirection] = useState<CashDirection>("add");
  const [amountText, setAmountText] = useState("");
  const [note, setNote] = useState("");
  const [amountError, setAmountError] = useState<string | undefined>();
  const [noteError, setNoteError] = useState<string | undefined>();
  const [confirming, setConfirming] = useState<{ amount: number; note: string } | null>(null);
  const [adjustBusy, setAdjustBusy] = useState(false);
  const [adjustFailure, setAdjustFailure] = useState<string | null>(null);
  const operationKey = useRef<string | null>(null);
  // Where focus lands when the confirm step closes — the section's heading,
  // so a screen reader says where the person is rather than "button".
  const adjustHeadingRef = useRef<HTMLHeadingElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  function handleReview() {
    const amount = signedAdjustment(direction, amountText);
    const noteProblem = checkCashNote(note);
    setAmountError(amount.ok ? undefined : amount.error);
    setNoteError(noteProblem ?? undefined);
    if (!amount.ok || noteProblem) {
      // The first field that needs fixing, in reading order.
      (amount.ok ? noteRef : amountRef).current?.focus();
      return;
    }
    // One key for this operation, from here until it is cancelled or lands.
    operationKey.current = mintKey(rider.id);
    setAdjustFailure(null);
    setConfirming({ amount: amount.value, note: note.trim() });
  }

  function handleBack() {
    operationKey.current = null;
    setConfirming(null);
    setAdjustFailure(null);
  }

  async function handleConfirm() {
    const key = operationKey.current;
    if (!confirming || !key || adjustBusy) return;
    setAdjustBusy(true);
    setAdjustFailure(null);
    onBegin();
    try {
      await adjustRiderCash(rider.id, confirming, key);
      const message = adjustmentDoneSentence(confirming.amount, name);
      operationKey.current = null;
      setConfirming(null);
      setAmountText("");
      setNote("");
      setDirection("add");
      onDone(message);
    } catch (caught) {
      // The key is kept: pressing Confirm again is the *same* operation, so
      // if the first request did reach the ledger the server replays it
      // instead of writing a second row.
      setAdjustFailure(
        apiErrorMessage(caught, "That didn't go through. Check the balance before trying again — it may have been recorded."),
      );
    } finally {
      setAdjustBusy(false);
    }
  }

  return (
    <FormSection
      id="cash"
      title="Cash"
      description="Cash a rider collects on delivery is owed to Homekrafted until it is deducted from a payout or deposited."
    >
      <FactList
        facts={[
          ...cashPositionFacts(rider),
          { label: "Cash limit", value: formatRupees(savedLimit) },
          { label: "How they settle cash", value: settlementLabel(rider.settlementMode) },
        ]}
      />
      {credit ? <p className={styles.lead}>{credit}</p> : null}

      {deletionAsked ? (
        blockers.length > 0 ? (
          <Notice tone="warning" title="Before this account is closed">
            <ul className={styles.blockers}>
              {blockers.map((sentence) => (
                <li key={sentence}>{sentence}</li>
              ))}
            </ul>
            <p className={styles.blockerNote}>
              Closing the account settles none of this. Deactivating a rider leaves the cash ledger and any payout
              exactly as they are.
            </p>
          </Notice>
        ) : isCashPositionKnown(rider) ? (
          <Notice tone="success" title="Nothing is outstanding">
            No cash owed, no deposits waiting to be verified and no payouts waiting to be paid.
          </Notice>
        ) : null
      ) : null}

      <div className={styles.block}>
        <h3 className={styles.heading}>Cash limit</h3>
        <div className={styles.limitRow}>
          <Field
            label="Limit (₹)"
            error={limitError}
            hint="A rider who owes more than this is not offered cash-on-delivery jobs. Prepaid jobs still reach them. Between ₹0 and ₹20,000."
          >
            <Input
              ref={limitInputRef}
              inputMode="decimal"
              value={limitText}
              affixStart="₹"
              onChange={(event) => {
                setLimitText(event.target.value);
                if (limitError) setLimitError(undefined);
              }}
            />
          </Field>
          <Button size="sm" disabled={limitBusy || !limitChanged} onClick={handleSaveLimit}>
            {limitBusy ? "Saving…" : "Save limit"}
          </Button>
        </div>
        {limitFailure ? <Notice tone="danger">{limitFailure}</Notice> : null}
      </div>

      <div className={styles.block}>
        <h3 ref={adjustHeadingRef} tabIndex={-1} className={styles.heading}>
          Adjust the cash ledger
        </h3>
        {canAdjust ? (
          <>
            <p className={styles.lead}>
              Fixes a mistake in what the rider owes. It writes a permanent ledger entry and messages the
              rider your note, so it asks you to confirm.
            </p>
            <FieldGrid>
              <Field
                label="What are you doing?"
                hint="Add: cash they collected that was never recorded. Reduce: a collection or deposit recorded by mistake."
              >
                <Select
                  value={direction}
                  disabled={Boolean(confirming)}
                  onChange={(event) => setDirection(event.target.value as CashDirection)}
                >
                  <option value="add">Add to what the rider owes</option>
                  <option value="reduce">Reduce what the rider owes</option>
                </Select>
              </Field>
              <Field label="Amount (₹)" error={amountError} hint="A positive number; the choice on the left decides the direction.">
                <Input
                  ref={amountRef}
                  inputMode="decimal"
                  value={amountText}
                  affixStart="₹"
                  disabled={Boolean(confirming)}
                  onChange={(event) => {
                    setAmountText(event.target.value);
                    if (amountError) setAmountError(undefined);
                  }}
                />
              </Field>
            </FieldGrid>
            <Field
              label="Note (sent to the rider as written)"
              error={noteError}
              hint={`Say what this fixes. Up to ${CASH_NOTE_MAX} characters.`}
            >
              <TextArea
                ref={noteRef}
                rows={2}
                value={note}
                disabled={Boolean(confirming)}
                onChange={(event) => {
                  setNote(event.target.value);
                  if (noteError) setNoteError(undefined);
                }}
              />
            </Field>

            {confirming ? (
              <ConfirmStep
                label={`Confirm the cash adjustment for ${name}`}
                sentence={adjustmentSentence(confirming.amount, name, confirming.note)}
                confirmLabel="Confirm adjustment"
                busyLabel="Recording…"
                busy={adjustBusy}
                onConfirm={handleConfirm}
                onCancel={handleBack}
                error={adjustFailure}
                fallbackFocus={adjustHeadingRef}
              />
            ) : (
              <div>
                <Button size="sm" variant="secondary" onClick={handleReview}>
                  Review adjustment
                </Button>
              </div>
            )}
          </>
        ) : (
          <p className={styles.lead}>
            Adjusting a rider&rsquo;s cash ledger needs the <strong>finance</strong>
            {" "}
            section of the admin panel. Ask an admin who has it.
          </p>
        )}
      </div>
    </FormSection>
  );
}
