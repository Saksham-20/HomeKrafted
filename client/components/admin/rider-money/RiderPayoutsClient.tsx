"use client";

import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/feedback/EmptyState";
import { Field, Input, TextArea } from "@/components/portal/Field";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { Pager } from "@/components/portal/Pager";
import { SegmentedFilter } from "@/components/portal/SegmentedFilter";
import { Toolbar } from "@/components/portal/Toolbar";
import { AdminPageHeader } from "../AdminPageHeader";
import { StatusPill } from "../StatusPill";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  listRiderPayouts,
  payRiderPayout,
  rejectRiderPayout,
  riderMoneyNeedsLiveApi,
} from "@/lib/api/admin-rider-money";
import { apiErrorMessage } from "@/lib/api/errors";
import {
  DEFAULT_PAYOUT_FILTER,
  FORBIDDEN_NOTE,
  MOCK_MODE_NOTE,
  PAYOUT_FILTERS,
  REASON_MAX,
  REFERENCE_MAX,
  canRecordPayout,
  failureSentence,
  isForbiddenError,
  isStaleRowError,
  isUsableReason,
  lastPageOf,
  payPayoutSentence,
  payoutBreakdown,
  payoutPaidOutcome,
  payoutRejectedOutcome,
  payoutsEmpty,
  rejectPayoutSentence,
  summaryCounts,
  withCounts,
} from "@/lib/admin-rider-money/copy";
import { formatDateTime, formatPeriod } from "@/lib/admin-rider-money/dates";
import { formatRupees, isZeroAmount } from "@/lib/admin-rider-money/money";
import { payoutPayOperation } from "@/lib/admin-rider-money/operation-keys";
import type {
  AdminRiderPayout,
  AdminRiderPayoutPage,
  RiderPayoutFilter,
  RiderPayoutSummary,
} from "@/lib/types/rider-money";
import { DecisionPanel } from "./DecisionPanel";
import { GeneratePayoutsPanel } from "./GeneratePayoutsPanel";
import { RiderLink, RiderPhone } from "./RiderLink";
import { useOperationKeys } from "./useOperationKeys";
import styles from "./RiderMoney.module.css";

type DecisionKind = "pay" | "reject";

interface OpenDecision {
  id: string;
  kind: DecisionKind;
}

interface Outcome {
  tone: "success" | "danger";
  text: string;
}

function openerId(id: string, kind: DecisionKind): string {
  return `rider-payout-${id}-${kind}`;
}

/**
 * `/admin/rider-payouts` — the weekly settlement queue for riders' earnings.
 *
 * **Marking a payout paid records a settlement; it does not perform one.**
 * There is no payout provider. An operator transfers out of band and puts
 * the bank / UPI reference here, which is the only link between the row and
 * a real transfer (CLAUDE.md "Trust & money loops"). The sentence before
 * the button says so, and the reference is required — except on a payout
 * whose net is exactly zero, where no transfer exists (`canRecordPayout`).
 *
 * Both decisions are one-way. `pay` carries an `Idempotency-Key` minted
 * once for this payout; `reject` does not (the server's guarded update makes
 * a repeat a 409). Rejecting puts the cash deduction back on the rider's
 * balance but does **not** free the period — the sentence says so.
 *
 * Opens on Pending; **All** (`status=all`, contract S-3) shows every payout
 * newest first. **The chips' counts are the server's `summary`**, sent with
 * every list, never tallied from the rows in hand. A row says who it is about
 * — name, id, phone as a `tel:` link — because a payout is paid to a person.
 */
export function RiderPayoutsClient() {
  const { ready, role } = useAuth();
  const keys = useOperationKeys();

  const [filter, setFilter] = useState<RiderPayoutFilter>(DEFAULT_PAYOUT_FILTER);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminRiderPayoutPage | null>(null);
  // The server's per-status counts, last received (see `RiderDepositsClient`).
  const [summary, setSummary] = useState<RiderPayoutSummary | undefined>(undefined);
  const [unavailable, setUnavailable] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [open, setOpen] = useState<OpenDecision | null>(null);
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [settledIds, setSettledIds] = useState<string[]>([]);
  const outcomeRef = useRef<HTMLDivElement>(null);

  const mockMode = riderMoneyNeedsLiveApi();

  useEffect(() => {
    if (!ready || role !== "admin" || mockMode) return;
    let ignore = false;

    listRiderPayouts({ status: filter, page })
      .then((result) => {
        if (ignore) return;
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
        setData(null);
        if (isForbiddenError(err)) {
          setUnavailable(true);
        } else {
          setLoadError(apiErrorMessage(err, "Couldn’t load rider payouts."));
        }
      });

    return () => {
      ignore = true;
    };
  }, [ready, role, mockMode, filter, page, reloadToken]);

  function changeFilter(next: RiderPayoutFilter) {
    setFilter(next);
    setPage(1);
    setData(null);
    closePanel();
  }

  function reload() {
    setReloadToken((n) => n + 1);
  }

  function retry() {
    setLoadError(null);
    setData(null);
    reload();
  }

  function beginDecision(id: string, kind: DecisionKind) {
    setOpen({ id, kind });
    setReference("");
    setReason("");
    setPanelError(null);
    setOutcome(null);
  }

  function closePanel() {
    setOpen(null);
    setReference("");
    setReason("");
    setPanelError(null);
  }

  function abandonDecision() {
    if (!open) return;
    const { id, kind } = open;
    keys.release(payoutPayOperation(id));
    closePanel();
    requestAnimationFrame(() => document.getElementById(openerId(id, kind))?.focus());
  }

  function announce(next: Outcome) {
    setOutcome(next);
    requestAnimationFrame(() => outcomeRef.current?.focus());
  }

  async function decide(payout: AdminRiderPayout, kind: DecisionKind) {
    if (busy) return;
    setBusy(true);
    setPanelError(null);
    const operation = payoutPayOperation(payout.id);
    try {
      if (kind === "pay") {
        const trimmed = reference.trim();
        const done = await payRiderPayout(payout.id, trimmed || undefined, keys.keyFor(operation));
        keys.release(operation);
        announce({ tone: "success", text: payoutPaidOutcome(done) });
      } else {
        const done = await rejectRiderPayout(payout.id, reason.trim());
        announce({ tone: "success", text: payoutRejectedOutcome(done) });
      }
      closePanel();
      setSettledIds((ids) => [...ids, payout.id]);
      reload();
    } catch (err) {
      if (isStaleRowError(err)) {
        keys.release(operation);
        announce({ tone: "danger", text: failureSentence(err, kind === "pay") });
        closePanel();
        setSettledIds((ids) => [...ids, payout.id]);
        reload();
      } else {
        setPanelError(failureSentence(err, kind === "pay"));
      }
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <AdminPageHeader
      title="Rider payouts"
      subtitle="Weekly settlement of rider earnings. Recording a payout as paid notes a transfer you have already made — it doesn’t send money."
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

      <GeneratePayoutsPanel onGenerated={reload} />

      <div ref={outcomeRef} tabIndex={-1} className={styles.outcome}>
        {outcome ? (
          <Notice tone={outcome.tone} live onDismiss={() => setOutcome(null)}>
            {outcome.text}
          </Notice>
        ) : null}
      </div>

      <Toolbar>
        <SegmentedFilter
          label="Filter payouts by status"
          value={filter}
          onChange={changeFilter}
          options={withCounts(PAYOUT_FILTERS, summaryCounts(summary), filter, data?.total)}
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
        <EmptyState {...payoutsEmpty(filter)} />
      ) : (
        <ul className={styles.list} aria-label={`${PAYOUT_FILTERS.find((f) => f.value === filter)?.label ?? ""} payouts`}>
          {data.items.map((payout) => {
            const deciding = open?.id === payout.id ? open.kind : null;
            const settled = settledIds.includes(payout.id);
            return (
              <li key={payout.id}>
                <Card padding="md" className={styles.row}>
                  <div className={styles.head}>
                    <div className={styles.body}>
                      <span className={styles.who}>
                        <RiderLink riderId={payout.riderId} rider={payout.rider} />
                      </span>
                      <RiderPhone rider={payout.rider} />
                      <p className={styles.meta}>{formatPeriod(payout.periodStart, payout.periodEnd)}</p>
                      <p className={styles.meta}>Generated {formatDateTime(payout.createdAt)}</p>
                    </div>
                    <div className={styles.amountCol}>
                      <span className={styles.amount}>{formatRupees(payout.net)}</span>
                      <StatusPill status={payout.status} />
                    </div>
                  </div>

                  <dl className={styles.breakdown}>
                    {payoutBreakdown(payout).map((line) => (
                      <div key={line.label}>
                        <dt>{line.label}</dt>
                        <dd>{line.value}</dd>
                      </div>
                    ))}
                  </dl>

                  {payout.status === "paid" ? (
                    <div className={styles.decision}>
                      {payout.reference ? <span className={styles.reference}>Ref {payout.reference}</span> : null}
                      {payout.paidAt ? <span className={styles.meta}>Paid {formatDateTime(payout.paidAt)}</span> : null}
                    </div>
                  ) : null}

                  {payout.status === "pending" && settled ? (
                    <p className={styles.meta}>Refreshing the list…</p>
                  ) : payout.status === "pending" ? (
                    deciding === "pay" ? (
                      <DecisionPanel
                        label={`Record the ${formatRupees(payout.net)} payout as paid`}
                        sentence={payPayoutSentence(payout.net)}
                        confirmLabel="Record as paid"
                        busyLabel="Recording…"
                        busy={busy}
                        confirmDisabled={!canRecordPayout(payout.net, reference)}
                        error={panelError}
                        onConfirm={() => decide(payout, "pay")}
                        onCancel={abandonDecision}
                      >
                        <Field
                          label="Bank or UPI transfer reference"
                          optional={isZeroAmount(payout.net)}
                          hint={
                            isZeroAmount(payout.net)
                              ? "There is no transfer to reference on a payout with nothing left to send."
                              : "The only link between this row and the real transfer — the UTR or transaction id from your bank."
                          }
                        >
                          <Input
                            type="text"
                            value={reference}
                            maxLength={REFERENCE_MAX}
                            onChange={(event) => setReference(event.target.value)}
                            autoComplete="off"
                            placeholder="e.g. UTR 4157 8832 9012"
                          />
                        </Field>
                      </DecisionPanel>
                    ) : deciding === "reject" ? (
                      <DecisionPanel
                        label={`Reject the ${formatRupees(payout.net)} payout`}
                        sentence={rejectPayoutSentence(payout.cashDeducted)}
                        confirmLabel="Reject payout"
                        busyLabel="Rejecting…"
                        busy={busy}
                        confirmDisabled={!isUsableReason(reason)}
                        error={panelError}
                        onConfirm={() => decide(payout, "reject")}
                        onCancel={abandonDecision}
                      >
                        <Field
                          label="Why is this being rejected?"
                          hint="The rider sees this word for word."
                        >
                          <TextArea
                            rows={2}
                            maxLength={REASON_MAX}
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="e.g. Bank details on file don’t match the account name."
                          />
                        </Field>
                      </DecisionPanel>
                    ) : (
                      <div className={styles.actions}>
                        <Button id={openerId(payout.id, "pay")} size="sm" onClick={() => beginDecision(payout.id, "pay")}>
                          Record as paid…
                        </Button>
                        <Button
                          id={openerId(payout.id, "reject")}
                          size="sm"
                          variant="secondary"
                          onClick={() => beginDecision(payout.id, "reject")}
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
