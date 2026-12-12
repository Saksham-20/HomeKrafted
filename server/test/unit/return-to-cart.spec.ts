import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { OrdersService } from '../../src/orders/orders.service';

/**
 * `OrdersService.returnToCart` — cancel an unpaid order and rebuild the
 * basket from it, atomically (2026-09-19).
 *
 * Unit-level: what it asks, in what order, and what it refuses. The rules
 * that need a real database (the row lock actually serialising a payment
 * against it, the cart being rebuilt from real rows) are in
 * `test/e2e/return-to-cart.e2e-spec.ts`. Expected values are reasoned from
 * the contract, not recorded from a run.
 */

const PRODUCT = {
  id: 'p1',
  name: 'Soy candle',
  moderationStatus: 'active',
  vendorId: 'vd1',
  kind: 'craft',
  isAvailable: true,
  weightOptions: [{ sku: 'sku-1', stock: 10 }],
};

function pendingOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ord-1',
    orderNumber: 'HK2100',
    userId: 'u1',
    status: 'pending_payment',
    paymentMethod: 'razorpay',
    giftRecipientAddressId: null,
    deliveryMode: 'standard',
    items: [
      {
        productId: 'p1',
        sku: 'sku-1',
        hamperId: null,
        name: 'Soy candle',
        quantity: 2,
        giftWrap: true,
        addressId: 'addr-1',
      },
    ],
    ...overrides,
  };
}

function build(
  opts: {
    unlocked?: Record<string, unknown> | null;
    locked?: Record<string, unknown> | null;
    replayed?: unknown;
    inFlight?: Error;
    foodOrdersOpen?: boolean;
  } = {},
) {
  const calls: string[] = [];
  const track = <T>(name: string, value: T) =>
    jest.fn().mockImplementation(async () => {
      calls.push(name);
      return value;
    });

  const locked = opts.locked === undefined ? pendingOrder() : opts.locked;
  const tx = {
    $queryRaw: jest.fn().mockImplementation(async () => {
      calls.push('lock');
      return [];
    }),
    order: {
      findUnique: track('read-locked', locked),
      update: track('cancel', {}),
    },
    weightOption: { updateMany: track('restock', { count: 1 }) },
    razorpayOrder: { updateMany: track('close-razorpay', { count: 1 }) },
    cart: { upsert: track('cart-upsert', { id: 'c1', userId: 'u1' }), update: track('cart-touch', {}) },
    address: { findMany: track('address-check', [{ id: 'addr-1' }]) },
    product: { findUnique: jest.fn().mockResolvedValue(PRODUCT) },
    cartItem: { findFirst: jest.fn().mockResolvedValue(null), create: track('cart-add', {}), update: jest.fn() },
    hamper: { findUnique: jest.fn() },
  };

  const prisma = {
    order: {
      findUnique: jest
        .fn()
        .mockResolvedValue(opts.unlocked === undefined ? { id: 'ord-1', userId: 'u1', status: 'pending_payment', paymentMethod: 'razorpay' } : opts.unlocked),
    },
  };

  const idempotency = {
    replay: jest.fn().mockResolvedValue(opts.replayed),
    run: jest.fn().mockImplementation(async (_u: string, _s: string, _k: string | undefined, work: (t: unknown) => unknown) => {
      calls.push('transaction');
      return work(tx);
    }),
  };
  const paymentInFlight = {
    assertNoPaymentInFlight: jest.fn().mockImplementation(async () => {
      calls.push('in-flight-check');
      if (opts.inFlight) throw opts.inFlight;
    }),
  };
  const orderNotifications = {
    notifyBuyerOfStatus: jest.fn(),
    notifyHomeKraftersOfCancellation: jest.fn(),
  };
  const settings = { get: jest.fn().mockResolvedValue({ foodOrdersOpen: opts.foodOrdersOpen ?? true }) };

  const service = new OrdersService(
    prisma as never,
    {} as never,
    idempotency as never,
    {} as never,
    {} as never,
    orderNotifications as never,
    {} as never,
    settings as never,
    paymentInFlight as never,
  );
  return { service, tx, prisma, idempotency, paymentInFlight, orderNotifications, calls };
}

describe('OrdersService#returnToCart — refusals', () => {
  it('404s for an order that is not the caller’s, before asking Razorpay anything', async () => {
    const { service, paymentInFlight, idempotency } = build({
      unlocked: { id: 'ord-1', userId: 'someone-else', status: 'pending_payment', paymentMethod: 'razorpay' },
    });
    await expect(service.returnToCart('u1', 'ord-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(paymentInFlight.assertNoPaymentInFlight).not.toHaveBeenCalled();
    expect(idempotency.run).not.toHaveBeenCalled();
  });

  it('404s for an order that does not exist', async () => {
    const { service } = build({ unlocked: null });
    await expect(service.returnToCart('u1', 'nope')).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([
    ['placed', /already been paid for \(it is placed\)/],
    ['delivered', /already been paid for \(it is delivered\)/],
    ['cancelled', /already been cancelled/],
    ['returned', /already been returned/],
  ])('409 ORDER_NOT_PENDING for a %s order, naming the state and touching nothing', async (status, message) => {
    const { service, paymentInFlight, idempotency } = build({
      unlocked: { id: 'ord-1', userId: 'u1', status, paymentMethod: 'razorpay' },
    });
    const error = await service.returnToCart('u1', 'ord-1').catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({ code: 'ORDER_NOT_PENDING' });
    expect(((error as ConflictException).getResponse() as { message: string }).message).toMatch(message);
    expect(paymentInFlight.assertNoPaymentInFlight).not.toHaveBeenCalled();
    expect(idempotency.run).not.toHaveBeenCalled();
  });

  it('400 RETURN_TO_CART_UNSUPPORTED for a pay-on-delivery order — it sits pending for ever by design', async () => {
    const { service, idempotency } = build({
      unlocked: { id: 'ord-1', userId: 'u1', status: 'pending_payment', paymentMethod: 'cod' },
    });
    const error = await service.returnToCart('u1', 'ord-1').catch((e) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({ code: 'RETURN_TO_CART_UNSUPPORTED' });
    expect(idempotency.run).not.toHaveBeenCalled();
  });

  it('asks Razorpay before it opens a transaction, and a payment in flight stops everything', async () => {
    const inFlight = new ConflictException({ code: 'PAYMENT_IN_FLIGHT', message: 'A payment may be going through' });
    const { service, tx, idempotency, orderNotifications, calls } = build({ inFlight });

    await expect(service.returnToCart('u1', 'ord-1')).rejects.toBe(inFlight);

    expect(calls).toEqual(['in-flight-check']);
    expect(idempotency.run).not.toHaveBeenCalled();
    expect(tx.weightOption.updateMany).not.toHaveBeenCalled();
    expect(tx.order.update).not.toHaveBeenCalled();
    expect(orderNotifications.notifyHomeKraftersOfCancellation).not.toHaveBeenCalled();
  });

  it('re-checks the status inside the lock: a payment that committed after the first read wins', async () => {
    // The unlocked read saw `pending_payment`; by the time the row lock was
    // granted the order had been paid. The locked re-read must refuse — and
    // nothing may have been restocked or cancelled by then.
    const { service, tx, orderNotifications } = build({ locked: pendingOrder({ status: 'placed' }) });

    const error = await service.returnToCart('u1', 'ord-1').catch((e) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({ code: 'ORDER_NOT_PENDING' });
    expect(tx.weightOption.updateMany).not.toHaveBeenCalled();
    expect(tx.order.update).not.toHaveBeenCalled();
    expect(tx.cartItem.create).not.toHaveBeenCalled();
    expect(orderNotifications.notifyHomeKraftersOfCancellation).not.toHaveBeenCalled();
  });
});

describe('OrdersService#returnToCart — the transaction', () => {
  it('locks the order before it reads, restocks, closes Razorpay, cancels, then rebuilds the basket', async () => {
    const { service, calls } = build();

    await service.returnToCart('u1', 'ord-1');

    // In-flight guard outside, then one transaction whose first move is the
    // lock — reading first would be the race this exists to close.
    expect(calls.slice(0, 4)).toEqual(['in-flight-check', 'transaction', 'lock', 'read-locked']);
    expect(calls).toEqual([
      'in-flight-check',
      'transaction',
      'lock',
      'read-locked',
      'restock',
      'close-razorpay',
      'cancel',
      'cart-upsert',
      'lock', // the Cart row, same lock `CartService.addItem` takes
      'address-check',
      'cart-add',
      'cart-touch',
    ]);
  });

  it('restocks by sku, marks open Razorpay orders failed and stamps cancelledAt and abandonedAt together', async () => {
    const { service, tx } = build();

    await service.returnToCart('u1', 'ord-1');

    expect(tx.weightOption.updateMany).toHaveBeenCalledWith({
      where: { sku: 'sku-1' },
      data: { stock: { increment: 2 } },
    });
    expect(tx.razorpayOrder.updateMany).toHaveBeenCalledWith({
      where: { orderId: 'ord-1', status: 'created' },
      data: { status: 'failed' },
    });
    const update = tx.order.update.mock.calls[0][0];
    expect(update.where).toEqual({ id: 'ord-1' });
    expect(update.data.status).toBe('cancelled');
    expect(update.data.cancelledAt).toBeInstanceOf(Date);
    // The same instant: `abandonedAt` is "cancelled, and never paid".
    expect(update.data.abandonedAt).toBe(update.data.cancelledAt);
  });

  it('rebuilds the line faithfully — gift wrap and the address it still has — and reports it as restored', async () => {
    const { service, tx } = build();

    const result = await service.returnToCart('u1', 'ord-1');

    expect(tx.cartItem.create).toHaveBeenCalledWith({
      data: { cartId: 'c1', productId: 'p1', sku: 'sku-1', quantity: 2, personalisation: null, giftWrap: true, addressId: 'addr-1' },
    });
    expect(result).toEqual({
      orderId: 'ord-1',
      orderNumber: 'HK2100',
      restored: [{ name: 'Soy candle', quantity: 2 }],
      skipped: [],
    });
  });

  it('does not copy an address back for a gift to a recipient — the row holds the recipient’s, not the buyer’s pick', async () => {
    const { service, tx } = build({ locked: pendingOrder({ giftRecipientAddressId: 'recipient-addr' }) });

    await service.returnToCart('u1', 'ord-1');

    expect(tx.address.findMany).not.toHaveBeenCalled();
    expect(tx.cartItem.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ giftWrap: true, addressId: null }),
    });
  });

  it('does not copy an address back for an ISB campus order either', async () => {
    const { service, tx } = build({ locked: pendingOrder({ deliveryMode: 'isb_campus' }) });

    await service.returnToCart('u1', 'ord-1');

    expect(tx.address.findMany).not.toHaveBeenCalled();
    expect(tx.cartItem.create).toHaveBeenCalledWith({ data: expect.objectContaining({ addressId: null }) });
  });

  it('drops an address the buyer has since deleted rather than rebuilding a basket that cannot be ordered', async () => {
    const { service, tx } = build();
    tx.address.findMany.mockResolvedValue([]); // archived: the owner+archivedAt filter finds nothing

    await service.returnToCart('u1', 'ord-1');

    expect(tx.cartItem.create).toHaveBeenCalledWith({ data: expect.objectContaining({ addressId: null }) });
  });

  it('reports a line it could not restore instead of throwing, and still cancels the order', async () => {
    const { service, tx } = build();
    tx.product.findUnique.mockResolvedValue({ ...PRODUCT, isAvailable: false });

    const result = await service.returnToCart('u1', 'ord-1');

    expect(result.restored).toEqual([]);
    expect(result.skipped).toEqual([{ name: 'Soy candle', reason: "The HomeKrafter isn't making this today" }]);
    // The order is cancelled and the stock is back regardless.
    expect(tx.order.update).toHaveBeenCalled();
    expect(tx.weightOption.updateMany).toHaveBeenCalled();
    // Nothing added, so the basket is not touched.
    expect(tx.cart.update).not.toHaveBeenCalled();
  });

  it('skips a food line while food is closed', async () => {
    const { service, tx } = build({ foodOrdersOpen: false });
    tx.product.findUnique.mockResolvedValue({ ...PRODUCT, kind: 'food' });

    const result = await service.returnToCart('u1', 'ord-1');

    expect(result.skipped).toEqual([{ name: 'Soy candle', reason: 'Food orders are coming soon' }]);
  });

  it('messages nobody — the buyer asked for it, and the maker never heard of an unpaid order', async () => {
    const { service, orderNotifications } = build();

    await service.returnToCart('u1', 'ord-1');

    expect(orderNotifications.notifyHomeKraftersOfCancellation).not.toHaveBeenCalled();
    expect(orderNotifications.notifyBuyerOfStatus).not.toHaveBeenCalled();
  });
});

describe('OrdersService#returnToCart — idempotency', () => {
  it('answers a replayed key with the stored result before any check, so a retry is not a 409', async () => {
    const stored = { orderId: 'ord-1', orderNumber: 'HK2100', restored: [], skipped: [] };
    const { service, prisma, idempotency, orderNotifications } = build({ replayed: stored });

    await expect(service.returnToCart('u1', 'ord-1', 'key-1')).resolves.toBe(stored);

    expect(idempotency.replay).toHaveBeenCalledWith('u1', 'orders.returnToCart', 'key-1');
    // The first call cancelled the order; reading it now would say so.
    expect(prisma.order.findUnique).not.toHaveBeenCalled();
    expect(orderNotifications.notifyHomeKraftersOfCancellation).not.toHaveBeenCalled();
  });

  it('runs under the same scope and key it replays on', async () => {
    const { service, idempotency } = build();

    await service.returnToCart('u1', 'ord-1', 'key-1');

    expect(idempotency.run).toHaveBeenCalledWith('u1', 'orders.returnToCart', 'key-1', expect.any(Function));
  });

  it('does not message the kitchen when a concurrent same-key call won and this one only replayed its result', async () => {
    // `run` returns the winner's stored body without ever calling the work
    // callback — the loser of a same-key race.
    const { service, idempotency, orderNotifications } = build();
    idempotency.run.mockResolvedValue({ orderId: 'ord-1', orderNumber: 'HK2100', restored: [], skipped: [] });

    await service.returnToCart('u1', 'ord-1', 'key-1');

    expect(orderNotifications.notifyHomeKraftersOfCancellation).not.toHaveBeenCalled();
  });
});
