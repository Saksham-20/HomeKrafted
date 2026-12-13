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
import { BackInStockService } from '../../src/wishlist/back-in-stock.service';

/** Back-in-stock alerts (2026-12-13): a saved listing that sold out is announced once when it can be bought again. */
describe('back-in-stock alerts', () => {
  let h: Harness;
  let shopper: Actor;
  let productId: string;
  let vendorId: string;
  let sweep: () => Promise<{ marked: number; told: number }>;

  beforeAll(async () => {
    h = await createHarness();
    const service = h.app.get(BackInStockService);
    sweep = () => service.sweep(new Date());
  });

  afterAll(async () => {
    await h.close();
  });

  beforeEach(async () => {
    await resetDatabase(h);
    const kitchen = await createKitchen(h);
    vendorId = kitchen.vendor.id;
    shopper = await createActor(h, 'consumer');
    const category = await createCategory(h);
    productId = (await createProduct(h, vendorId, category.id, { moderationStatus: 'active' })).id;
  });

  const setStock = (stock: number) => h.prisma.weightOption.updateMany({ where: { productId }, data: { stock } });
  const save = () => h.api().post(`${API_PREFIX}/wishlist/items`).set(auth(shopper)).send({ productId });
  const alerts = () =>
    h.prisma.notification.findMany({ where: { userId: shopper.userId, refType: 'product' } });

  it('tells a shopper once when a saved listing comes back', async () => {
    expect([200, 201]).toContain((await save()).status);
    await setStock(0);
    expect(await sweep()).toEqual({ marked: 1, told: 0 });
    expect(await alerts()).toHaveLength(0);

    await setStock(5);
    expect((await sweep()).told).toBe(1);
    const sent = await alerts();
    expect(sent.length).toBeGreaterThan(0);
    expect(sent[0].title).toMatch(/is back$/);

    expect((await sweep()).told).toBe(0);
  });

  it('marks a listing saved while sold out at once', async () => {
    await setStock(0);
    await save();
    await setStock(3);
    expect((await sweep()).told).toBe(1);
  });

  it('waits while the listing cannot be bought: paused, hidden or shop on a break', async () => {
    await setStock(0);
    await save();
    await setStock(3);
    await h.prisma.vendor.update({ where: { id: vendorId }, data: { onBreakUntil: new Date(Date.now() + 86_400_000) } });
    expect((await sweep()).told).toBe(0);
    await h.prisma.vendor.update({ where: { id: vendorId }, data: { onBreakUntil: null } });
    await h.prisma.product.update({ where: { id: productId }, data: { isAvailable: false } });
    expect((await sweep()).told).toBe(0);
    await h.prisma.product.update({ where: { id: productId }, data: { isAvailable: true } });
    expect((await sweep()).told).toBe(1);
  });

  it('says nothing about a listing that never ran out', async () => {
    await save();
    expect(await sweep()).toEqual({ marked: 0, told: 0 });
  });
});
