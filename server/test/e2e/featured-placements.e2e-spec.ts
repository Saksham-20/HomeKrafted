import {
  API_PREFIX,
  Actor,
  Harness,
  auth,
  createActor,
  createCategory,
  createHarness,
  createKitchen,
  createProduct,
  resetDatabase,
} from './harness';
import { FeaturedPlacementsService } from '../../src/admin/featured-placements.service';

/**
 * Paid featured placements (owner, 2026-12-13): admin-only. An admin records
 * a sale, the listing is featured until the paid period ends, and the end is
 * never shown to a buyer or the HomeKrafter.
 */
describe('paid featured placements', () => {
  let h: Harness;
  let admin: Actor;
  let seller: Actor;
  let productId: string;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  beforeEach(async () => {
    await resetDatabase(h);
    const kitchen = await createKitchen(h);
    seller = await createActor(h, 'seller', { sellerId: kitchen.seller.id });
    admin = await createActor(h, 'admin');
    const category = await createCategory(h);
    productId = (await createProduct(h, kitchen.vendor.id, category.id, { moderationStatus: 'active' })).id;
  });

  const sell = (actor: Actor, body: Record<string, unknown>) =>
    h.api().post(`${API_PREFIX}/admin/catalog/placements`).set(auth(actor)).send(body);

  it('features the listing until the paid period ends and keeps the money record', async () => {
    const res = await sell(admin, { productId, days: 7, amount: 499, reference: 'UPI 1234' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ productId, amount: 499, reference: 'UPI 1234', status: 'running' });

    const row = await h.prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(row.featured).toBe(true);
    expect(row.featuredUntil?.toISOString()).toBe(res.body.endsAt);

    const list = await h.api().get(`${API_PREFIX}/admin/catalog/placements`).set(auth(admin));
    expect(list.body.items).toHaveLength(1);
    expect(list.body.totalAmount).toBe(499);

    const featured = await h.api().get(`${API_PREFIX}/admin/catalog/featured`).set(auth(admin));
    expect(featured.body.items[0].featuredUntil).toBe(res.body.endsAt);
  });

  it('is hidden from the HomeKrafter and from buyers', async () => {
    await sell(admin, { productId, days: 7, amount: 499 });

    expect((await sell(seller, { productId, days: 7, amount: 0 })).status).toBe(403);
    expect((await h.api().get(`${API_PREFIX}/admin/catalog/placements`).set(auth(seller))).status).toBe(403);

    const mine = await h.api().get(`${API_PREFIX}/seller/listings/${productId}`).set(auth(seller));
    expect(mine.status).toBe(200);
    expect(JSON.stringify(mine.body)).not.toMatch(/featuredUntil|placement/i);
    const browse = await h.api().get(`${API_PREFIX}/products`);
    expect(browse.body.items.map((p: { id: string }) => p.id)).toContain(productId);
    expect(JSON.stringify(browse.body)).not.toMatch(/featuredUntil|placement/i);
  });

  it('takes the listing off the front once the period ends', async () => {
    const res = await sell(admin, { productId, days: 1, amount: 99 });
    const service = h.app.get(FeaturedPlacementsService);

    expect(await service.expire(new Date())).toBe(0);
    expect(await service.expire(new Date(Date.parse(res.body.endsAt) + 1))).toBe(1);

    const row = await h.prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(row).toMatchObject({ featured: false, featuredRank: null, featuredUntil: null });
  });

  it("does not put an end on a listing an admin featured with no end", async () => {
    await h.prisma.product.update({ where: { id: productId }, data: { featured: true, featuredRank: 1 } });
    await sell(admin, { productId, days: 3, amount: 0 });
    const row = await h.prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(row).toMatchObject({ featured: true, featuredRank: 1, featuredUntil: null });
  });

  it('refuses a listing that is not live, and bad terms', async () => {
    await h.prisma.product.update({ where: { id: productId }, data: { moderationStatus: 'hidden' } });
    expect((await sell(admin, { productId, days: 7, amount: 100 })).status).toBe(400);
    expect((await sell(admin, { productId: 'nope', days: 7, amount: 100 })).status).toBe(404);
    await h.prisma.product.update({ where: { id: productId }, data: { moderationStatus: 'active' } });
    expect((await sell(admin, { productId, days: 0, amount: 100 })).status).toBe(400);
    expect((await sell(admin, { productId, days: 91, amount: 100 })).status).toBe(400);
    expect((await sell(admin, { productId, days: 7, amount: -1 })).status).toBe(400);
  });

  it('removing it from the Featured list clears the paid end', async () => {
    await sell(admin, { productId, days: 7, amount: 499 });
    await h.api().put(`${API_PREFIX}/admin/catalog/featured`).set(auth(admin)).send({ productIds: [] });
    const row = await h.prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(row).toMatchObject({ featured: false, featuredUntil: null });
    const list = await h.api().get(`${API_PREFIX}/admin/catalog/placements`).set(auth(admin));
    expect(list.body.items[0].status).toBe('removed');
  });
});
