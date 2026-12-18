"use client";

import { useAuth } from "@/lib/auth/AuthContext";
import { makerCopy } from "@/lib/sell/kind-copy";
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

function useMakerUpdates() {
  const { seller } = useAuth();
  const copy = makerCopy(seller?.specialties);
  return SELLER_WHATS_NEW.map((entry) => {
    if (entry.id === "2026-12-18-your-portal-fits-you") {
      return {
        ...entry,
        summary: copy.food && copy.gifts
          ? "Your portal covers both homemade food and handcrafted gifts."
          : copy.food ? "Your portal includes tools for your homemade food." : copy.gifts
            ? "Your portal shows the tools you need to list gifts and manage shipping."
            : "Your portal follows what you make.",
        steps: [
          copy.food ? "Open Snacks menu or Meal plans from the portal. Change your specialties in About you."
            : "Change what you make in About you.",
          ...entry.steps.slice(1),
        ],
      };
    }
    if (entry.id === "2026-12-13-personal-touch-and-breaks") {
      if (copy.food && !copy.gifts) {
        return { ...entry, title: "Take a kitchen break", summary: "Pause food orders until the day you return.", steps: [entry.steps[1]] };
      }
      return {
        ...entry,
        title: "Gift personalisation and shop breaks",
        summary: "Offer personalised gifts and pause your shop until the day you return.",
        steps: [
          "On a gift listing, tick “Can the buyer ask for a personal touch?” and enter a question. Their answer appears on the order.",
          entry.steps[1],
          "If a buyer requests gift wrap, the wrapping fee goes to you.",
        ],
      };
    }
    return entry;
  });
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
  const unseen = unseenWhatsNew(useMakerUpdates(), seen || null);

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
  const updates = useMakerUpdates();

  return (
    <div className={styles.list}>
      {updates.map((entry) => (
        <div key={entry.id} className={styles.card}>
          <Entry entry={entry} />
        </div>
      ))}
    </div>
  );
}
