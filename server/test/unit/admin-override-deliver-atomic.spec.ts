import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AdminDeliveriesService } from '../../src/admin/riders/deliveries.service';

/**
 * `overrideDeliver` writes the rider's `cod_collected` row **in the same
 * transaction as the guarded status flip** (R4 round 4) — a crash between the
 * two must be impossible, because a delivered COD job with no ledger row is
 * platform money nothing tracks. The e2e file proves the rules; this one
 * proves the atomicity, with a `$transaction` stub that behaves like a real
 * one: writes through the `tx` it hands the callback are staged and land only
 * if the callback returns, a throw discards them, and a write made straight
 * through `prisma` lands at once. (Same shape as `rider-deliver-atomic.spec.ts`.)
 */

interface State {
  status: string;
  cashEntries: Record<string, unknown>[];
}

function build(opts: { failCashInsert?: boolean; flipCount?: number; codAmount?: number | null; riderId?: string | null } = {}) {
  const committed: State = { status: 'at_drop', cashEntries: [] };
  const codAmount = opts.codAmount === undefined ? 800 : opts.codAmount;
  const job = {
    id: 'job1',
    riderId: opts.riderId === undefined ? 'ri1' : opts.riderId,
    orderId: 'ord1',
    jobNumber: 'HKD-1',
    status: 'at_drop',
    codAmount: codAmount === null ? null : new Prisma.Decimal(codAmount),
  };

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
    const tx = { deliveryJob: { updateMany: flip(staged) }, riderCashEntry: { create: insert(staged) } };
    const result = await cb(tx);
    committed.status = staged.status;
    committed.cashEntries = staged.cashEntries;
    return result;
  });

  const directFlip = flip(committed);
  const directInsert = insert(committed);
  const prisma = {
    deliveryJob: { findUnique: jest.fn().mockResolvedValue(job), updateMany: directFlip, count: jest.fn().mockResolvedValue(1) },
    rider: { update: jest.fn().mockResolvedValue({}) },
    riderCashEntry: { create: directInsert },
    $transaction: transaction,
  };
  const auditLog = { log: jest.fn().mockResolvedValue(undefined) };
  const reconcile = { reconcile: jest.fn().mockResolvedValue(undefined) };
  const service = new AdminDeliveriesService(prisma as never, auditLog as never, {} as never, reconcile as never, {} as never);
  jest.spyOn(service, 'detail').mockResolvedValue({} as never);
  return { service, committed, prisma, auditLog, reconcile, directFlip, directInsert };
}

const REASON = 'The buyer lost their phone.';

describe('AdminDeliveriesService.overrideDeliver — the flip and the COD cash row are one transaction', () => {
  it('commits both through the transaction’s client, records the admin and the override in the row, and audits the answer', async () => {
    const { service, committed, directFlip, directInsert, auditLog } = build();

    await service.overrideDeliver('admin1', 'job1', { reason: REASON, cashCollected: true });

    expect(committed.status).toBe('delivered');
    expect(committed.cashEntries).toEqual([
      {
        riderId: 'ri1',
        type: 'cod_collected',
        amount: expect.anything(),
        jobId: 'job1',
        note: 'Collected on delivery of HKD-1 (admin override)',
        createdById: 'admin1',
      },
    ]);
    expect(Number(committed.cashEntries[0]!.amount)).toBe(800);
    expect(directFlip).not.toHaveBeenCalled();
    expect(directInsert).not.toHaveBeenCalled();
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'delivery.override_deliver', metadata: { reason: REASON, cashCollected: true, codAmount: 800 } }),
    );
  });

  it('a failed cash insert rolls the flip back — no delivered job with untracked cash — and nothing after it runs', async () => {
    const { service, committed, auditLog, reconcile, prisma } = build({ failCashInsert: true });

    await expect(service.overrideDeliver('admin1', 'job1', { reason: REASON, cashCollected: true })).rejects.toThrow('insert failed');

    expect(committed.status).toBe('at_drop');
    expect(committed.cashEntries).toHaveLength(0);
    expect(auditLog.log).not.toHaveBeenCalled();
    expect(prisma.rider.update).not.toHaveBeenCalled();
    expect(reconcile.reconcile).not.toHaveBeenCalled();
  });

  it('losing the guarded flip is a 409 and writes no cash row', async () => {
    const { service, committed } = build({ flipCount: 0 });

    await expect(service.overrideDeliver('admin1', 'job1', { reason: REASON, cashCollected: true })).rejects.toBeInstanceOf(ConflictException);

    expect(committed.status).toBe('at_drop');
    expect(committed.cashEntries).toHaveLength(0);
  });

  it('a COD job with a rider and no answer is refused before anything is written, naming the amount', async () => {
    const { service, committed, prisma } = build();

    const promise = service.overrideDeliver('admin1', 'job1', { reason: REASON });

    await expect(promise).rejects.toBeInstanceOf(BadRequestException);
    await expect(promise).rejects.toThrow('₹800.00');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(committed.status).toBe('at_drop');
  });

  it('true with no COD amount, or with no rider, is refused with its own sentence', async () => {
    await expect(build({ codAmount: null }).service.overrideDeliver('admin1', 'job1', { reason: REASON, cashCollected: true })).rejects.toThrow(
      'There is no cash to record',
    );
    await expect(build({ riderId: null }).service.overrideDeliver('admin1', 'job1', { reason: REASON, cashCollected: true })).rejects.toThrow(
      'There is no rider to record it against',
    );
  });
});
