/**
 * `react-native-razorpay` ships no types for its entry point.
 *
 * `src/types.ts` inside the package describes the option and callback
 * shapes, but `main` is `RazorpayCheckout.js` — plain JS, no `.d.ts`
 * beside it and no `types` field — so `tsc` sees `any` and every field
 * name in the options object becomes unchecked. A misspelt `order_id`
 * there is a payment that opens against the wrong Razorpay order and is
 * caught by nobody until somebody pays.
 *
 * Only the surface this app uses is declared. Widening it is a decision
 * to depend on more of an unmaintained package's shape.
 */
declare module "react-native-razorpay" {
  export interface RazorpayOptions {
    /** From the API response, never a build-time constant — see `openRazorpay`. */
    key: string;
    /** Paise. Razorpay's smallest unit; a rupee figure here charges 1/100th. */
    amount: number;
    currency?: string;
    name?: string;
    description?: string;
    order_id?: string;
    prefill?: { name?: string; email?: string; contact?: string };
    theme?: { color?: string };
    /** Seconds. The SDK closes itself, which surfaces as a rejection. */
    timeout?: number;
  }

  export interface RazorpaySuccess {
    razorpay_payment_id: string;
    razorpay_order_id?: string;
    razorpay_signature?: string;
  }

  /**
   * What the error callback receives. Every field is optional in
   * practice: a cancellation on Android arrives with a `code` and a
   * `description` and little else, and a native crash arrives as a plain
   * `Error`. Nothing here should be rendered to a buyer verbatim.
   */
  export interface RazorpayError {
    code?: number;
    description?: string;
    reason?: string;
  }

  const RazorpayCheckout: {
    open(options: RazorpayOptions): Promise<RazorpaySuccess>;
  };

  export default RazorpayCheckout;
}
