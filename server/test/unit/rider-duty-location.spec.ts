import { RiderDutyService } from '../../src/rider/rider-duty.service';
import { demandCellFor, isDemandCell, isZoneCell, parentZoneCell, zoneCellFor } from '../../src/rider/h3';

/**
 * `recordLocation()`'s write to `Rider.lastLat/lastLng/lastLocationAt`
 * must never regress the stored fix — dispatch and geofencing both trust
 * that column as "where the rider is right now". A stale/out-of-order
 * batch (a delayed retry carrying an older buffered run) landing after a
 * newer batch already updated the row must be a no-op on that column,
 * even though its own pings are still recorded.
 *
 * Since R4 round 3 a batch is kept only for a rider who is approved, online and
 * not asking to leave — the fixture below is such a rider, and the last block
 * proves each way of not being one drops the batch.
 */

const USER = { userId: 'u1', role: 'rider' as const };
const RIDER = { id: 'ri1', status: 'approved', isOnline: true, deletionRequestedAt: null };

function serviceWith(rider: Record<string, unknown> = RIDER, ownJobIds: string[] = []) {
  const createMany = jest.fn().mockResolvedValue({ count: 0 });
  const updateMany = jest.fn().mockResolvedValue({ count: 1 });
  const findUniqueOrThrow = jest.fn();
  const findJobs = jest.fn().mockResolvedValue(ownJobIds.map((id) => ({ id })));
  const prisma = {
    riderLocationPing: { createMany },
    rider: { updateMany, findUniqueOrThrow },
    deliveryJob: { findMany: findJobs },
  };
  const riders = { resolveRider: jest.fn().mockResolvedValue(rider) };
  const service = new RiderDutyService(prisma as never, riders as never);
  return { service, prisma, createMany, updateMany, findJobs };
}

function ping(recordedAt: string, overrides: Record<string, unknown> = {}) {
  return { lat: 30.7, lng: 76.78, accuracyM: 10, recordedAt, ...overrides };
}

describe('RiderDutyService.recordLocation — stale batch guard', () => {
  it('guards the fix update on the stored lastLocationAt, never a plain update', async () => {
    const { service, updateMany } = serviceWith();
    const recent = new Date().toISOString();

    await service.recordLocation(USER, { pings: [ping(recent)] } as never);

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: 'ri1',
        OR: [{ lastLocationAt: null }, { lastLocationAt: { lt: new Date(recent) } }],
      },
      // R7: the res-7 cell is written in this same guarded update, computed from
      // the very fix it describes (not a recorded value — the relation is the test).
      data: { lastLat: 30.7, lastLng: 76.78, lastLocationAt: new Date(recent), lastCell: zoneCellFor({ lat: 30.7, lng: 76.78 }) },
    });
  });

  it('still records the raw pings even when the fix update is guarded out', async () => {
    const { service, createMany, updateMany } = serviceWith();
    // Simulate the guard losing (an already-newer fix is stored): the
    // conditional update matches zero rows.
    updateMany.mockResolvedValue({ count: 0 });
    const older = new Date(Date.now() - 5 * 60 * 1000).toISOString();

    const result = await service.recordLocation(USER, { pings: [ping(older)] } as never);

    expect(createMany).toHaveBeenCalled();
    expect(result).toEqual({ accepted: 1, total: 1 });
  });

  it('picks the newest ping in the batch to guard and write with', async () => {
    const { service, updateMany } = serviceWith();
    const earlier = new Date(Date.now() - 60_000).toISOString();
    const later = new Date().toISOString();

    await service.recordLocation(
      USER,
      { pings: [ping(earlier, { lat: 1, lng: 1 }), ping(later, { lat: 2, lng: 2 })] } as never,
    );

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { lastLat: 2, lastLng: 2, lastLocationAt: new Date(later), lastCell: zoneCellFor({ lat: 2, lng: 2 }) },
      }),
    );
  });
});

describe('RiderDutyService.recordLocation — kept only for a rider who is approved, online and not asking to leave', () => {
  it.each([
    ['suspended', { ...RIDER, status: 'suspended' }],
    ['never approved (applied)', { ...RIDER, status: 'applied' }],
    ['deactivated', { ...RIDER, status: 'deactivated' }],
    ['offline', { ...RIDER, isOnline: false }],
    ['asking to close their account, with a stale online flag', { ...RIDER, deletionRequestedAt: new Date('2026-09-25T00:00:00.000Z') }],
  ])('drops the whole batch of a rider who is %s: answered 200 with accepted 0, nothing stored, the last-known position untouched', async (_label, rider) => {
    const { service, createMany, updateMany, findJobs } = serviceWith(rider);

    const result = await service.recordLocation(USER, { pings: [ping(new Date().toISOString()), ping(new Date().toISOString())] } as never);

    expect(result).toEqual({ accepted: 0, total: 2 });
    expect(createMany).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
    expect(findJobs).not.toHaveBeenCalled();
  });
});

describe('RiderDutyService.recordLocation — a ping’s jobId is honoured only for the rider’s own job', () => {
  it('stores somebody else’s or an unknown jobId as no job at all — one query for the distinct ids, never a foreign-key failure that loses the batch', async () => {
    const { service, createMany, findJobs } = serviceWith(RIDER, ['job-mine']);
    const now = new Date().toISOString();

    const result = await service.recordLocation(USER, {
      pings: [ping(now, { jobId: 'job-mine' }), ping(now, { jobId: 'job-mine' }), ping(now, { jobId: 'job-theirs' }), ping(now, { jobId: 'job-nobody' }), ping(now)],
    } as never);

    expect(result).toEqual({ accepted: 5, total: 5 });
    expect(findJobs).toHaveBeenCalledTimes(1);
    expect(findJobs).toHaveBeenCalledWith({
      where: { id: { in: ['job-mine', 'job-theirs', 'job-nobody'] }, riderId: 'ri1' },
      select: { id: true },
    });
    expect(createMany.mock.calls[0][0].data.map((row: { jobId: string | null }) => row.jobId)).toEqual(['job-mine', 'job-mine', null, null, null]);
  });

  it('asks nothing of the database when no ping names a job', async () => {
    const { service, findJobs } = serviceWith();
    await service.recordLocation(USER, { pings: [ping(new Date().toISOString())] } as never);
    expect(findJobs).not.toHaveBeenCalled();
  });
});

describe('RiderDutyService.recordLocation — the cells ride with the fix (R7)', () => {
  it('every stored ping carries its res-9 demand bucket, and the rider row its res-7 cell, computed from the same fix', async () => {
    const { service, createMany, updateMany } = serviceWith();
    const now = new Date().toISOString();

    await service.recordLocation(USER, { pings: [ping(now, { lat: 30.7418, lng: 76.7822 })] } as never);

    const row = createMany.mock.calls[0][0].data[0];
    expect(isDemandCell(row.cell)).toBe(true);
    expect(row.cell).toBe(demandCellFor({ lat: 30.7418, lng: 76.7822 }));
    const riderUpdate = updateMany.mock.calls[0][0].data;
    expect(isZoneCell(riderUpdate.lastCell)).toBe(true);
    // The bucket rolls up into the rider's tile, or a directly adjacent one (H3 hierarchy is not perfectly containing).
    expect(parentZoneCell(row.cell)).not.toBeNull();
  });

  it('the rider’s lastCell is the NEWEST ping’s cell, not the last one in the array', async () => {
    const { service, updateMany } = serviceWith();
    const earlier = new Date(Date.now() - 60_000).toISOString();
    const later = new Date().toISOString();
    // ~30 km apart: certainly different res-7 cells.
    await service.recordLocation(USER, {
      pings: [ping(later, { lat: 30.7418, lng: 76.7822 }), ping(earlier, { lat: 30.4, lng: 76.5 })],
    } as never);
    expect(updateMany.mock.calls[0][0].data.lastCell).toBe(zoneCellFor({ lat: 30.7418, lng: 76.7822 }));
  });

  it('a ping that cannot be placed is still stored, with no cell — a bad coordinate never costs the batch', async () => {
    const { service, createMany } = serviceWith();
    const now = new Date().toISOString();
    const result = await service.recordLocation(USER, { pings: [ping(now, { lat: 95, lng: 76.78 }), ping(now)] } as never);
    expect(result).toEqual({ accepted: 2, total: 2 });
    const rows = createMany.mock.calls[0][0].data;
    expect(rows[0].cell).toBeNull();
    expect(isDemandCell(rows[1].cell)).toBe(true);
  });
});
