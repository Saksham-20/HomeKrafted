import { isOnBreak, shopOnBreak, SHOP_ON_BREAK } from '../../src/common/shop-break';

describe('shop break', () => {
  const now = new Date('2026-12-13T10:00:00Z');

  it('is on break only while the return day is still ahead', () => {
    expect(isOnBreak({ onBreakUntil: null }, now)).toBe(false);
    expect(isOnBreak({ onBreakUntil: new Date('2026-12-20T00:00:00Z') }, now)).toBe(true);
    // Exclusive: the shop is open again at the moment it returns.
    expect(isOnBreak({ onBreakUntil: now }, now)).toBe(false);
    expect(isOnBreak({ onBreakUntil: new Date('2026-12-01T00:00:00Z') }, now)).toBe(false);
  });

  it('refuses with a code and a sentence naming the shop and the day', () => {
    const error = shopOnBreak('Fulwari Crochet', new Date('2026-12-19T18:30:00Z'));
    expect(error.getStatus()).toBe(409);
    expect(error.getResponse()).toEqual({
      code: SHOP_ON_BREAK,
      message: 'Fulwari Crochet is taking a break and is back on 20 December. You can order from them then.',
    });
  });
});
