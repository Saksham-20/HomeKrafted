import { ConflictException } from '@nestjs/common';
import { ABANDONED_ORDER_OVERRIDE_MESSAGE, AdminOrdersService } from '../../src/admin/orders.service';

/**
 * An order the buyer took back into their basket before paying
 * (`Order.abandonedAt`) is `cancelled`, restocked, and not an order anybody
 * has. Two admin surfaces used to treat it as any other row:
 *
 * - `overrideStatus` refused only `cancelled`/`returned` as targets, so it
 *   could move an abandoned order to `placed` with the marker still set — an
 *   order the buyer's list, the kitchen's queue and every dashboard leave
 *   out, that nothing re-decremented stock for, and that a later `delivered`
 *   would still pay out.
 * - The list, its `total` and the CSV export counted it as an ordinary
 *   cancellation while the dashboard did not.
 */

function order(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'ord-1',
    orderNumber: 'HK-1001',
    userId: 'user-1',
    status: 'cancelled',
    items: [],
    shippingAddressIds: [],
    shipments: [],
    giftIsGift: false,
    giftRecipientName: null,
    giftRecipientAddressId: null,
    giftHidePrice: false,
    giftMessage: null,
    placedAt: new Date('2026-09-01T00:00:00Z'),
    subtotal: 640,
    shippingFee: 0,
    total: 640,
    walletApplied: 0,
    cashbackEarned: 0,
    refundStatus: 'none',
    refundReason: null,
    refundRequestedAt: null,
    cancelledAt: new Date('2026-09-01T00:05:00Z'),
    abandonedAt: null,
    deliveredAt: null,
    paymentMethod: 'razorpay',
    ...overrides,
  };
}

function build(rows: unknown[] = []) {
  const notifySpy = jest.fn();
  const prisma = {
    order: {
      findUnique: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn(),
      findMany: jest.fn().mockResolvedValue(rows),
      count: jest.fn().mockResolvedValue(rows.length),
    },
    user: { findMany: jest.fn().mockResolvedValue([{ id: 'user-1', name: 'Asha' }]) },
    product: { findMany: jest.fn().mockResolvedValue([]) },
    laundryBooking: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    snackOrder: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
  };
  const service = new AdminOrdersService(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
    { log: jest.fn().mockResolvedValue(undefined) } as never,
    { notifyBuyerOfStatus: notifySpy, notifyHomeKraftersOfStatus: jest.fn() } as never,
  );
  return { service, prisma, notifySpy };
}

describe('AdminOrdersService.overrideStatus — an abandoned order', () => {
  it.each(['placed', 'confirmed', 'packed', 'shipped', 'delivered', 'pending-payment'])(
    'refuses to move it to %s, and writes and tells nobody',
    async (target) => {
      const { service, prisma, notifySpy } = build();
      prisma.order.findUnique.mockResolvedValue(order({ abandonedAt: new Date('2026-09-01T00:05:00Z') }));

      const error = await service.overrideStatus('admin-1', 'marketplace', 'ord-1', target).catch((e) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).message).toBe(ABANDONED_ORDER_OVERRIDE_MESSAGE);
      expect(prisma.order.updateMany).not.toHaveBeenCalled();
      expect(notifySpy).not.toHaveBeenCalled();
    },
  );

  it('still lets an ordinary cancelled order be corrected', async () => {
    const { service, prisma } = build();
    prisma.order.findUnique.mockResolvedValue(order({ abandonedAt: null }));
    prisma.order.findUniqueOrThrow.mockResolvedValue(order({ status: 'placed' }));

    await service.overrideStatus('admin-1', 'marketplace', 'ord-1', 'placed');

    expect(prisma.order.updateMany).toHaveBeenCalledTimes(1);
  });
});

describe('AdminOrdersService lists — an abandoned order', () => {
  it('is excluded from the list read, the count and the export', async () => {
    const { service, prisma } = build();

    await service.listUnified({});
    expect(prisma.order.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ abandonedAt: null }) }));
    expect(prisma.order.count).toHaveBeenLastCalledWith({ where: expect.objectContaining({ abandonedAt: null }) });

    await service.listUnified({ live: true });
    expect(prisma.order.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ abandonedAt: null }) }));

    await service.listForExport();
    expect(prisma.order.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ abandonedAt: null }) }));
  });

  it('is still found by a search — support looks orders up by the reference a buyer quotes', async () => {
    const { service, prisma } = build();

    await service.listUnified({ q: 'HK-1001' });

    const { where } = prisma.order.findMany.mock.calls.at(-1)![0];
    expect(where).not.toHaveProperty('abandonedAt');
    expect(prisma.order.count).toHaveBeenLastCalledWith({ where: expect.not.objectContaining({ abandonedAt: null }) });
  });

  it('labels the row when one does turn up', async () => {
    const { service } = build([order({ abandonedAt: new Date('2026-09-01T00:05:00Z') }), order({ id: 'ord-2', orderNumber: 'HK-1002' })]);

    const { items } = await service.listUnified({ q: 'HK' });

    expect(items.find((row) => row.reference === 'HK-1001')?.abandoned).toBe(true);
    expect(items.find((row) => row.reference === 'HK-1002')).not.toHaveProperty('abandoned');
  });

  it('still resolves by id (an order somebody already opened), with no status to correct', async () => {
    const { service, prisma } = build([order({ abandonedAt: new Date('2026-09-01T00:05:00Z') })]);

    const summary = await service.getSummary('marketplace', 'ord-1');

    expect(prisma.order.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: 'ord-1' } }),
    );
    expect(summary.abandoned).toBe(true);
    expect(summary.statusOptions).toEqual([]);
  });
});
