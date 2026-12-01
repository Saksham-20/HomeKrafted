import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../config/configuration';
import { PrismaService } from '../prisma/prisma.service';
import { RazorpayClient, RazorpayPaymentResponse, isRazorpayMockMode } from './razorpay.client';

export const PAYMENT_IN_FLIGHT = 'PAYMENT_IN_FLIGHT';

export const PAYMENT_IN_FLIGHT_MESSAGE =
  'A payment for this order may still be going through — check your orders in a minute.';

/** Razorpay payment states that mean money is, or may already be, moving. */
const MONEY_MOVING = new Set(['authorized', 'captured']);

/**
 * How long a `created` attempt is still presumed to be waiting on the
 * buyer — a UPI collect request on their phone, or a bank's 3DS challenge.
 *
 * `created` is the state such a payment sits in *until the buyer approves*,
 * so treating it as clear (which this guard did at first) is exactly the
 * case the class doc below says the guard exists for: cancel the order, the
 * buyer approves a minute later, and the money lands as wallet credit
 * instead of the order they were paying for.
 *
 * It cannot be treated as in flight for ever, though: an attempt the buyer
 * simply walked away from also stays `created`, and refusing the "return to
 * my basket" button on every such order would refuse the very buyer it
 * exists for. So the presumption expires. The figure is **our own bound,
 * not one Razorpay states** — chosen to outlast a collect request left
 * unanswered — and being wrong past it is bounded: the late-capture credit
 * (`OrdersService#markPaidByRazorpayTx`) still gives the money back.
 */
export const CREATED_ATTEMPT_PRESUMED_LIVE_SECS = 15 * 60;

/**
 * Is this one payment attempt one that money may be moving on? Pure — takes
 * `nowSecs` — so the rule is testable without a clock.
 *
 * `authorized`/`captured` always. `created` while it is young, **and when
 * its age is unknown**: this guard fails closed, and a `created` attempt
 * with no timestamp cannot be shown to be old.
 */
export function isPaymentInFlight(payment: Pick<RazorpayPaymentResponse, 'status' | 'created_at'>, nowSecs: number): boolean {
  if (MONEY_MOVING.has(payment.status)) return true;
  if (payment.status !== 'created') return false;
  if (typeof payment.created_at !== 'number' || !Number.isFinite(payment.created_at)) return true;
  return nowSecs - payment.created_at < CREATED_ATTEMPT_PRESUMED_LIVE_SECS;
}

/**
 * Whether it is safe to let a buyer walk away from a `pending-payment`
 * order — the guard `POST /orders/:id/return-to-cart` runs *before* it
 * cancels anything.
 *
 * **The webhook is asynchronous and the buyer is not.** A UPI collect
 * request approved on a phone captures seconds after the buyer has closed
 * the payment sheet, and the browser never hears about it. So the honest
 * question is not "did checkout confirm" (it did not, that is why the
 * order is still pending) but "does Razorpay know of a payment on this
 * order that is `authorized` or `captured` — or a recent attempt still
 * `created`, which is where an unapproved UPI collect request waits". This
 * asks it.
 *
 * **It fails closed.** A lookup that errors (Razorpay down, a revoked key,
 * a timeout) answers *in flight*, not *clear*: the cost of a wrong "clear"
 * is a buyer who paid and had the order cancelled under them — a late
 * capture the ledger then has to hand back — and the cost of a wrong
 * "in flight" is one retry a minute later.
 *
 * Skipped, deliberately, when there is nothing real to ask: placeholder
 * keys (`isRazorpayMockMode` — no Razorpay account, so no payment can
 * exist), a mock order id, an order with no open Razorpay order, and an
 * order paid another way. This lives outside `PaymentsService` because
 * `OrdersService` needs it and `PaymentsService` already depends on
 * `OrdersService`.
 */
@Injectable()
export class PaymentInFlightService {
  private readonly logger = new Logger(PaymentInFlightService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppConfig, true>,
    private readonly razorpayClient: RazorpayClient,
  ) {}

  /**
   * Throws `409 PAYMENT_IN_FLIGHT` when a payment on this order may be going
   * through — see `isPaymentInFlight` for what counts.
   */
  async assertNoPaymentInFlight(orderId: string): Promise<void> {
    if (isRazorpayMockMode(this.config)) return;

    // `created` is the only state that can still receive a payment: a
    // `captured` one means the order is no longer pending, and a `failed`
    // one is a Razorpay order this platform has already closed.
    const open = await this.prisma.razorpayOrder.findMany({
      where: { orderId, status: 'created' },
      select: { razorpayOrderId: true },
    });

    for (const { razorpayOrderId } of open) {
      if (razorpayOrderId.startsWith('order_mock_')) continue;
      try {
        const { items } = await this.razorpayClient.fetchOrderPayments(razorpayOrderId);
        const nowSecs = Date.now() / 1000;
        if (items.some((payment) => isPaymentInFlight(payment, nowSecs))) {
          throw new ConflictException({ code: PAYMENT_IN_FLIGHT, message: PAYMENT_IN_FLIGHT_MESSAGE });
        }
      } catch (err) {
        if (err instanceof ConflictException) throw err;
        // Ids and the lookup's own message (HTTP status and Razorpay's
        // stated reason — what an operator needs to tell a revoked key from
        // an outage). Never a key, and never the request.
        this.logger.warn(
          `Could not read payments for Razorpay order ${razorpayOrderId} (order ${orderId}); treating as in flight: ${String(err)}`,
        );
        throw new ConflictException({ code: PAYMENT_IN_FLIGHT, message: PAYMENT_IN_FLIGHT_MESSAGE });
      }
    }
  }
}
