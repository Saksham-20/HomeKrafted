import { ConflictException } from '@nestjs/common';
import { RiderJobsService } from '../../src/rider/rider-jobs.service';

/**
 * `RiderJobsService.deliver` flips the job to `delivered` and writes the
 * rider's `cod_collected` cash row **in one transaction** (R4 round 4). They
 * were two statements: a failed insert after the flip left a delivered job, a
 * rider who had taken the buyer's cash and no ledger row — money nothing would
 * ever deduct, and a job that could not be delivered again to write it.
 *
 * A stub `$transaction` that behaves like a real one is what makes this
 * checkable without a database: writes made through the `tx` it hands the
 * callback are **staged** and land only if the callback returns; a throw
 * discards them. Writes made straight through `prisma` (outside any
 * transaction) land immediately, exactly as they would against Postgres. So a
 * flip that escaped the transaction is visible as a `delivered` row after the
 * insert failed, and only a flip inside it rolls back.
 */

const RIDER = { id: 'ri1' };
const USER = { userId: 'u1', role: 'rider' as const };

interface State {
  status: string;
  cashEntries: Record<string, unknown>[];
}

function build(opts: { codAmount: number | null; failCashInsert?: boolean; flipCount?: number }) {
  const committed: State = { status: 'at_drop', cashEntries: [] };
  const job = () => ({
    id: 'job1',
    riderId: 'ri1',
    orderId: 'ord1',
    jobNumber: 'HKD-1',
    status: 'at_drop',
    codAmount: opts.codAmount,
    deliveryOtp: '4821',
    otpAttempts: 0,
    failureReason: null,
  });

  const flip = (target: State) =>
    jest.fn().mockImplementation(async () => {
      if (opts.flipCount === 0) return { count: 0 };
      target.status = 'delivered';
      return { count: 1 };
    });
  const insert = (target: State) =>
    jest.fn().mockImplementation(async (args: { data: Record<string, unknown> }) => {
      if (opts.failCashInsert) throw new Error('insert failed');
      target.cashEntries.push(args.data);
      return args.data;
    });

  const transaction = jest.fn().mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
    const staged: State = { status: committed.status, cashEntries: [...committed.cashEntries] };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue(undefined),
      deliveryJob: {
        findUniqueOrThrow: jest.fn().mockResolvedValue(job()),
        update: jest.fn(),
        updateMany: flip(staged),
      },
      riderCashEntry: { create: insert(staged) },
    };
    const result = await cb(tx); // a throw here discards `staged`
    committed.status = staged.status;
    committed.cashEntries = staged.cashEntries;
    return result;
  });

  const directFlip = flip(committed);
  const directInsert = insert(committed);
  const prisma = {
    deliveryJob: {
      findUnique: jest.fn().mockResolvedValue(job()),
      updateMany: directFlip,
      count: jest.fn().mockResolvedValue(1),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    rider: { update: jest.fn().mockResolvedValue({}) },
    deliveryProof: { findFirst: jest.fn().mockResolvedValue({ id: 'proof1' }) },
    riderCashEntry: { create: directInsert },
    $transaction: transaction,
  };
  const reconcile = { reconcile: jest.fn().mockResolvedValue(undefined) };
  const service = new RiderJobsService(
    prisma as never,
    { resolveRider: jest.fn().mockResolvedValue(RIDER) } as never,
    {} as never,
    {} as never,
    reconcile as never,
    {} as never,
  );
  jest.spyOn(service, 'active').mockResolvedValue(null);
  return { service, committed, prisma, reconcile, directFlip, directInsert };
}

describe('RiderJobsService.deliver — the status flip and the COD cash row are one transaction', () => {
  it('a COD delivery commits both, and neither is written outside the transaction', async () => {
    const { service, committed, directFlip, directInsert } = build({ codAmount: 800 });

    await service.deliver(USER, 'job1', { otp: '4821', cashCollected: true });

    expect(committed.status).toBe('delivered');
    expect(committed.cashEntries).toHaveLength(1);
    expect(committed.cashEntries[0]).toMatchObject({ riderId: 'ri1', type: 'cod_collected', amount: 800, jobId: 'job1' });
    // Both went through the transaction's client — the top-level ones were never touched.
    expect(directFlip).not.toHaveBeenCalled();
    expect(directInsert).not.toHaveBeenCalled();
  });

  it('a failed cash insert rolls the flip back: the job is still at the drop and can be delivered again — no delivered job with untracked cash', async () => {
    const { service, committed, reconcile, prisma } = build({ codAmount: 800, failCashInsert: true });

    await expect(service.deliver(USER, 'job1', { otp: '4821', cashCollected: true })).rejects.toThrow('insert failed');

    expect(committed.status).toBe('at_drop');
    expect(committed.cashEntries).toHaveLength(0);
    // Nothing downstream ran on a delivery that did not happen.
    expect(prisma.rider.update).not.toHaveBeenCalled();
    expect(reconcile.reconcile).not.toHaveBeenCalled();
  });

  it('a lost race on the guarded flip is a 409 and writes no cash row', async () => {
    const { service, committed } = build({ codAmount: 800, flipCount: 0 });

    await expect(service.deliver(USER, 'job1', { otp: '4821', cashCollected: true })).rejects.toBeInstanceOf(ConflictException);

    expect(committed.status).toBe('at_drop');
    expect(committed.cashEntries).toHaveLength(0);
  });

  it('when the rider did not collect cash, only the flip is written', async () => {
    const { service, committed } = build({ codAmount: 800 });

    await service.deliver(USER, 'job1', { otp: '4821', cashCollected: false });

    expect(committed.status).toBe('delivered');
    expect(committed.cashEntries).toHaveLength(0);
  });
});
