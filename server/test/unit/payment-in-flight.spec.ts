import { ConflictException } from '@nestjs/common';
import {
  CREATED_ATTEMPT_PRESUMED_LIVE_SECS,
  PaymentInFlightService,
  isPaymentInFlight,
} from '../../src/payments/payment-in-flight.service';

/**
 * The guard `return-to-cart` runs before it cancels an order: is a payment
 * on this order authorized or captured at Razorpay, or can we not tell?
 *
 * A UPI collect request approved on a phone captures seconds after the
 * buyer has closed the sheet, so "the browser did not confirm" says
 * nothing about whether money is moving. It fails CLOSED — an unreadable
 * answer is "in flight" — because the cost of a wrong "clear" is a buyer
 * who paid and had the order cancelled under them.
 */

function build(opts: {
  keyId?: string;
  open?: { razorpayOrderId: string }[];
  fetchOrderPayments?: jest.Mock;
}) {
  const prisma = { razorpayOrder: { findMany: jest.fn().mockResolvedValue(opts.open ?? []) } };
  const config = {
    get: (key: string) =>
      ({ 'razorpay.keyId': opts.keyId ?? 'rzp_test_real', 'razorpay.keySecret': 'real_secret' })[key],
  };
  const client = { fetchOrderPayments: opts.fetchOrderPayments ?? jest.fn().mockResolvedValue({ entity: 'collection', count: 0, items: [] }) };
  const service = new PaymentInFlightService(prisma as never, config as never, client as never);
  return { service, prisma, client };
}

const nowSecs = () => Math.floor(Date.now() / 1000);
const OLD = () => nowSecs() - CREATED_ATTEMPT_PRESUMED_LIVE_SECS - 60;
const RECENT = () => nowSecs() - 30;

const payments = (...statuses: string[]) => ({
  entity: 'collection',
  count: statuses.length,
  // Stamped just now, so a `created` one is the recent, possibly-live case.
  items: statuses.map((status, i) => ({
    id: `pay_${i}`,
    order_id: 'order_A',
    amount: 5000,
    currency: 'INR',
    status,
    created_at: RECENT(),
  })),
});

describe('PaymentInFlightService#assertNoPaymentInFlight', () => {
  it.each(['captured', 'authorized'])('refuses with PAYMENT_IN_FLIGHT when a payment is %s', async (status) => {
    const { service } = build({
      open: [{ razorpayOrderId: 'order_A' }],
      fetchOrderPayments: jest.fn().mockResolvedValue(payments(status)),
    });
    const error = await service.assertNoPaymentInFlight('ord-1').catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({ code: 'PAYMENT_IN_FLIGHT' });
  });

  it('is clear when every attempt failed or was already refunded', async () => {
    const { service, client } = build({
      open: [{ razorpayOrderId: 'order_A' }],
      fetchOrderPayments: jest.fn().mockResolvedValue(payments('failed', 'refunded')),
    });
    await expect(service.assertNoPaymentInFlight('ord-1')).resolves.toBeUndefined();
    expect(client.fetchOrderPayments).toHaveBeenCalledWith('order_A');
  });

  it('refuses on a RECENT `created` attempt — an unapproved UPI collect request is waiting on the buyer\'s phone', async () => {
    const { service } = build({
      open: [{ razorpayOrderId: 'order_A' }],
      fetchOrderPayments: jest.fn().mockResolvedValue(payments('failed', 'created')),
    });
    const error = await service.assertNoPaymentInFlight('ord-1').catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({ code: 'PAYMENT_IN_FLIGHT' });
  });

  it('is clear when the only `created` attempt is old — nobody is going to approve it', async () => {
    const { service } = build({
      open: [{ razorpayOrderId: 'order_A' }],
      fetchOrderPayments: jest.fn().mockResolvedValue({
        entity: 'collection',
        count: 1,
        items: [{ id: 'pay_0', order_id: 'order_A', amount: 5000, currency: 'INR', status: 'created', created_at: OLD() }],
      }),
    });
    await expect(service.assertNoPaymentInFlight('ord-1')).resolves.toBeUndefined();
  });

  it('is clear when Razorpay has no payment attempt at all on the order', async () => {
    const { service } = build({ open: [{ razorpayOrderId: 'order_A' }] });
    await expect(service.assertNoPaymentInFlight('ord-1')).resolves.toBeUndefined();
  });

  it('FAILS CLOSED: a lookup that throws is answered as in flight, not as clear', async () => {
    const { service } = build({
      open: [{ razorpayOrderId: 'order_A' }],
      fetchOrderPayments: jest.fn().mockRejectedValue(new Error('Razorpay payments lookup failed (502)')),
    });
    const error = await service.assertNoPaymentInFlight('ord-1').catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({ code: 'PAYMENT_IN_FLIGHT' });
  });

  it('checks every open Razorpay order, and one in flight is enough', async () => {
    const fetchOrderPayments = jest
      .fn()
      .mockResolvedValueOnce(payments('failed'))
      .mockResolvedValueOnce(payments('captured'));
    const { service } = build({
      open: [{ razorpayOrderId: 'order_A' }, { razorpayOrderId: 'order_B' }],
      fetchOrderPayments,
    });
    await expect(service.assertNoPaymentInFlight('ord-1')).rejects.toBeInstanceOf(ConflictException);
    expect(fetchOrderPayments).toHaveBeenCalledTimes(2);
  });

  it('asks only about Razorpay orders still open (`created`) for this order', async () => {
    const { service, prisma } = build({ open: [] });
    await service.assertNoPaymentInFlight('ord-1');
    expect(prisma.razorpayOrder.findMany).toHaveBeenCalledWith({
      where: { orderId: 'ord-1', status: 'created' },
      select: { razorpayOrderId: true },
    });
  });

  it('has nothing to ask for an order that never opened a Razorpay order (a wallet order)', async () => {
    const { service, client } = build({ open: [] });
    await expect(service.assertNoPaymentInFlight('ord-1')).resolves.toBeUndefined();
    expect(client.fetchOrderPayments).not.toHaveBeenCalled();
  });

  it('skips the lookup on placeholder keys — there is no Razorpay account, so no payment can exist', async () => {
    const { service, prisma, client } = build({ keyId: 'rzp_test_placeholder', open: [{ razorpayOrderId: 'order_A' }] });
    await expect(service.assertNoPaymentInFlight('ord-1')).resolves.toBeUndefined();
    expect(prisma.razorpayOrder.findMany).not.toHaveBeenCalled();
    expect(client.fetchOrderPayments).not.toHaveBeenCalled();
  });

  it('never calls Razorpay for a locally minted mock order id', async () => {
    const { service, client } = build({ open: [{ razorpayOrderId: 'order_mock_0d9e' }] });
    await expect(service.assertNoPaymentInFlight('ord-1')).resolves.toBeUndefined();
    expect(client.fetchOrderPayments).not.toHaveBeenCalled();
  });
});

describe('isPaymentInFlight', () => {
  const now = 1_800_000_000;

  it.each(['authorized', 'captured'])('is always true for %s, however old', (status) => {
    expect(isPaymentInFlight({ status, created_at: now - 10 * 24 * 3600 }, now)).toBe(true);
  });

  it.each(['failed', 'refunded'])('is never true for %s, however young', (status) => {
    expect(isPaymentInFlight({ status, created_at: now }, now)).toBe(false);
  });

  it('treats `created` as live until the window closes, and not after', () => {
    expect(isPaymentInFlight({ status: 'created', created_at: now - (CREATED_ATTEMPT_PRESUMED_LIVE_SECS - 1) }, now)).toBe(true);
    expect(isPaymentInFlight({ status: 'created', created_at: now - CREATED_ATTEMPT_PRESUMED_LIVE_SECS }, now)).toBe(false);
  });

  it('FAILS CLOSED on a `created` attempt whose age is unknown', () => {
    expect(isPaymentInFlight({ status: 'created' }, now)).toBe(true);
    expect(isPaymentInFlight({ status: 'created', created_at: Number.NaN }, now)).toBe(true);
  });
});
