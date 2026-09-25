import { IdempotencyService } from '../../src/common/idempotency/idempotency.service';
import { AdminRiderPayoutsService, GENERATE_PAYOUTS_TX_OPTIONS } from '../../src/admin/riders/payouts.service';

/**
 * Prisma's interactive `$transaction` defaults to `timeout: 5000`. The rider
 * payout batch runs every rider who has ridden inside one, at about nine
 * queries plus a `FOR UPDATE` each, so a few hundred riders overrun it — and
 * the batch rolls back whole and the retry does the same work, so every retry
 * failed the same way. `IdempotencyService.run` therefore takes optional
 * `{ timeout, maxWait }` and `payouts.generate` asks for two minutes.
 *
 * A real five-second overrun is impractical to provoke, so these assert on
 * what reaches `$transaction` — the only thing Prisma acts on.
 */

function idempotencyOn() {
  const tx = {
    idempotencyKey: {
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const prisma = {
    idempotencyKey: { findUnique: jest.fn().mockResolvedValue(null) },
    $transaction: jest.fn().mockImplementation(async (cb: (t: unknown) => unknown) => cb(tx)),
  };
  return { service: new IdempotencyService(prisma as never), prisma };
}

describe('IdempotencyService.run — transaction options', () => {
  it('forwards { timeout, maxWait } to $transaction when a key is given', async () => {
    const { service, prisma } = idempotencyOn();

    await service.run('u1', 'scope', 'key-1', async () => ({ ok: true }), { timeout: 120_000, maxWait: 10_000 });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 120_000, maxWait: 10_000 });
  });

  it('forwards them when there is no key too — the batch is just as long either way', async () => {
    const { service, prisma } = idempotencyOn();

    await service.run('u1', 'scope', undefined, async () => 1, { timeout: 60_000 });

    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 60_000 });
  });

  it('with no options, $transaction is called with the callback alone — Prisma’s defaults, exactly as every other caller has always had', async () => {
    const { service, prisma } = idempotencyOn();

    await service.run('u1', 'scope', 'key-2', async () => 1);
    await service.run('u1', 'scope', undefined, async () => 2);

    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    for (const call of prisma.$transaction.mock.calls) {
      expect(call).toHaveLength(1);
    }
  });
});

describe('AdminRiderPayoutsService.generate — asks for a transaction long enough for the whole fleet', () => {
  it('passes timeout 120000 and maxWait 10000 to IdempotencyService.run', async () => {
    const idempotency = { run: jest.fn().mockResolvedValue({ items: [], skipped: [] }) };
    const service = new AdminRiderPayoutsService(
      {} as never,
      { log: jest.fn().mockResolvedValue(undefined) } as never,
      {} as never,
      idempotency as never,
    );

    // A finished week (long past), so the period checks before the batch pass.
    await service.generate('admin1', { periodStart: '2026-01-05', periodEnd: '2026-01-11' }, 'key-1');

    expect(idempotency.run).toHaveBeenCalledTimes(1);
    const [, scope, key, , options] = idempotency.run.mock.calls[0]!;
    expect(scope).toBe('admin.rider-payouts.generate');
    expect(key).toBe('key-1');
    // Written as literals on purpose: shortening the batch's allowance must fail this.
    expect(options).toEqual({ timeout: 120000, maxWait: 10000 });
    expect(options).toBe(GENERATE_PAYOUTS_TX_OPTIONS);
  });
});
