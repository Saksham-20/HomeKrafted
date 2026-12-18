import { mapOrder, type OrderWithRelations } from '../../src/orders/order.mapper';
import { toOrderHistoryEntry } from '../../src/orders/order-history.util';

function order(items: Array<{ kind?: 'food' | 'craft'; hamperId?: string }>): OrderWithRelations {
  return {
    id: 'o1',
    orderNumber: 'HK1',
    userId: 'u1',
    status: 'confirmed',
    placedAt: new Date('2026-12-18T00:00:00Z'),
    subtotal: 100,
    total: 100,
    items: items.map((i, n) => ({
      id: `i${n}`,
      productId: i.hamperId ? null : `p${n}`,
      hamperId: i.hamperId ?? null,
      sku: null,
      name: `Item ${n}`,
      quantity: 1,
      price: 100,
      addressId: 'a1',
      giftWrap: false,
      personalisation: null,
      giftWrapFee: null,
      personalisationFee: null,
      product: i.kind ? { kind: i.kind } : null,
    })),
    shipments: [],
    shippingAddressIds: ['a1'],
  } as unknown as OrderWithRelations;
}

describe('orders say what they hold — food or gifts', () => {
  it('an all-food order is food, and each line carries its kind', () => {
    const mapped = mapOrder(order([{ kind: 'food' }, { kind: 'food' }]));
    expect(mapped.itemsKind).toBe('food');
    expect(mapped.items.map((i) => (i as { kind?: string }).kind)).toEqual(['food', 'food']);
  });

  it('crafts and hampers together are gifts', () => {
    expect(mapOrder(order([{ kind: 'craft' }, { hamperId: 'h1' }])).itemsKind).toBe('craft');
  });

  it('a mixed order, or one whose kinds were not loaded, stays neutral', () => {
    expect(mapOrder(order([{ kind: 'food' }, { kind: 'craft' }])).itemsKind).toBeUndefined();
    expect(mapOrder(order([{}])).itemsKind).toBeUndefined();
  });

  it('the history row carries the same kind', () => {
    const o = order([{ kind: 'craft' }]);
    expect(toOrderHistoryEntry(o, mapOrder(o)).itemsKind).toBe('craft');
  });
});
