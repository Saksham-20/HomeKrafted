"use client";

import { useRef, useState } from "react";
import { markDeliveryDelivered } from "@/lib/api/admin-deliveries";
import { cashChoiceOptions, cashQuestion, overrideOutcome, overrideSentence } from "@/lib/fleet/delivery-copy";
import {
  OVERRIDE_RELOAD_STATUSES,
  canConfirmOverride,
  cashAnswerFor,
  cashToCollect,
  needsCashAnswer,
  type CashChoice,
} from "@/lib/fleet/delivery-override";
import type { AdminDeliveryDetail } from "@/lib/types/rider-fleet";
import { ReasonPanel } from "./ReasonPanel";
import styles from "./OverridePanel.module.css";

export interface OverridePanelProps {
  delivery: AdminDeliveryDetail;
  /** `message` is the outcome sentence for the page's live region — it says what was written to the rider's cash balance, if anything. */
  onDone: (updated: AdminDeliveryDetail, message: string) => void;
  onClose: () => void;
  /** Offered beside a stale refusal: the page is out of date, and re-reading it is the way forward. */
  onReload: () => void;
}

const HINT_ID = "override-cash-required";

/**
 * "Mark as delivered" — the strongest two-step on the delivery page, and the
 * only one that can put money on a rider's ledger (R4 round 4).
 *
 * **For a cash-on-delivery delivery that a rider holds, the operator must say
 * whether the rider collected the cash before the button opens.** The server
 * requires the answer (a 400 otherwise), and `true` records the rider's
 * cash-on-delivery collection — the delivery's own amount, in the same step as
 * the flip — while `false` records nothing. A delivery with no cash question
 * (prepaid, or cash that no rider holds) shows no radio group at all, and the
 * sentence says what is true of it (`overrideSentence`); which case applies is
 * `needsCashAnswer`, the server's own condition, pure and specced.
 *
 * **Nothing is preselected**, so "Yes, mark it delivered" stays disabled until
 * the operator has chosen (`canConfirmOverride`). The choice lives here and
 * dies with the panel — the page unmounts it on close, on a finished write and
 * on a reload — so a choice made for one opening can never be still ticked the
 * next time, on a delivery whose rider or amount may have changed.
 *
 * **The outcome sentence is built from what was sent**, captured at the press,
 * not from the radio's value when the answer lands (the radios are held still
 * while the request is in flight, and this is the second guard).
 */
export function OverridePanel({ delivery, onDone, onClose, onReload }: OverridePanelProps) {
  const [choice, setChoice] = useState<CashChoice | null>(null);
  const sent = useRef<CashChoice | null>(null);
  const asks = needsCashAnswer(delivery);
  const options = cashChoiceOptions(delivery);

  return (
    <ReasonPanel
      severe
      sentence={overrideSentence(delivery)}
      fieldLabel="Why is it being marked delivered?"
      fieldHint="Recorded in the audit log with your name — for example, the buyer lost their phone and confirmed by call."
      confirmLabel="Yes, mark it delivered"
      busyLabel="Marking…"
      dismissLabel="Keep it as it is"
      failureFallback="The delivery could not be marked delivered. Try again."
      staleStatuses={OVERRIDE_RELOAD_STATUSES}
      canConfirm={(reason) => canConfirmOverride({ subject: delivery, choice, reason })}
      extra={({ busy }) =>
        asks ? (
          <fieldset
            className={styles.choices}
            role="radiogroup"
            aria-required="true"
            aria-describedby={choice === null ? HINT_ID : undefined}
          >
            <legend className={styles.legend}>{cashQuestion(cashToCollect(delivery))}</legend>
            <div className={styles.list}>
              {options.map((option) => (
                <label key={option.value} className={styles.option}>
                  <input
                    type="radio"
                    name="override-cash"
                    className={styles.radio}
                    checked={choice === option.value}
                    onChange={() => setChoice(option.value)}
                    disabled={busy}
                  />
                  <span className={styles.optionText}>
                    <span className={styles.optionName}>{option.label}</span>
                    <span className={styles.optionMeta}>{option.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {choice === null ? (
              <p id={HINT_ID} className={styles.required}>
                Choose one to continue.
              </p>
            ) : null}
          </fieldset>
        ) : null
      }
      run={(reason) => {
        sent.current = choice;
        return markDeliveryDelivered(delivery.id, reason, cashAnswerFor(delivery, choice));
      }}
      onDone={(updated) => onDone(updated, overrideOutcome(delivery, sent.current))}
      onClose={onClose}
      onReload={onReload}
    />
  );
}
