import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, RiderDepositStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminAuditLogService } from '../audit-log.service';
import { NotificationsDeliveryService } from '../../notifications/notifications-delivery.service';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { ListDepositsQueryDto } from './dto/list-deposits.query.dto';
import { ReasonDto } from './dto/reason.dto';
import { mapRiderRef, RIDER_REF_SELECT, RiderRef } from './rider-ref';

const DEFAULT_PAGE_SIZE = 25;

const DEPOSIT_INCLUDE = { rider: { select: RIDER_REF_SELECT } } satisfies Prisma.RiderDepositInclude;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

interface DepositRow {
  id: string;
  riderId: string;
  amount: unknown;
  utr: string;
  status: RiderDepositStatus;
  note: string | null;
  decidedById: string | null;
  decidedAt: Date | null;
  createdAt: Date;
}

/**
 * `riderCashBalance` is what the rider owes **as of this read**: the sum of
 * their ledger rows, never a stored counter (D8). An admin verifying a
 * deposit needs it beside the amount — "verify ₹500" means one thing
 * against a ₹500 balance and another against ₹80 — and it is why a verify
 * reads the balance *after* its own ledger entry is written.
 */
function mapDeposit(deposit: DepositRow, rider: RiderRef, riderCashBalance: number) {
  return {
    id: deposit.id,
    riderId: deposit.riderId,
    rider,
    riderCashBalance,
    amount: Number(deposit.amount),
    utr: deposit.utr,
    status: deposit.status,
    note: deposit.note ?? undefined,
    decidedAt: deposit.decidedAt ? deposit.decidedAt.toISOString() : undefined,
    createdAt: deposit.createdAt.toISOString(),
  };
}

/**
 * `/admin/rider-deposits` — D10's admin half. `scope: 'finance'`
 * (deliberately not `riders`: this is money leaving/entering the
 * ledger, the same reasoning that puts the seller payout queue under
 * `finance` rather than `sellers`).
 */
@Injectable()
export class AdminRiderDepositsService {
  private readonly logger = new Logger(AdminRiderDepositsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AdminAuditLogService,
    private readonly delivery: NotificationsDeliveryService,
    private readonly idempotency: IdempotencyService,
  ) {}

  /**
   * `GET /admin/rider-deposits?status=pending|verified|rejected|all`
   * (default `pending`). Each row carries who paid and what they still owe;
   * `summary` counts every status from the rows, never from the page in hand
   * and never touched by the filter, so the tabs read the same whichever is
   * open.
   *
   * **Pending goes oldest first** — it is a queue, and the one waiting
   * longest is the one to check first. Everything else is history and goes
   * newest first.
   */
  async list(query: ListDepositsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    const status = query.status ?? 'pending';
    const where: Prisma.RiderDepositWhereInput = status === 'all' ? {} : { status };

    const [rows, total, byStatus] = await Promise.all([
      this.prisma.riderDeposit.findMany({
        where,
        include: DEPOSIT_INCLUDE,
        orderBy: [{ createdAt: status === 'pending' ? 'asc' : 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.riderDeposit.count({ where }),
      this.prisma.riderDeposit.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);

    const balances = await this.cashBalances(this.prisma, [...new Set(rows.map((row) => row.riderId))]);

    const summary = { pending: 0, verified: 0, rejected: 0 };
    for (const group of byStatus) summary[group.status] = group._count._all;

    return {
      items: rows.map((row) => mapDeposit(row, mapRiderRef(row.rider), balances.get(row.riderId) ?? 0)),
      page,
      pageSize,
      total,
      summary,
    };
  }

  /** `SUM(RiderCashEntry.amount)` per rider — one grouped query for a whole page. A rider with no entries owes 0. */
  private async cashBalances(
    db: Pick<Prisma.TransactionClient, 'riderCashEntry'>,
    riderIds: string[],
  ): Promise<Map<string, number>> {
    if (riderIds.length === 0) return new Map();
    const sums = await db.riderCashEntry.groupBy({
      by: ['riderId'],
      where: { riderId: { in: riderIds } },
      _sum: { amount: true },
    });
    return new Map(sums.map((sum) => [sum.riderId, round2(Number(sum._sum.amount ?? 0))]));
  }

  private async mapOne(db: Prisma.TransactionClient | PrismaService, id: string) {
    const deposit = await db.riderDeposit.findUniqueOrThrow({ where: { id }, include: DEPOSIT_INCLUDE });
    const balances = await this.cashBalances(db, [deposit.riderId]);
    return mapDeposit(deposit, mapRiderRef(deposit.rider), balances.get(deposit.riderId) ?? 0);
  }

  /**
   * `POST /admin/rider-deposits/:id/verify` — the deposit's `pending →
   * verified` flip and its `RiderCashEntry` (`type: 'deposit'`, negative
   * — the ledger's sign convention, `cash-ledger.ts`) happen in the same
   * transaction: a verify that recorded the status change but not the
   * entry (or the reverse) would leave the balance and the deposit
   * disagreeing about whether this money was ever accounted for.
   * `Idempotency-Key`-guarded so a retried click can't write the entry
   * twice.
   */
  async verify(adminUserId: string, id: string, idempotencyKey: string | undefined) {
    const result = await this.idempotency.run(adminUserId, 'admin.rider-deposits.verify', idempotencyKey, async (tx) => {
      const deposit = await tx.riderDeposit.findUnique({ where: { id } });
      if (!deposit) throw new NotFoundException('Deposit not found.');

      const guard = await tx.riderDeposit.updateMany({
        where: { id, status: 'pending' },
        data: { status: 'verified', decidedById: adminUserId, decidedAt: new Date() },
      });
      if (guard.count !== 1) {
        const current = await tx.riderDeposit.findUniqueOrThrow({ where: { id } });
        throw new ConflictException(`This deposit is already "${current.status}".`);
      }

      await tx.riderCashEntry.create({
        data: {
          riderId: deposit.riderId,
          type: 'deposit',
          amount: deposit.amount.negated(),
          depositId: deposit.id,
          note: `Deposit verified (UTR ${deposit.utr})`,
          createdById: adminUserId,
        },
      });

      return this.mapOne(tx, id);
    });

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'rider_deposit.verify',
      targetType: 'RiderDeposit',
      targetId: id,
      metadata: { amount: result.amount, riderId: result.riderId },
    });

    await this.notify(result.riderId, 'Your deposit was verified', `₹${result.amount.toFixed(2)} has been taken off your cash balance.`, id);

    return result;
  }

  async reject(adminUserId: string, id: string, dto: ReasonDto) {
    const deposit = await this.prisma.riderDeposit.findUnique({ where: { id } });
    if (!deposit) throw new NotFoundException('Deposit not found.');

    const guard = await this.prisma.riderDeposit.updateMany({
      where: { id, status: 'pending' },
      data: { status: 'rejected', note: dto.reason, decidedById: adminUserId, decidedAt: new Date() },
    });
    if (guard.count !== 1) {
      // Re-read, like `verify` does. The `deposit` above was read before the
      // guarded update, so when another admin verified it in between it still
      // says `pending` — and the loser was told "already pending", which is
      // false and hides that somebody else decided it.
      const current = await this.prisma.riderDeposit.findUniqueOrThrow({ where: { id } });
      throw new ConflictException(`This deposit is already "${current.status}".`);
    }

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'rider_deposit.reject',
      targetType: 'RiderDeposit',
      targetId: id,
      metadata: { reason: dto.reason, riderId: deposit.riderId },
    });

    await this.notify(deposit.riderId, 'Your deposit could not be verified', dto.reason, id);

    return this.mapOne(this.prisma, id);
  }

  /** Never throws into a caller — a decision that already happened (or didn't) must not be undone by a failed message. */
  private async notify(riderId: string, title: string, body: string, refId: string): Promise<void> {
    try {
      const rider = await this.prisma.rider.findUnique({ where: { id: riderId }, select: { userId: true } });
      if (!rider) return;
      await this.delivery.deliver({ userId: rider.userId, category: 'account', title, body, refType: 'riderDeposit', refId });
    } catch (err) {
      this.logger.warn(`Failed to notify rider about deposit ${refId}: ${String(err)}`);
    }
  }
}
