"use client";

import { useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { submitInterest } from "@/lib/api";
import { apiErrorMessage } from "@/lib/api/errors";
import styles from "./FranchiseForm.module.css";

const EMPTY = { name: "", phone: "", email: "", city: "", message: "" };

/**
 * The franchise enquiry (2026-11-29) — `POST /interest-signups` with
 * topic `franchise`, read on `/admin/waitlist`. Name, phone and city are
 * required here because a franchise conversation is a call; email is
 * optional. The thank-you appears only after the server accepts it.
 */
export function FranchiseForm() {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set(key: keyof typeof EMPTY, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const missing = [
      !form.name.trim() && "your name",
      !form.phone.trim() && "a phone number",
      !form.city.trim() && "your city",
    ].filter(Boolean);
    if (missing.length > 0) {
      setError(`Add ${missing.join(", ")} so we can call you.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await submitInterest({
        topic: "franchise",
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        city: form.city.trim(),
        message: form.message.trim() || undefined,
      });
      setDone(true);
    } catch (err) {
      setError(apiErrorMessage(err, "That didn’t go through. Check the details and try again."));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className={styles.done} role="status">
        <Check size={20} strokeWidth={2.4} aria-hidden="true" />
        <div>
          <p className={styles.doneTitle}>Thanks, {form.name.trim().split(" ")[0]}.</p>
          <p className={styles.doneBody}>
            Our founding team reads every franchise enquiry and will call you on {form.phone.trim()}.
          </p>
        </div>
      </div>
    );
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <label className={styles.field}>
        <span className={styles.label}>Your name</span>
        <input className={styles.input} value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" maxLength={120} />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>Phone</span>
        <input className={styles.input} value={form.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" inputMode="tel" maxLength={20} />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>Email (optional)</span>
        <input className={styles.input} value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" inputMode="email" maxLength={200} />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>City you want to run</span>
        <input className={styles.input} value={form.city} onChange={(e) => set("city", e.target.value)} autoComplete="address-level2" maxLength={80} />
      </label>
      <label className={`${styles.field} ${styles.wide}`}>
        <span className={styles.label}>Tell us about you (optional)</span>
        <textarea
          className={styles.textarea}
          value={form.message}
          onChange={(e) => set("message", e.target.value)}
          rows={4}
          maxLength={1000}
          placeholder="Your background, the neighbourhoods you know, when you'd like to start."
        />
      </label>
      {error && (
        <p className={`${styles.error} ${styles.wide}`} role="alert">
          {error}
        </p>
      )}
      <div className={styles.wide}>
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Sending…" : "Send enquiry"}
        </Button>
      </div>
    </form>
  );
}
