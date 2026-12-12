"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { formatDate } from "@/lib/format";
import { SELLER_WHATS_NEW, unseenWhatsNew, type WhatsNewEntry } from "@/lib/seller-whats-new";
import styles from "./WhatsNew.module.css";

/**
 * The newest entry a maker dismissed. Per device on purpose: no migration
 * for a reminder, and seeing a walkthrough twice on a second phone costs
 * one tap. shortcut: per-device, move to the server if makers complain of repeats.
 */
const SEEN_KEY = "hk_seller_whats_new_seen";

const NEWEST_ID = SELLER_WHATS_NEW[0]?.id ?? "";
const listeners = new Set<() => void>();
// Dismissed for this page view even when storage refuses the write.
let seenThisView: string | null = null;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** `""` is "never dismissed" — a first visit. */
function readSeen(): string {
  if (seenThisView !== null) return seenThisView;
  try {
    return window.localStorage.getItem(SEEN_KEY) ?? "";
  } catch {
    return "";
  }
}

function markAllSeen() {
  seenThisView = NEWEST_ID;
  try {
    window.localStorage.setItem(SEEN_KEY, NEWEST_ID);
  } catch {
    // Private mode: dismissed for this visit only.
  }
  listeners.forEach((listener) => listener());
}

function Entry({ entry }: { entry: WhatsNewEntry }) {
  return (
    <article className={styles.entry}>
      <p className={styles.date}>{formatDate(entry.date, { day: "numeric", month: "short", year: "numeric" })}</p>
      <h3 className={styles.title}>{entry.title}</h3>
      <p className={styles.summary}>{entry.summary}</p>
      <ol className={styles.steps}>
        {entry.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      {entry.link ? (
        <Link className={styles.cta} href={entry.link.href}>
          {entry.link.label} →
        </Link>
      ) : null}
    </article>
  );
}

/** `/seller` — what changed since this maker last pressed "Got it". Renders nothing once they're caught up. */
export function WhatsNewCard() {
  // The server (and first client render) reads as caught up, so nothing
  // flashes; the stored answer takes over after hydration.
  const seen = useSyncExternalStore(subscribe, readSeen, () => NEWEST_ID);
  const unseen = unseenWhatsNew(SELLER_WHATS_NEW, seen || null);

  if (unseen.length === 0) return null;

  return (
    <section className={styles.card} aria-labelledby="whats-new-heading">
      <div className={styles.head}>
        <h2 id="whats-new-heading" className={styles.heading}>
          New in your portal
        </h2>
        <Link className={styles.all} href="/seller/whats-new">
          All updates
        </Link>
      </div>
      {unseen.map((entry) => (
        <Entry key={entry.id} entry={entry} />
      ))}
      <div className={styles.foot}>
        <Button
          variant="secondary"
          size="sm"
          onClick={markAllSeen}
        >
          Got it
        </Button>
      </div>
    </section>
  );
}

/** `/seller/whats-new` — every update, newest first. Opening it counts as having seen them. */
export function WhatsNewList() {
  useEffect(markAllSeen, []);

  return (
    <div className={styles.list}>
      {SELLER_WHATS_NEW.map((entry) => (
        <div key={entry.id} className={styles.card}>
          <Entry entry={entry} />
        </div>
      ))}
    </div>
  );
}
