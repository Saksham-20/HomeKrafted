import { AdminRidersService } from '../../src/admin/riders/riders.service';

/**
 * `GET /admin/riders` pages with `skip`/`take`. An `ORDER BY` on a key that
 * ties gives Postgres no obligation to return the tied rows in the same
 * order twice, so a page boundary in the middle of a tie can show a rider
 * on both pages and another on neither. Every rider still `applied` has a
 * null `submittedAt` — the "Applying" view is one big tie — so the order
 * ends in `id`, which is unique.
 *
 * Measured on a local Postgres 15.17 while fixing this: 400 rows with the
 * same (null) key, twenty to a page, `ORDER BY key` alone showed 392
 * distinct riders of the 400 across the twenty pages (8 repeated, 8 never
 * shown); `ORDER BY key, id` showed all 400 exactly once.
 */
function serviceWith() {
  const findMany = jest.fn().mockResolvedValue([]);
  const prisma = {
    // `groupBy` is the status summary the list now carries (R4 round 2).
    rider: { findMany, count: jest.fn().mockResolvedValue(0), groupBy: jest.fn().mockResolvedValue([]) },
    deliveryZone: { findMany: jest.fn().mockResolvedValue([]) },
    user: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const config = { get: () => '/tmp/kyc' };
  const service = new AdminRidersService(prisma as never, {} as never, {} as never, {} as never, config as never);
  return { service, findMany };
}

describe('AdminRidersService.list — a stable order across pages', () => {
  it('orders the review queue by when the application was submitted and then by id, so tied riders keep one order on every page', async () => {
    const { service, findMany } = serviceWith();
    await service.list({ status: 'applied', page: 2, pageSize: 20 } as never);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }], skip: 20, take: 20 }),
    );
  });

  it('orders the deletion-request view by when the rider asked, oldest first, and then by id — not by when they first applied', async () => {
    const { service, findMany } = serviceWith();
    await service.list({ deletionRequested: true, page: 1, pageSize: 20 } as never);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ deletionRequestedAt: 'asc' }, { id: 'asc' }] }),
    );
  });

  it('a "deletionRequested=false" query is the ordinary review queue, ordered as one', async () => {
    const { service, findMany } = serviceWith();
    await service.list({ deletionRequested: false } as never);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ status: 'under_review' }), orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }] }),
    );
  });
});

/**
 * Which riders a request looks at when it names no status. The default is
 * the review queue, and only a request that is asking a *different* question
 * — a deletion request, a search, "all" — drops it: an admin phoning a rider
 * who is already approved must not be told there is no such rider.
 */
describe('AdminRidersService.list — what "no status" means', () => {
  const statusOf = (findMany: jest.Mock) => (findMany.mock.calls[0][0] as { where: { status?: string } }).where.status;

  it('is the review queue when nothing else is asked', async () => {
    const { service, findMany } = serviceWith();
    await service.list({} as never);
    expect(statusOf(findMany)).toBe('under_review');
  });

  it('is every status for a search, because the default is for browsing and not for finding somebody', async () => {
    const { service, findMany } = serviceWith();
    await service.list({ q: 'Ravi' } as never);
    expect(statusOf(findMany)).toBeUndefined();
  });

  it('is still narrowed by a status the caller chose, search or not', async () => {
    const { service, findMany } = serviceWith();
    await service.list({ q: 'Ravi', status: 'suspended' } as never);
    expect(statusOf(findMany)).toBe('suspended');
  });

  it('`status=all` is every status, said out loud', async () => {
    const { service, findMany } = serviceWith();
    await service.list({ status: 'all' } as never);
    expect(statusOf(findMany)).toBeUndefined();
  });

  it('a search matches the name, the phone with spaces and hyphens taken out, and the start of the id', async () => {
    const { service, findMany } = serviceWith();
    await service.list({ q: '+91 98765-43210' } as never);

    const where = (findMany.mock.calls[0][0] as { where: { OR: unknown[] } }).where;
    expect(where.OR).toEqual([
      { fullName: { contains: '+91 98765-43210', mode: 'insensitive' } },
      { user: { name: { contains: '+91 98765-43210', mode: 'insensitive' } } },
      { user: { phone: { contains: '+919876543210' } } },
      { id: { startsWith: '+91 98765-43210', mode: 'insensitive' } },
    ]);
  });
});
