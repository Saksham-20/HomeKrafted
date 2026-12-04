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
  createOrder,
  createProduct,
  resetDatabase,
} from './harness';

/**
 * The admin filters added 2026-12-04: a search on every queue that lacked
 * one, a rating and server-side flagged/hidden filter on reviews, one
 * named order status, and corporate vs bulk.
 *
 * Each one runs in SQL. The rule these assert is the one the earlier
 * pagination work set: a filter narrows the rows and `total`, never the
 * queue-wide counts above them.
 */
describe('admin filters', () => {
  let h: Harness;
  let admin: Actor;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  beforeEach(async () => {
    await resetDatabase(h);
    admin = await createActor(h, 'admin');
  });

  const get = (path: string) => h.api().get(`${API_PREFIX}${path}`).set(auth(admin)).expect(200);

  it('reviews: filters flagged, rating and text in SQL, and keeps the counts whole', async () => {
    const kitchen = await createKitchen(h);
    // One review per user per target — the table's unique key.
    const [a, b, c] = await Promise.all([createActor(h), createActor(h), createActor(h)]);
    const base = { targetType: 'vendor' as const, targetId: kitchen.vendor.id };
    await h.prisma.review.createMany({
      data: [
        { ...base, userId: a.userId, userName: 'Asha', rating: 5, title: 'Lovely candle', body: 'Smells of jasmine', flagged: true },
        { ...base, userId: b.userId, userName: 'Ravi', rating: 1, title: 'Late', body: 'Arrived cold' },
        { ...base, userId: c.userId, userName: 'Meera', rating: 5, title: 'Great', body: 'Would order again', hidden: true },
      ],
    });

    const flagged = await get('/admin/catalog/reviews?status=flagged');
    expect(flagged.body.items.map((r: { userName: string }) => r.userName)).toEqual(['Asha']);
    expect(flagged.body.total).toBe(1);
    // The badges are the table's, not the filter's.
    expect(flagged.body.summary).toEqual({ flagged: 1, hidden: 1 });

    const fiveStar = await get('/admin/catalog/reviews?rating=5');
    expect(fiveStar.body.total).toBe(2);

    const search = await get('/admin/catalog/reviews?q=JASMINE');
    expect(search.body.items.map((r: { userName: string }) => r.userName)).toEqual(['Asha']);

    await h.api().get(`${API_PREFIX}/admin/catalog/reviews?rating=6`).set(auth(admin)).expect(400);
  });

  it('orders: one named status, in the spelling the list returns, leaves other statuses out', async () => {
    const kitchen = await createKitchen(h);
    const category = await createCategory(h);
    const product = await createProduct(h, kitchen.vendor.id, category.id, { moderationStatus: 'active' });
    const buyer = await createActor(h, 'consumer');
    const address = await createAddress(h, buyer.userId);
    const item = { productId: product.id, name: product.name, price: 500 };
    await createOrder(h, { userId: buyer.userId, addressId: address.id, items: [item], status: 'shipped' });
    await createOrder(h, { userId: buyer.userId, addressId: address.id, items: [item], status: 'delivered' });
    await createOrder(h, { userId: buyer.userId, addressId: address.id, items: [item], status: 'pending_payment' });

    const shipped = await get('/admin/orders?status=shipped');
    expect(shipped.body.total).toBe(1);
    expect(shipped.body.items[0].status).toBe('shipped');

    const unpaid = await get('/admin/orders?status=pending-payment');
    expect(unpaid.body.total).toBe(1);

    await h.api().get(`${API_PREFIX}/admin/orders?status=teleported`).set(auth(admin)).expect(400);
  });

  it('support: searches subject and customer, and the queue counts do not move', async () => {
    const customer = await createActor(h, 'consumer');
    await h.prisma.supportTicket.createMany({
      data: [
        { userId: customer.userId, subject: 'Broken mug', channel: 'email', status: 'open' },
        { userId: customer.userId, subject: 'Refund please', channel: 'email', status: 'open' },
      ],
    });

    const res = await get('/admin/support/tickets?q=mug');
    expect(res.body.items.map((t: { subject: string }) => t.subject)).toEqual(['Broken mug']);
    expect(res.body.total).toBe(1);
    expect(res.body.summary.open).toBe(2);
  });

  it('corporate: narrows by type and by text', async () => {
    const row = {
      contactName: 'Priya',
      email: 'priya@example.test',
      phone: '9800000000',
      estimatedQuantity: 50,
      message: 'Hampers for the team',
    };
    await h.prisma.corporateInquiry.createMany({
      data: [
        { ...row, companyName: 'Acme Gifts', orderType: 'corporate', occasion: 'Diwali' },
        { ...row, companyName: 'Wedding Co', orderType: 'bulk', occasion: 'Wedding' },
      ],
    });

    const bulk = await get('/admin/corporate-inquiries?type=bulk');
    expect(bulk.body.items.map((i: { companyName: string }) => i.companyName)).toEqual(['Wedding Co']);

    const diwali = await get('/admin/corporate-inquiries?q=diwali');
    expect(diwali.body.items.map((i: { companyName: string }) => i.companyName)).toEqual(['Acme Gifts']);
    expect(diwali.body.summary.unworked).toBe(2);
  });

  it('wallet: a search narrows the rows and total, not the platform figures', async () => {
    const asha = await createActor(h, 'consumer');
    const ravi = await createActor(h, 'consumer');
    await h.prisma.user.update({ where: { id: asha.userId }, data: { name: 'Asha Verma' } });
    await h.prisma.user.update({ where: { id: ravi.userId }, data: { name: 'Ravi Kumar' } });

    const all = await get('/admin/wallet');
    const res = await get('/admin/wallet?q=asha');

    expect(res.body.balances.map((b: { userName: string }) => b.userName)).toEqual(['Asha Verma']);
    expect(res.body.total).toBe(1);
    expect(res.body.walletCount).toBe(all.body.walletCount);
  });

  it('every new search key is declared — the whitelist would 400 an undeclared one', async () => {
    for (const path of [
      '/admin/payouts?q=x',
      '/admin/support/tickets?q=x',
      '/admin/wallet?q=x',
      '/admin/corporate-inquiries?q=x',
      '/admin/interest-signups?q=x',
      '/admin/sellers?q=x',
    ]) {
      await get(path);
    }
  });
});
