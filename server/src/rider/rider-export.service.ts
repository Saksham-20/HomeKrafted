import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RequestUser } from '../common/types/jwt-payload.type';
import { ticketStatusToFrontend } from '../support/support.mapper';
import { RiderOnboardingService } from './rider.service';
import { mapRiderExport } from './rider-export.mapper';
import { PING_RETENTION_DAYS } from './location-retention.service';

/**
 * `GET /rider/me/export` (R4) — what the platform holds about the calling
 * rider, as one JSON document: their profile, consents, deliveries, cash,
 * payouts, alerts, tickets and — since round 3 — their **location** (last
 * known position, a summary of the ping trail still held, the position on each
 * alert and each proof) and their delivery-code attempt counts, and — since R6a —
 * the phones registered for push (platform, app version, when registered and last
 * seen; never the registration token). What it
 * cannot hold is named inside the file (`notIncluded` in the mapper): the KYC
 * photographs, the buyers' and kitchens' photos and details, and the ping
 * trail itself, which is only summarised.
 *
 * **Every query here is `select`-narrowed to the fields the mapper copies,
 * and scoped to this rider.** A job read with its whole address and
 * kitchen would load a buyer's door and a home cook's kitchen into memory
 * merely to throw them away; here they are never fetched. The two area
 * labels are the same ones a rider's job history already shows
 * (`pickupArea`/`dropArea` in `rider-jobs.mapper.ts`). Scanned by
 * `rider-export-privacy.spec.ts`.
 *
 * Not bounded by a row cap: a truncated export is a legal document that
 * silently omits things. A rider's history is thousands of small rows at
 * the outside, and the route is throttled (three an hour).
 */
@Injectable()
export class RiderExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly riders: RiderOnboardingService,
  ) {}

  async build(user: RequestUser) {
    const rider = await this.riders.resolveRider(user);
    const generatedAt = new Date();

    const [account, zone, jobs, proofs, pingSpan, cashEntries, deposits, payouts, sosEvents, tickets, devices] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: user.userId }, select: { phone: true } }),
      rider.homeZoneId
        ? this.prisma.deliveryZone.findUnique({ where: { id: rider.homeZoneId }, select: { name: true } })
        : Promise.resolve(null),
      this.prisma.deliveryJob.findMany({
        where: { riderId: rider.id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          jobNumber: true,
          status: true,
          distanceKm: true,
          codAmount: true,
          basePay: true,
          distancePay: true,
          waitPay: true,
          incentivePay: true,
          totalPay: true,
          offeredAt: true,
          acceptedAt: true,
          arrivedPickupAt: true,
          pickedUpAt: true,
          arrivedDropAt: true,
          deliveredAt: true,
          cancelReason: true,
          failureReason: true,
          otpAttempts: true,
          createdAt: true,
          order: { select: { orderNumber: true } },
          zone: { select: { name: true } },
          vendor: { select: { location: true } },
          address: { select: { area: true, city: true } },
        },
      }),
      // The photos this rider took: the fact and the moment, never the file
      // (`url` is not selected — a buyer's door is not the rider's to keep).
      this.prisma.deliveryProof.findMany({
        where: { uploadedById: user.userId },
        orderBy: { takenAt: 'desc' },
        select: { jobId: true, stage: true, lat: true, lng: true, takenAt: true },
      }),
      // A count and a span, not the points: the app shares this document as one
      // string, and a month of pings would not fit (see the mapper's comment).
      this.prisma.riderLocationPing.aggregate({
        where: { riderId: rider.id },
        _count: { _all: true },
        _min: { recordedAt: true },
        _max: { recordedAt: true },
      }),
      this.prisma.riderCashEntry.findMany({
        where: { riderId: rider.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, type: true, amount: true, note: true, jobId: true, createdAt: true },
      }),
      this.prisma.riderDeposit.findMany({
        where: { riderId: rider.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, amount: true, utr: true, status: true, note: true, decidedAt: true, createdAt: true },
      }),
      this.prisma.riderPayout.findMany({
        where: { riderId: rider.id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          periodStart: true,
          periodEnd: true,
          earnings: true,
          cashDeducted: true,
          adjustments: true,
          net: true,
          status: true,
          reference: true,
          paidAt: true,
          createdAt: true,
        },
      }),
      this.prisma.riderSosEvent.findMany({
        where: { riderId: rider.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, lat: true, lng: true, createdAt: true },
      }),
      this.prisma.supportTicket.findMany({
        where: { userId: user.userId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, subject: true, category: true, status: true, createdAt: true },
      }),
      // The phones registered for push (R6a): which and when — **never the registration token**,
      // which is a way to send to that phone and not the rider's to keep. It is not selected.
      this.prisma.riderDevice.findMany({
        where: { riderId: rider.id },
        orderBy: { createdAt: 'asc' },
        select: { platform: true, appVersion: true, createdAt: true, lastSeenAt: true },
      }),
    ]);

    return mapRiderExport({
      generatedAt,
      rider,
      mobile: account?.phone ?? null,
      zoneName: zone?.name ?? null,
      documents: rider.documents.map((doc) => ({ kind: doc.kind, status: doc.status, uploadedAt: doc.uploadedAt })),
      jobs: jobs.map((job) => ({
        id: job.id,
        jobNumber: job.jobNumber,
        orderRef: job.order.orderNumber,
        status: job.status,
        // Same labels `rider-jobs.mapper.ts#pickupArea/dropArea` derive.
        pickupArea: job.zone?.name ?? job.vendor.location,
        dropArea: job.address.area ?? job.address.city,
        distanceKm: job.distanceKm,
        codAmount: job.codAmount,
        basePay: job.basePay,
        distancePay: job.distancePay,
        waitPay: job.waitPay,
        incentivePay: job.incentivePay,
        totalPay: job.totalPay,
        offeredAt: job.offeredAt,
        acceptedAt: job.acceptedAt,
        arrivedPickupAt: job.arrivedPickupAt,
        pickedUpAt: job.pickedUpAt,
        arrivedDropAt: job.arrivedDropAt,
        deliveredAt: job.deliveredAt,
        cancelReason: job.cancelReason,
        failureReason: job.failureReason,
        otpAttempts: job.otpAttempts,
        createdAt: job.createdAt,
      })),
      proofs,
      locationSummary: { count: pingSpan._count._all, oldest: pingSpan._min.recordedAt, newest: pingSpan._max.recordedAt },
      locationRetentionDays: PING_RETENTION_DAYS,
      cashEntries,
      deposits,
      payouts,
      sosEvents,
      supportTickets: tickets.map((ticket) => ({ ...ticket, status: ticketStatusToFrontend(ticket.status) })),
      devices: devices.map((device) => ({
        platform: device.platform,
        appVersion: device.appVersion,
        registeredAt: device.createdAt,
        lastSeenAt: device.lastSeenAt,
      })),
    });
  }
}
