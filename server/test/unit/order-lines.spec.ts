import { restockOrderLines, restoreOrderLinesToCart } from '../../src/orders/order-lines';

/**
 * The two shared loops behind `cancelOrder`, `reorder` and `returnToCart`.
 *
 * `restoreOrderLinesToCart` runs in two modes: plain (`reorder` — a bare
 * product and quantity, hampers refused) and faithful (`returnToCart` —
 * gift wrap, the address the line still has, hampers). Plain mode must
 * stay bit-for-bit what `reorder` always did; `reorder-one-maker.spec.ts`
 * pins its call order. Expected values are reasoned, not recorded.
 */

const candle = {
  id: 'p1',
  name: 'Soy candle',
  moderationStatus: 'active',
  vendorId: 'vd1',
  kind: 'craft',
  isAvailable: true,
  weightOptions: [{ sku: 'sku-1', stock: 5 }],
};

function line(overrides: Record<string, unknown> = {}) {
  return {
    productId: 'p1',
    sku: 'sku-1',
    hamperId: null,
    name: 'Soy candle',
    quantity: 2,
    giftWrap: true,
    addressId: 'addr-1',
    ...overrides,
  } as never;
}

function db(overrides: { existingLine?: unknown; product?: unknown; keepable?: string[]; hamper?: unknown; otherMaker?: boolean } = {}) {
  const findFirst = jest.fn().mockImplementation(async (args: { where: Record<string, unknown> }) => {
    // `assertSameMaker`'s two probes carry a relation filter; the "is it
    // already in the basket" lookup carries a productId or hamperId.
    if ('product' in args.where) {
      return overrides.otherMaker ? { product: { vendorId: 'vd2', vendor: { name: 'Other Kitchen' } } } : null;
    }
    if ('hamper' in args.where) return null;
    return overrides.existingLine ?? null;
  });
  return {
    product: { findUnique: jest.fn().mockResolvedValue(overrides.product === undefined ? candle : overrides.product) },
    cartItem: { findFirst, create: jest.fn().mockResolvedValue({}), update: jest.fn().mockResolvedValue({}) },
    address: {
      findMany: jest.fn().mockResolvedValue((overrides.keepable ?? ['addr-1']).map((id) => ({ id }))),
    },
    hamper: { findUnique: jest.fn().mockResolvedValue(overrides.hamper ?? null) },
  };
}

describe('restockOrderLines', () => {
  it('increments stock by sku for every line that has one, and skips a hamper line', async () => {
    const tx = { weightOption: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) } };

    await restockOrderLines(tx as never, [
      { sku: 'sku-1', quantity: 2 },
      { sku: null, quantity: 1 }, // a hamper line never decremented anything
      { sku: 'sku-2', quantity: 3 },
    ]);

    expect(tx.weightOption.updateMany).toHaveBeenCalledTimes(2);
    expect(tx.weightOption.updateMany).toHaveBeenNthCalledWith(1, { where: { sku: 'sku-1' }, data: { stock: { increment: 2 } } });
    expect(tx.weightOption.updateMany).toHaveBeenNthCalledWith(2, { where: { sku: 'sku-2' }, data: { stock: { increment: 3 } } });
  });
});

describe('restoreOrderLinesToCart — plain mode (reorder)', () => {
  it('writes a bare product line: no wrap, no address', async () => {
    const d = db();
    const result = await restoreOrderLinesToCart(d as never, 'c1', [line()], { foodOrdersOpen: true });

    expect(d.cartItem.create).toHaveBeenCalledWith({
      data: { cartId: 'c1', productId: 'p1', sku: 'sku-1', quantity: 2, personalisation: null },
    });
    expect(d.address.findMany).not.toHaveBeenCalled();
    expect(result.added).toEqual([{ name: 'Soy candle', quantity: 2 }]);
  });

  it('refuses a hamper line, as reorder always did', async () => {
    const d = db();
    const result = await restoreOrderLinesToCart(
      d as never,
      'c1',
      [line({ productId: null, sku: null, hamperId: 'h1', name: 'Diwali box' })],
      { foodOrdersOpen: true },
    );
    expect(result.skipped).toEqual([{ name: 'Diwali box', reason: "Hampers can't be reordered — build a new one" }]);
    expect(d.hamper.findUnique).not.toHaveBeenCalled();
  });
});

describe('restoreOrderLinesToCart — faithful mode (return to cart)', () => {
  const faithful = { userId: 'u1', keepLineAddress: true };

  it('carries the gift wrap and the address the line still has', async () => {
    const d = db();
    await restoreOrderLinesToCart(d as never, 'c1', [line()], { foodOrdersOpen: true, faithful });

    expect(d.address.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['addr-1'] }, userId: 'u1', archivedAt: null },
      select: { id: true },
    });
    expect(d.cartItem.create).toHaveBeenCalledWith({
      data: { cartId: 'c1', productId: 'p1', sku: 'sku-1', quantity: 2, personalisation: null, giftWrap: true, addressId: 'addr-1' },
    });
  });

  it('checks each distinct address once, not once per line', async () => {
    const d = db();
    await restoreOrderLinesToCart(
      d as never,
      'c1',
      [line(), line({ sku: 'sku-1', addressId: 'addr-1' }), line({ addressId: null })],
      { foodOrdersOpen: true, faithful },
    );
    expect(d.address.findMany).toHaveBeenCalledTimes(1);
    expect(d.address.findMany.mock.calls[0][0].where.id).toEqual({ in: ['addr-1'] });
  });

  it('leaves the address off when the order overwrote it (keepLineAddress false)', async () => {
    const d = db();
    await restoreOrderLinesToCart(d as never, 'c1', [line()], {
      foodOrdersOpen: true,
      faithful: { userId: 'u1', keepLineAddress: false },
    });
    expect(d.address.findMany).not.toHaveBeenCalled();
    expect(d.cartItem.create).toHaveBeenCalledWith({ data: expect.objectContaining({ giftWrap: true, addressId: null }) });
  });

  it('drops an archived address instead of pinning the basket to it', async () => {
    const d = db({ keepable: [] });
    await restoreOrderLinesToCart(d as never, 'c1', [line()], { foodOrdersOpen: true, faithful });
    expect(d.cartItem.create).toHaveBeenCalledWith({ data: expect.objectContaining({ addressId: null }) });
  });

  it('merges into a line already in the basket and keeps that line’s own wrap and address', async () => {
    const d = db({ existingLine: { id: 'ci-1', quantity: 1 } });
    const result = await restoreOrderLinesToCart(d as never, 'c1', [line({ giftWrap: true })], { foodOrdersOpen: true, faithful });

    expect(d.cartItem.update).toHaveBeenCalledWith({ where: { id: 'ci-1' }, data: { quantity: 3 } });
    expect(d.cartItem.create).not.toHaveBeenCalled();
    expect(result.added).toEqual([{ name: 'Soy candle', quantity: 2 }]);
  });

  it('skips with the stock left when the merge would overshoot it, rather than clamping silently', async () => {
    // Basket holds 4 of 5; restoring 2 wants 6.
    const d = db({ existingLine: { id: 'ci-1', quantity: 4 } });
    const result = await restoreOrderLinesToCart(d as never, 'c1', [line()], { foodOrdersOpen: true, faithful });
    expect(result.skipped).toEqual([{ name: 'Soy candle', reason: 'Only 5 left' }]);
    expect(d.cartItem.update).not.toHaveBeenCalled();
  });

  it('says out of stock, not "only 0 left", when there is none', async () => {
    const d = db({ product: { ...candle, weightOptions: [{ sku: 'sku-1', stock: 0 }] } });
    const result = await restoreOrderLinesToCart(d as never, 'c1', [line()], { foodOrdersOpen: true, faithful });
    expect(result.skipped).toEqual([{ name: 'Soy candle', reason: 'Out of stock' }]);
  });

  it.each([
    ['a product that is gone', { product: null }, 'No longer sold'],
    ['a listing an admin took down', { product: { ...candle, moderationStatus: 'hidden' } }, undefined],
    ['a listing the maker paused today', { product: { ...candle, isAvailable: false } }, "The HomeKrafter isn't making this today"],
    ['a size no longer offered', { product: { ...candle, weightOptions: [{ sku: 'sku-9', stock: 5 }] } }, 'That size is no longer offered'],
    ['a different maker already in the basket', { otherMaker: true }, 'From a different maker than what is already in your basket'],
  ])('skips %s and never throws', async (_label, overrides, reason) => {
    const d = db(overrides as never);
    const result = await restoreOrderLinesToCart(d as never, 'c1', [line()], { foodOrdersOpen: true, faithful });
    expect(result.added).toEqual([]);
    expect(result.skipped).toHaveLength(1);
    if (reason) expect(result.skipped[0].reason).toBe(reason);
    expect(d.cartItem.create).not.toHaveBeenCalled();
  });

  it('skips food while food is closed', async () => {
    const d = db({ product: { ...candle, kind: 'food' } });
    const result = await restoreOrderLinesToCart(d as never, 'c1', [line()], { foodOrdersOpen: false, faithful });
    expect(result.skipped).toEqual([{ name: 'Soy candle', reason: 'Food orders are coming soon' }]);
  });

  it('restores the rest of the basket when one line is skipped — partial success is the expected outcome', async () => {
    const d = db();
    d.product.findUnique
      .mockResolvedValueOnce({ ...candle, isAvailable: false })
      .mockResolvedValueOnce({ ...candle, id: 'p2', name: 'Tea light', weightOptions: [{ sku: 'sku-2', stock: 9 }] });

    const result = await restoreOrderLinesToCart(
      d as never,
      'c1',
      [line(), line({ productId: 'p2', sku: 'sku-2', name: 'Tea light', quantity: 4, giftWrap: false })],
      { foodOrdersOpen: true, faithful },
    );

    expect(result.skipped.map((s) => s.name)).toEqual(['Soy candle']);
    expect(result.added).toEqual([{ name: 'Tea light', quantity: 4 }]);
  });

  describe('a hamper line', () => {
    const hamperRow = (overrides: Record<string, unknown> = {}) => ({
      id: 'h1',
      userId: 'u1',
      items: [{ product: { name: 'Jar', kind: 'craft', moderationStatus: 'active', isAvailable: true, vendorId: 'vd1' } }],
      ...overrides,
    });
    const hamperLine = () =>
      line({ productId: null, sku: null, hamperId: 'h1', name: 'Diwali box', quantity: 1, giftWrap: true, addressId: 'addr-1' });

    it('comes back as the same Hamper under a new cart line, wrap and address included', async () => {
      const d = db({ hamper: hamperRow() });
      const result = await restoreOrderLinesToCart(d as never, 'c1', [hamperLine()], { foodOrdersOpen: true, faithful });

      expect(d.cartItem.create).toHaveBeenCalledWith({
        data: { cartId: 'c1', hamperId: 'h1', quantity: 1, giftWrap: true, addressId: 'addr-1' },
      });
      expect(result.added).toEqual([{ name: 'Diwali box', quantity: 1 }]);
    });

    it('is skipped when it is somebody else’s hamper', async () => {
      const d = db({ hamper: hamperRow({ userId: 'someone-else' }) });
      const result = await restoreOrderLinesToCart(d as never, 'c1', [hamperLine()], { foodOrdersOpen: true, faithful });
      expect(result.skipped).toEqual([{ name: 'Diwali box', reason: 'No longer available' }]);
    });

    it('is skipped when a product inside it has been paused', async () => {
      const d = db({
        hamper: hamperRow({
          items: [{ product: { name: 'Jar', kind: 'craft', moderationStatus: 'active', isAvailable: false, vendorId: 'vd1' } }],
        }),
      });
      const result = await restoreOrderLinesToCart(d as never, 'c1', [hamperLine()], { foodOrdersOpen: true, faithful });
      expect(result.skipped).toEqual([{ name: 'Diwali box', reason: "The HomeKrafter isn't making this today" }]);
    });

    it('is skipped when the basket already holds a different maker', async () => {
      const d = db({ hamper: hamperRow(), otherMaker: true });
      const result = await restoreOrderLinesToCart(d as never, 'c1', [hamperLine()], { foodOrdersOpen: true, faithful });
      expect(result.skipped).toEqual([
        { name: 'Diwali box', reason: 'From a different maker than what is already in your basket' },
      ]);
    });
  });
});
