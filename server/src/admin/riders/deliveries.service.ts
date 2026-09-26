import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DeliveryJobStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminAuditLogService } from '../audit-log.service';
import { DeliveryJobsService } from '../../rider/delivery-jobs.service';
import { DeliveryOrderReconcileService } from '../../rider/delivery-order-reconcile.service';
import { isDispatchableOrder, isEndedJob, notDispatchableSentence } from '../../rider/dispatch-guards';
import { escapeLike } from '../../common/like-escape';
import { recomputeDeliveredCount } from '../../rider/rider-stats';
import { RiderPushService } from '../../rider/rider-push.service';
import { CreateDeliveryDto } from './dto/create-delivery.dto';
import { ReassignDeliveryDto } from './dto/reassign-delivery.dto';
import { OverrideDeliverDto } from './dto/override-deliver.dto';
import { ListDeliveriesQueryDto } from './dto/list-deliveries.query.dto';
import { mapDeliveryDetail, mapDeliverySummary } from './deliveries.mapper';
import { deliveryGroupWhere, summariseDeliveries } from './delivery-groups';
import { isOtpLocked, MAX_OTP_ATTEMPTS } from '../../rider/otp-lock';
import { rupees } from '../../rider/deletion-request';

const SUMMARY_INCLUDE = {
  order: { select: { orderNumber: true } },
  vendor: { select: { name: true } },
  address: { select: { city: true } },
  zone: { select: { name: true } },
  rider: { select: { id: true, user: { select: { name: true } } } },
} satisfies Prisma.DeliveryJobInclude;

const DETAIL_INCLUDE = {
  order: { select: { orderNumber: true } },
  vendor: { include: { profile: true, seller: { include: { user: { select: { phone: true } } } } } },
  address: true,
  zone: { select: { name: true } },
  rider: { include: { user: { select: { name: true } } } },
} satisfies Prisma.DeliveryJobInclude;

/** Why a rider who asked to close their account cannot be handed a job by an admin either. */
const RIDER_CLOSING_SENTENCE =
  'That rider has asked to close their account, so they cannot be given deliveries. Pick another rider, or answer the request first.';

/** Statuses a job may still be reassigned from — anything not already resolved one way or another. */
const REASSIGNABLE_STATUSES: DeliveryJobStatus[] = ['unassigned', 'offered', 'accepted', 'at_pickup'];

/**
 * Statuses in which a rider is *carrying* the job — the ones an admin's cancel
 * takes away from somebody, and so the only ones worth a `job_cancelled` push. An
 * `offered` job has an offer, not a holder (its rider's app drops the ringing offer
 * on its next 5-second poll), and a `failed` one has already been closed by the
 * rider themselves.
 */
const HELD_JOB_STATUSES: DeliveryJobStatus[] = ['accepted', 'at_pickup', 'picked_up', 'at_drop'];

/**
 * `/admin/deliveries` — the despatch queue's dashboard. `create` is the
 * manual-dispatch door (scope `orders` — see the controller's own
 * comment on why it differs from the rest of this file's `riders`
 * scope); everything else reads or corrects a job already in flight.
 */
@Injectable()
export class AdminDeliveriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AdminAuditLogService,
    private readonly deliveryJobs: DeliveryJobsService,
    private readonly reconcile: DeliveryOrderReconcileService,
    private readonly riderPush: RiderPushService,
  ) {}

  /**
   * `POST /admin/deliveries` — send a rider for one kitchen's parcel of one
   * order.
   *
   * The order is named by its **number** (what the operator has in front of
   * them) or its id, never both. It must be live: a rider sent for a
   * cancelled, unpaid, delivered or returned order carries cash and food for
   * nothing, and the refusal says which. `vendorId` may be left out when the
   * order has one kitchen; with several the sentence names them, because
   * guessing which parcel somebody meant is dispatching the wrong one.
   */
  async create(adminId: string, dto: CreateDeliveryDto) {
    const order = await this.resolveOrder(dto);

    if (!isDispatchableOrder(order.status)) {
      throw new ConflictException(notDispatchableSentence(order.orderNumber, order.status));
    }

    const vendorId = dto.vendorId ?? (await this.soleVendorOf(order.id, order.orderNumber));

    const jobs = await this.deliveryJobs.createForOrder(order.id, vendorId);
    for (const job of jobs) {
      await this.auditLog.log({
        actorId: adminId,
        action: 'delivery.create',
        targetType: 'DeliveryJob',
        targetId: job.id,
        metadata: { orderId: order.id, orderNumber: order.orderNumber, vendorId },
      });
    }
    return Promise.all(jobs.map((job) => this.detail(adminId, job.id)));
  }

  private async resolveOrder(dto: CreateDeliveryDto) {
    const orderNumber = dto.orderNumber?.trim();
    if (dto.orderId && orderNumber) {
      throw new BadRequestException('Send the order number or the order id, not both — they could name two different orders.');
    }
    if (!dto.orderId && !orderNumber) {
      throw new BadRequestException('Say which order to send a rider for: give its order number (for example HK2042).');
    }

    const select = { id: true, orderNumber: true, status: true } as const;
    if (dto.orderId) {
      const order = await this.prisma.order.findUnique({ where: { id: dto.orderId }, select });
      if (!order) throw new NotFoundException('Order not found');
      return order;
    }

    // Case-insensitive because it is typed by a person; `orderNumber` is unique.
    // `mode: 'insensitive'` compiles to `ILIKE` with the typed value as the
    // *pattern*, and Prisma does not escape it: `HK20_2` matched HK2002 and
    // `HK%` matched whichever order came first, and a live match is a rider
    // sent, with cash and food, for an order nobody named. So `%`, `_` and
    // `\` are made literal here (`escapeLike`).
    const order = await this.prisma.order.findFirst({
      where: { orderNumber: { equals: escapeLike(orderNumber as string), mode: 'insensitive' } },
      select,
    });
    if (!order) throw new NotFoundException('No order has that number. Check it against the order screen.');
    return order;
  }

  /** The order's only kitchen, or a sentence naming all of them. */
  private async soleVendorOf(orderId: string, orderNumber: string): Promise<string> {
    const items = await this.prisma.orderItem.findMany({
      where: { orderId },
      select: { product: { select: { vendorId: true } } },
    });
    const vendorIds = [...new Set(items.map((item) => item.product?.vendorId).filter((id): id is string => Boolean(id)))].sort();

    if (vendorIds.length === 0) {
      throw new BadRequestException(`Order ${orderNumber} has no items from a kitchen, so there is no parcel to send.`);
    }
    if (vendorIds.length === 1) return vendorIds[0] as string;

    const vendors = await this.prisma.vendor.findMany({ where: { id: { in: vendorIds } }, select: { name: true }, orderBy: { name: 'asc' } });
    throw new BadRequestException(
      `Order ${orderNumber} has items from ${vendorIds.length} kitchens (${vendors.map((v) => v.name).join(', ')}). ` +
        `Each is its own parcel: say which kitchen to send a rider to, and send the others separately.`,
    );
  }

  /**
   * `GET /admin/deliveries?group=needs_hand|active|delivered|cancelled` (or
   * `status`; `group` wins). `summary` is the four tab counts, tallied from
   * the rows on every call and never touched by the filter — a partition, so
   * the four add up to every job (`delivery-groups.ts`).
   */
  async list(query: ListDeliveriesQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const where: Prisma.DeliveryJobWhereInput = query.group
      ? deliveryGroupWhere(query.group)
      : query.status
        ? { status: query.status }
        : {};

    const [rows, total, byStatus, lockedAtDrop] = await Promise.all([
      this.prisma.deliveryJob.findMany({
        where,
        include: SUMMARY_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.deliveryJob.count({ where }),
      this.prisma.deliveryJob.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.deliveryJob.count({ where: { status: 'at_drop', otpAttempts: { gte: MAX_OTP_ATTEMPTS } } }),
    ]);

    const countByStatus: Partial<Record<DeliveryJobStatus, number>> = {};
    for (const group of byStatus) countByStatus[group.status] = group._count._all;

    return {
      items: rows.map(mapDeliverySummary),
      page,
      pageSize,
      total,
      summary: summariseDeliveries(countByStatus, lockedAtDrop),
    };
  }

  /**
   * **Returning a live job's delivery code is an audited act**
   * (`delivery.otp_view`, R4 round 3). The code is the buyer's proof of
   * delivery and this projection returns it at every status, so a support
   * admin holding only `riders` could otherwise read an in-flight job's code
   * and pass it to anybody, unrecorded — while a KYC view and a bank reveal
   * both leave a row. Every path that answers with this projection takes the
   * admin's id for that reason (`GET /admin/deliveries/:id` and each mutation
   * that hands back the fresh job), so none can forget. A finished job's code
   * proves nothing any more, so reading one writes nothing.
   */
  async detail(adminId: string, id: string) {
    const job = await this.requireJob(id);
    if (job.deliveryOtp && !isEndedJob(job.status)) {
      await this.auditLog.log({
        actorId: adminId,
        action: 'delivery.otp_view',
        targetType: 'DeliveryJob',
        targetId: id,
        metadata: { jobNumber: job.jobNumber, status: job.status, locked: isOtpLocked(job.otpAttempts) },
      });
    }
    const [proofs, offers, pings] = await Promise.all([
      this.prisma.deliveryProof.findMany({ where: { jobId: id }, orderBy: { takenAt: 'asc' } }),
      this.prisma.deliveryOffer.findMany({
        where: { jobId: id },
        include: { rider: { include: { user: { select: { name: true } } } } },
        orderBy: { offeredAt: 'asc' },
      }),
      this.prisma.riderLocationPing.findMany({ where: { jobId: id }, orderBy: { recordedAt: 'desc' }, take: 200 }),
    ]);
    return mapDeliveryDetail(job, proofs, offers, pings);
  }

  private async requireJob(id: string) {
    const job = await this.prisma.deliveryJob.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    if (!job) throw new NotFoundException('Delivery not found.');
    return job;
  }

  /**
   * Withdraws any live offer and either direct-assigns a named,
   * approved rider (`accepted`, skipping the offer loop entirely — an
   * operator override, not a new offer nobody would see) or hands the
   * job back to `unassigned` for the dispatcher to re-offer on its next
   * tick.
   *
   * **Nothing is written until the target has been vetted, and the job flip
   * and the offer withdrawal are one transaction** (R4 round 3). The offer was
   * once withdrawn *first* and the rider checked after, so naming a suspended
   * or unknown rider threw a 400 with the live offer already gone — leaving a
   * job that read `offered` with no offer behind it, which the dispatcher
   * never scans (it takes `unassigned`) and the offer sweep never finds (it
   * takes `offered` offers). Stuck, and invisible in the queue because
   * `offered` counts as moving.
   *
   * **A rider who has asked to close their account is refused as a target
   * (409).** The request promised "nothing in flight, no cash owed" and the
   * server keeps it true — no offers (`DispatchService`), no going online, no
   * accepting (`RiderDutyService`, `acceptOffer`) — and a direct assignment is
   * the one door that would have put a job, and COD cash, in their hands
   * anyway. The rider row is locked (`FOR UPDATE`) while the job moves, the
   * same lock the deactivation and request paths take before they look for a
   * job in flight, so a request landing at the same instant either sees this
   * job and refuses, or commits first and is seen here.
   */
  async reassign(adminId: string, id: string, dto: ReassignDeliveryDto) {
    const job = await this.requireJob(id);
    if (!REASSIGNABLE_STATUSES.includes(job.status)) {
      throw new ConflictException(`This delivery is "${job.status}" and can no longer be reassigned.`);
    }

    if (dto.riderId) {
      const rider = await this.prisma.rider.findUnique({ where: { id: dto.riderId } });
      if (!rider || rider.status !== 'approved') {
        throw new BadRequestException('That is not an approved rider.');
      }
      if (rider.deletionRequestedAt) {
        throw new ConflictException(RIDER_CLOSING_SENTENCE);
      }
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      if (dto.riderId) {
        // Re-checked under the lock: the read above is a moment old, and a
        // suspension or a deletion request may have committed since.
        await tx.$queryRaw`SELECT id FROM "Rider" WHERE id = ${dto.riderId} FOR UPDATE`;
        const locked = await tx.rider.findUnique({ where: { id: dto.riderId }, select: { status: true, deletionRequestedAt: true } });
        if (!locked || locked.status !== 'approved') throw new BadRequestException('That is not an approved rider.');
        if (locked.deletionRequestedAt) throw new ConflictException(RIDER_CLOSING_SENTENCE);
      }

      const moved = await tx.deliveryJob.updateMany({
        where: { id, status: job.status },
        data: dto.riderId
          ? { status: 'accepted', riderId: dto.riderId, acceptedAt: now }
          : { status: 'unassigned', riderId: null, acceptedAt: null, arrivedPickupAt: null },
      });
      if (moved.count !== 1) throw new ConflictException('This delivery has already moved on.');

      // Only after the job has moved: a rider accepting at this instant either
      // won the job row before us (and our guard above then fails, rolling
      // everything back) or loses it to us.
      await tx.deliveryOffer.updateMany({
        where: { jobId: id, status: 'offered' },
        data: { status: 'withdrawn', respondedAt: now },
      });
    });

    // R6a — tell the rider the job is theirs. With `RIDER_DISPATCH_ENABLED` off a manual
    // assignment is the *only* way work reaches a rider, and their app would otherwise learn
    // of it on its next poll of a screen it may not be looking at. After the commit and
    // `void`: it swallows its own failures, and a hand-back to the queue (no rider) pushes
    // nobody. Sent before the audit row so a failed audit write cannot silence it.
    if (dto.riderId) void this.riderPush.notifyAssigned(id, dto.riderId);

    await this.auditLog.log({
      actorId: adminId,
      action: 'delivery.reassign',
      targetType: 'DeliveryJob',
      targetId: id,
      metadata: { riderId: dto.riderId ?? null, from: job.status },
    });
    return this.detail(adminId, id);
  }

  async cancel(adminId: string, id: string, reason: string) {
    const job = await this.requireJob(id);
    if (job.status === 'delivered' || job.status === 'cancelled') {
      throw new ConflictException(`This delivery is already "${job.status}".`);
    }

    await this.prisma.deliveryOffer.updateMany({
      where: { jobId: id, status: 'offered' },
      data: { status: 'withdrawn', respondedAt: new Date() },
    });
    const result = await this.prisma.deliveryJob.updateMany({
      where: { id, status: job.status },
      data: { status: 'cancelled', cancelReason: reason },
    });
    if (result.count !== 1) throw new ConflictException('This delivery has already moved on.');

    // R6a — a rider who is carrying it is told it is off. A job nobody holds (unassigned, or only
    // offered) has nobody to tell. `job.status` is what the guarded update above just matched, so
    // this is the state the rider was actually in. After the commit and `void`, as above.
    if (job.riderId && HELD_JOB_STATUSES.includes(job.status)) void this.riderPush.notifyCancelled(id, job.riderId);

    await this.auditLog.log({ actorId: adminId, action: 'delivery.cancel', targetType: 'DeliveryJob', targetId: id, metadata: { reason } });
    return this.detail(adminId, id);
  }

  /**
   * The one path that may stamp `delivered` without a matching OTP — for
   * exactly the case the brief names (a buyer who lost their phone), and the
   * way a code-locked job is resolved. It is audited with the reason, same as
   * every other override in this codebase (M15's payment overrides, M57's
   * despatch cancels).
   *
   * **The rider's COD cash is decided here, not skipped (R4 round 4).** The
   * rider's own `deliver` writes a `cod_collected` ledger row when cash
   * changed hands; this path marked the job delivered and wrote nothing, so a
   * COD job resolved by an admin left ₹800 of platform money untracked — the
   * rider's balance stayed 0, no payout deducted it and the deletion-request
   * blocker read 0. The admin was never asked, and the server cannot know
   * whether the rider took the cash (the buyer lost their phone; somebody
   * confirmed by call). So on a job that has both a COD amount **and** a
   * rider, `cashCollected` is required — a 400 naming the amount — and:
   *
   * - `true` writes the same `cod_collected` row the rider's path does
   *   (`createdById` is the admin, and the note says it was an override), **in
   *   the same transaction as the guarded status flip**: a crash between the
   *   two is not a state that can exist;
   * - `false` writes nothing (the cash was not collected, so nothing is owed);
   * - `true` where there is no cash to record, or nobody to record it
   *   against, is refused rather than ignored — an operator who ticks a box
   *   expecting a ledger row must not be told "ok" over nothing.
   *
   * A prepaid job behaves exactly as before, and `cashCollected` is optional
   * there. The audit row records the answer either way.
   */
  async overrideDeliver(adminId: string, id: string, dto: OverrideDeliverDto) {
    const job = await this.requireJob(id);
    if (job.status === 'delivered') throw new ConflictException('This delivery is already delivered.');
    if (job.status === 'cancelled' || job.status === 'returned') {
      throw new ConflictException(`This delivery is "${job.status}" and cannot be marked delivered.`);
    }

    const codAmount = job.codAmount ? Number(job.codAmount) : 0;
    const hasCod = codAmount > 0;
    const riderId = job.riderId;

    if (dto.cashCollected === true) {
      if (!hasCod) throw new BadRequestException('There is no cash to record: this delivery has no cash-on-delivery amount.');
      if (!riderId) throw new BadRequestException('There is no rider to record it against: this delivery has no rider.');
    }
    if (hasCod && riderId && dto.cashCollected === undefined) {
      throw new BadRequestException(
        `This delivery has ${rupees(codAmount)} to collect in cash. Say whether the rider collected the cash: ` +
          `send cashCollected as true if they did (it goes on their cash balance) or false if they did not.`,
      );
    }
    // Only a COD job with a rider has an answer to give; anywhere else the
    // field is not applicable and the audit row says so (null), not "false".
    const cashCollected = hasCod && riderId ? (dto.cashCollected as boolean) : null;

    await this.prisma.$transaction(async (tx) => {
      const result = await tx.deliveryJob.updateMany({
        where: { id, status: job.status },
        data: { status: 'delivered', deliveredAt: new Date() },
      });
      if (result.count !== 1) throw new ConflictException('This delivery has already moved on.');

      if (cashCollected && riderId) {
        await tx.riderCashEntry.create({
          data: {
            riderId,
            type: 'cod_collected',
            amount: job.codAmount as Prisma.Decimal,
            jobId: id,
            note: `Collected on delivery of ${job.jobNumber} (admin override)`,
            createdById: adminId,
          },
        });
      }
    });

    await this.auditLog.log({
      actorId: adminId,
      action: 'delivery.override_deliver',
      targetType: 'DeliveryJob',
      targetId: id,
      metadata: { reason: dto.reason, cashCollected, ...(hasCod ? { codAmount } : {}) },
    });
    if (job.riderId) await recomputeDeliveredCount(this.prisma, job.riderId);
    await this.reconcile.reconcile(job.orderId);
    return this.detail(adminId, id);
  }
}
