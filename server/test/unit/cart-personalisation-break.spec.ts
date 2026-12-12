import { CartService } from '../../src/cart/cart.service';

/** `POST /cart/items` — G4 personalisation and shop breaks (2026-12-13). */
function cartWith(product: Record<string, unknown>, inCart: Record<string, unknown>[] = []) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue(undefined),
    cartItem: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue(inCart),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const prisma = {
    cart: { findUnique: jest.fn().mockResolvedValue({ id: 'c1', userId: 'u1' }), update: jest.fn() },
    product: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'p1',
        kind: 'craft',
        vendorId: 'v1',
        moderationStatus: 'active',
        isPersonalisable: true,
        personalisationMaxChars: 10,
        weightOptions: [{ sku: 's1', stock: 5 }],
        vendor: { name: 'Fulwari Crochet', onBreakUntil: null },
        ...product,
      }),
    },
    $transaction: jest.fn().mockImplementation((fn: (t: unknown) => unknown) => fn(tx)),
  };
  const settings = { get: jest.fn().mockResolvedValue({ foodOrdersOpen: true, giftWrapFee: 40 }) };
  const service = new CartService(prisma as never, settings as never);
  // The read-back after a write is not what these cases are about.
  jest.spyOn(service, 'getCart').mockResolvedValue({} as never);
  return { service, tx };
}

const add = (personalisation?: string) => ({ productId: 'p1', sku: 's1', quantity: 1, personalisation });

describe('personalisation', () => {
  it('is stored, trimmed, on its own line', async () => {
    const { service, tx } = cartWith({});
    await service.addItem('u1', add('  Asha '));
    expect(tx.cartItem.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ personalisation: 'Asha', quantity: 1 }),
    });
  });

  it('a second name on the same product is a second line, not more of the first', async () => {
    const { service, tx } = cartWith({}, [{ id: 'ci1', quantity: 1, personalisation: 'Asha' }]);
    await service.addItem('u1', add('Meera'));
    expect(tx.cartItem.update).not.toHaveBeenCalled();
    expect(tx.cartItem.create).toHaveBeenCalledWith({ data: expect.objectContaining({ personalisation: 'Meera' }) });
  });

  it('the same name adds to its line', async () => {
    const { service, tx } = cartWith({}, [{ id: 'ci1', quantity: 1, personalisation: 'Asha' }]);
    await service.addItem('u1', add('Asha'));
    expect(tx.cartItem.update).toHaveBeenCalledWith({ where: { id: 'ci1' }, data: { quantity: 2 } });
  });

  it('stock is shared across the lines of one size', async () => {
    const { service } = cartWith({}, [{ id: 'ci1', quantity: 5, personalisation: 'Asha' }]);
    await expect(service.addItem('u1', add('Meera'))).rejects.toThrow('Only 5 in stock');
  });

  it("is refused on a listing that doesn't take it, and past the maker's limit", async () => {
    await expect(cartWith({ isPersonalisable: false }).service.addItem('u1', add('Asha'))).rejects.toThrow(
      "can't be personalised",
    );
    await expect(cartWith({}).service.addItem('u1', add('Asha and Meera'))).rejects.toThrow('10 characters');
  });
});

describe('shop break', () => {
  it('refuses with SHOP_ON_BREAK while the return day is ahead', async () => {
    const back = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const { service, tx } = cartWith({ vendor: { name: 'Fulwari Crochet', onBreakUntil: back } });
    await expect(service.addItem('u1', add())).rejects.toMatchObject({
      response: { code: 'SHOP_ON_BREAK' },
    });
    expect(tx.cartItem.create).not.toHaveBeenCalled();
  });

  it('sells again once the day has passed', async () => {
    const past = new Date(Date.now() - 60 * 1000);
    const { service, tx } = cartWith({ vendor: { name: 'Fulwari Crochet', onBreakUntil: past } });
    await service.addItem('u1', add());
    expect(tx.cartItem.create).toHaveBeenCalled();
  });
});
