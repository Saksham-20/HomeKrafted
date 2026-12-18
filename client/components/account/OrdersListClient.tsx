"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Gift, Package, Shirt, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { getOrderHistory, toOrderEntry, type OrderHistoryEntry, type ReturnToCartResult } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/format";
import { deriveItemsKind, ORDER_STAGE_LABEL_CRAFT, ORDER_STAGE_LABEL_FOOD } from "@/lib/kitchen-copy";
import { needsPayment } from "@/lib/orders/pending-payment";
import type { Order } from "@/lib/types";
import { CompletePaymentDialog } from "./CompletePaymentDialog";
import { AccountBackLink } from "./AccountBackLink";
import styles from "./OrdersListClient.module.css";

type Filter = "all" | "order" | "laundry";

/**
 * Laundry was withdrawn in M19 — the route 404s and the create endpoints
 * return 410 — but the models stayed so that existing bookings still
 * render. So the filter is shown to the people who have one and to nobody
 * else: offering "Laundry" to a buyer who has never used it advertises a
 * module that no longer exists, and hiding it from someone with six
 * bookings loses them a way to find their own history.
 */
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "order", label: "Marketplace" },
];

const LAUNDRY_FILTER: { value: Filter; label: string } = { value: "laundry", label: "Laundry" };

/**
 * Unified order history list (M7a) — fetches `getOrderHistory()`
 * client-side on mount (not server-fetched by the page) so it can pick up
 * anything placed live earlier in this browser session, on top of the
 * always-present seeded history — see `lib/api/history.ts`'s comment.
 * Same hydration-guard "ready" pattern as `CartContext`/`WalletContext`,
 * just page-scoped instead of a global store.
 */
export function OrdersListClient() {
  const [entries, setEntries] = useState<OrderHistoryEntry[]>([]);
  const [ready, setReady] = useState(false);
  /**
   * The read failed, and it is kept apart from "no orders yet" — a
   * screen saying that over somebody's order history is the portal kit's
   * own rule broken. Until 2026-09-06 there was no error state at all
   * and `setReady(true)` lived only in the success callback, so a 5xx or
   * an offline fetch left this page on "Loading your orders…" for ever,
   * with no Try again and an unhandled rejection in the console. (A 401
   * and a 403 PASSWORD_CHANGE_REQUIRED navigate on their own, in
   * `http.ts` — the indefinite hang was every other failure.)
   */
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  /** The order whose payment popup is open. Its own state, not `entries.find`, so the popup outlives a row that leaves the list (a returned order). */
  const [payingOrder, setPayingOrder] = useState<Order | null>(null);
  /** One line of good news after a payment or a return, cleared by the next one. */
  const [flash, setFlash] = useState<string | null>(null);
  /**
   * Where focus goes when the popup closes: the button that opened it, or —
   * once that button is gone — the row's link (paid, confirming, settled
   * elsewhere) or the page heading (returned, so the row itself left).
   */
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const rowLinks = useRef(new Map<string, HTMLElement>());
  const headingRef = useRef<HTMLHeadingElement>(null);
  /**
   * Orders paid from here whose confirmation is still on its way (the webhook
   * lands a beat after the sheet closes). They read `pending-payment` until it
   * does, but money may have moved, so they stop saying "nothing has been
   * charged" and stop offering to pay again.
   */
  const [confirming, setConfirming] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    getOrderHistory()
      .then((history) => {
        if (cancelled) return;
        setEntries(history);
        setLoadFailed(false);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      })
      .finally(() => {
        // Either way. This is what stops the loading line outliving the
        // request that put it there.
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const visible = entries.filter((entry) => filter === "all" || entry.kind === filter);
  const hasLaundry = entries.some((entry) => entry.kind === "laundry");
  const filters = hasLaundry ? [...FILTERS, LAUNDRY_FILTER] : FILTERS;
  // Counted over every entry, not the filtered ones: an unpaid order under
  // "Marketplace" is still waiting when the buyer is looking at "Laundry".
  const awaitingCount = entries.filter(
    (entry) => entry.order && needsPayment(entry.order) && !confirming.includes(entry.id),
  ).length;

  /**
   * An order changed under the popup — paid, re-read after a refusal, or
   * settled elsewhere. Rebuilt with `toOrderEntry`, not merged: the status
   * label, timeline and `cancelled` flag are all derived from `status`, and a
   * row patched by hand would keep saying "Finish paying" over a placed order.
   */
  function applyUpdated(updated: Order) {
    setEntries((current) => current.map((entry) => (entry.id === updated.id ? { ...toOrderEntry(updated), itemsKind: entry.itemsKind } : entry)));
    setPayingOrder((current) => (current && current.id === updated.id ? updated : current));
    // Settled elsewhere (paid in another tab, or cancelled): the row no longer
    // draws "Complete payment", so the button that opened the popup unmounts
    // and focus would fall to `<body>` when the popup closes.
    if (!needsPayment(updated)) restoreFocusRef.current = rowLinks.current.get(updated.id) ?? null;
  }

  function handleAwaitingConfirmation(unconfirmed: Order) {
    setConfirming((current) => (current.includes(unconfirmed.id) ? current : [...current, unconfirmed.id]));
    // The row swaps its button for a "confirming" note, so the button that
    // opened the popup is about to unmount — the same hand-over as a paid one.
    restoreFocusRef.current = rowLinks.current.get(unconfirmed.id) ?? null;
  }

  function handlePaid(paid: Order) {
    const orderKind = deriveItemsKind(paid.items);
    const who =
      orderKind === "food" ? "kitchen" : orderKind === "craft" ? "maker" : "HomeKrafter";
    setFlash(`Payment received — #${paid.orderNumber} is now with the ${who}.`);
    // The button that opened the popup is gone; the row's link is what is left.
    restoreFocusRef.current = rowLinks.current.get(paid.id) ?? null;
  }

  function handleReturned(result: ReturnToCartResult) {
    // Not an order the buyer has any more — the server drops it from `GET
    // /orders` too (`Order.abandonedAt`), so the row must not linger until a
    // reload makes the two agree.
    setEntries((current) => current.filter((entry) => entry.id !== result.orderId));
    setFlash(`#${result.orderNumber} was called off — the items that could come back are in your basket.`);
    // The row is gone and so is the button. The heading is what is left to
    // land on; the popup's own fallback would be the detached button.
    restoreFocusRef.current = headingRef.current;
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.header}>
        <AccountBackLink />
        <h1 className={styles.title} ref={headingRef} tabIndex={-1}>
          Orders
        </h1>
        <p className={styles.subtitle}>
          {hasLaundry
            ? "Marketplace orders and your past laundry bookings, in one place."
            : "Everything you've ordered, in one place."}
        </p>
      </div>

      <div className={styles.filters}>
        {filters.map((f) => (
          <Chip
            key={f.value}
            label={f.label}
            selected={filter === f.value}
            onClick={() => setFilter(f.value)}
          />
        ))}
      </div>

      {flash && (
        <p className={styles.flash} role="status">
          {flash}
        </p>
      )}

      {awaitingCount > 0 && (
        <p className={styles.banner} role="status">
          <span className={styles.bannerTitle}>
            {awaitingCount === 1 ? "1 order is waiting for payment" : `${awaitingCount} orders are waiting for payment`}
          </span>
          <span className={styles.bannerCopy}>
            Nothing has been charged. Finish paying below, or put the items back in your basket.
          </span>
        </p>
      )}

      {!ready ? (
        <p className={styles.loading}>Loading your orders…</p>
      ) : loadFailed ? (
        <Card className={styles.empty}>
          <p className={styles.emptyTitle}>We couldn&rsquo;t load your orders</p>
          {/* Names the right party: we cannot tell from here whether it
              is their network or our box, and telling somebody to check a
              connection that is working is what `docs/ERROR-HANDLING.md`
              bans. */}
          <p className={styles.emptyCopy}>
            That&rsquo;s on us, not your connection. Your orders are safe — try again in a moment.
          </p>
          <button
            type="button"
            className={styles.emptyAction}
            onClick={() => {
              setReady(false);
              setReloadToken((token) => token + 1);
            }}
          >
            Try again
          </button>
        </Card>
      ) : visible.length === 0 ? (
        <Card className={styles.empty}>
          {/*
           * Three parts, per the M26 state contract: what is missing, why,
           * and one way out. It previously pointed at Laundry, withdrawn
           * in M19 — so the first screen a new account saw advertised a
           * module whose route 404s.
           */}
          <p className={styles.emptyTitle}>
            {filter === "all" ? "No orders yet" : "Nothing in this filter"}
          </p>
          <p className={styles.emptyCopy}>
            {filter === "all"
              ? "Anything you order will show up here, with its delivery date and status."
              : "Try “All” to see everything you've ordered."}
          </p>
          {filter === "all" && (
            <div className={styles.emptyActions}>
              <Link href="/gifts" className={styles.emptyAction}>
                Browse gifts
              </Link>
              <Link href="/shop" className={styles.emptyActionSecondary}>
                Browse food
              </Link>
            </div>
          )}
        </Card>
      ) : (
        <div className={styles.list}>
          {visible.map((entry) => {
            // The row is a link, and a button inside a link is invalid HTML
            // (and unreachable by keyboard in several browsers), so the
            // action is a *sibling* of the link inside one wrapper. The
            // wrapper is present on every row so the link is the same DOM
            // node before and after a payment — focus can be handed to it.
            const unpaid = entry.order ? needsPayment(entry.order) : false;
            const settling = unpaid && confirming.includes(entry.id);
            const awaiting = unpaid && !settling;
            return (
              <div key={entry.id} className={styles.item}>
                <Link
                  href={`/account/orders/${entry.id}`}
                  className={styles.rowLink}
                  ref={(node) => {
                    if (node) rowLinks.current.set(entry.id, node);
                    else rowLinks.current.delete(entry.id);
                  }}
                >
                  <Card hoverable className={clsx(styles.row, unpaid && styles.rowAwaiting)}>
                    <span className={clsx(styles.kindIcon, entry.kind === "laundry" && styles.laundryIcon)}>
                      {entry.kind === "laundry" ? (
                        <Shirt size={18} strokeWidth={1.6} />
                      ) : entry.itemsKind === "craft" ? (
                        <Gift size={18} strokeWidth={1.6} aria-hidden="true" />
                      ) : entry.itemsKind === "food" ? (
                        <UtensilsCrossed size={18} strokeWidth={1.6} aria-hidden="true" />
                      ) : (
                        <Package size={18} strokeWidth={1.6} />
                      )}
                    </span>
                    <div className={styles.rowBody}>
                      <div className={styles.rowTop}>
                        <span className={styles.number}>#{entry.number}</span>
                        <span className={styles.date}>{formatDate(entry.date)}</span>
                      </div>
                      <span className={styles.summary}>
                        {entry.itemsKind === "craft" ? "Gifts · " : entry.itemsKind === "food" ? "Food · " : ""}
                        {entry.summary}
                      </span>
                    </div>
                    <div className={styles.rowEnd}>
                      <span
                        className={clsx(
                          styles.status,
                          entry.cancelled && styles.statusCancelled,
                          awaiting && styles.statusUnpaid,
                        )}
                      >
                        {/* An unpaid order is the one row here that needs the
                            buyer to do something, and "Payment pending" reads
                            as a state somebody else is working on. Say what
                            it wants (2026-09-04). The button is under the
                            row, and opens `CompletePaymentDialog`. */}
                        {awaiting
                          ? "Finish paying"
                          : settling
                            ? "Confirming payment"
                            : entry.order?.status === "confirmed" && entry.itemsKind
                              ? (entry.itemsKind === "food" ? ORDER_STAGE_LABEL_FOOD : ORDER_STAGE_LABEL_CRAFT).confirmed
                              : entry.statusLabel}
                      </span>
                      <span className={styles.total}>{formatCurrency(entry.total)}</span>
                    </div>
                  </Card>
                </Link>
                {settling && (
                  <div className={styles.awaitingBar}>
                    <span className={styles.awaitingNote}>
                      Payment received — we&rsquo;re confirming it with the bank. Refresh in a moment.
                    </span>
                  </div>
                )}
                {awaiting && entry.order && (
                  <div className={styles.awaitingBar}>
                    <span className={styles.awaitingNote}>Nothing has been charged yet.</span>
                    <Button
                      variant="primary"
                      size="sm"
                      // The visible words stay inside the name (WCAG 2.5.3), and
                      // the order number is what tells this row's button from
                      // the next one when a screen reader lists them.
                      aria-label={`Complete payment for order #${entry.number}`}
                      onClick={(event) => {
                        restoreFocusRef.current = event.currentTarget;
                        setFlash(null);
                        setPayingOrder(entry.order ?? null);
                      }}
                    >
                      Complete payment
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {payingOrder && (
        <CompletePaymentDialog
          order={payingOrder}
          onClose={() => setPayingOrder(null)}
          onUpdated={applyUpdated}
          onPaid={handlePaid}
          onAwaitingConfirmation={handleAwaitingConfirmation}
          onReturned={handleReturned}
          restoreFocusTo={restoreFocusRef}
        />
      )}
    </div>
  );
}
