import { Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  FIRST_PURGE_DELAY_MS,
  PING_RETENTION_DAYS,
  PURGE_INTERVAL_MS,
  RiderLocationRetentionService,
} from '../../src/rider/location-retention.service';
import { stripComments } from './strip-comments';

/**
 * A rider's location history is kept for 30 days and then deleted — the
 * privacy policy says so in writing. The purge used to ride on the dispatch
 * tick, which only runs when RIDER_DISPATCH_ENABLED is on, so with dispatch
 * off (every box until riders are live) nothing was ever deleted.
 */
beforeEach(() => {
  // The service logs what it purged and what failed; that is not test output.
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

function serviceWith(count = 0) {
  const deleteMany = jest.fn().mockResolvedValue({ count });
  const prisma = { riderLocationPing: { deleteMany } };
  return { service: new RiderLocationRetentionService(prisma as never), deleteMany };
}

describe('RiderLocationRetentionService.purge', () => {
  // now = 2026-09-25T12:00:00Z; 30 days earlier is 2026-08-26T12:00:00Z (25 days back is 31 Aug, 5 more is 26 Aug).
  const now = new Date('2026-09-25T12:00:00.000Z');

  it('deletes pings recorded strictly before now − 30 days, and says how many', async () => {
    const { service, deleteMany } = serviceWith(7);

    await expect(service.purge(now)).resolves.toBe(7);

    expect(PING_RETENTION_DAYS).toBe(30);
    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({ where: { recordedAt: { lt: new Date('2026-08-26T12:00:00.000Z') } } });
  });

  it('reads no clock: the same instant always gives the same cutoff', async () => {
    const { service, deleteMany } = serviceWith();
    await service.purge(new Date('2026-01-31T00:00:00.000Z'));
    // 30 days before 31 January is 1 January.
    expect(deleteMany).toHaveBeenCalledWith({ where: { recordedAt: { lt: new Date('2026-01-01T00:00:00.000Z') } } });
  });
});

describe('RiderLocationRetentionService timers', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('arms itself on start-up with no configuration at all, purges ten minutes in and then every hour', async () => {
    const { service, deleteMany } = serviceWith();
    expect(service.isScheduled()).toBe(false);

    service.onModuleInit();
    expect(service.isScheduled()).toBe(true);
    expect(deleteMany).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(FIRST_PURGE_DELAY_MS);
    expect(deleteMany).toHaveBeenCalledTimes(1); // the first run, 10 minutes after boot

    await jest.advanceTimersByTimeAsync(PURGE_INTERVAL_MS - FIRST_PURGE_DELAY_MS);
    expect(deleteMany).toHaveBeenCalledTimes(2); // the first hourly tick, at the 1-hour mark

    await jest.advanceTimersByTimeAsync(PURGE_INTERVAL_MS);
    expect(deleteMany).toHaveBeenCalledTimes(3); // and every hour after

    service.onModuleDestroy();
  });

  it('stops for good on shutdown', async () => {
    const { service, deleteMany } = serviceWith();
    service.onModuleInit();
    service.onModuleDestroy();

    expect(service.isScheduled()).toBe(false);
    await jest.advanceTimersByTimeAsync(3 * PURGE_INTERVAL_MS);
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it('a failed purge is logged and does not stop the next one', async () => {
    const deleteMany = jest.fn().mockRejectedValueOnce(new Error('db down')).mockResolvedValue({ count: 0 });
    const service = new RiderLocationRetentionService({ riderLocationPing: { deleteMany } } as never);
    service.onModuleInit();

    await jest.advanceTimersByTimeAsync(FIRST_PURGE_DELAY_MS);
    await jest.advanceTimersByTimeAsync(PURGE_INTERVAL_MS - FIRST_PURGE_DELAY_MS);
    expect(deleteMany).toHaveBeenCalledTimes(2);

    service.onModuleDestroy();
  });
});

describe('the purge does not depend on the dispatch flag', () => {
  const read = (file: string) => stripComments(readFileSync(join(__dirname, '..', '..', 'src', 'rider', file), 'utf8'));

  it('the retention service injects no config and never mentions the dispatch flag', () => {
    const source = read('location-retention.service.ts');
    expect(source).not.toMatch(/ConfigService|dispatchEnabled|RIDER_DISPATCH_ENABLED|isEnabled/);
  });

  it('the dispatch tick no longer deletes pings — there is one owner of the purge', () => {
    expect(read('dispatch.service.ts')).not.toMatch(/riderLocationPing/);
  });
});
