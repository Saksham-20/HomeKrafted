"use client";

import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/feedback/EmptyState";
import { Field, TextArea } from "@/components/portal/Field";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { Pager } from "@/components/portal/Pager";
import { SegmentedFilter } from "@/components/portal/SegmentedFilter";
import { Toolbar } from "@/components/portal/Toolbar";
import { AdminPageHeader } from "../AdminPageHeader";
import { StatusPill } from "../StatusPill";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  listRiderDeposits,
  rejectRiderDeposit,
  riderMoneyNeedsLiveApi,
  verifyRiderDeposit,
} from "@/lib/api/admin-rider-money";
import { apiErrorMessage } from "@/lib/api/errors";
import {
  DEFAULT_DEPOSIT_FILTER,
  DEPOSIT_FILTERS,
  FORBIDDEN_NOTE,
  MOCK_MODE_NOTE,
  REASON_MAX,
  UTR_CHECK_NOTE,
  depositRejectedOutcome,
  depositTimeline,
  depositVerifiedOutcome,
  depositsEmpty,
  failureSentence,
  isForbiddenError,
  isStaleRowError,
  isUsableReason,
  lastPageOf,
  rejectDepositSentence,
  summaryCounts,
  verifyDepositSentence,
  withCounts,
} from "@/lib/admin-rider-money/copy";
import { formatDateTime } from "@/lib/admin-rider-money/dates";
import { formatRupees } from "@/lib/admin-rider-money/money";
import { depositVerifyOperation } from "@/lib/admin-rider-money/operation-keys";
import { depositBalanceLine } from "@/lib/admin-riders/rider-cash-facts";
import type {
  AdminRiderDeposit,
  AdminRiderDepositPage,
  RiderDepositFilter,
  RiderDepositSummary,
} from "@/lib/types/rider-money";
import { DecisionPanel } from "./DecisionPanel";
import { RiderLink, RiderPhone } from "./RiderLink";
import { useOperationKeys } from "./useOperationKeys";
import styles from "./RiderMoney.module.css";

type DecisionKind = "verify" | "reject";

interface OpenDecision {
  id: string;
  kind: DecisionKind;
}

interface Outcome {
  tone: "success" | "danger";
  text: string;
}

/** The id of a row's opening button, so focus can go back to it when a decision is abandoned. */
function openerId(id: string, kind: DecisionKind): string {
  return `rider-deposit-${id}-${kind}`;
}

/**
 * `/admin/rider-deposits` — the UTR-and-verify queue for cash a rider says
 * they have paid in.
 *
 * **Verifying moves money**: it writes a negative cash-ledger entry that
 * takes the amount off the rider's balance, in the same transaction as the
 * status flip (`deposits.service.ts#verify`). So the button is an inline
 * two-step — the sentence says what it records and that this screen cannot
 * take it back — and its request carries an `Idempotency-Key` minted once
 * for *this deposit's* verification, kept across a retry.
 *
 * Opens on Pending, the only status with work in it; **All** (`status=all`,
 * contract S-3) shows every deposit newest first. **The chips' counts are the
 * server's `summary`**, sent with every list — one request answers the page
 * and the counts, and nothing is tallied from the rows in hand.
 *
 * **A row says who it is about**: the rider's name (a link to their record),
 * the end of their id, their phone as a `tel:` link, and their cash balance
 * now — with, while the deposit is pending, what verifying it would leave them
 * owing. A deposit larger than what they owe is the mark of a mistyped amount,
 * and the line says so before the admin presses Verify (`depositBalanceLine`).
 */
export function RiderDepositsClient() {
  const { ready, role } = useAuth();
  const keys = useOperationKeys();

  const [filter, setFilter] = useState<RiderDepositFilter>(DEFAULT_DEPOSIT_FILTER);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminRiderDepositPage | null>(null);
  // The server's per-status counts, last received: kept apart from `data` so
  // the chips do not blink while a page loads, and never written as zeros on a
  // failure — a real zero is a real count.
  const [summary, setSummary] = useState<RiderDepositSummary | undefined>(undefined);
  // `unavailable` (a 403: not your section) and `loadError` (we could not
  // tell) are different states and stay apart — the portal-kit rule.
  const [unavailable, setUnavailable] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Bumped to re-read after a decision or a retry. Kept as a token, not a
  // shared loader, so the effect never calls setState on a synchronous path.
  const [reloadToken, setReloadToken] = useState(0);

  const [open, setOpen] = useState<OpenDecision | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // Rows decided (or found already decided) since the list was last read.
  // Their buttons go while the re-read is in flight, so a second press
  // cannot land on a row that has already moved on.
  const [settledIds, setSettledIds] = useState<string[]>([]);
  const outcomeRef = useRef<HTMLDivElement>(null);

  const mockMode = riderMoneyNeedsLiveApi();

  useEffect(() => {
    if (!ready || role !== "admin" || mockMode) return;
    let ignore = false;

    listRiderDeposits({ status: filter, page })
      .then((result) => {
        if (ignore) return;
        // The last row of the last page was just decided: step back a page
        // rather than render an empty one over a list that still has rows.
        if (result.items.length === 0 && result.total > 0 && page > 1) {
          setPage(lastPageOf(result.total, result.pageSize));
          return;
        }
        setData(result);
        if (result.summary) setSummary(result.summary);
        setSettledIds([]);
        setUnavailable(false);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (ignore) return;
        // A failed read renders a notice with Try again — never the empty
        // state, and never leaves stale rows with live buttons on screen.
        setData(null);
        if (isForbiddenError(err)) {
          setUnavailable(true);
        } else {
          setLoadError(apiErrorMessage(err, "Couldn’t load rider deposits."));
        }
      });

    return () => {
      ignore = true;
    };
  }, [ready, role, mockMode, filter, page, reloadToken]);

  function changeFilter(next: RiderDepositFilter) {
    setFilter(next);
    setPage(1);
    setData(null);
    closePanel();
  }

  function retry() {
    setLoadError(null);
    setData(null);
    setReloadToken((n) => n + 1);
  }

  function beginDecision(id: string, kind: DecisionKind) {
    setOpen({ id, kind });
    setReason("");
    setPanelError(null);
    setOutcome(null);
  }

  function closePanel() {
    setOpen(null);
    setReason("");
    setPanelError(null);
  }

  /** Abandoning a step ends the operation: the next attempt at the same thing is a new one. */
  function abandonDecision() {
    if (!open) return;
    const { id, kind } = open;
    keys.release(depositVerifyOperation(id));
    closePanel();
    // Put focus back where the operator was, once the row has re-rendered.
    requestAnimationFrame(() => document.getElementById(openerId(id, kind))?.focus());
  }

  function announce(next: Outcome) {
    setOutcome(next);
    // The row has left the list, so focus would fall to <body>; land it on
    // the result instead.
    requestAnimationFrame(() => outcomeRef.current?.focus());
  }

  async function decide(deposit: AdminRiderDeposit, kind: DecisionKind) {
    if (busy) return;
    setBusy(true);
    setPanelError(null);
    const operation = depositVerifyOperation(deposit.id);
    try {
      if (kind === "verify") {
        const done = await verifyRiderDeposit(deposit.id, keys.keyFor(operation));
        keys.release(operation);
        announce({ tone: "success", text: depositVerifiedOutcome(done) });
      } else {
        const done = await rejectRiderDeposit(deposit.id, reason.trim());
        announce({ tone: "success", text: depositRejectedOutcome(done) });
      }
      closePanel();
      setSettledIds((ids) => [...ids, deposit.id]);
      setReloadToken((n) => n + 1);
    } catch (err) {
      if (isStaleRowError(err)) {
        // Somebody else already decided it (409) or it is gone (404): the
        // row on screen is out of date. Say so where it will be read after
        // the row disappears, and re-read.
        keys.release(operation);
        announce({ tone: "danger", text: failureSentence(err, kind === "verify") });
        closePanel();
        setSettledIds((ids) => [...ids, deposit.id]);
        setReloadToken((n) => n + 1);
      } else {
        // Keep the panel — and, for verify, the key — so the operator can
        // fix what was refused, or retry a request that may have landed.
        setPanelError(failureSentence(err, kind === "verify"));
      }
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <AdminPageHeader
      title="Rider deposits"
      subtitle={`Cash riders say they have paid in by UPI. ${UTR_CHECK_NOTE}`}
    />
  );

  if (mockMode) {
    return (
      <div>
        {header}
        <Notice tone="info">{MOCK_MODE_NOTE}</Notice>
      </div>
    );
  }

  if (unavailable) {
    return (
      <div>
        {header}
        <Notice tone="warning">{FORBIDDEN_NOTE}</Notice>
      </div>
    );
  }

  const lastPage = data ? lastPageOf(data.total, data.pageSize) : 1;

  return (
    <div>
      {header}

      <div ref={outcomeRef} tabIndex={-1} className={styles.outcome}>
        {outcome ? (
          <Notice tone={outcome.tone} live onDismiss={() => setOutcome(null)}>
            {outcome.text}
          </Notice>
        ) : null}
      </div>

      <Toolbar>
        <SegmentedFilter
          label="Filter deposits by status"
          value={filter}
          onChange={changeFilter}
          options={withCounts(DEPOSIT_FILTERS, summaryCounts(summary), filter, data?.total)}
        />
      </Toolbar>

      {loadError ? (
        <Notice
          tone="danger"
          actions={
            <Button size="sm" variant="secondary" onClick={retry}>
              Try again
            </Button>
          }
        >
          {loadError}
        </Notice>
      ) : !ready || data === null ? (
        <LoadingRows rows={4} />
      ) : data.items.length === 0 ? (
        <EmptyState {...depositsEmpty(filter)} />
      ) : (
        <ul className={styles.list} aria-label={`${DEPOSIT_FILTERS.find((f) => f.value === filter)?.label ?? ""} deposits`}>
          {data.items.map((deposit) => {
            const deciding = open?.id === deposit.id ? open.kind : null;
            const settled = settledIds.includes(deposit.id);
            return (
              <li key={deposit.id}>
                <Card padding="md" className={styles.row}>
                  <div className={styles.head}>
                    <div className={styles.body}>
                      <span className={styles.who}>
                        <RiderLink riderId={deposit.riderId} rider={deposit.rider} />
                      </span>
                      <RiderPhone rider={deposit.rider} />
                      <p className={styles.meta}>
                        UTR <span className={styles.mono}>{deposit.utr}</span>
                      </p>
                      {deposit.riderCashBalance !== undefined ? (
                        <p className={styles.balance}>
                          {depositBalanceLine(deposit.riderCashBalance, deposit.amount, deposit.status === "pending")}
                        </p>
                      ) : null}
                      <p className={styles.meta}>{depositTimeline(deposit, formatDateTime)}</p>
                    </div>
                    <div className={styles.amountCol}>
                      <span className={styles.amount}>{formatRupees(deposit.amount)}</span>
                      {deposit.status === "verified" ? (
                        <StatusPill status="verified" tone="success" />
                      ) : (
                        <StatusPill status={deposit.status} />
                      )}
                    </div>
                  </div>

                  {deposit.status === "rejected" && deposit.note ? (
                    <p className={styles.note}>Reason given: “{deposit.note}”</p>
                  ) : null}

                  {deposit.status === "pending" && settled ? (
                    <p className={styles.meta}>Refreshing the list…</p>
                  ) : deposit.status === "pending" ? (
                    deciding === "verify" ? (
                      <DecisionPanel
                        label={`Verify the ${formatRupees(deposit.amount)} deposit`}
                        sentence={verifyDepositSentence(deposit.amount)}
                        confirmLabel="Verify deposit"
                        busyLabel="Verifying…"
                        busy={busy}
                        error={panelError}
                        onConfirm={() => decide(deposit, "verify")}
                        onCancel={abandonDecision}
                      />
                    ) : deciding === "reject" ? (
                      <DecisionPanel
                        label={`Reject the ${formatRupees(deposit.amount)} deposit`}
                        sentence={rejectDepositSentence(deposit.amount)}
                        confirmLabel="Reject deposit"
                        busyLabel="Rejecting…"
                        busy={busy}
                        confirmDisabled={!isUsableReason(reason)}
                        error={panelError}
                        onConfirm={() => decide(deposit, "reject")}
                        onCancel={abandonDecision}
                      >
                        <Field
                          label="Why is this being rejected?"
                          hint="The rider sees this word for word. Say what they need to fix — a wrong UTR, a different amount."
                        >
                          <TextArea
                            rows={2}
                            maxLength={REASON_MAX}
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="e.g. We can’t find this UTR on the statement."
                          />
                        </Field>
                      </DecisionPanel>
                    ) : (
                      <div className={styles.actions}>
                        <Button id={openerId(deposit.id, "verify")} size="sm" onClick={() => beginDecision(deposit.id, "verify")}>
                          Verify…
                        </Button>
                        <Button
                          id={openerId(deposit.id, "reject")}
                          size="sm"
                          variant="secondary"
                          onClick={() => beginDecision(deposit.id, "reject")}
                        >
                          Reject…
                        </Button>
                      </div>
                    )
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Pager page={page} lastPage={lastPage} onChange={setPage} disabled={busy} />
    </div>
  );
}
