import type { Notification } from '@prisma/client';
import { collapseDeliveries, siblingIds } from '../../src/notifications/inbox-collapse';
import { NotificationsDeliveryService } from '../../src/notifications/notifications-delivery.service';

const T0 = new Date('2026-12-18T10:00:00.000Z').getTime();

function row(id: string, channel: string, over: Partial<Notification> = {}): Notification {
  return {
    id,
    userId: 'u1',
    channel,
    category: 'order',
    title: 'New order HK-1001',
    body: '2 items',
    refType: 'sellerOrder',
    refId: 'o1',
    read: false,
    createdAt: new Date(T0),
    ...over,
  } as Notification;
}

describe('inbox: one entry per event, not per channel', () => {
  it('shows one entry for an event sent by email, WhatsApp and in-app — the in-app copy', () => {
    const rows = [row('e', 'email'), row('w', 'whatsapp', { createdAt: new Date(T0 + 2_000) }), row('i', 'inapp')];
    const shown = collapseDeliveries(rows);
    expect(shown).toHaveLength(1);
    expect(shown[0].id).toBe('i');
  });

  it('stays unread while any copy is unread', () => {
    const shown = collapseDeliveries([row('e', 'email'), row('i', 'inapp', { read: true })]);
    expect(shown[0].read).toBe(false);
  });

  it('keeps different events apart, including the same text an hour later', () => {
    const rows = [
      row('a', 'inapp'),
      row('b', 'inapp', { title: 'Order HK-1001 was cancelled' }),
      row('c', 'inapp', { createdAt: new Date(T0 - 3_600_000) }),
      row('d', 'inapp', { refId: 'o2' }),
    ];
    expect(collapseDeliveries(rows).map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('marks every copy of the event, and nothing else', () => {
    const target = row('i', 'inapp');
    const candidates = [target, row('e', 'email'), row('x', 'email', { body: 'other' })];
    expect(siblingIds(target, candidates).sort()).toEqual(['e', 'i']);
  });
});

describe("HomeKrafter order emails open the seller's order, not the buyer's", () => {
  function service() {
    const config = { get: jest.fn().mockReturnValue('https://homekrafted.in') };
    return new NotificationsDeliveryService({} as never, {} as never, {} as never, {} as never, config as never);
  }
  const linkFor = (s: NotificationsDeliveryService, input: object) =>
    (s as unknown as { linkFor: (i: object) => { label: string; url: string } }).linkFor(input);

  it('sellerOrder → /seller/orders/:id', () => {
    expect(linkFor(service(), { category: 'order', refType: 'sellerOrder', refId: 'o1' })).toEqual({
      label: 'Open the order',
      url: 'https://homekrafted.in/seller/orders/o1',
    });
  });

  it('a buyer order still says Track your order', () => {
    expect(linkFor(service(), { category: 'order', refType: 'order', refId: 'o1' }).url).toBe(
      'https://homekrafted.in/account/orders/o1',
    );
  });
});
