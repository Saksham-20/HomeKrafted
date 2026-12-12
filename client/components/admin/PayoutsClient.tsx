"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/feedback/EmptyState";
import { Field, Input, TextArea } from "@/components/portal/Field";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { Pager } from "@/components/portal/Pager";
import { SegmentedFilter } from "@/components/portal/SegmentedFilter";
import { Toolbar } from "@/components/portal/Toolbar";
import { useDebouncedSearch } from "@/components/portal/useDebouncedSearch";
import { SearchField } from "@/components/ui/SearchField";
import { StatCard } from "./StatCard";
import { AdminPageHeader } from "./AdminPageHeader";
import { StatusPill } from "./StatusPill";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  apiErrorMessage,
  getAdminPayouts,
  getPlatformSettings,
  markPayoutPaid,
  rejectPayout,
  type AdminPayout,
  type AdminPayoutQueue,
} from "@/lib/api";
import { ApiError } from "@/lib/api/http";
import { formatCurrency, formatDate } from "@/lib/format";
import type { PayoutStatus } from "@/lib/types";
import styles from "./PayoutsClient.module.css";

type Filter = "all" | PayoutStatus;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "all", label: "All" },
  { value: "paid", label: "Paid" },
  { value: "rejected", label: "Declined" },
];

/**
 * `/admin/payouts` (M15) — the queue that makes HomeKrafter earnings
 * payable.
 *
 * A HomeKrafter could request a payout from M8.3b onward and nothing on
 * the platform could act on it: no endpoint, no screen, no transition out
 * of `pending`. Money went into the marketplace and had no way out.
 *
 * **Marking paid records a settlement, it doesn't perform one.** There is
 * no payout-provider integration — an admin transfers out of band and
 * puts the bank reference here, which is the only link between this row
 * and a real transfer. The form says so rather than implying the button
 * moves money.
 *
 * Opens on "Pending" (2026-09-04): it is the only filter with work in
 * it, and the reason to open the screen.
 */
export function PayoutsClient() {
  const { ready, role } = useAuth();
  const [queue, setQueue] = useState<AdminPayoutQueue | undefined>(undefined);
  const [filter, setFilter] = useState<Filter>("pending");
  const [openId, setOpenId] = useState<string | null>(null);
  const [mode, setMode] = useState<"pay" | "reject">("pay");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  // Bumped after a decision. The queue totals are the server's answer over
  // every payout, so they cannot be re-derived from the rows in hand —
  // and re-deriving them by arithmetic is the "increment a denormalised
  // aggregate" pattern this codebase rejects everywhere else.
  const [reloadToken, setReloadToken] = useState(0);
  // Whether payouts deduct commission (M37) — decides which warning heads
  // the queue. `undefined` until the settings load; the gross warning only
  // renders on a definite `false`, so a failed read shows neither claim.
  const [commissionEnabled, setCommissionEnabled] = useState<boolean | undefined>(undefined);
  const { query, setQuery, debouncedQuery } = useDebouncedSearch(() => setPage(1));

  useEffect(() => {
    if (!ready || role !== "admin") return;
    let cancelled = false;
    getPlatformSettings()
      .then((settings) => {
        if (!cancelled && settings) setCommissionEnabled(settings.commissionEnabled);
      })
      .catch(() => {
        // Only feeds the optional gross/net warning banner above the
        // queue — the rest of the screen doesn't depend on it, so a
        // failure here silently leaves the warning unshown rather than
        // producing an unhandled rejection.
      });
    return () => {
      cancelled = true;
    };
  }, [ready, role]);

  useEffect(() => {
    if (!ready || role !== "admin") return;
    let cancelled = false;
    getAdminPayouts(filter === "all" ? undefined : filter, page, debouncedQuery)
      .then((data) => {
        if (!cancelled) {
          setQueue(data);
          setError(null);
        }
      })
      .catch((caught) => {
        if (!cancelled) setError(apiErrorMessage(caught, "Couldn’t load payouts. Try again."));
      });
    return () => {
      cancelled = true;
    };
  }, [ready, role, filter, page, debouncedQuery, reloadToken]);

  function closeForm() {
    setOpenId(null);
    setReference("");
    setNote("");
    setError(null);
  }

  function applyUpdate(updated: AdminPayout) {
    // Patch the row so the decision shows immediately, then re-read for
    // the authoritative totals. Recomputing them here by subtracting the
    // amount would drift the moment two admins work the queue at once.
    setQueue((current) =>
      current
        ? { ...current, items: current.items.map((row) => (row.id === updated.id ? updated : row)) }
        : current,
    );
    setReloadToken((n) => n + 1);
  }

  async function submit(payout: AdminPayout) {
    setBusy(true);
    setError(null);
    try {
      const updated =
        mode === "pay"
          ? await markPayoutPaid(payout.id, reference.trim() || undefined, note.trim() || undefined)
          : await rejectPayout(payout.id, note.trim());
      applyUpdate(updated);
      closeForm();
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Couldn't record that. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!ready || !queue) {
    return (
      <div>
        <AdminPageHeader title="Payouts" />
        {error ? <Notice tone="danger">{error}</Notice> : <LoadingRows rows={4} />}
      </div>
    );
  }

  // Filtered by the server now — this is the page it sent back.
  const visible = queue.items;
  const lastPage = queue.pageSize > 0 ? Math.max(1, Math.ceil(queue.total / queue.pageSize)) : 1;

  return (
    <div>
      <AdminPageHeader
        title="Payouts"
        subtitle="HomeKrafter earnings requests. Marking one paid records a transfer you've already made — it doesn't send money."
      />

      {/*
        Which warning heads the queue depends on the M37 commission
        switch. Off (the shipped default): every figure is gross, and an
        admin transferring "the payout amount" hands over the platform's
        cut too — said here rather than only in LAUNCH-READINESS.md §3b,
        because that file is read once and this decision is made every
        time somebody settles a row. On: new rows arrive net with their
        split shown, and the thing worth saying is that old rows don't.
      */}
      {commissionEnabled === false && (
        <Notice tone="warning" title="These amounts are gross.">
          Commission is configured but switched off (Settings), so nothing is deducted and each
          figure is the full order value owed to the HomeKrafter. If a cut is meant to be taken,
          take it before transferring — see <code>docs/LAUNCH-READINESS.md</code> §3b.
        </Notice>
      )}
      {commissionEnabled === true && (
        <Notice tone="info" title="Commission is on.">
          New requests arrive net, with the split on the row. Rows without a split predate the
          engine — their amount is gross, and nothing recalculates a request already made.
        </Notice>
      )}

      <div className={styles.statGrid}>
        <StatCard
          label="Awaiting settlement"
          value={formatCurrency(queue.summary.pendingTotal)}
          hint={`${queue.summary.pendingCount} request${queue.summary.pendingCount === 1 ? "" : "s"}`}
          warn={queue.summary.pendingCount > 0}
        />
        <StatCard label="Settled to date" value={formatCurrency(queue.summary.paidTotal)} />
        <StatCard label="On this page" value={String(queue.items.length)} />
      </div>

      <Toolbar
        search={
          <SearchField
            placeholder="Search HomeKrafter, shop, email or reference…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search payouts"
          />
        }
      >
        <SegmentedFilter
          label="Filter by status"
          value={filter}
          onChange={(next) => {
            setFilter(next);
            setPage(1);
          }}
          options={FILTERS.map((f) =>
            f.value === "pending" ? { ...f, count: queue.summary.pendingCount } : f,
          )}
        />
      </Toolbar>

      {error && openId === null && <Notice tone="danger">{error}</Notice>}

      {visible.length === 0 ? (
        <EmptyState
          title={
            debouncedQuery
              ? "No payouts match that search."
              : filter === "pending"
                ? "Nothing waiting."
                : "No payouts here."
          }
          body={
            debouncedQuery
              ? "Search reads the HomeKrafter's name, shop, email and phone, and the bank reference. Try another status, or clear the search."
              : filter === "pending"
                ? "Every request has been settled or declined. A HomeKrafter's next request lands here the moment they make it."
                : "Try another status."
          }
        />
      ) : (
        <div className={styles.list}>
          {visible.map((payout) => (
            <Card key={payout.id} padding="md" className={styles.row}>
              <div className={styles.head}>
                <div className={styles.body}>
                  <span className={styles.name}>{payout.vendorName}</span>
                  <span className={styles.meta}>
                    {payout.sellerName} · {payout.periodStart} → {payout.periodEnd}
                    {payout.sellerEmail ? ` · ${payout.sellerEmail}` : ""}
                  </span>
                </div>
                <div className={styles.amountCol}>
                  <span className={styles.amount}>{formatCurrency(payout.amount)}</span>
                  {/* Only when a deduction actually happened — pre-M37 and
                      disabled-era rows get no invented split. */}
                  {payout.grossAmount !== undefined &&
                  payout.commissionAmount !== undefined &&
                  payout.commissionAmount > 0 ? (
                    <span className={styles.meta}>
                      {formatCurrency(payout.grossAmount)} − {formatCurrency(payout.commissionAmount)}{" "}
                      ({payout.commissionPct}%)
                      {payout.gstAmount !== undefined && payout.gstAmount > 0 ? (
                        <> − {formatCurrency(payout.gstAmount)} GST</>
                      ) : null}
                    </span>
                  ) : null}
                  <StatusPill status={payout.status} />
                </div>
              </div>

              {payout.status === "pending" ? (
                openId === payout.id ? (
                  <div className={styles.form}>
                    {mode === "pay" ? (
                      <Field
                        label="Bank / UPI reference"
                        hint="The only link between this row and the real transfer. Leave blank only if it isn't back yet."
                      >
                        <Input
                          type="text"
                          value={reference}
                          maxLength={120}
                          onChange={(event) => setReference(event.target.value)}
                          placeholder="UTR or transaction id"
                          autoFocus
                        />
                      </Field>
                    ) : null}

                    <Field
                      label={mode === "pay" ? "Note" : "Why is this declined?"}
                      optional={mode === "pay"}
                      hint={
                        mode === "reject"
                          ? "The HomeKrafter sees this word for word. Say what they need to fix."
                          : undefined
                      }
                    >
                      <TextArea
                        value={note}
                        rows={2}
                        maxLength={500}
                        autoFocus={mode === "reject"}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder={
                          mode === "pay"
                            ? "NEFT sent 12:40"
                            : "Bank details don't match the registered name — please update and re-request."
                        }
                      />
                    </Field>

                    {error ? (
                      <p className={styles.error} role="alert">
                        {error}
                      </p>
                    ) : null}

                    <div className={styles.actions}>
                      <Button
                        size="sm"
                        onClick={() => submit(payout)}
                        disabled={busy || (mode === "reject" && note.trim().length < 5)}
                      >
                        {busy
                          ? "Saving…"
                          : mode === "pay"
                            ? "Record as paid"
                            : "Decline request"}
                      </Button>
                      <Button variant="secondary" size="sm" onClick={closeForm} disabled={busy}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className={styles.actions}>
                    <Button
                      size="sm"
                      onClick={() => {
                        setMode("pay");
                        setOpenId(payout.id);
                      }}
                    >
                      Mark paid
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setMode("reject");
                        setOpenId(payout.id);
                      }}
                    >
                      Decline
                    </Button>
                  </div>
                )
              ) : (
                <div className={styles.decision}>
                  {payout.reference ? (
                    <span className={styles.reference}>Ref {payout.reference}</span>
                  ) : null}
                  {payout.note ? <span className={styles.note}>{payout.note}</span> : null}
                  {payout.decidedByName && payout.decidedAt ? (
                    <span className={styles.decidedBy}>
                      {payout.decidedByName} · {formatDate(payout.decidedAt)}
                    </span>
                  ) : null}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Pager page={page} lastPage={lastPage} onChange={setPage} />
    </div>
  );
}
