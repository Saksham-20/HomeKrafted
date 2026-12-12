import { resolveCartLines } from '../../src/common/pricing/resolve-cart-line';
import type { CommissionRate } from '../../src/common/pricing/commission';

/**
 * Gift wrap and G4 personalisation (2026-12-13), priced in the one function
 * a basket and the order made from it both go through.
 */
const RATE: CommissionRate = { pct: 20, gstPct: 18, enabled: true };
const EXTRAS = { giftWrapFee: 40 };

function productRow(over: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    name: 'Engraved mug',
    kind: 'craft',
    isPersonalisable: true,
    personalisationFee: 50,
    images: [],
    weightOptions: [{ sku: 's1', label: 'One', price: 100, stock: 5 }],
    vendor: { discountPct: null, discountEndsAt: null, name: 'Maker', slug: 'maker', location: 'Mohali' },
    category: { scheduledDelivery: false, parent: null },
    categories: [],
    dietary: [],
    ...over,
  };
}

function db(product = productRow()) {
  return {
    product: { findMany: jest.fn().mockResolvedValue([product]) },
    hamper: { findMany: jest.fn().mockResolvedValue([]) },
  } as never;
}

const item = (over: Record<string, unknown> = {}) => ({
  id: 'ci1',
  productId: 'p1',
  sku: 's1',
  hamperId: null,
  quantity: 2,
  giftWrap: false,
  personalisation: null,
  addressId: null,
  ...over,
});

describe('line extras', () => {
  it('gift wrap adds the fee per unit to the price and to the maker, with no commission', async () => {
    const [plain] = await resolveCartLines(db(), [item()], RATE, EXTRAS);
    const [wrapped] = await resolveCartLines(db(), [item({ giftWrap: true })], RATE, EXTRAS);

    expect(wrapped.unitPrice - plain.unitPrice).toBe(40);
    expect(wrapped.unitSellerAmount - plain.unitSellerAmount).toBe(40);
    expect(wrapped.unitCommission).toBe(plain.unitCommission);
    expect(wrapped.unitGiftWrapFee).toBe(40);
    expect(wrapped.lineTotal).toBe(Math.round(wrapped.unitPrice * 2 * 100) / 100);
  });

  it('a 0 fee is wrap offered for nothing — the line is unchanged', async () => {
    const [plain] = await resolveCartLines(db(), [item()], RATE, { giftWrapFee: 0 });
    const [wrapped] = await resolveCartLines(db(), [item({ giftWrap: true })], RATE, { giftWrapFee: 0 });
    expect(wrapped.unitPrice).toBe(plain.unitPrice);
  });

  it('personalisation adds the maker fee to their base, marked up like the price (D11)', async () => {
    const [plain] = await resolveCartLines(db(), [item()], RATE, EXTRAS);
    const [named] = await resolveCartLines(db(), [item({ personalisation: '  Asha  ' })], RATE, EXTRAS);

    expect(named.personalisation).toBe('Asha');
    expect(named.unitSellerAmount - plain.unitSellerAmount).toBe(50);
    expect(named.unitCommission).toBeGreaterThan(plain.unitCommission);
    expect(named.unitPersonalisationFee).toBeGreaterThan(50);
  });

  it('prices no personalisation on a listing that does not take it, or when it is blank', async () => {
    const [plain] = await resolveCartLines(db(), [item()], RATE, EXTRAS);
    const [notTaken] = await resolveCartLines(
      db(productRow({ isPersonalisable: false })),
      [item({ personalisation: 'Asha' })],
      RATE,
      EXTRAS,
    );
    const [blank] = await resolveCartLines(db(), [item({ personalisation: '   ' })], RATE, EXTRAS);

    for (const line of [notTaken, blank]) {
      expect(line.unitPrice).toBe(plain.unitPrice);
      expect(line.personalisation).toBeUndefined();
      expect(line.unitPersonalisationFee).toBe(0);
    }
  });
});
