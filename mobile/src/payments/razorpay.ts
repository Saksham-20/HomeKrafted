/**
 * Card and UPI, through Razorpay's native SDK.
 *
 * The web's equivalent (`client/lib/payments/razorpay.ts`) injects
 * `checkout.js` into the document and is web-only by construction —
 * listed as such in `shared-boundary.spec.ts`. This is its counterpart,
 * and four rules travel with it.
 *
 * **`keyId` comes from the API response.** `POST /payments/razorpay/order`
 * returns the key the server is actually configured with, so switching
 * production from `rzp_test_` to `rzp_live_` is a server env change and a
 * restart — **no app release**, which matters far more here than on the
 * web, where the fix is a deploy and here it is a store review. There is
 * deliberately no `EXPO_PUBLIC_RAZORPAY_KEY_ID` fallback: a stale key
 * baked into a binary is exactly the thing this avoids, and a missing key
 * must fail loudly rather than open a checkout against a placeholder.
 *
 * **A `mock: true` order never reaches the SDK.** The server degrades to
 * a locally-minted order id when its keys are still the `.env.example`
 * placeholders. On the web that hangs the widget forever; here it opens a
 * real Razorpay screen against an order Razorpay has never heard of.
 * Callers gate on `getPaymentsConfig()` before offering the tile at all;
 * this is the second lock on the same door.
 *
 * **The SDK's success is not proof of payment.** The app does not call
 * `POST /payments/razorpay/verify` — the **webhook** flips the order, and `GET /orders/:id`
 * is the authority. Never write "paid" from this promise resolving; poll
 * the order (`pollOrderUntilPaid`).
 *
 * **No `theme`.** The sheet is Razorpay's screen and it keeps Razorpay's
 * look. Branding it costs a hardcoded hex or a `color:` that
 * `gold-never-text.spec.ts` reads as a text colour on a money file — and
 * the exception would have to be a claim somebody keeps true, for a tint
 * on a third party's sheet that nobody asked for. Every app in this market
 * hands off to a payment screen that looks like the processor's.
 *
 * **A rejection is not necessarily a cancellation.** The SDK rejects for
 * a dismissed sheet, a declined card, a timeout and a native failure
 * alike, and the payloads differ by platform. So `RazorpayOutcome` says
 * only what is true of all of them — the payment did not complete and the
 * order is saved, unpaid — rather than telling a buyer they cancelled
 * something their bank refused.
 */
import RazorpayCheckout from "react-native-razorpay";

import type { RazorpayOrderResult } from "@shared/api/wallet";

/**
 * How long the sheet may stay open. Razorpay closes it itself and the
 * promise rejects, which is the same path as a dismissal — so this is a
 * bound on somebody leaving a payment screen open on a phone in a pocket,
 * not an error path of its own.
 */
const CHECKOUT_TIMEOUT_SECONDS = 15 * 60;

export interface RazorpayBuyer {
  name?: string;
  email?: string;
  phone?: string;
}

export type RazorpayOutcome =
  | { completed: true; paymentId: string }
  /**
   * Everything else. `reason` is for a report, never for the buyer:
   * "Payment cancelled by user" is what Razorpay says when a bank's own
   * page times out, and repeating it blames the wrong party (the
   * `docs/ERROR-HANDLING.md` rule).
   */
  | { completed: false; reason: string };

export class PaymentsUnavailableError extends Error {
  constructor() {
    super("This deployment has no usable Razorpay keys.");
    this.name = "PaymentsUnavailableError";
  }
}

/**
 * Opens the sheet for an already-created Razorpay order.
 *
 * Never throws for a payment that did not happen — that is an outcome,
 * and the caller has an order to explain. It throws only for
 * `PaymentsUnavailableError`, which is a configuration fault the buyer
 * cannot act on and the caller must not present as their doing.
 */
export async function openRazorpay(
  order: RazorpayOrderResult,
  description: string,
  buyer: RazorpayBuyer = {},
): Promise<RazorpayOutcome> {
  if (order.mock || !order.keyId) throw new PaymentsUnavailableError();

  try {
    const result = await RazorpayCheckout.open({
      key: order.keyId,
      amount: order.amountPaise,
      currency: order.currency,
      name: "Homekrafted",
      description,
      order_id: order.razorpayOrderId,
      prefill: { name: buyer.name, email: buyer.email, contact: buyer.phone },
      timeout: CHECKOUT_TIMEOUT_SECONDS,
    });
    // The payment id is worth carrying even though the webhook is what
    // makes the order paid: it is the reference a person quotes when a
    // capture is slow and somebody has to go looking in the dashboard.
    return { completed: true, paymentId: result.razorpay_payment_id };
  } catch (cause) {
    return { completed: false, reason: describeFailure(cause) };
  }
}

/** For a report and a log line. Deliberately not buyer-facing copy. */
function describeFailure(cause: unknown): string {
  if (cause && typeof cause === "object") {
    const err = cause as { description?: unknown; code?: unknown; message?: unknown };
    if (typeof err.description === "string" && err.description) {
      return typeof err.code === "number" ? `${err.description} (code ${err.code})` : err.description;
    }
    if (typeof err.message === "string" && err.message) return err.message;
  }
  return "The payment sheet closed without completing.";
}
