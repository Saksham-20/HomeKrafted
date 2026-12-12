/**
 * Waiting for a payment to become true.
 *
 * The app does not call `POST /payments/razorpay/verify` (the web does);
 * it waits on the webhook instead. Razorpay's SDK resolving means the
 * buyer's bank said yes to Razorpay — it does **not** mean the order is
 * paid here. `POST /payments/razorpay/webhook` is what flips
 * `pending-payment` → `placed`, and `GET /orders/:id` is the only
 * authority the app has. So this reads the order back, and keeps reading
 * until it stops saying `pending-payment`.
 *
 * Three rules, and the second is the one that is easy to get wrong.
 *
 * **The first read is immediate; every read after it is a poll.** A
 * webhook usually lands within a second or two, and making somebody watch
 * a spinner for half a minute to be told what was already true is its own
 * defect. What the floor governs is the *repeat*.
 *
 * **A repeat is never faster than `POLL_FLOOR_MS`.** Both server limits
 * key on client IP, and Indian carrier-grade NAT puts thousands of
 * subscribers behind one address — an app that polls hard can 429 a whole
 * carrier rather than one user (F6). A 429 also returns the entire
 * remaining window, so a fast retry cannot succeed and only spends the
 * budget again: this stops polling outright on one.
 *
 * **Running out of attempts is not a failure.** The payment may well have
 * gone through; what we know is that we could not confirm it *yet*. The
 * caller says exactly that and sends the buyer to their orders — never
 * "payment failed", which would invite a second payment for the same
 * basket.
 *
 * One thing to know about the read itself: the shared `getOrder` ends in
 * a bare `catch { return undefined }`, so a 500 and a dropped connection
 * arrive here looking exactly like "no such order". That is defensible on
 * the two web screens that call it — after a payment, "we are confirming"
 * beats "something went wrong" — and it means the classification below
 * catches nothing today. It is written anyway, because the alternative is
 * that narrowing `getOrder` later silently changes what this loop does.
 */
import { getOrder } from "@shared/api/orders";
import type { Order } from "@shared/types";

import { ApiError } from "@/platform/http";
import { POLL_FLOOR_MS } from "@/query/client";
import { reportError } from "@/platform/reporter";

/**
 * How many times to look after the first read. Four reads over ~90
 * seconds: long enough for a webhook that queued behind something, short
 * enough that nobody is held on a screen watching it.
 */
export const CONFIRM_ATTEMPTS = 3;

export type PaymentConfirmation =
  | { confirmed: true; order: Order }
  /** We could not tell — not "it failed". `order` is the last snapshot we hold. */
  | { confirmed: false; order: Order };

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Re-reads `order` until it leaves `pending-payment`.
 *
 * Never throws: it is called after money has moved, and a screen that
 * throws there loses the one thing the buyer needs, which is the order
 * number. A failed read is reported and treated as "not yet".
 */
export async function confirmPayment(
  order: Order,
  attempts: number = CONFIRM_ATTEMPTS,
  sleep: (ms: number) => Promise<void> = wait,
): Promise<PaymentConfirmation> {
  let latest = order;

  for (let attempt = 0; attempt <= attempts; attempt += 1) {
    // Not on the first pass — that read is the immediate one.
    if (attempt > 0) await sleep(POLL_FLOOR_MS);

    try {
      const fresh = await getOrder(latest.id);
      if (fresh) {
        latest = fresh;
        if (fresh.status !== "pending-payment") return { confirmed: true, order: fresh };
      }
    } catch (cause) {
      // Unreachable while `getOrder` swallows (see the header). If it ever
      // stops: a refusal is an answer, and a 429 returns the whole
      // remaining window, so every further read inside it is wasted —
      // stop on both and let the caller say we could not confirm. A 5xx
      // or an unreachable box is worth another look.
      const status = cause instanceof ApiError ? cause.status : undefined;
      reportError(cause, { where: "checkout.confirmPayment" });
      if (status !== undefined && status !== 0 && status < 500) break;
    }
  }

  return { confirmed: false, order: latest };
}
