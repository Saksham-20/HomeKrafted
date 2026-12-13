"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, FieldGrid, Input, Select, TextArea } from "@/components/portal/Field";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { AdminPageHeader } from "./AdminPageHeader";
import { CatalogTabs } from "./CatalogTabs";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  MAX_PLACEMENT_DAYS,
  apiErrorMessage,
  createFeaturedPlacement,
  getAllProductsAdmin,
  getFeaturedPlacements,
  type AdminProductSummary,
  type FeaturedPlacementList,
  type FeaturedPlacementStatus,
} from "@/lib/api";
import { formatCurrency, formatShortDate } from "@/lib/format";
import styles from "./PlacementsClient.module.css";

const STATUS_LABEL: Record<FeaturedPlacementStatus, string> = {
  running: "Running",
  ended: "Ended",
  removed: "Taken off early",
};

/**
 * Paid featured placements (2026-12-13). Two halves: record a sale (which
 * features the listing until the period ends) and the record of every sale.
 * The listing joins the Featured list unranked, after every ranked one;
 * moving it up is done there.
 */
export function PlacementsClient() {
  const { ready, role } = useAuth();
  const isAdmin = ready && role === "admin";

  const [list, setList] = useState<FeaturedPlacementList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AdminProductSummary[]>([]);
  const [productId, setProductId] = useState("");
  const [days, setDays] = useState("7");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedName, setSavedName] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let ignore = false;
    getFeaturedPlacements()
      .then((next) => !ignore && setList(next))
      .catch((error: unknown) => !ignore && setLoadError(apiErrorMessage(error, "We couldn’t load the placements.")));
    return () => {
      ignore = true;
    };
  }, [isAdmin, reloadToken]);

  useEffect(() => {
    if (!isAdmin) return;
    let ignore = false;
    const timer = window.setTimeout(() => {
      getAllProductsAdmin({ status: "active", q: query.trim() || undefined, pageSize: 20 })
        .then((page) => !ignore && setResults(page.items))
        .catch(() => !ignore && setResults([]));
    }, 300);
    return () => {
      ignore = true;
      window.clearTimeout(timer);
    };
  }, [isAdmin, query]);

  const daysNumber = Number(days);
  const amountNumber = Number(amount);
  const daysValid = Number.isInteger(daysNumber) && daysNumber >= 1 && daysNumber <= MAX_PLACEMENT_DAYS;
  const amountValid = amount.trim() !== "" && Number.isFinite(amountNumber) && amountNumber >= 0;
  const canSave = Boolean(productId) && daysValid && amountValid && !saving;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setSaveError(null);
    setSavedName(null);
    try {
      const placement = await createFeaturedPlacement({
        productId,
        days: daysNumber,
        amount: Math.round(amountNumber * 100) / 100,
        reference: reference.trim() || undefined,
        note: note.trim() || undefined,
      });
      setSavedName(placement.productName);
      setProductId("");
      setAmount("");
      setReference("");
      setNote("");
      setReloadToken((n) => n + 1);
    } catch (error) {
      setSaveError(apiErrorMessage(error, "That didn’t save. Try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <AdminPageHeader
        title="Paid placements"
        subtitle="When a HomeKrafter pays to be featured, record it here. Their listing is featured until the paid days run out, then it drops back on its own. HomeKrafters don’t see this page or the price."
      />
      <CatalogTabs active="placements" />

      <Card padding="md" className={styles.panel}>
        <h2 className={styles.title}>Record a sale</h2>
        <form onSubmit={submit} className={styles.form}>
          <FieldGrid columns={2}>
            <Field label="Find the listing" hint="Only live listings can be sold a placement.">
              <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name of the listing" />
            </Field>
            <Field label="Listing">
              <Select value={productId} onChange={(e) => setProductId(e.target.value)} required>
                <option value="">Choose a listing</option>
                {results.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name} · {product.vendorName}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Days featured"
              hint={`Starts now. At most ${MAX_PLACEMENT_DAYS} days.`}
              error={days !== "" && !daysValid ? `Enter whole days from 1 to ${MAX_PLACEMENT_DAYS}.` : undefined}
            >
              <Input type="number" inputMode="numeric" min={1} max={MAX_PLACEMENT_DAYS} step={1} value={days} onChange={(e) => setDays(e.target.value)} required />
            </Field>
            <Field
              label="Amount received (₹)"
              hint="GST included. Enter 0 for a free trial."
              error={amount !== "" && !amountValid ? "Enter an amount of 0 or more." : undefined}
            >
              <Input type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </Field>
            <Field label="Payment reference" optional hint="UPI, bank or invoice reference.">
              <Input value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} />
            </Field>
            <Field label="Note" optional>
              <TextArea value={note} maxLength={500} rows={2} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </FieldGrid>
          {saveError ? <Notice tone="danger">{saveError}</Notice> : null}
          {savedName ? (
            <Notice tone="success" live>
              Saved. {savedName} is featured now. To move it up, use the Featured tab.
            </Notice>
          ) : null}
          <div>
            <Button type="submit" disabled={!canSave}>
              {saving ? "Saving…" : "Record and feature"}
            </Button>
          </div>
        </form>
      </Card>

      <Card padding="md" className={styles.panel}>
        <div className={styles.head}>
          <h2 className={styles.title}>Sales</h2>
          {list ? <span className={styles.total}>Total {formatCurrency(list.totalAmount)}</span> : null}
        </div>
        {loadError ? (
          <Notice
            tone="danger"
            actions={
              <Button size="sm" variant="secondary" onClick={() => { setLoadError(null); setReloadToken((n) => n + 1); }}>
                Try again
              </Button>
            }
          >
            {loadError}
          </Notice>
        ) : !list ? (
          <LoadingRows rows={3} />
        ) : list.items.length === 0 ? (
          <p className={styles.empty}>No placements sold yet.</p>
        ) : (
          <ul className={styles.rows}>
            {list.items.map((item) => (
              <li key={item.id} className={styles.row}>
                <div className={styles.info}>
                  <span className={styles.name}>{item.productName}</span>
                  <span className={styles.meta}>
                    {item.vendorName} · {formatShortDate(item.startsAt)} to {formatShortDate(item.endsAt)}
                    {item.reference ? ` · ${item.reference}` : ""}
                  </span>
                  {item.note ? <span className={styles.meta}>{item.note}</span> : null}
                </div>
                <span className={styles.status} data-status={item.status}>
                  {STATUS_LABEL[item.status]}
                </span>
                <span className={styles.amount}>{formatCurrency(item.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
