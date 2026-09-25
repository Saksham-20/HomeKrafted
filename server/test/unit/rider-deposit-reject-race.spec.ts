import { ConflictException, NotFoundException } from '@nestjs/common';
import { AdminRiderDepositsService } from '../../src/admin/riders/deposits.service';

/**
 * R4 round 3. `reject` reads the deposit, then decides it with a guarded
 * `updateMany({ where: { id, status: 'pending' } })`. When two admins act on
 * the same deposit the loser's guard matches nothing — and the 409 it throws
 * must say what the deposit *is now*. It used the row read *before* the
 * update, which still said `pending`, so the loser was told 'This deposit is
 * already "pending"': false, and it hid that a colleague had just verified it.
 * `verify` re-reads and was right; `reject` was the one that was not.
 *
 * The interleaving cannot be made to happen on demand against a real database,
 * so the stub plays it: the first read answers `pending`, the update loses, and
 * the re-read answers what the winner wrote.
 */
function serviceWith(options: { firstRead: { status: string } | null; updateManyCount: number; nowStatus?: string }) {
  const findUnique = jest.fn().mockResolvedValue(options.firstRead && { id: 'dep-1', riderId: 'rider-1', ...options.firstRead });
  const findUniqueOrThrow = jest.fn().mockResolvedValue({ id: 'dep-1', riderId: 'rider-1', status: options.nowStatus ?? 'pending' });
  const updateMany = jest.fn().mockResolvedValue({ count: options.updateManyCount });
  const log = jest.fn().mockResolvedValue(undefined);
  const deliver = jest.fn().mockResolvedValue(undefined);
  const prisma = { riderDeposit: { findUnique, findUniqueOrThrow, updateMany }, rider: { findUnique: jest.fn() } };
  const service = new AdminRiderDepositsService(prisma as never, { log } as never, { deliver } as never, {} as never);
  return { service, updateMany, log, deliver };
}

describe('AdminRiderDepositsService.reject — a lost race reports what the deposit is now', () => {
  it('tells the loser it was already "verified" — not "pending", which is what the earlier read said — and records and sends nothing', async () => {
    const { service, log, deliver } = serviceWith({ firstRead: { status: 'pending' }, updateManyCount: 0, nowStatus: 'verified' });

    const attempt = service.reject('admin-2', 'dep-1', { reason: 'UTR does not match' });

    await expect(attempt).rejects.toBeInstanceOf(ConflictException);
    await expect(attempt).rejects.toThrow('This deposit is already "verified".');
    expect(log).not.toHaveBeenCalled();
    expect(deliver).not.toHaveBeenCalled();
  });

  it('says "rejected" when the winner rejected it too', async () => {
    const { service } = serviceWith({ firstRead: { status: 'pending' }, updateManyCount: 0, nowStatus: 'rejected' });
    await expect(service.reject('admin-2', 'dep-1', { reason: 'no' })).rejects.toThrow('This deposit is already "rejected".');
  });

  it('a deposit that does not exist is a 404, and nothing is written', async () => {
    const { service, updateMany } = serviceWith({ firstRead: null, updateManyCount: 0 });
    await expect(service.reject('admin-2', 'dep-1', { reason: 'no' })).rejects.toBeInstanceOf(NotFoundException);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('guards the decision on the deposit still being pending — the compare-and-set the message is about', async () => {
    const { service, updateMany } = serviceWith({ firstRead: { status: 'pending' }, updateManyCount: 0, nowStatus: 'verified' });
    await expect(service.reject('admin-2', 'dep-1', { reason: 'no' })).rejects.toBeInstanceOf(ConflictException);
    expect(updateMany.mock.calls[0][0].where).toEqual({ id: 'dep-1', status: 'pending' });
  });
});
