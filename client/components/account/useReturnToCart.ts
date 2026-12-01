"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getOrder, returnOrderToCart, type ReturnToCartResult } from "@/lib/api/orders";
import { isMockMode } from "@/lib/api/http";
import { useCart } from "@/lib/cart/CartContext";
import { addToCartErrorMessage } from "@/lib/cart/add-error";
import {
  canReturnToCart,
  classifyReturnFailure,
  describeReturn,
  type ReturnSummary,
} from "@/lib/orders/pending-payment";
import type { Order } from "@/lib/types";

/**
 * `idle` — nothing asked. `confirm` — the sentence saying what will happen is
 * showing. `busy` — the request is in flight. `report` — it committed but
 * the buyer has something to read before going on.
 */
export type ReturnStep = "idle" | "confirm" | "busy" | "report";

export interface ReturnToCart {
  /** Whether this order can be returned at all — false for cash on delivery, so the control is not drawn. */
  available: boolean;
  step: ReturnStep;
  /** The last refusal, in words. Cleared by the next attempt. */
  error: string | null;
  /** What to tell the buyer, present in the `report` step. */
  summary: ReturnSummary | null;
  /** The order went back but the basket could not be re-read, so "Go to basket" reloads the page. */
  refreshFailed: boolean;
  /** First press: show the sentence. Moves nothing. */
  ask: () => void;
  /** "Keep this order" — back out of the two-step. */
  keep: () => void;
  /** The confirming press. Never throws — every outcome lands in `error`, `summary` or the callbacks. */
  confirm: () => Promise<void>;
  /** Leave the report: navigate to the basket, or call `onFinished`. */
  finish: () => void;
}

export interface ReturnToCartOptions {
  /** The order as re-read after a `stale` refusal, so the screen reflects what it now is. */
  onUpdated?: (order: Order) => void;
  /**
   * Fires the moment the server has committed, before the basket is
   * re-read. Anything that must not wait for the buyer to close a report —
   * dropping the row from a list, rotating checkout's idempotency key —
   * belongs here.
   */
  onReturned?: (result: ReturnToCartResult) => void;
  /**
   * What "done" means once the basket has been re-read. Omitted, it is
   * `router.push("/checkout")` — `/cart` redirects there, so the basket *is*
   * checkout. The dialog closes itself first; checkout supplies one that
   * does not navigate, because it is already there. When the basket could
   * **not** be re-read this is ignored and the page is reloaded instead.
   */
  onFinished?: () => void;
}

/**
 * The buyer-side "Return items to cart" flow for an unpaid order, as an
 * inline two-step (never `window.confirm`, the portal rule applied to a
 * shopper screen): the first press shows the sentence saying what the
 * button does, the second commits it.
 *
 * **Never automatic.** Nothing here is called on a dismissed payment sheet:
 * a dismiss also fires after a *decline* and on a stray click on the
 * backdrop, and calling off a saved order on either would destroy work the
 * buyer only meant to pause. The cancellation happens on a deliberate press
 * and nowhere else.
 *
 * Refusals are branched on the server's `code` (`classifyReturnFailure`),
 * never on the sentence:
 *
 * - `ORDER_NOT_PENDING` — paid or cancelled elsewhere. Not an error: the
 *   order is reloaded so the screen shows what it now is.
 * - `PAYMENT_IN_FLIGHT` — the server could not rule out a payment going
 *   through, so it touched nothing. The order stays; the sentence is shown.
 * - `RETURN_TO_CART_UNSUPPORTED` — cash on delivery; `available` hides the
 *   control up front so this is only a stale client.
 *
 * **Past the server's answer, everything is reporting a success.** The
 * order is cancelled and the basket rebuilt by then, so a failed basket
 * re-read is never presented as a failed return — the `ReorderButton` rule
 * (pressing again would meet `ORDER_NOT_PENDING`, and claiming failure over
 * a confirmed success is the more expensive direction).
 */
export function useReturnToCart(order: Order, options: ReturnToCartOptions = {}): ReturnToCart {
  const router = useRouter();
  const { refresh, addItem } = useCart();
  const [step, setStep] = useState<ReturnStep>("idle");
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ReturnSummary | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);

  /**
   * Mock mode has no server basket: `CartContext` is the only writer and
   * `lib/api` cannot reach it, so the mock reports every line restored and
   * this puts them back — through the same `addItem` a shopper uses, so
   * the one-maker rule and the stock check refuse here exactly as they do
   * on the real server. A mock branch that skips a rule is a rule the only
   * people who can test it never see.
   */
  async function restoreIntoMockBasket(result: ReturnToCartResult): Promise<ReturnToCartResult> {
    const restored: ReturnToCartResult["restored"] = [];
    const skipped = [...result.skipped];
    for (const item of order.items) {
      if (!item.productId || !item.sku) {
        skipped.push({ name: item.name, reason: "This item can't be added back to a basket." });
        continue;
      }
      try {
        await addItem(item.productId, item.sku, item.quantity);
        restored.push({ name: item.name, quantity: item.quantity });
      } catch (err) {
        skipped.push({ name: item.name, reason: addToCartErrorMessage(err) });
      }
    }
    return { ...result, restored, skipped };
  }

  function finish() {
    if (refreshFailed) {
      // The in-memory basket is stale, and neither a client-side navigation
      // nor staying put would render the real one. A full load re-reads the
      // server's — whoever supplied `onFinished`.
      window.location.assign("/checkout");
      return;
    }
    if (options.onFinished) {
      options.onFinished();
      return;
    }
    router.push("/checkout");
  }

  async function confirm() {
    setStep("busy");
    setError(null);

    let result: ReturnToCartResult;
    try {
      result = await returnOrderToCart(order.id);
    } catch (err) {
      const failure = classifyReturnFailure(err);
      setError(failure.message);
      // Only a generic failure leaves the confirming step up: the buyer can
      // press again (the request is keyed on the order, so a retry replays
      // rather than repeats). The other three are answers, not accidents.
      setStep(failure.kind === "other" ? "confirm" : "idle");
      if (failure.kind === "stale") {
        const fresh = await getOrder(order.id);
        if (fresh) options.onUpdated?.(fresh);
      }
      return;
    }

    if (isMockMode()) result = await restoreIntoMockBasket(result);
    options.onReturned?.(result);

    let refreshDidFail = false;
    try {
      await refresh();
    } catch {
      // The order is cancelled and the basket rebuilt; only our copy of it
      // is stale. Say that, do not navigate to a basket we would draw wrong.
      refreshDidFail = true;
    }
    setRefreshFailed(refreshDidFail);

    const described = describeReturn(result);
    if (described.complete && !refreshDidFail) {
      setStep("idle");
      // Not `finish()`: it reads `refreshFailed` from this render's closure,
      // which is still the previous value.
      if (options.onFinished) options.onFinished();
      else router.push("/checkout");
      return;
    }
    setSummary(described);
    setStep("report");
  }

  return {
    available: canReturnToCart(order),
    step,
    error,
    summary,
    refreshFailed,
    ask: () => {
      setError(null);
      setStep("confirm");
    },
    keep: () => {
      setError(null);
      setStep("idle");
    },
    confirm,
    finish,
  };
}
