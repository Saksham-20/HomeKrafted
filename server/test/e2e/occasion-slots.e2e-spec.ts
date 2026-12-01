import { expressOpen, istDateString } from '../../src/common/delivery/slots';
import {
  API_PREFIX,
  Actor,
  Harness,
  auth,
  createActor,
  createAddress,
  createCategory,
  createHarness,
  createKitchen,
  createProduct,
  resetDatabase,
} from './harness';

/**
 * Occasion delivery slots and the interest list (2026-11-29).
 *
 * The slot rules themselves are unit-tested (`delivery-slots.spec.ts`);
 * this is the wiring: a shelf flag reaching the cart line, a slot landing on
 * the shipment, the express fee landing in `shippingFee`, and the public
 * waitlist endpoint with its admin-only reader.
 */
describe('occasion delivery slots', () => {
  let h: Harness;
  let buyer: Actor;
  let addressId: string;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  beforeEach(async () => {
    await resetDatabase(h);
    buyer = await createActor(h);
    addressId = (await createAddress(h, buyer.userId)).id;
  });

  /** A basket of one craft listing, on a shelf flagged (or not) for scheduled delivery. */
  async function basket(scheduledDelivery: boolean) {
    const { vendor } = await createKitchen(h);
    const category = await createCategory(h);
    await h.prisma.category.update({ where: { id: category.id }, data: { scheduledDelivery } });
    const product = await createProduct(h, vendor.id, category.id, { price: 500, kind: 'craft' });
    const weight = await h.prisma.weightOption.findFirstOrThrow({ where: { productId: product.id } });
    const cart = await h.prisma.cart.create({ data: { userId: buyer.userId } });
    await h.prisma.cartItem.create({
      data: { cartId: cart.id, productId: product.id, sku: weight.sku, quantity: 1, addressId },
    });
  }

  const placeOrder = (body: Record<string, unknown>) =>
    h
      .api()
      .post(`${API_PREFIX}/orders`)
      .set(auth(buyer))
      .send({ defaultAddressId: addressId, paymentMethod: 'cod', ...body });

  it('flags the cart line and records the chosen day and slot on the shipment', async () => {
    await basket(true);
    const cart = await h.api().get(`${API_PREFIX}/cart`).set(auth(buyer)).expect(200);
    expect(cart.body.items[0].scheduledDelivery).toBe(true);

    const day = istDateString(new Date(), 2);
    const res = await placeOrder({ shipments: [{ addressId, deliveryDate: day, deliverySlot: 'evening' }] });
    expect(res.status).toBe(201);
    expect(res.body.shipments[0]).toMatchObject({ addressId, deliverySlot: 'evening' });
    expect(res.body.shipments[0].deliveryDate.slice(0, 10)).toBe(day);
    expect(res.body.expressDelivery).toBe(false);
  });

  it('refuses a slot on a basket whose shelf has none to offer', async () => {
    await basket(false);
    const res = await placeOrder({
      shipments: [{ addressId, deliveryDate: istDateString(new Date(), 2), deliverySlot: 'morning' }],
    });
    expect(res.status).toBe(400);
    expect(await h.prisma.order.count()).toBe(0);
  });

  it('refuses express while its fee is 0 (the default)', async () => {
    await basket(true);
    const res = await placeOrder({ express: true, shipments: [] });
    expect(res.status).toBe(400);
  });

  it('charges the express fee inside shippingFee once it is set — or refuses past the cutoff', async () => {
    await basket(true);
    await h.prisma.platformSetting.create({ data: { key: 'expressDeliveryFee', value: '149' } });
    h.settings.invalidateCache();

    const res = await placeOrder({ express: true, shipments: [] });
    if (expressOpen(new Date())) {
      expect(res.status).toBe(201);
      expect(res.body.expressDelivery).toBe(true);
      expect(res.body.shipments[0]).toMatchObject({ deliverySlot: 'express' });
      // Delivery itself is free under the default settings; express is the whole fee.
      expect(res.body.shippingFee).toBe(149);
      expect(res.body.total).toBe(res.body.subtotal + 149);
    } else {
      expect(res.status).toBe(400);
      expect(res.body.message ?? JSON.stringify(res.body)).toMatch(/closes at 5 PM/);
    }
  });
});

describe('interest signups', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  beforeEach(async () => {
    await resetDatabase(h);
  });

  const signUp = (body: Record<string, unknown>) =>
    h.api().post(`${API_PREFIX}/interest-signups`).send(body);

  it('takes an ask without signing in, once per person per topic', async () => {
    const first = await signUp({ topic: 'app', email: 'Asha@Example.com' }).expect(201);
    const again = await signUp({ topic: 'app', email: 'asha@example.com' }).expect(201);
    expect(again.body.id).toBe(first.body.id);
    await signUp({ topic: 'salt_magic', email: 'asha@example.com' }).expect(201);
    expect(await h.prisma.interestSignup.count()).toBe(2);
  });

  it('refuses an ask with no way to reach the person, or an unknown topic', async () => {
    await signUp({ topic: 'franchise', name: 'Ravi', city: 'Mohali' }).expect(400);
    await signUp({ topic: 'laundry', email: 'a@b.co' }).expect(400);
  });

  it('lists the asks to an admin and to nobody else', async () => {
    // Seeded, not posted: the public route's own 5-a-minute throttle is
    // wanted behaviour, and the two tests above have spent it (the
    // corporate-quotes spec's rule — setup does not use the front door).
    await h.prisma.interestSignup.create({
      data: { topic: 'franchise', name: 'Ravi', phone: '+919876543210', city: 'Mohali' },
    });
    const shopper = await createActor(h);
    await h.api().get(`${API_PREFIX}/admin/interest-signups`).set(auth(shopper)).expect(403);

    const admin = await createActor(h, 'admin');
    const res = await h.api().get(`${API_PREFIX}/admin/interest-signups?topic=franchise`).set(auth(admin)).expect(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ topic: 'franchise', phone: '+919876543210', city: 'Mohali' });
    expect(res.body.counts).toEqual({ franchise: 1 });
  });
});
