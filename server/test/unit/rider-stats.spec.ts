import { recomputeDeliveredCount } from '../../src/rider/rider-stats';

/**
 * `Rider.deliveredCount` is the number of delivered jobs, counted from the
 * rows. The stub records exactly what was asked, so the two rules that
 * matter are visible: it counts `delivered` jobs of THIS rider, and it
 * writes the counted number rather than adding one.
 */
describe('recomputeDeliveredCount', () => {
  function stub(delivered: number) {
    const counted: unknown[] = [];
    const updated: unknown[] = [];
    const prisma = {
      deliveryJob: {
        count: jest.fn(async (args: unknown) => {
          counted.push(args);
          return delivered;
        }),
      },
      rider: {
        update: jest.fn(async (args: unknown) => {
          updated.push(args);
          return {};
        }),
      },
    };
    return { prisma, counted, updated };
  }

  it('counts this rider\'s delivered jobs, and only those', async () => {
    const { prisma, counted } = stub(3);
    await recomputeDeliveredCount(prisma as never, 'rider-1');
    expect(counted).toEqual([{ where: { riderId: 'rider-1', status: 'delivered' } }]);
  });

  it('writes the counted number, not the old value plus one', async () => {
    const { prisma, updated } = stub(3);
    const result = await recomputeDeliveredCount(prisma as never, 'rider-1');
    expect(result).toBe(3);
    expect(updated).toEqual([{ where: { id: 'rider-1' }, data: { deliveredCount: 3 } }]);
  });

  it('is idempotent: running it twice writes the same number twice', async () => {
    const { prisma, updated } = stub(2);
    await recomputeDeliveredCount(prisma as never, 'rider-1');
    await recomputeDeliveredCount(prisma as never, 'rider-1');
    expect(updated).toEqual([
      { where: { id: 'rider-1' }, data: { deliveredCount: 2 } },
      { where: { id: 'rider-1' }, data: { deliveredCount: 2 } },
    ]);
  });

  it('writes zero when nothing has been delivered (a recompute never invents a delivery)', async () => {
    const { prisma, updated } = stub(0);
    await recomputeDeliveredCount(prisma as never, 'rider-1');
    expect(updated).toEqual([{ where: { id: 'rider-1' }, data: { deliveredCount: 0 } }]);
  });
});
