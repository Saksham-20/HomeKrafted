import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeliveryJob, DeliveryZone, Rider } from '@prisma/client';
import { AppConfig } from '../config/configuration';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsDeliveryService } from '../notifications/notifications-delivery.service';
import { zoneFor, zoneForCell, HeldCell } from './zones';
import { loadHeldCells } from './zone-cells';
import { cellEligibilityFor, pickupCellOf } from './zone-eligibility';
import { rankCandidates, DispatchCandidate, LOCATION_STALE_SECONDS } from './dispatch';
import { RiderSettingsService, RiderDispatchSettings } from './rider-settings.service';
import { JOB_WITH_RELATIONS_INCLUDE, JobWithRelations } from './rider-jobs.types';
import { mapActiveJobForRider, mapOfferForRider } from './rider-jobs.mapper';
import { RiderPushService } from './rider-push.service';

/** D6: one offer at a time, nearest eligible rider — checked every 5s while the module is enabled. */
const TICK_INTERVAL_MS = 5000;
/** Statuses that count as "this rider is already carrying something" for dispatch eligibility. */
const ACTIVE_JOB_STATUSES: DeliveryJob['status'][] = ['accepted', 'at_pickup', 'picked_up', 'at_drop'];
/** How many disagreeing jobs the shadow log remembers before it starts over — a bound, not a tuning knob. */
const SHADOW_LOG_CAP = 5000;

/**
 * Everything zone-shaped one tick needs, read once and shared by every job in
 * it: the active circles, who holds which cell, and which geometry decides.
 */
interface ZoneContext {
  zones: DeliveryZone[];
  held: Map<string, HeldCell>;
  cellsDecide: boolean;
}

/**
 * D6's offer loop: every 5s, expire anything past its `expiresAt`, then
 * offer every `unassigned` job to its top ranked candidate. Off by
 * default (`RIDER_DISPATCH_ENABLED`), same `setInterval` + env-gate shape
 * as `ShippingService`'s reconciliation poll — one process polls, `tick`
 * is idempotent so a duplicate run wastes a query rather than double-
 * offering, and `tick(now)` is exposed directly so the e2e suite drives
 * it deterministically instead of waiting on a real timer.
 */
@Injectable()
export class DispatchService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DispatchService.name);
  private pollTimer?: NodeJS.Timeout;
  private ticking = false;
  /** In-memory, cleared the moment a job stops being unassigned — same single-process assumption as `ShippingService.polling`. A restart re-arms it, which only costs one duplicate admin message. */
  private alertedJobIds = new Set<string>();
  /**
   * R7 shadow mode: jobs whose circle answer and cell answer have already been
   * logged as disagreeing, so one job is one line per process, not one line every
   * five seconds while it waits for a rider. Grows only on a disagreement, and is
   * dropped whole past `SHADOW_LOG_CAP` rather than allowed to grow for ever.
   */
  private shadowLoggedJobIds = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppConfig, true>,
    private readonly settingsService: RiderSettingsService,
    private readonly delivery: NotificationsDeliveryService,
    private readonly riderPush: RiderPushService,
  ) {}

  isEnabled(): boolean {
    return this.config.get('rider.dispatchEnabled', { infer: true }) === true;
  }

  /** `RIDER_ZONES_H3`: hexagons decide who is in a zone (on) or circles still do (off, the default). */
  zonesDecide(): boolean {
    return this.config.get('rider.zonesH3', { infer: true }) === true;
  }

  onModuleInit(): void {
    if (!this.isEnabled()) return;
    this.pollTimer = setInterval(() => {
      if (this.ticking) return;
      this.ticking = true;
      void this.tick(new Date())
        .catch((err) => this.logger.warn(`Dispatch tick failed: ${(err as Error).message}`))
        .finally(() => {
          this.ticking = false;
        });
    }, TICK_INTERVAL_MS);
    this.pollTimer.unref();
    this.logger.log(`Rider dispatch running every ${TICK_INTERVAL_MS / 1000}s`);
  }

  onModuleDestroy(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
  }

  // -------------------------------------------------------------------
  // The tick
  // -------------------------------------------------------------------

  async tick(now: Date): Promise<{ expired: number; offered: number; alerted: number }> {
    const expired = await this.expireStaleOffers(now);
    const settings = await this.settingsService.get();

    const unassigned = await this.prisma.deliveryJob.findMany({ where: { status: 'unassigned' } });
    // Nothing waiting: an idle fleet costs the tick exactly what it always did.
    if (unassigned.length === 0) return { expired, offered: 0, alerted: 0 };

    // Read once per tick, not once per job.
    const zoneContext: ZoneContext = {
      zones: await this.prisma.deliveryZone.findMany({ where: { isActive: true } }),
      held: await loadHeldCells(this.prisma),
      cellsDecide: this.zonesDecide(),
    };
    this.logShadowDisagreements(unassigned, zoneContext);

    let offered = 0;
    let alerted = 0;

    for (const job of unassigned) {
      const madeOffer = await this.offerNext(job, now, settings, zoneContext);
      if (madeOffer) {
        offered += 1;
        this.alertedJobIds.delete(job.id);
        continue;
      }

      const since = await this.unassignedSince(job);
      const minutesUnassigned = (now.getTime() - since.getTime()) / 60000;
      if (minutesUnassigned >= settings.unassignedAlertMin && !this.alertedJobIds.has(job.id)) {
        await this.alertAdminsOfNoCandidate(job);
        this.alertedJobIds.add(job.id);
        alerted += 1;
      }
    }

    return { expired, offered, alerted };
  }

  private async expireStaleOffers(now: Date): Promise<number> {
    const stale = await this.prisma.deliveryOffer.findMany({
      where: { status: 'offered', expiresAt: { lte: now } },
    });

    let count = 0;
    for (const offer of stale) {
      const offerGuard = await this.prisma.deliveryOffer.updateMany({
        where: { id: offer.id, status: 'offered' },
        data: { status: 'expired', respondedAt: now },
      });
      if (offerGuard.count !== 1) continue; // somebody else already resolved it
      await this.prisma.deliveryJob.updateMany({
        where: { id: offer.jobId, status: 'offered' },
        data: { status: 'unassigned' },
      });
      count += 1;
    }
    return count;
  }

  /** When a job most recently became `unassigned` — its own creation, or its last offer resolving, whichever is later. */
  private async unassignedSince(job: DeliveryJob): Promise<Date> {
    const lastOffer = await this.prisma.deliveryOffer.findFirst({
      where: { jobId: job.id },
      orderBy: { offeredAt: 'desc' },
    });
    if (!lastOffer) return job.createdAt;
    return lastOffer.respondedAt ?? lastOffer.expiresAt;
  }

  private async offerNext(job: DeliveryJob, now: Date, settings: RiderDispatchSettings, zoneContext: ZoneContext): Promise<boolean> {
    // A rider who has asked to close their account is not offered work: the
    // request took them offline, and this is the second lock on that door.
    const online = await this.prisma.rider.findMany({ where: { status: 'approved', isOnline: true, deletionRequestedAt: null } });
    if (online.length === 0) return false;
    const riderIds = online.map((r) => r.id);

    const [activeJobRiders, pendingOfferRiders, priorOfferRiders, cashRows, deliveredTodayRows] =
      await Promise.all([
        this.prisma.deliveryJob.findMany({
          where: { riderId: { in: riderIds }, status: { in: ACTIVE_JOB_STATUSES } },
          select: { riderId: true },
        }),
        // D6 — "one offer at a time": a rider already evaluating a *different*
        // job's offer is not eligible for this one either.
        this.prisma.deliveryOffer.findMany({
          where: { riderId: { in: riderIds }, status: 'offered' },
          select: { riderId: true },
        }),
        this.prisma.deliveryOffer.findMany({
          where: { jobId: job.id, riderId: { in: riderIds } },
          select: { riderId: true },
        }),
        this.prisma.riderCashEntry.groupBy({ by: ['riderId'], where: { riderId: { in: riderIds } }, _sum: { amount: true } }),
        this.prisma.deliveryJob.groupBy({
          by: ['riderId'],
          where: { riderId: { in: riderIds }, status: 'delivered', deliveredAt: { gte: startOfDay(now) } },
          _count: { _all: true },
        }),
      ]);

    const activeSet = new Set(activeJobRiders.map((r) => r.riderId).filter((id): id is string => Boolean(id)));
    const pendingSet = new Set(pendingOfferRiders.map((o) => o.riderId));
    const priorSet = new Set(priorOfferRiders.map((o) => o.riderId));
    const cashByRider = new Map(cashRows.map((c) => [c.riderId, Number(c._sum.amount ?? 0)]));
    const deliveredTodayByRider = new Map(deliveredTodayRows.map((d) => [d.riderId, d._count._all]));

    // Which geometry decides who is in the job's zone. Circles (off, the
    // default) are the old code path untouched; cells build the job's
    // eligibility test once and apply it to every rider. Either way the answer is
    // two booleans: eligible (may be offered) and in-zone (ranked first).
    const cellEligibility = zoneContext.cellsDecide
      ? cellEligibilityFor({ job, held: zoneContext.held, spilloverRings: settings.spilloverRings })
      : null;

    const candidates: DispatchCandidate[] = online.map((rider) => {
      const eligibility = cellEligibility
        ? cellEligibility(rider)
        : (() => {
            const inCircle = this.isZoneEligible(rider, job, zoneContext.zones);
            return { inZone: inCircle, zoneEligible: inCircle };
          })();
      return {
        riderId: rider.id,
        approved: rider.status === 'approved',
        online: rider.isOnline,
        lastLat: rider.lastLat,
        lastLng: rider.lastLng,
        lastLocationAt: rider.lastLocationAt,
        hasActiveJob: activeSet.has(rider.id) || pendingSet.has(rider.id),
        alreadyOffered: priorSet.has(rider.id),
        zoneEligible: eligibility.zoneEligible,
        inZone: eligibility.inZone,
        cashBalance: cashByRider.get(rider.id) ?? 0,
        cashLimit: Number(rider.cashLimit),
        deliveriesToday: deliveredTodayByRider.get(rider.id) ?? 0,
      };
    });

    const ranked = rankCandidates({
      job: { pickupLat: job.pickupLat, pickupLng: job.pickupLng, codAmount: job.codAmount ? Number(job.codAmount) : null },
      candidates,
      now,
      staleAfterSeconds: LOCATION_STALE_SECONDS,
    });
    if (ranked.length === 0) return false;

    const topRiderId = ranked[0] as string;
    const expiresAt = new Date(now.getTime() + settings.offerTimeoutSec * 1000);

    const offer = await this.prisma.$transaction(async (tx) => {
      const guard = await tx.deliveryJob.updateMany({
        where: { id: job.id, status: 'unassigned' },
        data: { status: 'offered', offeredAt: now },
      });
      if (guard.count !== 1) return null; // moved between our read and here
      return tx.deliveryOffer.create({ data: { jobId: job.id, riderId: topRiderId, expiresAt } });
    });
    if (!offer) return false;

    // R6a — ring the phone. Only after the commit (a push about an offer that then rolled back
    // would send a rider to accept nothing), and `void`: it swallows its own failures and must
    // never slow or fail this tick. The 5-second poll is the fallback for a push that never
    // arrives (D7). Ranking, eligibility and the offer's own timeout are untouched.
    void this.riderPush.notifyOffer(offer.id);
    return true;
  }

  private isZoneEligible(rider: Rider, job: DeliveryJob, zones: DeliveryZone[]): boolean {
    if (!job.zoneId) return true; // a pickup outside every zone constrains nobody — better dispatched than stuck
    if (rider.homeZoneId === job.zoneId) return true;
    if (rider.lastLat === null || rider.lastLng === null) return false;
    const riderZone = zoneFor({ lat: rider.lastLat, lng: rider.lastLng }, zones);
    return riderZone?.id === job.zoneId;
  }

  /**
   * R7 shadow mode. For every job waiting for a rider, work out both zone
   * answers — the circles' (`zoneFor` over the active zones) and the cells'
   * (`zoneForCell` over the pickup's res-7 cell) — and `warn` **only** when they
   * disagree, once per job per process. That is the log an operator reads to
   * decide the day `RIDER_ZONES_H3` is safe to flip: a boring log means the
   * hexagons put every pickup where the circles did (or somewhere somebody
   * chose), an interesting one names the job and both zones by *name*. It runs
   * whichever way the flag is set, on live data, and is never allowed to break
   * a tick — a job whose pickup cannot be placed is skipped, not thrown on.
   */
  private logShadowDisagreements(jobs: DeliveryJob[], ctx: ZoneContext): void {
    for (const job of jobs) {
      if (this.shadowLoggedJobIds.has(job.id)) continue;
      try {
        const circleZoneId = zoneFor({ lat: job.pickupLat, lng: job.pickupLng }, ctx.zones)?.id ?? null;
        const cellZoneId = zoneForCell(pickupCellOf(job), ctx.held);
        if (circleZoneId === cellZoneId) continue;

        // Names, never ids and never cells: this line is read by a person deciding
        // whether to flip the flag. Both answers are active zones, so `ctx.zones`
        // (the active set) holds every name that can appear here.
        const nameOf = (id: string | null) => {
          const name = id ? ctx.zones.find((z) => z.id === id)?.name : undefined;
          return name ? `"${name}"` : 'no zone';
        };
        if (this.shadowLoggedJobIds.size >= SHADOW_LOG_CAP) this.shadowLoggedJobIds.clear();
        this.shadowLoggedJobIds.add(job.id);
        this.logger.warn(
          `Zone shadow disagreement on job ${job.jobNumber}: circles say ${nameOf(circleZoneId)}, cells say ${nameOf(cellZoneId)} (${ctx.cellsDecide ? 'cells' : 'circles'} are deciding).`,
        );
      } catch (err) {
        this.logger.warn(`Zone shadow check failed for job ${job.jobNumber}: ${String(err)}`);
      }
    }
  }

  private async alertAdminsOfNoCandidate(job: DeliveryJob): Promise<void> {
    const admins = await this.prisma.user.findMany({
      where: { role: 'admin', adminScopes: { has: 'riders' } },
      select: { id: true },
    });
    for (const admin of admins) {
      try {
        await this.delivery.deliver({
          userId: admin.id,
          // `order`, not `account`: it is time-critical, and only order/wallet reach WhatsApp (hk_order_notice).
          category: 'order',
          title: 'A delivery has no rider yet',
          body: `Job ${job.jobNumber} has had no eligible rider to offer it to for a while — check the dispatch queue.`,
          refType: 'deliveryJob',
          refId: job.id,
        });
      } catch (err) {
        this.logger.warn(`Failed to alert admin ${admin.id} about job ${job.id}: ${String(err)}`);
      }
    }
  }

  // -------------------------------------------------------------------
  // Rider-facing: offers
  // -------------------------------------------------------------------

  async currentOffer(rider: Rider) {
    const offer = await this.prisma.deliveryOffer.findFirst({
      where: { riderId: rider.id, status: 'offered', expiresAt: { gt: new Date() } },
      orderBy: { offeredAt: 'desc' },
    });
    if (!offer) return null;
    const job = await this.prisma.deliveryJob.findUnique({ where: { id: offer.jobId }, include: JOB_WITH_RELATIONS_INCLUDE });
    if (!job) return null;
    const riderPos = rider.lastLat !== null && rider.lastLng !== null ? { lat: rider.lastLat, lng: rider.lastLng } : null;
    return mapOfferForRider(offer, job, riderPos);
  }

  async acceptOffer(rider: Rider, offerId: string) {
    // R4. Deactivating a rider (and a deletion request) withdraws the offers
    // they had not answered; a *suspension* does not — it only flips the
    // status and takes them offline — and an offer the dispatcher wrote a
    // moment after any of these (it read the rider as approved just before
    // the change committed) is still live for up to `offerTimeoutSec`. Either
    // way nothing here used to check who was accepting it, so this does: a
    // rider who is no longer approved takes no work, and the offer runs out
    // and the job returns to the queue (`expireStaleOffers`).
    if (rider.status !== 'approved') {
      throw new ConflictException('Only an approved rider can accept deliveries.');
    }
    // Same for a rider who has asked to close their account: the request
    // withdrew what they held, and an offer written after it (the dispatcher
    // read them as online just before) must not put a job — and COD cash —
    // back in their hands while the request stands.
    if (rider.deletionRequestedAt) {
      throw new ConflictException(
        'You have asked us to close your account, so you cannot accept deliveries. Cancel that request first if you want to keep riding.',
      );
    }

    const offer = await this.prisma.deliveryOffer.findUnique({ where: { id: offerId } });
    if (!offer || offer.riderId !== rider.id) throw new NotFoundException('Offer not found.');
    if (offer.status !== 'offered' || offer.expiresAt.getTime() <= Date.now()) {
      throw new ConflictException('This offer is no longer available.');
    }

    const now = new Date();
    const job: JobWithRelations | null = await this.prisma.$transaction(async (tx) => {
      const offerGuard = await tx.deliveryOffer.updateMany({
        where: { id: offerId, status: 'offered' },
        data: { status: 'accepted', respondedAt: now },
      });
      if (offerGuard.count !== 1) return null;

      const jobGuard = await tx.deliveryJob.updateMany({
        where: { id: offer.jobId, status: 'offered' },
        data: { status: 'accepted', riderId: rider.id, acceptedAt: now },
      });
      if (jobGuard.count !== 1) {
        // Rolls the offer update back too — the whole point of one
        // transaction: an offer cannot read "accepted" while its job
        // stayed with somebody else.
        throw new ConflictException('This job was already taken.');
      }

      return tx.deliveryJob.findUnique({ where: { id: offer.jobId }, include: JOB_WITH_RELATIONS_INCLUDE });
    });

    if (!job) throw new ConflictException('This offer is no longer available.');
    return mapActiveJobForRider(job);
  }

  async declineOffer(rider: Rider, offerId: string): Promise<{ declined: true }> {
    const offer = await this.prisma.deliveryOffer.findUnique({ where: { id: offerId } });
    if (!offer || offer.riderId !== rider.id) throw new NotFoundException('Offer not found.');

    const ok = await this.prisma.$transaction(async (tx) => {
      const offerGuard = await tx.deliveryOffer.updateMany({
        where: { id: offerId, status: 'offered' },
        data: { status: 'declined', respondedAt: new Date() },
      });
      if (offerGuard.count !== 1) return false;
      await tx.deliveryJob.updateMany({ where: { id: offer.jobId, status: 'offered' }, data: { status: 'unassigned' } });
      return true;
    });

    if (!ok) throw new ConflictException('This offer is no longer available.');
    return { declined: true };
  }
}

function startOfDay(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}
