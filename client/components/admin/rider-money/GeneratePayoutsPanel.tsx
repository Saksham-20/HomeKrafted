"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Field, FieldGrid, Input } from "@/components/portal/Field";
import { Notice } from "@/components/portal/Notice";
import { generateRiderPayouts, listRiderPayoutPeriods } from "@/lib/api/admin-rider-money";
import {
  failureSentence,
  generateConfirmSentence,
  generateOutcome,
  riderRefName,
  shortRiderId,
  skipReasonSentence,
  skippedHeading,
  type PeriodLook,
} from "@/lib/admin-rider-money/copy";
import { formatRupees } from "@/lib/admin-rider-money/money";
import { payoutGenerateOperation } from "@/lib/admin-rider-money/operation-keys";
import {
  checkPeriod,
  istToday,
  lastFullWeek,
  overlapSentence,
  periodToInstants,
  validatePeriod,
} from "@/lib/admin-rider-money/period";
import type { GenerateRiderPayoutsResult } from "@/lib/types/rider-money";
import { DecisionPanel } from "./DecisionPanel";
import { RiderLink } from "./RiderLink";
import { useOperationKeys } from "./useOperationKeys";
import styles from "./RiderMoney.module.css";

type Stage = "editing" | "checking" | "confirming" | "running";

const REVIEW_BUTTON_ID = "rider-payouts-review";

/** The most created payouts the result names; the rest are in the Pending list below it. */
const CREATED_SHOWN = 10;

/** Today's date in India, `YYYY-MM-DD`. Read only when the operator acts — never during render (the M12 rule). */
function todayIst(): string {
  return istToday(Date.now());
}

/** What a finished run left on screen: the sentence, and both lists. */
interface RunResult {
  text: string;
  created: GenerateRiderPayoutsResult["items"];
  skipped: GenerateRiderPayoutsResult["skipped"];
}

export interface GeneratePayoutsPanelProps {
  /** Called after a run finishes, so the list can be re-read. */
  onGenerated: () => void;
}

/**
 * "Generate payouts" — cut the pending payout for a period.
 *
 * Four things about this endpoint shape the whole panel, read from
 * `payouts.service.ts#generate` and the round-2 contract (S-4):
 *
 * 1. **It writes as it computes — there is no dry run.** So the sentence
 *    before the button states the rule and quotes no figure; the numbers
 *    come from what the endpoint returns, afterwards.
 * 2. **The server owns the period.** Dates are whole days in India time
 *    (Monday 00:00 to Sunday 24:00 IST for a week). It refuses a period that
 *    has not finished with a 400 sentence — shown as written — and it skips,
 *    rider by rider, anybody who already has a payout for exactly this period
 *    or a pending or paid one that overlaps it, and says so. This panel
 *    checks the same two things first (`lib/admin-rider-money/period.ts`) so a
 *    slip is caught before a request, and **does not claim to be the only
 *    guard**: if it cannot read earlier payouts it says so in the
 *    confirmation and lets the server decide.
 * 3. **It answers `{ items, skipped }`.** The result lists the payouts it
 *    created and, separately, every skipped rider with the reason in plain
 *    words — a skip is an outcome somebody has to be able to read, not a
 *    silence.
 * 4. **Idempotent per rider and period** on the server, and `Idempotency-Key`
 *    guarded: the key is minted once for *this period's* run, kept across a
 *    retry, and released when the run finishes or the step is abandoned.
 */
export function GeneratePayoutsPanel({ onGenerated }: GeneratePayoutsPanelProps) {
  const keys = useOperationKeys();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [stage, setStage] = useState<Stage>("editing");
  const [reviewed, setReviewed] = useState<PeriodLook | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const locked = stage !== "editing";

  function suggestLastWeek() {
    const week = lastFullWeek(todayIst());
    setFrom(week.from);
    setTo(week.to);
    setFieldError(null);
    setResult(null);
  }

  function edit(next: { from?: string; to?: string }) {
    if (next.from !== undefined) setFrom(next.from);
    if (next.to !== undefined) setTo(next.to);
    setFieldError(null);
  }

  /** Step 1: check the dates and look for an overlap. Nothing is written. */
  async function review() {
    setResult(null);
    const problem = validatePeriod(from, to, todayIst());
    if (problem) {
      setFieldError(problem);
      return;
    }
    setFieldError(null);
    setStage("checking");
    let look: PeriodLook;
    try {
      const existing = await listRiderPayoutPeriods();
      const check = checkPeriod(existing.periods, from, to);
      if (check.overlapping.length > 0) {
        setFieldError(overlapSentence(check.overlapping));
        setStage("editing");
        return;
      }
      look = { check, checkedEverything: existing.complete };
    } catch {
      // The look is a courtesy, no longer the guard: the server skips a rider
      // who already has an overlapping payout and lists them. So a failed read
      // does not stop the run — it is said, in the sentence before the button.
      look = { check: null, checkedEverything: false };
    }
    setReviewed(look);
    setRunError(null);
    setStage("confirming");
  }

  /** Step 2: the sentence has been read; run it. */
  async function generate() {
    if (stage !== "confirming") return;
    setStage("running");
    setRunError(null);
    const operation = payoutGenerateOperation(from, to);
    try {
      const answer = await generateRiderPayouts(periodToInstants(from, to), keys.keyFor(operation));
      keys.release(operation);
      setResult({ text: generateOutcome(answer, from, to), created: answer.items, skipped: answer.skipped });
      setReviewed(null);
      setStage("editing");
      // The confirmation panel has just unmounted with focus inside it;
      // land on the result rather than on <body>.
      requestAnimationFrame(() => resultRef.current?.focus());
      onGenerated();
    } catch (err) {
      // The key is kept: a retry of a request that may have landed must
      // carry the same one. Back to the confirming step, error shown there.
      setRunError(failureSentence(err, true));
      setStage("confirming");
    }
  }

  function back() {
    keys.release(payoutGenerateOperation(from, to));
    setReviewed(null);
    setRunError(null);
    setStage("editing");
    requestAnimationFrame(() => document.getElementById(REVIEW_BUTTON_ID)?.focus());
  }

  return (
    <Card padding="md" className={styles.generate}>
      <div>
        <h2 className={styles.generateTitle}>Generate payouts</h2>
        <p className={styles.generateLead}>
          Cuts a pending payout for each rider who delivered in a period, including one since suspended or
          deactivated, with the cash they owe already taken out. Do it once a period has ended; each payout is then
          paid or rejected below.
        </p>
      </div>

      <div ref={resultRef} tabIndex={-1} className={styles.outcome}>
        {result ? (
          <>
            <Notice tone="success" live onDismiss={() => setResult(null)} className={styles.noMargin}>
              {result.text}
              {result.created.length > 0 ? (
                <>
                  <ul className={styles.resultList} aria-label="Payouts created">
                    {result.created.slice(0, CREATED_SHOWN).map((payout) => (
                      <li key={payout.id}>
                        <RiderLink riderId={payout.riderId} rider={payout.rider} />
                        {" — "}
                        <span className={styles.resultAmount}>{formatRupees(payout.net)}</span> to transfer ({formatRupees(payout.earnings)} earned
                        {payout.cashDeducted > 0 ? `, ${formatRupees(payout.cashDeducted)} taken for cash owed` : ""})
                      </li>
                    ))}
                  </ul>
                  {result.created.length > CREATED_SHOWN ? (
                    <p className={styles.resultMore}>
                      and {result.created.length - CREATED_SHOWN} more — they are in the Pending list below.
                    </p>
                  ) : null}
                </>
              ) : null}
            </Notice>
            {result.skipped.length > 0 ? (
              <Notice tone="warning" title={skippedHeading(result.skipped)} className={styles.noMargin}>
                <ul className={styles.resultList} aria-label="Riders skipped">
                  {result.skipped.map((skipped) => (
                    <li key={skipped.riderId}>
                      <Link href={`/admin/riders/${encodeURIComponent(skipped.riderId)}`} className={styles.riderLink}>
                        {riderRefName({ id: skipped.riderId, fullName: skipped.riderName }) ?? "Rider"}{" "}
                        <span className={styles.mono}>{shortRiderId(skipped.riderId)}</span>
                      </Link>{" "}
                      {skipReasonSentence(skipped.reason)}.
                    </li>
                  ))}
                </ul>
              </Notice>
            ) : null}
          </>
        ) : null}
      </div>

      <FieldGrid>
        <Field label="From (first day)">
          <Input type="date" value={from} disabled={locked} onChange={(event) => edit({ from: event.target.value })} />
        </Field>
        <Field
          label="To (last day)"
          hint="Whole days in India time — for a week, Monday 00:00 to Sunday 24:00 IST. The last day must be before today (IST); the server refuses a period that hasn’t finished."
        >
          <Input type="date" value={to} disabled={locked} onChange={(event) => edit({ to: event.target.value })} />
        </Field>
      </FieldGrid>

      {fieldError && stage === "editing" ? (
        <Notice tone="danger" className={styles.noMargin}>
          {fieldError}
        </Notice>
      ) : null}

      {stage === "confirming" || stage === "running" ? (
        reviewed ? (
          <DecisionPanel
            label="Generate payouts for this period"
            sentence={generateConfirmSentence(from, to, reviewed)}
            confirmLabel="Generate payouts"
            busyLabel="Generating…"
            busy={stage === "running"}
            error={runError}
            onConfirm={generate}
            onCancel={back}
          />
        ) : null
      ) : (
        <div className={styles.actions}>
          <Button id={REVIEW_BUTTON_ID} disabled={stage === "checking"} onClick={review}>
            {stage === "checking" ? "Checking earlier payouts…" : "Review period…"}
          </Button>
          <Button variant="secondary" disabled={stage === "checking"} onClick={suggestLastWeek}>
            Use last full week
          </Button>
        </div>
      )}
    </Card>
  );
}
