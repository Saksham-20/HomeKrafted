import { OrderStatus } from '@prisma/client';
import { buyerOrderMessage, BuyerMessageContext, makerOrderMessage } from '../../src/orders/order-status-copy';
import { orderKind } from '../../src/orders/order-notifications.service';

/**
 * The copy a buyer actually reads as their order moves. Both rules here
 * are ones that had already stopped holding before anybody looked.
 */
describe('buyerOrderMessage', () => {
  const N = 'HK2114';

  it('says something for every status in the pipeline', () => {
    const statuses: OrderStatus[] = [
      'pending_payment',
      'placed',
      'confirmed',
      'packed',
      'shipped',
      'delivered',
      'cancelled',
      'returned',
    ];
    for (const status of statuses) {
      expect(buyerOrderMessage(status, N)).not.toBeNull();
    }
  });

  /**
   * The defect this file exists for. `placed` and `confirmed` shared a
   * branch, so a buyer got the identical message twice seconds apart —
   * once when their payment cleared, once when a HomeKrafter actually
   * accepted the order. The second is the one they are waiting for.
   */
  it.each<[string, BuyerMessageContext]>([
    ['plain', {}],
    ['food', { kind: 'food' }],
    ['craft', { kind: 'craft' }],
    ['a gift', { kind: 'craft', giftRecipientName: 'Meera' }],
  ])('never sends the same words for two different statuses (%s)', (_label, context) => {
    const seen = new Map<string, OrderStatus>();
    const statuses: OrderStatus[] = [
      'pending_payment',
      'placed',
      'confirmed',
      'packed',
      'shipped',
      'delivered',
      'cancelled',
      'returned',
    ];
    for (const status of statuses) {
      const message = buyerOrderMessage(status, N, context);
      if (!message) continue;
      const key = `${message.title}|${message.body}`;
      const clash = seen.get(key);
      expect(clash).toBeUndefined();
      seen.set(key, status);
    }
  });

  it('distinguishes "we took your money" from "somebody agreed to make it"', () => {
    const placed = buyerOrderMessage('placed', N)!;
    const confirmed = buyerOrderMessage('confirmed', N)!;
    expect(placed.title).not.toEqual(confirmed.title);
    // The acceptance is the event worth naming as one.
    expect(confirmed.title.toLowerCase()).toContain('accepted');
  });

  /**
   * One pipeline has carried food and craft since M20. A status line that
   * only makes sense for something edible is wrong for half the
   * catalogue — the `kitchen-copy.ts` rule in CLAUDE.md, applied to the
   * messages that actually leave the building.
   */
  it.each<[string, BuyerMessageContext]>([
    ['kind unknown', {}],
    ['a craft order', { kind: 'craft' }],
  ])('uses nothing that is only true of food when %s', (_label, context) => {
    const foodOnly = /\bkitchen\b|\bcook|\bfresh|\bstove\b|\bbake|\brecipe\b|\btasty\b|\bflavour/i;
    const statuses: OrderStatus[] = [
      'pending_payment',
      'placed',
      'confirmed',
      'packed',
      'shipped',
      'delivered',
      'cancelled',
      'returned',
    ];
    for (const status of statuses) {
      const message = buyerOrderMessage(status, N, context);
      if (!message) continue;
      expect(`${message.title} ${message.body}`).not.toMatch(foodOnly);
    }
  });

  it('speaks of a kitchen and cooking only on a food order (2026-12-01)', () => {
    expect(buyerOrderMessage('confirmed', N, { kind: 'food' })!.body).toMatch(/home kitchen.*cook it fresh/);
    expect(buyerOrderMessage('packed', N, { kind: 'food' })!.body).toMatch(/^Cooked and packed/);
    expect(buyerOrderMessage('confirmed', N, { kind: 'craft' })!.body).toMatch(/^The maker has accepted/);
  });

  it("names a gift's recipient on the way and at delivery, and only on a gift", () => {
    const gift = { kind: 'craft' as const, giftRecipientName: 'Meera' };
    expect(buyerOrderMessage('shipped', N, gift)!.body).toBe('Picked up and on its way to Meera.');
    expect(buyerOrderMessage('delivered', N, gift)!.body).toMatch(/^Delivered to Meera\./);
    expect(buyerOrderMessage('shipped', N, { kind: 'craft' })!.body).not.toMatch(/Meera/);
  });

  it('names the order in the title, which is what makes two of them tellable apart', () => {
    for (const status of ['placed', 'confirmed', 'packed', 'shipped', 'delivered'] as OrderStatus[]) {
      expect(buyerOrderMessage(status, N)!.title).toContain(N);
    }
  });
});

describe('makerOrderMessage — what a HomeKrafter hears when somebody else moves their order', () => {
  it('has a message for every status a payment, rider, courier or admin can set, naming the order', () => {
    for (const status of ['placed', 'confirmed', 'packed', 'shipped', 'delivered', 'returned'] as const) {
      const message = makerOrderMessage(status, 'HK-1042');
      expect(message?.title).toContain('HK-1042');
      expect(message?.body.length).toBeGreaterThan(0);
    }
  });

  it('stays silent for pending payment, and leaves cancelled to the stop-work message', () => {
    expect(makerOrderMessage('pending_payment', 'HK-1042')).toBeNull();
    expect(makerOrderMessage('cancelled', 'HK-1042')).toBeNull();
  });
});

describe('orderKind', () => {
  const food = { hamperId: null, product: { kind: 'food' as const } };
  const craft = { hamperId: null, product: { kind: 'craft' as const } };
  const hamper = { hamperId: 'h1', product: null };

  it('is food only when every line is food, craft when every line is craft or a hamper', () => {
    expect(orderKind([food, food])).toBe('food');
    expect(orderKind([craft, hamper])).toBe('craft');
  });

  it('is unknown for a mix or no lines, so the copy stays plain', () => {
    expect(orderKind([food, craft])).toBeUndefined();
    expect(orderKind([])).toBeUndefined();
  });
});
