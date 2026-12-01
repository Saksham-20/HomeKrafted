"use client";

import { useId, useState, type FormEvent } from "react";
import clsx from "clsx";
import { Check } from "lucide-react";
import { submitInterest, type InterestTopic } from "@/lib/api";
import { apiErrorMessage } from "@/lib/api/errors";
import styles from "./NotifyForm.module.css";

export interface NotifyFormProps {
  topic: Exclude<InterestTopic, "franchise">;
  /** The button's words — "Notify me", "Join the waitlist". */
  cta?: string;
  /** `dark` sits on a pine panel and takes the gold focus ring. */
  tone?: "light" | "dark";
  className?: string;
}

/**
 * One field, one button: an email or a phone number, whichever the person
 * has to hand (2026-11-29). An `@` makes it an email; anything else is read
 * as a phone and the server checks its shape.
 *
 * "You're on the list" appears only after the server has accepted it — a
 * refusal shows its own sentence and keeps what was typed (the
 * `silent-failure` rule). Asking twice is fine: the server answers with the
 * first row.
 */
export function NotifyForm({ topic, cta = "Notify me", tone = "light", className }: NotifyFormProps) {
  const id = useId();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const contact = value.trim();
    if (!contact) {
      setError("Enter an email address or a phone number.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await submitInterest(contact.includes("@") ? { topic, email: contact } : { topic, phone: contact });
      setDone(true);
    } catch (err) {
      setError(apiErrorMessage(err, "That didn’t go through. Check it and try again."));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p className={clsx(styles.done, tone === "dark" && styles.dark, className)} role="status">
        <Check size={16} strokeWidth={2.4} aria-hidden="true" />
        You&rsquo;re on the list — we&rsquo;ll tell you the day it opens.
      </p>
    );
  }

  return (
    <form className={clsx(styles.form, tone === "dark" && styles.dark, className)} onSubmit={submit} noValidate>
      <label htmlFor={`${id}-contact`} className="hk-sr-only">
        Email or phone number
      </label>
      <input
        id={`${id}-contact`}
        className={styles.input}
        type="text"
        inputMode="email"
        autoComplete="email"
        placeholder="Email or phone number"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        maxLength={200}
      />
      <button type="submit" className={styles.button} disabled={busy}>
        {busy ? "Adding…" : cta}
      </button>
      {error && (
        <p id={`${id}-error`} className={styles.error} role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
