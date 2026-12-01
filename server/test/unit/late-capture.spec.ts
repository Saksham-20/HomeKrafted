import { ConflictException } from '@nestjs/common';
import { OrdersService } from '../../src/orders/orders.service';
import { PaymentsService } from '../../src/payments/payments.service';

/**
 * A payment that lands after its order was cancelled must not vanish
 * (2026-09-19), and the two writers of `pending_payment -> placed` must
 * not be able to overwrite a cancel.
 *
 * `markPaidByRazorpayTx` read the order unlocked and wrote `placed`
 * unconditionally; when the order was already cancelled it returned
 * silently, so the money sat with Razorpay and `verify` told the buyer it
 * had worked. `payWithWallet` had the same unlocked read and unconditional
 * write. Real serialisation against Postgres is asserted in
 * `test/e2e/return-to-cart.e2e-spec.ts`; these pin the shape.
 */

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ord-1',
    orderNumber: 'HK2100',
    userId: 'u1',
    status: 'pending_payment',
    refundStatus: 'none',
    total: 640,
    cashbackEarned: 0,
    paymentMethod: 'razorpay',
    // The rest is what `mapOrder` reads when a test lets a whole order through it.
    items: [],
    shipments: [],
    shippingAddressIds: [],
    giftIsGift: false,
    giftRecipientName: null,
    giftRecipientAddressId: null,
    giftHidePrice: false,
    giftMessage: null,
    placedAt: new Date('2026-09-01T00:00:00Z'),
    subtotal: 640,
    shippingFee: 0,
    walletApplied: 0,
    refundReason: null,
    refundRequestedAt: null,
    cancelledAt: null,
    deliveredAt: null,
    deliveryMode: 'standard',
    ...overrides,
  };
}

function ordersService(deps: { walletService?: unknown; orderNotifications?: unknown } = {}) {
  const wallet = {
    getOrCreateWalletTx: jest.fn().mockResolvedValue({ id: 'w1' }),
    postLedgerEntryTx: jest.fn().mockResolvedValue({ balanceAfter: 0, transactionId: 't1' }),
  };
  const orderNotifications = { notifyBuyerOfStatus: jest.fn(), notifyHomeKraftersOfStatus: jest.fn(), notifyHomeKraftersOfNewOrder: jest.fn(), notifyBuyerOfRefund: jest.fn() };
  const service = new OrdersService(
    {} as never,
    (deps.walletService ?? wallet) as never,
    {} as never,
    {} as never,
    {} as never,
    (deps.orderNotifications ?? orderNotifications) as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, wallet, orderNotifications };
}

function txFor(current: ReturnType<typeof order> | null, flipCount = 1) {
  return {
    $queryRaw: jest.fn().mockResolvedValue([]),
    order: {
      findUnique: jest.fn().mockResolvedValue(current),
      updateMany: jest.fn().mockResolvedValue({ count: flipCount }),
      update: jest.fn().mockResolvedValue({}),
    },
  };
}

describe('OrdersService#markPaidByRazorpayTx', () => {
  it('locks the order row before it reads, and flips it with a compare-and-set on the pending status', async () => {
    const { service, orderNotifications } = ordersService();
    const tx = txFor(order());

    const outcome = await service.markPaidByRazorpayTx(tx as never, 'ord-1', { amount: 640 });

    expect(outcome).toEqual({ kind: 'placed' });
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.order.findUnique.mock.invocationCallOrder[0]);
    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'ord-1', status: 'pending_payment' },
      data: { status: 'placed' },
    });
    // Never an unconditional write over whatever is there.
    expect(tx.order.update).not.toHaveBeenCalled();
    expect(orderNotifications.notifyBuyerOfStatus).toHaveBeenCalledWith('ord-1', 'placed');
    // The maker first hears of a card order here, on capture — never at checkout.
    expect(orderNotifications.notifyHomeKraftersOfNewOrder).toHaveBeenCalledWith('ord-1');
  });

  it('credits the captured amount to the wallet when the order was cancelled first, and marks it refunded', async () => {
    const { service, wallet } = ordersService();
    const tx = txFor(order({ status: 'cancelled' }));

    const outcome = await service.markPaidByRazorpayTx(tx as never, 'ord-1', { amount: 640 });

    expect(outcome).toEqual({ kind: 'late_capture', orderId: 'ord-1', amount: 640 });
    expect(wallet.postLedgerEntryTx).toHaveBeenCalledTimes(1);
    expect(wallet.postLedgerEntryTx).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        walletId: 'w1',
        direction: 'credit',
        category: 'refund',
        amount: 640,
        refType: 'order',
        refId: 'ord-1',
        title: expect.stringContaining('HK2100'),
      }),
    );
    // Recorded the way `cancelOrder` records a refund…
    expect(tx.order.update).toHaveBeenCalledWith({ where: { id: 'ord-1' }, data: { refundStatus: 'refunded' } });
    // …and the cancelled order is not placed over.
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });

  it('credits what Razorpay captured, not whatever the order total has become', async () => {
    const { service, wallet } = ordersService();
    const tx = txFor(order({ status: 'cancelled', total: 999 }));

    const outcome = await service.markPaidByRazorpayTx(tx as never, 'ord-1', { amount: 640 });

    expect(outcome).toMatchObject({ kind: 'late_capture', amount: 640 });
    expect(wallet.postLedgerEntryTx).toHaveBeenCalledWith(tx, expect.objectContaining({ amount: 640 }));
  });

  it('does not credit an order that was paid, cancelled and already refunded — that money is back', async () => {
    const { service, wallet } = ordersService();
    const tx = txFor(order({ status: 'cancelled', refundStatus: 'refunded' }));

    const outcome = await service.markPaidByRazorpayTx(tx as never, 'ord-1', { amount: 640 });

    expect(outcome).toEqual({ kind: 'not_pending' });
    expect(wallet.postLedgerEntryTx).not.toHaveBeenCalled();
  });

  it('leaves an already-placed order alone and does not throw — a webhook must not 500-loop', async () => {
    const { service, wallet } = ordersService();
    const tx = txFor(order({ status: 'placed' }));

    await expect(service.markPaidByRazorpayTx(tx as never, 'ord-1', { amount: 640 })).resolves.toEqual({
      kind: 'not_pending',
    });
    expect(wallet.postLedgerEntryTx).not.toHaveBeenCalled();
    expect(tx.order.update).not.toHaveBeenCalled();
  });

  it('treats a missing order as nothing to apply, not an error', async () => {
    const { service } = ordersService();
    await expect(service.markPaidByRazorpayTx(txFor(null) as never, 'gone', { amount: 1 })).resolves.toEqual({
      kind: 'not_pending',
    });
  });

  it('never credits cashback for a late capture — nothing was placed', async () => {
    const { service, wallet } = ordersService();
    const tx = txFor(order({ status: 'cancelled', cashbackEarned: 30 }));

    await service.markPaidByRazorpayTx(tx as never, 'ord-1', { amount: 640 });

    expect(wallet.postLedgerEntryTx).toHaveBeenCalledTimes(1);
    expect(wallet.postLedgerEntryTx).not.toHaveBeenCalledWith(tx, expect.objectContaining({ category: 'cashback' }));
  });
});

describe('OrdersService#payWithWallet — locked, compare-and-set', () => {
  function build(current: ReturnType<typeof order> | null, flipCount = 1) {
    const tx = {
      ...txFor(current, flipCount),
      // `assertOrderStillBuyable` reads the lines through this same tx.
      orderItem: { findMany: jest.fn().mockResolvedValue([]) },
    };
    (tx.order as Record<string, unknown>).findUniqueOrThrow = jest.fn().mockResolvedValue({ ...current, status: 'placed' });
    const wallet = {
      getOrCreateWalletTx: jest.fn().mockResolvedValue({ id: 'w1' }),
      postLedgerEntryTx: jest.fn().mockResolvedValue({ balanceAfter: 0, transactionId: 't1' }),
    };
    const idempotency = {
      run: jest.fn().mockImplementation((_u: string, _s: string, _k: string | undefined, work: (t: unknown) => unknown) => work(tx)),
    };
    const service = new OrdersService(
      {} as never,
      wallet as never,
      idempotency as never,
      {} as never,
      {} as never,
      { notifyBuyerOfStatus: jest.fn(), notifyHomeKraftersOfStatus: jest.fn(), notifyHomeKraftersOfNewOrder: jest.fn() } as never,
      {} as never,
      { get: jest.fn().mockResolvedValue({ foodOrdersOpen: true }) } as never,
      {} as never,
    );
    return { service, tx, wallet };
  }

  it('locks the order before it reads, and debits nothing for an order cancelled in the meantime', async () => {
    const { service, tx, wallet } = build(order({ paymentMethod: 'wallet', status: 'cancelled' }));

    await expect(service.payWithWallet('u1', 'ord-1')).rejects.toBeInstanceOf(ConflictException);

    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.order.findUnique.mock.invocationCallOrder[0]);
    expect(wallet.postLedgerEntryTx).not.toHaveBeenCalled();
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });

  it('flips with a compare-and-set, never an unconditional update', async () => {
    const { service, tx } = build(order({ paymentMethod: 'wallet' }));

    await service.payWithWallet('u1', 'ord-1');

    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'ord-1', status: 'pending_payment' },
      data: { status: 'placed' },
    });
    expect(tx.order.update).not.toHaveBeenCalled();
  });

  it('throws — rolling the debit back — if the compare-and-set finds the row already moved', async () => {
    const { service, wallet } = build(order({ paymentMethod: 'wallet' }), 0);

    await expect(service.payWithWallet('u1', 'ord-1')).rejects.toBeInstanceOf(ConflictException);

    // The debit was posted inside the same transaction as the failed flip;
    // it is the throw that undoes it, which is why the flip may not swallow.
    expect(wallet.postLedgerEntryTx).toHaveBeenCalledTimes(1);
  });
});

describe('PaymentsService — settleCapture credits once and notifies after the commit', () => {
  function build(paid: unknown) {
    const tx = {
      webhookEvent: { create: jest.fn().mockResolvedValue({}) },
      razorpayOrder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ro1',
          razorpayOrderId: 'order_A',
          purpose: 'order',
          orderId: 'ord-1',
          amount: 640,
          status: 'created',
        }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const committed: string[] = [];
    const prisma = {
      $transaction: jest.fn().mockImplementation(async (fn: (t: unknown) => unknown) => {
        const result = await fn(tx);
        committed.push('commit');
        return result;
      }),
    };
    const ordersSvc = {
      markPaidByRazorpayTx: jest.fn().mockResolvedValue(paid),
      notifyLateCaptureCredited: jest.fn().mockImplementation(() => committed.push('notify')),
    };
    const service = new PaymentsService(prisma as never, {} as never, {} as never, {} as never, ordersSvc as never);
    const settle = (o: string, p: string) =>
      (service as unknown as { settleCapture: (o: string, p: string) => Promise<unknown> }).settleCapture(o, p);
    return { settle, tx, ordersSvc, committed };
  }

  it('passes the captured amount, marks the Razorpay order captured and reports the order applied', async () => {
    const { settle, tx, ordersSvc } = build({ kind: 'placed' });

    await expect(settle('order_A', 'pay_1')).resolves.toEqual({ outcome: 'applied', orderApplied: true });

    expect(ordersSvc.markPaidByRazorpayTx).toHaveBeenCalledWith(tx, 'ord-1', { amount: 640 });
    expect(tx.razorpayOrder.update).toHaveBeenCalledWith({ where: { id: 'ro1' }, data: { status: 'captured' } });
    expect(ordersSvc.notifyLateCaptureCredited).not.toHaveBeenCalled();
  });

  it('reports orderApplied false for a late capture and messages the buyer only after the transaction commits', async () => {
    const { settle, ordersSvc, committed } = build({ kind: 'late_capture', orderId: 'ord-1', amount: 640 });

    await expect(settle('order_A', 'pay_1')).resolves.toEqual({ outcome: 'applied', orderApplied: false });

    expect(ordersSvc.notifyLateCaptureCredited).toHaveBeenCalledWith('ord-1', 640);
    expect(committed).toEqual(['commit', 'notify']);
  });

  it('does not say either way when nothing was applied and nothing diverted', async () => {
    const { settle } = build({ kind: 'not_pending' });
    await expect(settle('order_A', 'pay_1')).resolves.toEqual({ outcome: 'applied', orderApplied: undefined });
  });
});
