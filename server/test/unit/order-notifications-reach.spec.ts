import { OrderNotificationsService } from '../../src/orders/order-notifications.service';

/**
 * Who hears about an order, and on what number (2026-11-21).
 *
 * - A HomeKrafter is told when somebody else moves their order (payment,
 *   rider, courier, admin) — `notifyHomeKraftersOfStatus`.
 * - A buyer with no phone on their account (email signup) is still reached
 *   on WhatsApp/SMS through the phone on their own delivery address — but
 *   never on a gift, whose address is the recipient's.
 */
function serviceWith(order: unknown, addressPhone: string | null = '+919876500001') {
  const deliver = jest.fn().mockResolvedValue(undefined);
  const findFirst = jest.fn().mockResolvedValue(addressPhone ? { phone: addressPhone } : null);
  const prisma = { order: { findUnique: jest.fn().mockResolvedValue(order) }, deliveryJob: { findUnique: jest.fn().mockResolvedValue(order) }, address: { findFirst } };
  const config = { get: jest.fn().mockReturnValue('https://homekrafted.in') };
  const service = new OrderNotificationsService(prisma as never, { deliver } as never, config as never);
  return { service, deliver, findFirst };
}

const BUYER_ORDER = { id: 'ord-1', userId: 'buyer-1', orderNumber: 'HK-2001', deliveryMode: null, pickupSpot: null, shippingAddressIds: ['addr-1'], items: [] };
const line = (userId: string, vendorId = `v-${userId}`) => ({ name: 'Ragi Cookies', quantity: 1, product: { vendor: { id: vendorId, seller: { userId } } }, hamper: null });

describe('notifyHomeKraftersOfStatus', () => {
  it('tells every maker in the order, once each, with the order named', async () => {
    const { service, deliver } = serviceWith({ id: 'ord-1', orderNumber: 'HK-2001', items: [line('s-a'), line('s-a'), line('s-b')] });

    await service.notifyHomeKraftersOfStatus('ord-1', 'delivered');

    expect(deliver.mock.calls.map((c) => c[0].userId).sort()).toEqual(['s-a', 's-b']);
    expect(deliver.mock.calls[0][0]).toMatchObject({ category: 'order', title: 'Order HK-2001 delivered', refId: 'ord-1' });
  });

  it('says nothing for pending payment', async () => {
    const { service, deliver } = serviceWith({ id: 'ord-1', orderNumber: 'HK-2001', items: [line('s-a')] });
    await service.notifyHomeKraftersOfStatus('ord-1', 'pending_payment');
    expect(deliver).not.toHaveBeenCalled();
  });

  it('when one HomeKrafter moves a shared order, tells only the others, in co-maker words', async () => {
    const { service, deliver } = serviceWith({ id: 'ord-1', orderNumber: 'HK-2001', items: [line('s-a'), line('s-b')] });

    await service.notifyHomeKraftersOfStatus('ord-1', 'packed', 'v-s-a');

    expect(deliver.mock.calls.map((c) => c[0].userId)).toEqual(['s-b']);
    expect(deliver.mock.calls[0][0].title).toBe('Order HK-2001 marked packed by another HomeKrafter');
  });

  it('a HomeKrafter alone on the order hears nothing about their own move', async () => {
    const { service, deliver } = serviceWith({ id: 'ord-1', orderNumber: 'HK-2001', items: [line('s-a')] });
    await service.notifyHomeKraftersOfStatus('ord-1', 'confirmed', 'v-s-a');
    expect(deliver).not.toHaveBeenCalled();
  });

  it('routes cancelled to the stop-work message', async () => {
    const { service, deliver } = serviceWith({ id: 'ord-1', orderNumber: 'HK-2001', items: [line('s-a')] });
    await service.notifyHomeKraftersOfStatus('ord-1', 'cancelled');
    expect(deliver.mock.calls[0][0].title).toBe('Order HK-2001 was cancelled');
  });
});

describe('buyer fallback phone', () => {
  it("passes the buyer's own delivery-address phone, looked up only among their addresses", async () => {
    const { service, deliver, findFirst } = serviceWith({ ...BUYER_ORDER, giftIsGift: false });

    await service.notifyBuyerOfStatus('ord-1', 'shipped');

    expect(findFirst).toHaveBeenCalledWith({ where: { id: { in: ['addr-1'] }, userId: 'buyer-1' }, select: { phone: true } });
    expect(deliver.mock.calls[0][0].fallbackPhone).toBe('+919876500001');
  });

  it("never uses a gift order's address — that phone is the recipient's", async () => {
    const { service, deliver, findFirst } = serviceWith({ ...BUYER_ORDER, giftIsGift: true });

    await service.notifyBuyerOfStatus('ord-1', 'shipped');

    expect(findFirst).not.toHaveBeenCalled();
    expect(deliver.mock.calls[0][0].fallbackPhone).toBeUndefined();
  });
});

describe('notifyBuyerOfDeliveryCode', () => {
  it("sends the job's doorstep code to the buyer as an order message", async () => {
    const { service, deliver } = serviceWith({ deliveryOtp: '4821', order: { ...BUYER_ORDER, giftIsGift: false } });

    await service.notifyBuyerOfDeliveryCode('job-1');

    expect(deliver.mock.calls[0][0]).toMatchObject({ userId: 'buyer-1', category: 'order', fallbackPhone: '+919876500001' });
    expect(deliver.mock.calls[0][0].body).toContain('code 4821');
  });

  it('sends nothing for a job without a code', async () => {
    const { service, deliver } = serviceWith({ deliveryOtp: null, order: BUYER_ORDER });
    await service.notifyBuyerOfDeliveryCode('job-1');
    expect(deliver).not.toHaveBeenCalled();
  });
});
