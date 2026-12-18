"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { cancelOrder, requestReturn } from "@/lib/api";
import {
  RETURN_WINDOW_DAYS,
  FRESH_FOOD_QUALITY_WINDOW_HOURS,
  canCancel,
  canRequestReturn,
  canReportQualityIssue,
} from "@/lib/orders/resolution";
import { ApiError } from "@/lib/api/http";
import { formatDate } from "@/lib/format";
import type { CopyKind } from "@/lib/kitchen-copy";
import type { Order } from "@/lib/types";
import styles from "./OrderResolutionPanel.module.css";

export interface OrderResolutionPanelProps {
  order: Order;
  kind?: CopyKind;
  /** Called with the updated order so the detail screen can re-render around it. */
  onUpdated: (order: Order) => void;
}

/** Cancellation closes once the HomeKrafter starts packing — matches `OrdersService.CANCELLABLE`. */

/** What an already-resolved order says about its money. */
function resolvedBody(order: Order): string {
  if (order.status === "cancelled" && order.refundStatus === "refunded") {
    return "This order was cancelled and the amount is back in your wallet.";
  }
  // Cancelled with no refund is usually an order that was never paid for (a
  // paid cancellation is written `refunded`), and the fallback at the bottom
  // — "being processed" — would promise money nobody took. But an operator
  // can also cancel by hand, so this says only what is true either way.
  if (order.status === "cancelled" && order.refundStatus === "none") {
    return "This order was cancelled. If anything was charged for it, you'll see it returned to your wallet.";
  }
  if (order.refundStatus === "refunded") return "The amount is back in your wallet.";
  if (order.refundStatus === "requested") {
    return "We've got your request and someone is looking at it. We'll be in touch.";
  }
  return "This refund is being processed.";
}

/**
 * "Something's wrong with this order" — the buyer's side of cancellation
 * and returns (M15).
 *
 * `RefundStatus.requested` had been in the schema since M8 with no path
 * in the product that could reach it: a buyer whose order went wrong
 * could only open a support ticket which, until the same milestone, no
 * admin surface could read.
 *
 * Which control shows is decided by the order's own state, and the same
 * rules are enforced server-side — this only decides what to *offer*, and
 * the server has the final word (its refusal messages are shown verbatim).
 */
export function OrderResolutionPanel({ order, kind, onUpdated }: OrderResolutionPanelProps) {
  const [mode, setMode] = useState<"idle" | "cancel" | "return">("idle");
  const who = kind === "food" ? "kitchen" : kind === "craft" ? "maker" : "HomeKrafter";
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cancellable = canCancel(order);

  // "Is the return window still open" depends on the current time, which
  // makes it unsafe to compute during render — the house rule from M12's
  // React #418 (see CLAUDE.md: anything keyed on `new Date()` is
  // client-only, derived after mount behind a stable placeholder).
  // Starts closed so the control can only ever appear, never vanish.
  const [withinReturnWindow, setWithinReturnWindow] = useState(false);
  const [withinQualityWindow, setWithinQualityWindow] = useState(false);
  useEffect(() => {
    // The window itself is `lib/orders/resolution.ts` — shared, pure, and
    // it takes `now`. It lived inline here until 2026-09-06, which was
    // fine while one screen asked; the native order screen asks the same
    // question, and two copies of a rule about money drift silently.
    if (!canRequestReturn(order, new Date())) return;
    // Deferred a tick rather than set straight from the effect body —
    // same pattern as `CartContext`/`WishlistContext`'s hydration effects
    // (`react-hooks/set-state-in-effect`).
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        setWithinReturnWindow(true);
        if (canReportQualityIssue(order, new Date())) {
          setWithinQualityWindow(true);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [order]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const updated =
        mode === "cancel"
          ? await cancelOrder(order.id, reason.trim() || undefined)
          : await requestReturn(order.id, reason.trim());
      onUpdated(updated);
      setMode("idle");
      setReason("");
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Couldn't send that. Try again in a moment.",
      );
    } finally {
      setBusy(false);
    }
  }

  // Already resolved, or being looked at — state, not an action.
  if (order.refundStatus !== "none" || order.status === "cancelled") {
    return (
      <Card className={styles.statusCard}>
        <span className={styles.cardTitle}>
          {order.status === "cancelled"
            ? "Cancelled"
            : order.refundStatus === "refunded"
              ? "Refunded"
              : "Return requested"}
        </span>
        <p className={styles.statusBody}>{resolvedBody(order)}</p>
        {order.refundReason ? (
          <p className={styles.reasonEcho}>
            <span className={styles.reasonLabel}>You told us:</span> {order.refundReason}
          </p>
        ) : null}
        {order.refundRequestedAt ? (
          <p className={styles.reasonMeta}>Requested {formatDate(order.refundRequestedAt)}</p>
        ) : null}
      </Card>
    );
  }

  if (!cancellable && !withinReturnWindow) {
    // Nothing to offer: too late to cancel, past the return window, or a
    // status where neither applies. Don't render an empty card.
    return null;
  }

  return (
    <Card className={styles.card}>
      <span className={styles.cardTitle}>Something wrong?</span>

      {mode === "idle" ? (
        <>
          <p className={styles.body}>
            {cancellable
              ? kind === "food"
                ? "You can still cancel this — the kitchen hasn’t packed it yet."
                : kind === "craft"
                  ? "You can still cancel this — the maker hasn’t packed it yet."
                  : "You can still cancel this — nothing has been packed yet."
              : withinQualityWindow && kind !== "craft"
                ? `Delivered items can be returned within ${RETURN_WINDOW_DAYS} days. Fresh food quality issues can be reported under our ${FRESH_FOOD_QUALITY_WINDOW_HOURS}-hour guarantee.`
                : `Delivered orders can be returned within ${RETURN_WINDOW_DAYS} days.`}
          </p>
          <div className={styles.actions}>
            {cancellable ? (
              <Button variant="secondary" size="sm" onClick={() => setMode("cancel")}>
                Cancel this order
              </Button>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => setMode("return")}>
                {withinQualityWindow && kind !== "craft"
                  ? "Report issue / request refund"
                  : "Request a return"}
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <Textarea
            label={mode === "cancel" ? "Why? (optional)" : "What went wrong?"}
            value={reason}
            rows={3}
            maxLength={mode === "cancel" ? 500 : 1000}
            onChange={(event) => setReason(event.target.value)}
            placeholder={
              mode === "cancel"
                ? "Changed my mind"
                : "Tell us what happened — the more specific, the faster we can sort it."
            }
            hint={
              mode === "return"
                ? `At least a sentence. This goes to a person, and to the ${who}.`
                : undefined
            }
          />

          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}

          <div className={styles.actions}>
            <Button
              size="sm"
              onClick={submit}
              disabled={busy || (mode === "return" && reason.trim().length < 10)}
            >
              {busy
                ? "Sending…"
                : mode === "cancel"
                  ? "Cancel the order"
                  : "Send return request"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setMode("idle");
                setError(null);
              }}
              disabled={busy}
            >
              Never mind
            </Button>
          </div>

          {mode === "cancel" ? (
            <p className={styles.note}>
              {order.status === "pending-payment"
                ? // Nothing was captured for an unpaid order, so there is
                  // nothing to give back — and saying "anything you paid goes
                  // to your wallet" invites the question of what was paid.
                  "This order hasn't been paid for, so nothing was charged and there is nothing to refund."
                : "Anything you paid goes straight back to your Homekrafted wallet."}
            </p>
          ) : (
            <p className={styles.note}>
              A return request doesn&apos;t refund you automatically — someone reads it first.
            </p>
          )}
        </>
      )}
    </Card>
  );
}
