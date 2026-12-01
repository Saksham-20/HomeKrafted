import { ConflictException } from '@nestjs/common';
import { PaymentsService } from '../../src/payments/payments.service';

/**
 * `PaymentsService.createOrder` for an existing order (2026-09-19).
 *
 * Its status check was an unlocked read at the top of the method, so a
 * cancel — or the buyer taking the order back into their basket —
 * committing between that read and the `FOR UPDATE` still got a payable
 * Razorpay order for an order that no longer existed. The locked block now
 * re-reads the status inside the lock. And a *new* Razorpay order is only
 * opened for an order whose lines can still be sold — but never for a
 * buyer who already has one open, who is mid-payment.
 */

function build(opts: {
  unlockedStatus?: string;
  lockedStatus?: string | null;
  open?: { razorpayOrderId: string; amount: number } | null;
  assertBuyable?: jest.Mock;
}) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    order: {
      findUnique: jest
        .fn()
        .mockResolvedValue(opts.lockedStatus === null ? null : { status: opts.lockedStatus ?? 'pending_payment' }),
    },
    razorpayOrder: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
    },
  };
  const prisma = {
    order: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'ord-1',
        userId: 'u1',
        status: opts.unlockedStatus ?? 'pending_payment',
        paymentMethod: 'razorpay',
        total: 640,
      }),
    },
    razorpayOrder: { findFirst: jest.fn().mockResolvedValue(opts.open ?? null), create: jest.fn() },
    $transaction: jest.fn().mockImplementation((fn: (t: unknown) => unknown) => fn(tx)),
  };
  // Placeholder keys: a locally minted mock order, no HTTP.
  const config = { get: (key: string) => ({ 'razorpay.keyId': 'rzp_test_placeholder', 'razorpay.keySecret': 'placeholder_secret' })[key] };
  const ordersService = { assertOrderStillBuyable: opts.assertBuyable ?? jest.fn().mockResolvedValue(undefined) };
  const service = new PaymentsService(prisma as never, config as never, {} as never, {} as never, ordersService as never);
  return { service, tx, prisma, ordersService };
}

const dto = { purpose: 'order', orderId: 'ord-1' } as never;

describe('PaymentsService#createOrder — an existing order', () => {
  it('re-checks the status inside the lock: an order cancelled between the read and the lock gets no Razorpay order', async () => {
    const { service, tx } = build({ unlockedStatus: 'pending_payment', lockedStatus: 'cancelled' });

    const error = await service.createOrder('u1', dto).catch((e) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).message).toMatch(/not awaiting payment \(status: cancelled\)/);
    expect(tx.razorpayOrder.create).not.toHaveBeenCalled();
    // The lock came first, then the re-read.
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.order.findUnique.mock.invocationCallOrder[0]);
  });

  it('refuses when the order has vanished under the lock', async () => {
    const { service, tx } = build({ lockedStatus: null });
    await expect(service.createOrder('u1', dto)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.razorpayOrder.create).not.toHaveBeenCalled();
  });

  it('still opens the Razorpay order when nothing raced', async () => {
    const { service, tx } = build({});
    const res = await service.createOrder('u1', dto);
    expect(res.razorpayOrderId).toMatch(/^order_mock_/);
    expect(tx.razorpayOrder.create).toHaveBeenCalledTimes(1);
  });

  it('checks the lines are still sellable before opening a NEW Razorpay order', async () => {
    const refusal = new ConflictException({ code: 'ORDER_ITEMS_UNAVAILABLE', message: 'Jar is no longer available' });
    const { service, tx, ordersService } = build({ assertBuyable: jest.fn().mockRejectedValue(refusal) });

    await expect(service.createOrder('u1', dto)).rejects.toBe(refusal);

    expect(ordersService.assertOrderStillBuyable).toHaveBeenCalledWith('ord-1');
    expect(tx.razorpayOrder.create).not.toHaveBeenCalled();
  });

  it('does not check it — and does not refuse — when a Razorpay order is already open: the buyer is mid-payment', async () => {
    const refusal = new ConflictException({ code: 'ORDER_ITEMS_UNAVAILABLE', message: 'Jar is no longer available' });
    const { service, ordersService } = build({
      open: { razorpayOrderId: 'order_open_1', amount: 640 },
      assertBuyable: jest.fn().mockRejectedValue(refusal),
    });

    const res = await service.createOrder('u1', dto);

    expect(res.razorpayOrderId).toBe('order_open_1');
    expect(ordersService.assertOrderStillBuyable).not.toHaveBeenCalled();
  });

  it('never checks the lines for a wallet top-up, which has no order', async () => {
    const { service, ordersService } = build({});
    // A top-up needs the wallet lookup; stub it on the service's collaborator.
    (service as unknown as { walletService: unknown }).walletService = {
      getOrCreateWallet: jest.fn().mockResolvedValue({ id: 'w1' }),
    };
    await service.createOrder('u1', { purpose: 'topup', amount: 500 } as never).catch(() => undefined);
    expect(ordersService.assertOrderStillBuyable).not.toHaveBeenCalled();
  });
});
