"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, FieldGrid, Input } from "@/components/portal/Field";
import { Notice } from "@/components/portal/Notice";
import { useGigRegistryDownload } from "./useGigRegistryDownload";
import { checkRegistryRange, defaultRegistryRange } from "@/lib/admin-riders/gig-registry";
import styles from "./GigRegistryExport.module.css";

/**
 * The gig-worker registry download (R4): onboard and exit events for a
 * range of days, as a CSV.
 *
 * **The columns are our best reading of the government portal's upload
 * template and have not been checked against it** — the helper text says
 * so, because a file uploaded with a wrong column is a rejected upload at
 * best and a wrong filing at worst. The file goes through the
 * authenticated request path (`useGigRegistryDownload`): a plain link would
 * arrive without the auth header and be refused.
 *
 * The default range — the first of this month to today — needs the clock,
 * so it is set after mount. Computing it during the server render would
 * disagree with the browser about "today" near midnight (React #418).
 */
export function GigRegistryExport() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rangeError, setRangeError] = useState<string | undefined>();
  const { busy, error, savedAs, download } = useGigRegistryDownload();

  useEffect(() => {
    queueMicrotask(() => {
      const range = defaultRegistryRange(new Date());
      setFrom(range.from);
      setTo(range.to);
    });
  }, []);

  function handleDownload() {
    const problem = checkRegistryRange(from, to);
    setRangeError(problem ?? undefined);
    if (problem) return;
    void download(from, to);
  }

  return (
    <Card padding="lg" className={styles.card}>
      <h2 className={styles.title}>Gig-worker registry</h2>
      <p className={styles.lead}>
        One row for each rider approved in the range (onboarding) and each rider who left in it (exit),
        for reporting to the government gig-worker portal.
      </p>
      <FieldGrid>
        <Field label="From">
          <Input
            type="date"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setRangeError(undefined);
            }}
          />
        </Field>
        <Field label="To">
          <Input
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setRangeError(undefined);
            }}
          />
        </Field>
      </FieldGrid>
      {rangeError ? (
        <p className={styles.error} role="alert">
          {rangeError}
        </p>
      ) : null}
      <p className={styles.helper}>
        <strong>Check the columns against the government portal&rsquo;s upload template before you upload
        this file.</strong>{" "}
        They are our best reading of what it asks for and may need adjusting. The file
        holds riders&rsquo; names, dates of birth and phone numbers, so handle it as personal data. Each
        download is recorded in the audit log.
      </p>
      <div className={styles.actions}>
        <Button size="sm" disabled={busy || from === "" || to === ""} onClick={handleDownload}>
          {busy ? "Preparing…" : "Download gig-worker registry (CSV)"}
        </Button>
      </div>
      <div role="status" aria-live="polite">
        {savedAs ? <Notice tone="success">Saved as {savedAs}.</Notice> : null}
      </div>
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </Card>
  );
}
