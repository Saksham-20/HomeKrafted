import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
import * as path from 'path';
import { DeliveryJobStatus, Prisma, RiderDocumentKind, RiderStatus, VehicleType } from '@prisma/client';
import { AppConfig } from '../../config/configuration';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminAuditLogService } from '../audit-log.service';
import { NotificationsDeliveryService } from '../../notifications/notifications-delivery.service';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { escapeLike } from '../../common/like-escape';
import { requiredDocumentKinds } from '../../rider/required-documents';
import { describeMissing } from '../../rider/missing-item-labels';
import { ListRidersQueryDto } from './dto/list-riders.query.dto';
import { ReviewDocumentDto } from './dto/review-document.dto';
import { ReasonDto } from './dto/reason.dto';
import { SetCashLimitDto } from './dto/set-cash-limit.dto';
import { CashAdjustmentDto } from './dto/cash-adjustment.dto';
import { mapRiderDetail, mapRiderSummary } from './riders.mapper';
import { alreadyReportedSentence } from './gig-registry';

const RIDER_INCLUDE = { documents: true } as const;

/**
 * What a search box on the riders queue matches: the rider's name (the one
 * on their application, or the account's), any part of their phone, or the
 * start of their id. Phone is compared with spaces and hyphens taken out of
 * what was typed, because a phone is stored as `+919876543210` and nobody
 * types it that way.
 *
 * **`%` and `_` are escaped here, by us.** Prisma does not escape them in
 * `contains`/`startsWith` — they compile to `LIKE`/`ILIKE` with the value as
 * the pattern — so an unescaped `%%` matched every rider whatever their name
 * or phone. `escapeLike` makes a search for `%` a search for a percent sign.
 */
function riderSearchClauses(search: string): Prisma.RiderWhereInput[] {
  const phone = search.replace(/[\s-]/g, '');
  const text = escapeLike(search);
  return [
    { fullName: { contains: text, mode: 'insensitive' } },
    { user: { name: { contains: text, mode: 'insensitive' } } },
    ...(phone ? [{ user: { phone: { contains: escapeLike(phone) } } }] : []),
    { id: { startsWith: text, mode: 'insensitive' as const } },
  ];
}

/** Statuses of a rider who was approved at some point — deactivating one ends an engagement, on any grounds. */
const ENGAGED_STATUSES: RiderStatus[] = ['approved', 'suspended'];
/** Statuses of an applicant who never rode — deactivating one only answers their own deletion request. */
const NEVER_ENGAGED_STATUSES: RiderStatus[] = ['applied', 'under_review', 'rejected'];

/** Whether `deactivate` may act on a rider in `status`, given whether they asked to close their account. */
function canDeactivate(status: RiderStatus, deletionRequested: boolean): boolean {
  return ENGAGED_STATUSES.includes(status) || (deletionRequested && NEVER_ENGAGED_STATUSES.includes(status));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Jobs a rider is still carrying — the same set the duty and deletion-request rules use. */
const IN_FLIGHT_JOB_STATUSES: DeliveryJobStatus[] = ['accepted', 'at_pickup', 'picked_up', 'at_drop'];

/**
 * The rider onboarding review queue + zone/document/status admin actions
 * (R1's slice; deliveries/cash/payouts/SOS are R2/R3).
 *
 * Every state transition below is one guarded `updateMany({ where: {
 * id, status: from } })` checked for `count === 1` — the cross-cutting
 * rule (docs/RIDER-APP.md §10): it is what stops two admins clicking
 * Approve on the same tab at once from both succeeding, or an Approve
 * landing on a rider a second admin just rejected a moment earlier.
 */
@Injectable()
export class AdminRidersService {
  private readonly logger = new Logger(AdminRidersService.name);
  private readonly kycDir: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AdminAuditLogService,
    private readonly delivery: NotificationsDeliveryService,
    private readonly idempotency: IdempotencyService,
    config: ConfigService<AppConfig, true>,
  ) {
    this.kycDir = config.get('rider.kycDir', { infer: true });
  }

  async list(query: ListRidersQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const search = query.q?.trim() || undefined;
    // The default filter is the one with work in it (the portal-kit
    // rule) — a queue that opens on "everyone" buries the nine
    // applications actually waiting behind however many are already
    // approved.
    //
    // R4: asking for deletion requests changes what "the one with work in
    // it" means — those riders were approved long ago — so with no explicit
    // status the default is dropped rather than answering "nobody". A search
    // is the same kind of question (who is *this* person, whatever they are
    // waiting on), and `status=all` is the same thing said out loud.
    const deletionRequested = query.deletionRequested === true;
    const status: RiderStatus | undefined =
      query.status === 'all'
        ? undefined
        : (query.status ?? (deletionRequested || search ? undefined : 'under_review'));

    const where: Prisma.RiderWhereInput = {
      status,
      homeZoneId: query.zoneId,
      ...(deletionRequested ? { deletionRequestedAt: { not: null } } : {}),
      ...(search ? { OR: riderSearchClauses(search) } : {}),
    };

    const [rows, total, zoneIds, summary] = await Promise.all([
      this.prisma.rider.findMany({
        where,
        // Oldest first, and `id` last so two riders with the same key (every
        // rider still `applied` has a null `submittedAt`) never swap places
        // between one page and the next — without it `skip`/`take` can show
        // a rider twice and another not at all. Deletion requests are a queue
        // of a person's legal right, so they go by when they *asked*, not by
        // when they first applied.
        orderBy: deletionRequested
          ? [{ deletionRequestedAt: 'asc' }, { id: 'asc' }]
          : [{ submittedAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.rider.count({ where }),
      this.prisma.deliveryZone.findMany({ select: { id: true, name: true, city: true, centerLat: true, centerLng: true, radiusKm: true, isActive: true, createdAt: true, updatedAt: true } }),
      this.statusSummary(),
    ]);

    const zoneById = new Map(zoneIds.map((zone) => [zone.id, zone]));
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.userId) } },
      select: { id: true, email: true, phone: true },
    });
    const userById = new Map(users.map((u) => [u.id, u]));

    return {
      items: rows.map((rider) =>
        mapRiderSummary(
          rider,
          { email: userById.get(rider.userId)?.email ?? null, phone: userById.get(rider.userId)?.phone ?? null },
          rider.homeZoneId ? (zoneById.get(rider.homeZoneId) ?? null) : null,
        ),
      ),
      page,
      pageSize,
      total,
      summary,
    };
  }

  /**
   * How many riders are in each status, and how many have asked to close
   * their account — counted from the rows on every call, and **never touched
   * by the list's filters**, so the tabs above the list read the same
   * whichever one is open (the portal-kit rule: counts come from the
   * server's summary, never re-derived from the page in hand).
   *
   * `deletionRequested` counts every rider with a request on record, in any
   * status — exactly the rows the `deletionRequested=true` view lists, so a
   * tab's badge and its list can never disagree.
   */
  private async statusSummary() {
    const [byStatus, deletionRequested] = await Promise.all([
      this.prisma.rider.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.rider.count({ where: { deletionRequestedAt: { not: null } } }),
    ]);

    const summary = { applied: 0, under_review: 0, approved: 0, rejected: 0, suspended: 0, deactivated: 0, deletionRequested };
    for (const group of byStatus) summary[group.status] = group._count._all;
    return summary;
  }

  private async requireRider(id: string) {
    const rider = await this.prisma.rider.findUnique({ where: { id }, include: RIDER_INCLUDE });
    if (!rider) {
      throw new NotFoundException('Rider not found.');
    }
    return rider;
  }

  async detail(adminId: string, id: string, revealBank: boolean) {
    const rider = await this.requireRider(id);
    const [user, zone, money] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: rider.userId }, select: { email: true, phone: true } }),
      rider.homeZoneId ? this.prisma.deliveryZone.findUnique({ where: { id: rider.homeZoneId } }) : null,
      this.moneyOf(id),
    ]);

    if (revealBank) {
      await this.auditLog.log({
        actorId: adminId,
        action: 'rider.bank_reveal',
        targetType: 'Rider',
        targetId: id,
      });
    }

    return mapRiderDetail(rider, { email: user?.email ?? null, phone: user?.phone ?? null }, zone, revealBank, money);
  }

  /**
   * What a rider owes and what is waiting on finance, for the detail screen
   * — all summed from rows (D8; M15's rule: an aggregate is never a stored
   * counter). `cashBalance` is `SUM(RiderCashEntry.amount)`, so it is exactly
   * the figure `GET /rider/cash` shows the rider; a deposit still awaiting
   * verification is *not* subtracted from it (no ledger row exists until an
   * admin verifies — that is what `pendingDepositsAmount` is for, beside it).
   */
  private async moneyOf(riderId: string) {
    const [ledger, pendingDeposits, pendingPayouts] = await Promise.all([
      this.prisma.riderCashEntry.aggregate({ where: { riderId }, _sum: { amount: true } }),
      this.prisma.riderDeposit.aggregate({ where: { riderId, status: 'pending' }, _sum: { amount: true } }),
      this.prisma.riderPayout.count({ where: { riderId, status: 'pending' } }),
    ]);
    return {
      cashBalance: round2(Number(ledger._sum.amount ?? 0)),
      pendingDepositsAmount: round2(Number(pendingDeposits._sum.amount ?? 0)),
      pendingPayoutsCount: pendingPayouts,
    };
  }

  /**
   * `GET /admin/riders/:id/documents/:kind/file` — the bytes, streamed
   * straight from `RIDER_KYC_DIR`. No public URL exists for this file at
   * any point; the controller sets `Cache-Control: no-store` so a shared
   * or corporate proxy never keeps a copy.
   */
  async readDocumentFile(adminId: string, riderId: string, kind: string) {
    const document = await this.prisma.riderDocument.findFirst({
      where: { riderId, kind: kind as RiderDocumentKind },
    });
    if (!document) {
      throw new NotFoundException('That document has not been uploaded.');
    }

    // A row whose file is gone (a wiped RIDER_KYC_DIR, a restore that missed the private
    // directory) is the operator's answer, not a 500: the fix is a re-upload, and the sentence
    // says so. Any other read error is still ours and still throws.
    let buffer: Buffer;
    try {
      buffer = await fs.readFile(path.join(this.kycDir, document.storageKey));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        this.logger.error(`KYC file missing for rider document ${document.id} (${document.kind}).`);
        throw new NotFoundException(
          'The photo for that document is missing from storage. Ask the rider to upload it again.',
        );
      }
      throw err;
    }

    await this.auditLog.log({
      actorId: adminId,
      action: 'rider.document_view',
      targetType: 'RiderDocument',
      targetId: document.id,
      metadata: { riderId, kind: document.kind },
    });

    return { buffer, mime: 'image/webp' as const };
  }

  async reviewDocument(adminId: string, riderId: string, kindParam: string, dto: ReviewDocumentDto) {
    const document = await this.prisma.riderDocument.findFirst({
      where: { riderId, kind: kindParam as RiderDocumentKind },
    });
    if (!document) {
      throw new NotFoundException('That document has not been uploaded.');
    }

    const updated = await this.prisma.riderDocument.update({
      where: { id: document.id },
      data: {
        status: dto.status,
        note: dto.note ?? null,
        reviewedById: adminId,
        reviewedAt: new Date(),
      },
    });

    await this.auditLog.log({
      actorId: adminId,
      action: 'rider.document_review',
      targetType: 'RiderDocument',
      targetId: document.id,
      metadata: { riderId, kind: document.kind, status: dto.status },
    });

    if (dto.status === 'rejected') {
      const rider = await this.prisma.rider.findUnique({ where: { id: riderId } });
      if (rider) {
        void this.notify(
          rider.userId,
          'A document needs to be re-uploaded',
          dto.note ?? 'One of your documents was rejected — check the app for which one.',
          document.id,
        );
      }
    }

    return { kind: updated.kind, status: updated.status, note: updated.note ?? undefined };
  }

  /** `requiredDocumentKinds` not yet all `approved` — what `approve` refuses on. */
  private async unapprovedRequiredDocs(riderId: string, vehicleType: VehicleType) {
    const documents = await this.prisma.riderDocument.findMany({ where: { riderId } });
    const byKind = new Map(documents.map((d) => [d.kind, d]));
    return requiredDocumentKinds(vehicleType).filter((kind) => byKind.get(kind)?.status !== 'approved');
  }

  async approve(adminId: string, id: string) {
    const rider = await this.requireRider(id);
    if (rider.status !== 'under_review') {
      throw new ConflictException(`This rider is "${rider.status}" — only an application under review can be approved.`);
    }
    if (!rider.vehicleType) {
      throw new BadRequestException('This application has no vehicle type set — it should not have reached review.');
    }

    const unapproved = await this.unapprovedRequiredDocs(id, rider.vehicleType);
    if (unapproved.length > 0) {
      // A plain array, not `{ message, unapproved }` — `AllExceptionsFilter`
      // strips every field but `message`/`code` off a thrown body
      // (`docs/API.md`'s one envelope), and an array is the shape it
      // actually joins into a readable sentence (see `describeMissing`'s
      // doc comment in `rider.service.ts`, which this reuses).
      throw new BadRequestException([
        'Every required document has to be approved before this rider can be.',
        ...unapproved.map((kind) => describeMissing(kind)),
      ]);
    }

    const result = await this.prisma.rider.updateMany({
      where: { id, status: 'under_review' },
      data: { status: 'approved', approvedAt: new Date(), approvedById: adminId, statusNote: null },
    });
    if (result.count !== 1) {
      throw new ConflictException('Somebody else already decided this application. Refresh and check its status.');
    }

    await this.auditLog.log({ actorId: adminId, action: 'rider.approve', targetType: 'Rider', targetId: id });
    void this.notify(rider.userId, "You're approved to ride with Homekrafted", 'Open the app to go online and start taking deliveries.', id);

    return this.detail(adminId, id, false);
  }

  async reject(adminId: string, id: string, dto: ReasonDto) {
    const rider = await this.requireRider(id);
    const result = await this.prisma.rider.updateMany({
      where: { id, status: 'under_review' },
      data: { status: 'rejected', statusNote: dto.reason },
    });
    if (result.count !== 1) {
      throw new ConflictException(`This rider is "${rider.status}" — only an application under review can be rejected.`);
    }

    await this.auditLog.log({ actorId: adminId, action: 'rider.reject', targetType: 'Rider', targetId: id, metadata: { reason: dto.reason } });
    void this.notify(rider.userId, 'Your rider application needs another look', dto.reason, id);

    return this.detail(adminId, id, false);
  }

  async suspend(adminId: string, id: string, dto: ReasonDto) {
    const rider = await this.requireRider(id);
    const result = await this.prisma.rider.updateMany({
      where: { id, status: 'approved' },
      data: { status: 'suspended', statusNote: dto.reason, isOnline: false, onlineSince: null },
    });
    if (result.count !== 1) {
      throw new ConflictException(`This rider is "${rider.status}" — only an approved rider can be suspended.`);
    }

    await this.auditLog.log({ actorId: adminId, action: 'rider.suspend', targetType: 'Rider', targetId: id, metadata: { reason: dto.reason } });
    void this.notify(rider.userId, 'Your Homekrafted rider account has been suspended', dto.reason, id);

    return this.detail(adminId, id, false);
  }

  async reinstate(adminId: string, id: string) {
    const rider = await this.requireRider(id);
    const result = await this.prisma.rider.updateMany({
      where: { id, status: 'suspended' },
      data: { status: 'approved', statusNote: null },
    });
    if (result.count !== 1) {
      throw new ConflictException(`This rider is "${rider.status}" — only a suspended rider can be reinstated.`);
    }

    await this.auditLog.log({ actorId: adminId, action: 'rider.reinstate', targetType: 'Rider', targetId: id });
    void this.notify(rider.userId, 'Your Homekrafted rider account is active again', 'You can go online whenever you are ready.', id);

    return this.detail(adminId, id, false);
  }

  /**
   * `POST /admin/riders/:id/deactivate` (R4) — ends the engagement. The
   * only thing that does: a deletion request (`RiderDeletionService`) asks,
   * and this is how an admin acts on it (or on a conduct decision).
   *
   * `approved | suspended -> deactivated`, stamping `exitedAt` (the gig-
   * worker registry's exit date), forcing the rider offline, withdrawing
   * any offer they have not answered (and putting that job back on the
   * dispatch queue), and **revoking every refresh token they hold** so the
   * session cannot be renewed. An access token already issued lives out its
   * ≤15-minute TTL; every rider route that matters re-reads status.
   *
   * **It deletes and anonymises nothing** — bar one thing: their push
   * registrations (`RiderDevice`) are removed, because a token is a way to
   * reach a phone and nothing is left to reach it about. Statutory retention
   * (KYC for the engagement plus the legal period, proofs for 180 days) needs
   * a lawyer's answer, and this handler must not decide that by default — the
   * runbook says so. `statusNote` keeps the reason.
   *
   * **A rider who asked to close their account can be deactivated from any
   * status** (`applied | under_review | rejected` as well). A request is open
   * to every status, and this is the only way an admin answers one — without
   * it an applicant's request sat in the deletion queue for ever with no
   * action that could finish or clear it. Those riders were never engaged, so
   * `exitedAt` is left null for them: it is the gig-worker registry's exit
   * date, and there is nothing to report about somebody who was never
   * onboarded (`markGovRegistered` refuses them for the same reason). The
   * status is what says the account is closed.
   *
   * **A rider mid-delivery cannot be deactivated (409).** The order is what
   * makes that safe under concurrency, all in one transaction: flip the
   * status, *then* withdraw the unanswered offers (each a guarded update, so
   * a rider accepting at the same instant either wins that row before us —
   * and then the in-flight check below sees their job — or loses it to us),
   * *then* look for an in-flight job. Finding one throws, which rolls the
   * whole transaction back.
   */
  async deactivate(adminId: string, id: string, dto: ReasonDto) {
    const rider = await this.requireRider(id);
    if (!canDeactivate(rider.status, rider.deletionRequestedAt !== null)) {
      throw new ConflictException(
        `This rider is "${rider.status}" — only an approved or suspended rider can be deactivated, or one who has asked to close their account.`,
      );
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const flipped = await tx.rider.updateMany({
        // The same rule as `canDeactivate`, re-checked against the row itself
        // so a rider who takes the request back a moment before this runs is
        // not closed on the strength of a request that no longer stands.
        where: {
          id,
          OR: [
            { status: { in: ENGAGED_STATUSES } },
            { status: { in: NEVER_ENGAGED_STATUSES }, deletionRequestedAt: { not: null } },
          ],
        },
        data: {
          status: 'deactivated',
          exitedAt: rider.approvedAt ? now : null,
          statusNote: dto.reason,
          isOnline: false,
          onlineSince: null,
        },
      });
      if (flipped.count !== 1) {
        throw new ConflictException('Somebody else already changed this rider. Refresh and check their status.');
      }

      const unanswered = await tx.deliveryOffer.findMany({
        where: { riderId: id, status: 'offered' },
        select: { id: true, jobId: true },
      });
      for (const offer of unanswered) {
        const withdrawn = await tx.deliveryOffer.updateMany({
          where: { id: offer.id, status: 'offered' },
          data: { status: 'withdrawn', respondedAt: now },
        });
        // Only the job whose offer *we* withdrew goes back to the queue —
        // an offer the rider answered a moment ago moved its job itself.
        if (withdrawn.count === 1) {
          await tx.deliveryJob.updateMany({ where: { id: offer.jobId, status: 'offered' }, data: { status: 'unassigned' } });
        }
      }

      const inFlight = await tx.deliveryJob.findFirst({
        where: { riderId: id, status: { in: IN_FLIGHT_JOB_STATUSES } },
        select: { jobNumber: true },
      });
      if (inFlight) {
        throw new ConflictException(
          `This rider is mid-delivery on job ${inFlight.jobNumber} — reassign or cancel it first, then deactivate.`,
        );
      }

      await tx.refreshToken.updateMany({ where: { userId: rider.userId, revokedAt: null }, data: { revokedAt: now } });

      // R6a — the engagement is over, so nothing more is pushed to their phones. Inside the
      // transaction, after the in-flight check: a deactivation that rolls back leaves the
      // registrations exactly where they were. (A *deletion request* keeps them on purpose —
      // `RiderDeletionService` — because taking the request back must not silently stop the
      // notifications; dispatch already refuses to offer that rider anything meanwhile.)
      await tx.riderDevice.deleteMany({ where: { riderId: id } });
    });

    await this.auditLog.log({
      actorId: adminId,
      action: 'rider.deactivate',
      targetType: 'Rider',
      targetId: id,
      metadata: { reason: dto.reason, from: rider.status, deletionRequested: rider.deletionRequestedAt !== null },
    });
    void this.notify(
      rider.userId,
      'Your Homekrafted rider account has been closed',
      dto.reason,
      id,
    );

    return this.detail(adminId, id, false);
  }

  /**
   * `POST /admin/riders/:id/gov-registered` (R4) — records that this rider
   * has been reported to the gig-worker registry, so the export can say so
   * (`reported_on`) and the next one is not chased twice. **It records; it
   * does not report** — there is no registry API here, an operator uploads
   * the CSV by hand and then presses this.
   *
   * 409 when already stamped (a second press must not move the date the
   * first one recorded) and when the rider was never approved (there is
   * nothing to report about an applicant). A deactivated rider that *was*
   * approved is allowed: their exit is the event being reported.
   */
  async markGovRegistered(adminId: string, id: string) {
    const rider = await this.requireRider(id);
    if (!rider.approvedAt) {
      throw new ConflictException(
        'This rider was never approved, so there is nothing to report to the gig-worker registry yet.',
      );
    }
    if (rider.govRegisteredAt) {
      throw new ConflictException(alreadyReportedSentence(rider.govRegisteredAt));
    }

    const now = new Date();
    const result = await this.prisma.rider.updateMany({
      where: { id, govRegisteredAt: null, approvedAt: { not: null } },
      data: { govRegisteredAt: now },
    });
    if (result.count !== 1) {
      throw new ConflictException('Somebody else already marked this rider as reported. Refresh and check.');
    }

    await this.auditLog.log({
      actorId: adminId,
      action: 'rider.gov_registered',
      targetType: 'Rider',
      targetId: id,
      metadata: { reportedOn: now.toISOString().slice(0, 10) },
    });

    return this.detail(adminId, id, false);
  }

  async setCashLimit(adminId: string, id: string, dto: SetCashLimitDto) {
    const rider = await this.requireRider(id);
    await this.prisma.rider.update({ where: { id }, data: { cashLimit: dto.amount } });

    await this.auditLog.log({
      actorId: adminId,
      action: 'rider.cash_limit',
      targetType: 'Rider',
      targetId: id,
      metadata: { from: Number(rider.cashLimit), to: dto.amount },
    });

    return this.detail(adminId, id, false);
  }

  /**
   * `PUT /admin/riders/:id/cash-adjustment` — R3's escape hatch. A
   * signed `RiderCashEntry(type: 'adjustment')`, written and audited
   * together so the ledger row and the audit trail can never disagree
   * about who made this change and why. `Idempotency-Key`-guarded — a
   * retried click on a money-mutating admin route must not write the
   * adjustment twice.
   */
  async cashAdjustment(adminId: string, id: string, dto: CashAdjustmentDto, idempotencyKey: string | undefined) {
    const rider = await this.requireRider(id);

    // Mapped to plain JSON *inside* `work` — `IdempotencyService` stores
    // the result as `Json` and a replay hands back that stored value
    // rather than a fresh Prisma row, so a `Date`/`Decimal` returned
    // straight from `.create()` is a `string`/`number` on the second
    // call and a real object on the first. Returning the already-mapped
    // shape both times is what makes the two calls' responses identical
    // (`silent-failure.spec.ts`'s cousin lesson: never let a replay's
    // shape drift from a first call's).
    const entry = await this.idempotency.run(adminId, 'admin.riders.cash-adjustment', idempotencyKey, async (tx) => {
      const created = await tx.riderCashEntry.create({
        data: { riderId: rider.id, type: 'adjustment', amount: dto.amount, note: dto.note, createdById: adminId },
      });
      return { id: created.id, amount: Number(created.amount), note: created.note ?? undefined, createdAt: created.createdAt.toISOString() };
    });

    await this.auditLog.log({
      actorId: adminId,
      action: 'rider.cash_adjustment',
      targetType: 'Rider',
      targetId: id,
      metadata: { amount: dto.amount, note: dto.note },
    });

    void this.notify(
      rider.userId,
      'Your cash balance was adjusted',
      `An admin ${dto.amount > 0 ? 'added' : 'removed'} ₹${Math.abs(dto.amount).toFixed(2)} ${dto.amount > 0 ? 'to' : 'from'} what you owe — ${dto.note}`,
      id,
    );

    return entry;
  }

  /**
   * Never throws into a caller — an admin action (approve, reject, a
   * document decision) must not fail because a message could not be
   * sent. Same rule as `ModerationNotificationsService`.
   */
  private async notify(userId: string, title: string, body: string, refId: string): Promise<void> {
    try {
      await this.delivery.deliver({ userId, category: 'account', title, body, refType: 'rider', refId });
    } catch (err) {
      this.logger.warn(`Failed to notify rider ${userId}: ${String(err)}`);
    }
  }
}
