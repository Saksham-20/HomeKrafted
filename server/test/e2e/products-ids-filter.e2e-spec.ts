import {
  API_PREFIX,
  Harness,
  createCategory,
  createHarness,
  createKitchen,
  createProduct,
  resetDatabase,
} from './harness';

/** `GET /products?ids=` (2026-12-13) — the shopper's "Recently viewed" shelf asks for its own few listings. */
describe('GET /products?ids=', () => {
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

  it('returns only the named live listings', async () => {
    const kitchen = await createKitchen(h);
    const category = await createCategory(h);
    const a = await createProduct(h, kitchen.vendor.id, category.id, { moderationStatus: 'active' });
    const b = await createProduct(h, kitchen.vendor.id, category.id, { moderationStatus: 'active' });
    await createProduct(h, kitchen.vendor.id, category.id, { moderationStatus: 'active' });
    const hidden = await createProduct(h, kitchen.vendor.id, category.id, { moderationStatus: 'hidden' });

    const res = await h.api().get(`${API_PREFIX}/products`).query({ ids: `${a.id},${b.id},${hidden.id},nope` });
    expect(res.status).toBe(200);
    expect(res.body.items.map((p: { id: string }) => p.id).sort()).toEqual([a.id, b.id].sort());
  });

  it('refuses an absurdly long list', async () => {
    const res = await h.api().get(`${API_PREFIX}/products`).query({ ids: 'x'.repeat(2001) });
    expect(res.status).toBe(400);
  });
});
