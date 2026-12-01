import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../config/configuration';

export interface RazorpayOrderResponse {
  id: string;
  amount: number;
  currency: string;
  receipt?: string;
  status: string;
}

export interface RazorpayPaymentResponse {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  /** `created | authorized | captured | refunded | failed` */
  status: string;
  /**
   * When the attempt was made, unix seconds. Razorpay always sends it; it is
   * optional here because the shape is also built by hand (stubs, fixtures)
   * and `PaymentInFlightService` reads a missing one as "age unknown".
   */
  created_at?: number;
}

export interface RazorpayOrderPaymentsResponse {
  entity: string;
  count: number;
  items: RazorpayPaymentResponse[];
}

/** Dev/test-mode placeholders shipped in `.env.example` — matched exactly so a real (even test-account) key pair always takes the live code path. */
const PLACEHOLDER_KEY_ID = 'rzp_test_placeholder';
const PLACEHOLDER_KEY_SECRET = 'placeholder_secret';

/**
 * `true` when `RAZORPAY_KEY_ID`/`_SECRET` are still the `.env.example` dev
 * placeholders (or unset). The one definition, read by `PaymentsService`
 * (which mints a local mock order instead of calling Razorpay) and by
 * `PaymentInFlightService` (which has no Razorpay account to ask) — two
 * copies of "what counts as a placeholder" would let them disagree about
 * whether a payment can exist at all.
 */
export function isRazorpayMockMode(config: ConfigService<AppConfig, true>): boolean {
  const keyId = config.get('razorpay.keyId', { infer: true });
  const keySecret = config.get('razorpay.keySecret', { infer: true });
  return !keyId || !keySecret || keyId === PLACEHOLDER_KEY_ID || keySecret === PLACEHOLDER_KEY_SECRET;
}

/**
 * Thin fetch-based wrapper over Razorpay's Orders API — no `razorpay` npm
 * dependency needed (root `CLAUDE.md`'s "don't add Razorpay early" applies
 * to the frontend mock layer; here in M8.2 it *is* the real integration,
 * but Node 20's built-in `fetch` covers the few calls it makes
 * without pulling in an SDK). Basic-auth per Razorpay's documented
 * server-side API convention: `key_id:key_secret` base64.
 */
@Injectable()
export class RazorpayClient {
  constructor(private readonly config: ConfigService<AppConfig, true>) {}

  async createOrder(params: { amountPaise: number; currency: string; receipt: string }): Promise<RazorpayOrderResponse> {
    const keyId = this.config.get('razorpay.keyId', { infer: true });
    const keySecret = this.config.get('razorpay.keySecret', { infer: true });
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
      body: JSON.stringify({ amount: params.amountPaise, currency: params.currency, receipt: params.receipt }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new InternalServerErrorException(`Razorpay order creation failed (${res.status}): ${body}`);
    }
    return (await res.json()) as RazorpayOrderResponse;
  }

  /**
   * Reads one payment back from Razorpay. The checkout signature proves the
   * payment belongs to the order; it does not say the money was captured —
   * that is this call's job.
   */
  async fetchPayment(paymentId: string): Promise<RazorpayPaymentResponse> {
    const keyId = this.config.get('razorpay.keyId', { infer: true });
    const keySecret = this.config.get('razorpay.keySecret', { infer: true });
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Basic ${auth}` },
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new InternalServerErrorException(`Razorpay payment lookup failed (${res.status}): ${body}`);
    }
    return (await res.json()) as RazorpayPaymentResponse;
  }

  /**
   * Every payment attempt against one Razorpay order — `GET /orders/:id/payments`.
   *
   * What `return-to-cart` asks before it lets a buyer walk away from an
   * order: a UPI collect request approved on a phone lands *seconds after*
   * the buyer has closed the sheet, so "the browser did not confirm" says
   * nothing about whether money is moving. A payment that is `authorized`
   * or `captured` means it is, and so does a recent one still `created`
   * (an unapproved UPI collect request) — `PaymentInFlightService` decides.
   */
  async fetchOrderPayments(razorpayOrderId: string): Promise<RazorpayOrderPaymentsResponse> {
    const keyId = this.config.get('razorpay.keyId', { infer: true });
    const keySecret = this.config.get('razorpay.keySecret', { infer: true });
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpayOrderId)}/payments`, {
      headers: { Authorization: `Basic ${auth}` },
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new InternalServerErrorException(`Razorpay order payments lookup failed (${res.status}): ${body}`);
    }
    return (await res.json()) as RazorpayOrderPaymentsResponse;
  }
}
