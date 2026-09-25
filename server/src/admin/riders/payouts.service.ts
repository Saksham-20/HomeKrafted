import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, RiderPayout, RiderPayoutStatus, RiderStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminAuditLogService } from '../audit-log.service';
import { NotificationsDeliveryService } from '../../notifications/notifications-delivery.service';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { deductionFor } from '../../rider/cash-ledger';
import {
  istDateOf,
  isPayoutPeriodOver,
  payoutDeliveredAtWindow,
  payoutWindowsOverlap,
  storedPayoutWindow,
} from '../../rider/earnings-range';
import { ListPayoutsQueryDto } from './dto/list-payouts.query.dto';
import { GeneratePayoutsDto } from './dto/generate-payouts.dto';
import { PayPayoutDto } from './dto/pay-payout.dto';
import { ReasonDto } from './dto/reason.dto';
import { mapRiderRef, RIDER_REF_SELECT, RiderRef, RiderRefRow } from './rider-ref';

const DEFAULT_PAGE_SIZE = 25;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * `generate` cuts every rider who has ridden inside **one** interactive
 * transaction, and each rider costs about nine queries plus a `FOR UPDATE`.
 * Prisma's default `timeout` is 5 s, which a few hundred riders overrun — and
 * because the whole batch rolls back and the next attempt does the same work,
 * every retry failed the same way. The batch is asked for two minutes and ten
 * seconds to get a connection; every other `IdempotencyService.run` caller
 * keeps the defaults. Exported so a test can assert it reaches Prisma (a real
 * five-second overrun is impractical to provoke).
 */
export const GENERATE_PAYOUTS_TX_OPTIONS = { timeout: 120_000, maxWait: 10_000 } as const;

/**
 * Every status a rider can have **after having ridden**. A payout is settled
 * for the days a rider worked, not for who they are today: one who was
 * suspended on the 19th, or deactivated the morning after the week closed,
 * still earned what their delivered jobs say and still owes whatever COD cash
 * is on their ledger. `approved` alone left both stranded with no row and no
 * signal — the earnings never paid, the cash never netted — and after a
 * deactivation nothing else can ever cut a payout for them. An applicant,
 * someone under review or someone rejected never held a job (an admin can
 * only assign an approved rider), so those three cannot have earned anything
 * and are not read.
 *
 * Cutting the row is not paying it: it lands `pending`, where finance can
 * pay it or reject it (which reverses the deduction) — so a suspended rider's
 * wages can still be held, but visibly, by a person, not by the query
 * quietly not seeing them.
 */
const RIDDEN_STATUSES: RiderStatus[] = ['approved', 'suspended', 'deactivated'];

/** A payout that still claims its days: it either awaits payment or was paid. A rejected one claimed nothing. */
const CLAIMING_STATUSES: RiderPayoutStatus[] = ['pending', 'paid'];

const PAYOUT_INCLUDE = { rider: { select: RIDER_REF_SELECT } } satisfies Prisma.RiderPayoutInclude;
type PayoutRow = RiderPayout & { rider: RiderRefRow };

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function mapPayout(payout: RiderPayout, rider: RiderRef) {
  return {
    id: payout.id,
    riderId: payout.riderId,
    rider,
    periodStart: payout.periodStart.toISOString().slice(0, 10),
    periodEnd: payout.periodEnd.toISOString().slice(0, 10),
    earnings: Number(payout.earnings),
    cashDeducted: Number(payout.cashDeducted),
    adjustments: Number(payout.adjustments),
    net: Number(payout.net),
    status: payout.status,
    reference: payout.reference ?? undefined,
    paidAt: payout.paidAt ? payout.paidAt.toISOString() : undefined,
    createdAt: payout.createdAt.toISOString(),
  };
}

function mapPayoutRow(row: PayoutRow) {
  return mapPayout(row, mapRiderRef(row.rider));
}

/** Why `generate` left a rider out — the only two the panel is told about (a rider who earned nothing is not "skipped", there was nothing to cut). */
export type PayoutSkipReason = 'already_generated' | 'overlaps_existing';

/**
 * `/admin/rider-payouts` — §2.4's weekly settlement, generated in a
 * batch and settled one at a time. Same M15 rule as the seller payout
 * queue: **this does not move money.** `generate` computes what each
 * rider is owed and takes their current cash debt out of it; `pay`
 * records that a transfer happened out of band, it does not perform one.
 * `finance` scope throughout.
 */
@Injectable()
export class AdminRiderPayoutsService {
  private readonly logger = new Logger(AdminRiderPayoutsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AdminAuditLogService,
    private readonly delivery: NotificationsDeliveryService,
    private readonly idempotency: IdempotencyService,
  ) {}

  /**
   * `GET /admin/rider-payouts?status=pending|paid|rejected|all` (default
   * `pending` — the queue opens on the filter with work in it). Every row
   * carries who it is for, and `summary` counts each status from the rows —
   * never from the page in hand and never touched by the filter, so the
   * tabs read the same whichever one is open.
   */
  async list(query: ListPayoutsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    const status = query.status ?? 'pending';
    const where: Prisma.RiderPayoutWhereInput = status === 'all' ? {} : { status };

    const [rows, total, byStatus] = await Promise.all([
      this.prisma.riderPayout.findMany({
        where,
        include: PAYOUT_INCLUDE,
        orderBy: [{ periodEnd: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.riderPayout.count({ where }),
      this.prisma.riderPayout.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);

    const summary = { pending: 0, paid: 0, rejected: 0 };
    for (const group of byStatus) summary[group.status] = group._count._all;

    return { items: rows.map(mapPayoutRow), page, pageSize, total, summary };
  }

  /**
   * `POST /admin/rider-payouts/generate` — one payout per rider who has
   * ridden (approved, suspended or deactivated — `RIDDEN_STATUSES`) whose
   * delivered jobs in the window earned something, skipping riders who
   * earned nothing (a zero-row payout tells nobody anything).
   *
   * **Answers `{ items, skipped }`** (R4 round 2). A rider left out because
   * of an earlier payout is *named*, with why, because the old answer — a
   * bare list of what was created — made "nothing new" and "I already paid
   * them" look the same, and the second is the one an admin must be told.
   *
   * **The server owns what a period may be**, whatever the panel does:
   *
   * - **It has to be over.** A period whose last IST day is today or later
   *   is refused with a sentence — a day still running can still gain a
   *   delivery, and the next period starts on the following day, so those
   *   deliveries would belong to nobody (`isPayoutPeriodOver`).
   * - **No day is paid twice.** A rider who already has a *pending or paid*
   *   payout whose IST days overlap this one is skipped
   *   (`overlaps_existing`). The unique key alone only stops the identical
   *   period: 14–20 September and then 14–21 September are two different
   *   keys, and the second would have paid the whole first week again. A
   *   **rejected** payout claims nothing, so it does not block an
   *   overlapping different period (its exact period stays blocked by the
   *   key — see `already_generated`).
   * - **An exact repeat is skipped** (`already_generated`), as before.
   *
   * **Serialised per rider.** Two admins generating overlapping periods at
   * the same moment both read "no overlap" and both wrote one. The rider's
   * row is locked (`FOR UPDATE`, the seller payout request's shape) before
   * the check, so the second call waits for the first to commit and then
   * sees it; riders are locked in `id` order so two batches cannot deadlock.
   * That lock is also why the old "catch P2002 and continue" is gone: in a
   * Postgres transaction a failed insert poisons every later statement, so
   * that branch could only ever have turned a lost race into a 500.
   */
  async generate(adminUserId: string, dto: GeneratePayoutsDto, idempotencyKey: string | undefined) {
    const periodStart = new Date(dto.periodStart);
    const periodEnd = new Date(dto.periodEnd);
    if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) {
      throw new BadRequestException('periodStart and periodEnd must be valid dates.');
    }

    // Whole IST days, like the rider's own Earnings screen (`earnings-range.ts`).
    const deliveredAt = payoutDeliveredAtWindow(dto.periodStart, dto.periodEnd);
    // The order is checked on the *window*, not on the two raw instants. A
    // one-day period sent as bare dates (`2026-09-20` to `2026-09-20`) parses
    // to one and the same instant, so the old `periodEnd <= periodStart` test
    // refused it — while `payoutDeliveredAtWindow` reads it, correctly, as the
    // whole of that IST day. An end before its start, or two identical
    // instants (an empty window), still fail here.
    if (deliveredAt.lte.getTime() <= deliveredAt.gte.getTime()) {
      throw new BadRequestException('periodEnd must be after periodStart.');
    }

    const now = new Date();
    if (!isPayoutPeriodOver(deliveredAt, now)) {
      throw new BadRequestException(
        `This period is not over yet: its last day is ${istDateOf(deliveredAt.lte)} and today is ${istDateOf(now)} (India time). ` +
          `A payout is cut only for days that have finished, because a delivery made later today would belong to no payout. ` +
          `Choose an end date before today.`,
      );
    }

    const outcome = await this.idempotency.run(adminUserId, 'admin.rider-payouts.generate', idempotencyKey, async (tx) => {
      const riders = await tx.rider.findMany({
        where: { status: { in: RIDDEN_STATUSES } },
        select: { ...RIDER_REF_SELECT, settlementMode: true },
        orderBy: { id: 'asc' },
      });
      const items: ReturnType<typeof mapPayout>[] = [];
      const skipped: { riderId: string; riderName: string; reason: PayoutSkipReason }[] = [];

      for (const rider of riders) {
        const ref = mapRiderRef(rider);
        const skip = (reason: PayoutSkipReason) =>
          skipped.push({ riderId: rider.id, riderName: ref.fullName ?? ref.phone ?? 'Rider', reason });

        // See the doc comment: the loser of two concurrent batches waits here
        // and then reads what the winner wrote.
        await tx.$queryRaw`SELECT id FROM "Rider" WHERE id = ${rider.id} FOR UPDATE`;

        const existing = await tx.riderPayout.findUnique({
          where: { riderId_periodStart_periodEnd: { riderId: rider.id, periodStart, periodEnd } },
          select: { id: true },
        });
        if (existing) {
          skip('already_generated'); // the same rider and period — the idempotent case
          continue;
        }

        if (await this.overlapsAClaimingPayout(tx, rider.id, deliveredAt)) {
          skip('overlaps_existing');
          continue;
        }

        const jobs = await tx.deliveryJob.findMany({
          where: { riderId: rider.id, status: 'delivered', deliveredAt },
          select: { totalPay: true },
        });
        const earnings = round2(jobs.reduce((sum, j) => sum + Number(j.totalPay ?? 0), 0));
        if (earnings <= 0) continue; // nobody delivered anything billable this period — nothing to cut, so nothing to report

        const entries = await tx.riderCashEntry.findMany({ where: { riderId: rider.id } });
        const pending = await tx.riderDeposit.aggregate({
          where: { riderId: rider.id, status: 'pending' },
          _sum: { amount: true },
        });
        const cashDeducted = deductionFor({
          mode: rider.settlementMode,
          entries: entries.map((e) => ({ amount: Number(e.amount), createdAt: e.createdAt })),
          earnings,
          now,
          pendingDeposits: Number(pending._sum.amount ?? 0),
        });
        const net = round2(earnings - cashDeducted);

        const payout = await tx.riderPayout.create({
          data: { riderId: rider.id, periodStart, periodEnd, earnings, cashDeducted, adjustments: 0, net, status: 'pending' },
        });

        if (cashDeducted > 0) {
          await tx.riderCashEntry.create({
            data: {
              riderId: rider.id,
              type: 'payout_deduction',
              amount: -cashDeducted,
              payoutId: payout.id,
              note: `Deducted for payout ${payout.id} (${periodStart.toISOString().slice(0, 10)}–${periodEnd.toISOString().slice(0, 10)})`,
              createdById: adminUserId,
            },
          });
        }

        items.push(mapPayout(payout, ref));
      }

      return { items, skipped };
    }, GENERATE_PAYOUTS_TX_OPTIONS);

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'rider_payout.generate',
      targetType: 'RiderPayout',
      targetId: `${dto.periodStart}..${dto.periodEnd}`,
      metadata: {
        periodStart: dto.periodStart,
        periodEnd: dto.periodEnd,
        count: outcome.items.length,
        skipped: outcome.skipped.map((s) => ({ riderId: s.riderId, reason: s.reason })),
      },
    });

    return outcome;
  }

  /**
   * Whether this rider already has a pending or paid payout covering any of
   * the days in `window`. The database narrows to payouts whose stored
   * labels are within two days of the window (a label is never more than a
   * day from the days it names), and the exact IST-day comparison is done in
   * memory by the same pure functions the window was built with.
   */
  private async overlapsAClaimingPayout(
    tx: Prisma.TransactionClient,
    riderId: string,
    window: { gte: Date; lte: Date },
  ): Promise<boolean> {
    const nearby = await tx.riderPayout.findMany({
      where: {
        riderId,
        status: { in: CLAIMING_STATUSES },
        periodStart: { lte: new Date(window.lte.getTime() + 2 * DAY_MS) },
        periodEnd: { gte: new Date(window.gte.getTime() - 2 * DAY_MS) },
      },
      select: { periodStart: true, periodEnd: true },
    });
    return nearby.some((payout) => payoutWindowsOverlap(window, storedPayoutWindow(payout.periodStart, payout.periodEnd)));
  }

  async pay(adminUserId: string, id: string, dto: PayPayoutDto, idempotencyKey: string | undefined) {
    const result = await this.idempotency.run(adminUserId, 'admin.rider-payouts.pay', idempotencyKey, async (tx) => {
      const payout = await tx.riderPayout.findUnique({ where: { id } });
      if (!payout) throw new NotFoundException('Payout not found.');

      const guard = await tx.riderPayout.updateMany({
        where: { id, status: 'pending' },
        data: { status: 'paid', paidAt: new Date(), reference: dto.reference, decidedById: adminUserId },
      });
      if (guard.count !== 1) {
        const current = await tx.riderPayout.findUniqueOrThrow({ where: { id } });
        throw new ConflictException(`This payout has already been ${current.status}.`);
      }

      return mapPayoutRow(await tx.riderPayout.findUniqueOrThrow({ where: { id }, include: PAYOUT_INCLUDE }));
    });

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'rider_payout.pay',
      targetType: 'RiderPayout',
      targetId: id,
      metadata: { net: result.net, reference: dto.reference },
    });

    await this.notify(result.riderId, 'Payout sent', `₹${result.net.toFixed(2)} is on its way${dto.reference ? ` (ref ${dto.reference})` : ''}.`, id);

    return result;
  }

  /**
   * `POST .../:id/reject` — reverses the deduction with an `adjustment`
   * entry rather than deleting the `payout_deduction` row: the ledger
   * keeps both the original deduction and its reversal on record, the
   * same "never delete money history" shape as every other ledger in
   * this codebase. Not idempotency-keyed (the brief names only
   * verify/generate/pay) — the guarded `updateMany` already makes a
   * retried reject a no-op 409 rather than a double reversal.
   */
  async reject(adminUserId: string, id: string, dto: ReasonDto) {
    const result = await this.prisma.$transaction(async (tx) => {
      const payout = await tx.riderPayout.findUnique({ where: { id } });
      if (!payout) throw new NotFoundException('Payout not found.');

      const guard = await tx.riderPayout.updateMany({
        where: { id, status: 'pending' },
        data: { status: 'rejected', decidedById: adminUserId },
      });
      if (guard.count !== 1) {
        const current = await tx.riderPayout.findUniqueOrThrow({ where: { id } });
        throw new ConflictException(`This payout has already been ${current.status}.`);
      }

      if (Number(payout.cashDeducted) > 0) {
        await tx.riderCashEntry.create({
          data: {
            riderId: payout.riderId,
            type: 'adjustment',
            amount: payout.cashDeducted,
            payoutId: payout.id,
            note: `Payout rejected — deduction reversed (${dto.reason})`,
            createdById: adminUserId,
          },
        });
      }

      return mapPayoutRow(await tx.riderPayout.findUniqueOrThrow({ where: { id }, include: PAYOUT_INCLUDE }));
    });

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'rider_payout.reject',
      targetType: 'RiderPayout',
      targetId: id,
      metadata: { reason: dto.reason, cashDeducted: result.cashDeducted },
    });

    await this.notify(result.riderId, 'Your payout was rejected', dto.reason, id);

    return result;
  }

  private async notify(riderId: string, title: string, body: string, refId: string): Promise<void> {
    try {
      const rider = await this.prisma.rider.findUnique({ where: { id: riderId }, select: { userId: true } });
      if (!rider) return;
      await this.delivery.deliver({ userId: rider.userId, category: 'account', title, body, refType: 'riderPayout', refId });
    } catch (err) {
      this.logger.warn(`Failed to notify rider about payout ${refId}: ${String(err)}`);
    }
  }
}
