"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/portal/Field";
import { FormSection } from "@/components/portal/FormSection";
import { setSellerBreak } from "@/lib/api";
import { apiErrorMessage } from "@/lib/api/errors";
import { formatDate } from "@/lib/format";
import type { Vendor } from "@/lib/types";
import styles from "./SellerStorefrontClient.module.css";

/**
 * "Taking a break" (2026-12-13) — Etsy's vacation mode. While it runs,
 * nobody can add this shop's things to a basket or order them; listings stay
 * up and say when it is back (`server/src/common/shop-break.ts`). Orders
 * already placed are still theirs to send.
 */
export function ShopBreakSection({ vendor, onChange }: { vendor: Vendor; onChange: (vendor: Vendor) => void }) {
  const [backOn, setBackOn] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const live = vendor.backOn;

  async function save(day?: string) {
    setSaving(true);
    setError(undefined);
    try {
      const updated = await setSellerBreak(vendor.id, day);
      if (updated) onChange(updated);
      setBackOn("");
    } catch (err) {
      setError(apiErrorMessage(err, "We couldn't save that. Try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <FormSection
      id="shop-break"
      title="Take a break"
      status={live ? { label: `On a break · back ${formatDate(live, { day: "numeric", month: "short" })}`, tone: "done" } : undefined}
      description="Away, unwell or fully booked? Pause new orders until the day you are back. Your listings stay up and tell shoppers when to come back."
      footer={
        <>
          <Button variant="primary" size="sm" onClick={() => void save(backOn)} disabled={saving || !backOn}>
            {saving ? "Saving…" : live ? "Change the date" : "Start the break"}
          </Button>
          {live && (
            <Button variant="secondary" size="sm" onClick={() => void save()} disabled={saving}>
              I&apos;m back — open my shop
            </Button>
          )}
          <span className={error ? styles.saveError : styles.savedNote} role="status" aria-live="polite">
            {error ?? ""}
          </span>
        </>
      }
    >
      <Field label="Back on" hint="Shoppers can order again from this day. Up to 90 days away. Orders you already have are not affected.">
        <Input type="date" value={backOn} onChange={(event) => setBackOn(event.target.value)} />
      </Field>
      {live && (
        <p className={styles.discountLive} role="status">
          {`Paused now. Shoppers see "Back on ${formatDate(live, { day: "numeric", month: "long" })}".`}
        </p>
      )}
    </FormSection>
  );
}
